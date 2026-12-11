import type { Readable, Writable } from 'node:stream';
import {
  failure,
  isNotification,
  isRequest,
  success,
  McpError,
  RpcError,
  MCP_PROTOCOL_VERSION,
  type JsonRpcResponse,
} from './jsonrpc.js';
import type {
  InitializeResult,
  ListPromptsResult,
  ListResourcesResult,
  ListToolsResult,
  PromptDefinition,
  ResourceDefinition,
  ServerCapabilities,
  ServerInfo,
  ToolCallResult,
  ToolDefinition,
  ToolHandler,
} from './types.js';

/**
 * Server-side MCP over stdio (newline-delimited JSON-RPC).
 *
 * Stdio transport framing per the spec: one JSON-RPC message per line, no
 * Content-Length headers. Anything the server writes to stdout that is not a
 * protocol message would corrupt the stream, so logging goes to stderr only.
 */
export interface ServerConfig {
  info: ServerInfo;
  tools?: ToolHandler[];
  resources?: ResourceDefinition[];
  prompts?: PromptDefinition[];
  /** Called on every tool invocation, for audit or tracing. */
  onToolCall?: (name: string, args: Record<string, unknown>) => void;
}

export class McpServer {
  private readonly tools = new Map<string, ToolHandler>();
  private readonly config: ServerConfig;
  private buffer = '';

  constructor(config: ServerConfig) {
    this.config = config;
    for (const tool of config.tools ?? []) this.tools.set(tool.definition.name, tool);
  }

  /** Wire up stdin/stdout and start serving. Resolves when stdin closes. */
  async serve(input: Readable = process.stdin, output: Writable = process.stdout): Promise<void> {
    input.setEncoding?.('utf8');

    return new Promise<void>((resolve, reject) => {
      input.on('data', (chunk: string | Buffer) => {
        this.buffer += chunk.toString();
        let newlineIndex: number;
        while ((newlineIndex = this.buffer.indexOf('\n')) !== -1) {
          const line = this.buffer.slice(0, newlineIndex).trim();
          this.buffer = this.buffer.slice(newlineIndex + 1);
          if (line === '') continue;
          void this.handleLine(line, output);
        }
      });

      input.on('end', () => resolve());
      input.on('error', reject);
    });
  }

  private async handleLine(line: string, output: Writable): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      this.write(output, failure(null, RpcError.PARSE_ERROR, 'Invalid JSON'));
      return;
    }

    // Batch requests: an array of messages.
    if (Array.isArray(parsed)) {
      const responses: JsonRpcResponse[] = [];
      for (const item of parsed) {
        const res = await this.handleMessage(item);
        if (res) responses.push(res);
      }
      if (responses.length > 0) this.write(output, responses);
      return;
    }

    const response = await this.handleMessage(parsed);
    if (response) this.write(output, response);
  }

  private async handleMessage(msg: unknown): Promise<JsonRpcResponse | null> {
    if (isNotification(msg)) {
      // We accept notifications (initialized, cancelled) and do not reply.
      return null;
    }

    if (!isRequest(msg)) {
      return failure(null, RpcError.INVALID_REQUEST, 'Expected a JSON-RPC request');
    }

    const { id, method, params } = msg;
    const p = (params ?? {}) as Record<string, unknown>;

    try {
      switch (method) {
        case 'initialize':
          return success(id, this.initializeResult());

        case 'ping':
          return success(id, {});

        case 'tools/list':
          return success(id, this.listTools());

        case 'tools/call':
          return success(id, await this.callTool(p));

        case 'resources/list':
          return success(id, this.listResources());

        case 'prompts/list':
          return success(id, this.listPrompts());

        default:
          return failure(id, RpcError.METHOD_NOT_FOUND, `Unknown method: ${method}`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return failure(id, RpcError.INTERNAL_ERROR, message);
    }
  }

  private initializeResult(): InitializeResult {
    const capabilities: ServerCapabilities = {};
    if (this.tools.size > 0) capabilities.tools = { listChanged: false };
    if ((this.config.resources ?? []).length > 0) {
      capabilities.resources = { subscribe: false, listChanged: false };
    }
    if ((this.config.prompts ?? []).length > 0) {
      capabilities.prompts = { listChanged: false };
    }
    return {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities,
      serverInfo: this.config.info,
    };
  }

  private listTools(): ListToolsResult {
    const tools: ToolDefinition[] = Array.from(this.tools.values()).map((t) => t.definition);
    return { tools };
  }

  private async callTool(params: Record<string, unknown>): Promise<ToolCallResult> {
    const name = params['name'];
    if (typeof name !== 'string') {
      throw new Error('tools/call requires a string `name`');
    }
    const tool = this.tools.get(name);
    if (!tool) {
      const err = new Error(`Unknown tool: ${name}`);
      (err as unknown as { code: number }).code = McpError.RESOURCE_NOT_FOUND;
      throw err;
    }

    const args = (params['arguments'] ?? {}) as Record<string, unknown>;
    this.config.onToolCall?.(name, args);
    return tool.handler(args);
  }

  private listResources(): ListResourcesResult {
    return { resources: this.config.resources ?? [] };
  }

  private listPrompts(): ListPromptsResult {
    return { prompts: this.config.prompts ?? [] };
  }

  private write(output: Writable, message: unknown): void {
    output.write(JSON.stringify(message) + '\n');
  }
}

/** Helper for server code: log to stderr without polluting stdout. */
export function log(...args: unknown[]): void {
  process.stderr.write(args.map(String).join(' ') + '\n');
}