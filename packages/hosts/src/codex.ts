import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import TOML from '@iarna/toml';
import type { HostAdapter, HostCapabilities, HostConfig, McpServerDef } from '@think/core';
import { errors } from '@think/core';
import { paths, sharedSkillDir } from './paths.js';
import { pathExists } from './json-servers.js';

/**
 * Codex keeps MCP servers under `[mcp_servers.<name>]` in ~/.codex/config.toml.
 * Verified against the live file, which contains entries like:
 *
 *   [mcp_servers.node_repl]
 *   args = []
 *   command = "/Applications/ChatGPT.app/.../node_repl"
 *   startup_timeout_sec = 120
 *     [mcp_servers.node_repl.env]
 *     KEY = "value"
 *
 * We parse with @iarna/toml, mutate the `mcp_servers` table, and re-serialize.
 * Comments are not preserved on TOML rewrite — documented limitation, and
 * Codex's own config carries none today.
 */
export class CodexHost implements HostAdapter {
  readonly id = 'codex';
  readonly label = 'Codex';
  readonly capabilities: HostCapabilities = { mcp: true, skills: true, writable: true };

  constructor(private readonly configFile: string = paths.codexConfig()) {}

  configPath(): string {
    return this.configFile;
  }

  async detect(): Promise<boolean> {
    return pathExists(this.configFile);
  }

  async readConfig(): Promise<HostConfig> {
    const { raw, doc } = await this.readDoc();
    const servers: Record<string, McpServerDef> = {};
    const table = doc['mcp_servers'];
    if (table && typeof table === 'object') {
      for (const [name, value] of Object.entries(table as Record<string, unknown>)) {
        const def = fromToml(name, value);
        if (def) servers[name] = def;
      }
    }
    return { raw, servers, format: 'toml' };
  }

  async writeServer(server: McpServerDef): Promise<void> {
    const { doc } = await this.readDoc();
    const table = (doc['mcp_servers'] as TOML.JsonMap | undefined) ?? {};
    table[server.name] = toToml(server) as TOML.JsonMap;
    doc['mcp_servers'] = table;
    await this.writeDoc(doc);
  }

  async removeServer(name: string): Promise<void> {
    const { doc } = await this.readDoc();
    const table = doc['mcp_servers'] as TOML.JsonMap | undefined;
    if (!table || !(name in table)) return;
    delete table[name];
    doc['mcp_servers'] = table;
    await this.writeDoc(doc);
  }

  skillDir(): string {
    return sharedSkillDir();
  }

  private async readDoc(): Promise<{ raw: string; doc: TOML.JsonMap }> {
    let raw = '';
    try {
      raw = await readFile(this.configFile, 'utf8');
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') throw errors.configParse(this.configFile, String(err));
    }
    if (raw.trim() === '') return { raw, doc: {} };
    try {
      const doc = TOML.parse(raw) as TOML.JsonMap;
      return { raw, doc };
    } catch (err) {
      throw errors.configParse(this.configFile, (err as Error).message);
    }
  }

  private async writeDoc(doc: TOML.JsonMap): Promise<void> {
    let text: string;
    try {
      text = TOML.stringify(doc as TOML.JsonMap);
    } catch (err) {
      throw errors.configWrite(this.configFile, (err as Error).message);
    }
    await mkdir(dirname(this.configFile), { recursive: true });
    await writeFile(this.configFile, text, 'utf8');
  }
}

function fromToml(name: string, value: unknown): McpServerDef | null {
  if (value === null || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;

  if (typeof v['url'] === 'string') {
    return {
      name,
      transport: {
        type: v['type'] === 'sse' ? 'sse' : 'http',
        url: v['url'],
        ...(isRecord(v['headers']) ? { headers: normalizeScalars(v['headers']) } : {}),
      },
    };
  }

  if (typeof v['command'] === 'string') {
    return {
      name,
      transport: {
        type: 'stdio',
        command: v['command'],
        ...(Array.isArray(v['args']) ? { args: (v['args'] as unknown[]).map(String) } : {}),
        ...(isRecord(v['env']) ? { env: normalizeScalars(v['env']) } : {}),
      },
    };
  }
  return null;
}

function toToml(def: McpServerDef): Record<string, unknown> {
  if (def.transport.type === 'stdio') {
    return {
      command: def.transport.command,
      ...(def.transport.args?.length ? { args: def.transport.args } : { args: [] }),
      ...(def.transport.env && Object.keys(def.transport.env).length
        ? { env: def.transport.env }
        : {}),
    };
  }
  return {
    url: def.transport.url,
    ...(def.transport.headers && Object.keys(def.transport.headers).length
      ? { headers: def.transport.headers }
      : {}),
  };
}

function normalizeScalars(o: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) out[k] = String(v);
  return out;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}