import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import {
  isResponse,
  JSONRPC_VERSION,
  type JsonRpcNotification,
  type JsonRpcRequest,
  type JsonRpcResponse,
} from './jsonrpc.js';
import type {
  InitializeResult,
  ListPromptsResult,
  ListResourcesResult,
  ListToolsResult,
  ToolCallResult,
} from './types.js';

export interface StdioClientOptions {
  command: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
  timeoutMs?: number;
}

export interface HttpClientOptions {
  url: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export interface ClientInfo {
  name: string;
  version: string;
}

type Pending = {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
};

const DEFAULT_CLIENT: ClientInfo = { name: 'think', version: '0.1.0' };
const PROTOCOL = '2025-06-18';

/**
 * Client side of MCP. Two transports:
 *   - stdio: spawn a local server process, talk newline-delimited JSON-RPC
 *   - http:  POST to a Streamable HTTP endpoint, read JSON or SSE responses
 */
export class McpClient {
  private nextId = 1;
  private pending = new Map<number | string, Pending>();
  private notificationHandlers: Array<(method: string, params: unknown) => void> = [];
  private closed = false;

  private constructor(
    private readonly transport:
      | { kind: 'stdio'; proc: ChildProcessWithoutNullStreams }
      | { kind: 'http'; url: string; headers: Record<string, string>; timeoutMs: number },
    private readonly timeoutMs: number,
    private readonly clientInfo: ClientInfo,
  ) {}

  static async connectStdio(
    opts: StdioClientOptions,
    clientInfo: ClientInfo = DEFAULT_CLIENT,
  ): Promise<{ client: McpClient; init: InitializeResult }> {
    const timeoutMs = opts.timeoutMs ?? 15_000;

    const proc = spawn(opts.command, opts.args ?? [], {
      cwd: opts.cwd,
      env: { ...process.env, ...(opts.env ?? {}) },
      stdio: ['pipe', 'pipe', 'pipe'],
    }) as ChildProcessWithoutNullStreams;

    const client = new McpClient({ kind: 'stdio', proc }, timeoutMs, clientInfo);

    let buffer = '';
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk: string) => {
      buffer += chunk;
      let idx: number;
      while ((idx = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (line !== '') client.handleLine(line);
      }
    });

    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk: string) => {
      if (process.env['THINK_MCP_DEBUG']) process.stderr.write(chunk);
    });

    proc.on('exit', (code) => {
      client.rejectAll(new Error(`MCP server exited with code ${code}`));
    });

    const init = (await client.request('initialize', {
      protocolVersion: PROTOCOL,
      capabilities: { roots: { listChanged: false } },
      clientInfo,
    })) as InitializeResult;

    client.notify('notifications/initialized', {});
    return { client, init };
  }

  static async connectHttp(
    opts: HttpClientOptions,
    clientInfo: ClientInfo = DEFAULT_CLIENT,
  ): Promise<{ client: McpClient; init: InitializeResult }> {
    const timeoutMs = opts.timeoutMs ?? 15_000;
    const client = new McpClient(
      { kind: 'http', url: opts.url, headers: opts.headers ?? {}, timeoutMs },
      timeoutMs,
      clientInfo,
    );

    const init = (await client.request('initialize', {
      protocolVersion: PROTOCOL,
      capabilities: { roots: { listChanged: false } },
      clientInfo,
    })) as InitializeResult;

    await client.notifyHttp('notifications/initialized', {});
    return { client, init };
  }

  onNotification(handler: (method: string, params: unknown) => void): void {
    this.notificationHandlers.push(handler);
  }

  async listTools(): Promise<ListToolsResult> {
    return (await this.request('tools/list', {})) as ListToolsResult;
  }

  async callTool(name: string, args: Record<string, unknown> = {}): Promise<ToolCallResult> {
    return (await this.request('tools/call', { name, arguments: args })) as ToolCallResult;
  }

  async listResources(): Promise<ListResourcesResult> {
    return (await this.request('resources/list', {})) as ListResourcesResult;
  }

  async listPrompts(): Promise<ListPromptsResult> {
    return (await this.request('prompts/list', {})) as ListPromptsResult;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.rejectAll(new Error('MCP client closed'));
    if (this.transport.kind === 'stdio') {
      this.transport.proc.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 100));
      if (!this.transport.proc.killed) this.transport.proc.kill('SIGKILL');
    }
  }

  private async request(method: string, params: unknown): Promise<unknown> {
    const id = this.nextId++;

    if (this.transport.kind === 'http') return this.requestHttp(id, method, params);

    const message: JsonRpcRequest = { jsonrpc: JSONRPC_VERSION, id, method, params };

    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP request timed out: ${method}`));
      }, this.timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      if (this.transport.kind === 'stdio') {
        this.transport.proc.stdin.write(JSON.stringify(message) + '\n');
      }
    });
  }

  private async requestHttp(id: number, method: string, params: unknown): Promise<unknown> {
    const { url, headers, timeoutMs } = this.transport as {
      url: string;
      headers: Record<string, string>;
      timeoutMs: number;
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...headers,
        },
        body: JSON.stringify({ jsonrpc: JSONRPC_VERSION, id, method, params }),
        signal: controller.signal,
      });

      if (!res.ok) throw new Error(`MCP HTTP ${res.status} for ${method}`);

      const contentType = res.headers.get('content-type') ?? '';
      if (contentType.includes('text/event-stream')) return this.readSseForId(res, id);

      const body = (await res.json()) as JsonRpcResponse | JsonRpcResponse[];
      const single = Array.isArray(body) ? body.find((m) => isResponse(m) && m.id === id) : body;
      if (!single) throw new Error(`No response for ${method}`);
      if ('error' in single) {
        throw new Error(`MCP error ${single.error.code}: ${single.error.message}`);
      }
      return single.result;
    } finally {
      clearTimeout(timer);
    }
  }

  private async readSseForId(res: Response, id: number): Promise<unknown> {
    const reader = res.body?.getReader();
    if (!reader) throw new Error('SSE response has no body');
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sep: number;
      while ((sep = buffer.indexOf('\n\n')) !== -1) {
        const event = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        const dataLines = event
          .split('\n')
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim());

        for (const data of dataLines) {
          if (data === '') continue;
          let msg: JsonRpcResponse;
          try {
            msg = JSON.parse(data) as JsonRpcResponse;
          } catch {
            continue;
          }
          if (isResponse(msg) && msg.id === id) {
            if ('error' in msg) throw new Error(`MCP error ${msg.error.code}: ${msg.error.message}`);
            return msg.result;
          }
        }
      }
    }
    throw new Error('SSE stream ended without a matching response');
  }

  private notify(method: string, params: unknown): void {
    if (this.transport.kind !== 'stdio') return;
    const message: JsonRpcNotification = { jsonrpc: JSONRPC_VERSION, method, params };
    this.transport.proc.stdin.write(JSON.stringify(message) + '\n');
  }

  private async notifyHttp(method: string, params: unknown): Promise<void> {
    if (this.transport.kind !== 'http') return;
    const { url, headers } = this.transport;
    await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ jsonrpc: JSONRPC_VERSION, method, params }),
    }).catch(() => undefined);
  }

  private handleLine(line: string): void {
    let msg: unknown;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }

    const messages = Array.isArray(msg) ? msg : [msg];

    for (const item of messages) {
      if (isResponse(item)) {
        // A server may send a response with a null id only for parse errors.
        if (item.id === null) continue;
        const pending = this.pending.get(item.id);
        if (!pending) continue;
        this.pending.delete(item.id);
        clearTimeout(pending.timer);
        if ('error' in item) {
          pending.reject(new Error(`MCP error ${item.error.code}: ${item.error.message}`));
        } else {
          pending.resolve(item.result);
        }
        continue;
      }

      if (
        typeof item === 'object' &&
        item !== null &&
        typeof (item as Record<string, unknown>)['method'] === 'string'
      ) {
        const m = item as { method: string; params?: unknown };
        for (const handler of this.notificationHandlers) handler(m.method, m.params);
      }
    }
  }

  private rejectAll(err: Error): void {
    for (const [, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(err);
    }
    this.pending.clear();
  }
}