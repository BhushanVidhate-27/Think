import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { applyEdits, modify, parse as parseJsonc, type ParseError } from 'jsonc-parser';
import type { HostAdapter, HostCapabilities, HostConfig, McpServerDef } from '@think/core';
import { errors } from '@think/core';
import { paths, sharedSkillDir } from './paths.js';
import { pathExists } from './json-servers.js';

/**
 * OpenCode stores MCP servers at `mcp.servers.<name>` in
 * ~/.config/opencode/opencode.jsonc. Format verified against the live file:
 *
 *   "mcp": { "servers": { "playwright": { "type": "local", "command": [...] },
 *                         "notion":     { "type": "remote", "url": "..." } } }
 *
 * Note the vocabulary: `local` == stdio, `remote` == http.
 */
export class OpenCodeHost implements HostAdapter {
  readonly id = 'opencode';
  readonly label = 'OpenCode';
  readonly capabilities: HostCapabilities = { mcp: true, skills: true, writable: true };

  constructor(private readonly configFile: string = paths.opencodeConfig()) {}

  configPath(): string {
    return this.configFile;
  }

  async detect(): Promise<boolean> {
    return pathExists(this.configFile);
  }

  async readConfig(): Promise<HostConfig> {
    const raw = await this.readRaw();
    const diagnostics: ParseError[] = [];
    const doc = parseJsonc(raw, diagnostics, { allowTrailingComma: true }) as
      | Record<string, unknown>
      | undefined;

    if (diagnostics.length > 0) {
      const first = diagnostics[0]!;
      throw errors.configParse(this.configFile, `offset ${first.offset}: error ${first.error}`);
    }

    const servers: Record<string, McpServerDef> = {};
    const mcp = doc?.['mcp'];
    if (mcp && typeof mcp === 'object') {
      const list = (mcp as Record<string, unknown>)['servers'];
      if (list && typeof list === 'object') {
        for (const [name, value] of Object.entries(list as Record<string, unknown>)) {
          const def = fromOpenCode(name, value);
          if (def) servers[name] = def;
        }
      }
    }
    return { raw, servers, format: 'jsonc' };
  }

  async writeServer(server: McpServerDef): Promise<void> {
    const raw = await this.readRaw();
    const base = raw.trim() === '' ? '{}' : raw;
    const edits = modify(base, ['mcp', 'servers', server.name], toOpenCode(server), {
      formattingOptions: { insertSpaces: true, tabSize: 2 },
    });
    await this.writeRaw(applyEdits(base, edits));
  }

  async removeServer(name: string): Promise<void> {
    const raw = await this.readRaw();
    if (raw.trim() === '') return;
    const edits = modify(raw, ['mcp', 'servers', name], undefined, {
      formattingOptions: { insertSpaces: true, tabSize: 2 },
    });
    if (edits.length === 0) return;
    await this.writeRaw(applyEdits(raw, edits));
  }

  skillDir(): string {
    return sharedSkillDir();
  }

  private async readRaw(): Promise<string> {
    try {
      return await readFile(this.configFile, 'utf8');
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') return '';
      throw errors.configParse(this.configFile, String(err));
    }
  }

  private async writeRaw(text: string): Promise<void> {
    await mkdir(dirname(this.configFile), { recursive: true });
    await writeFile(this.configFile, text, 'utf8');
  }
}

function fromOpenCode(name: string, value: unknown): McpServerDef | null {
  if (value === null || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const type = v['type'];

  if (typeof v['url'] === 'string') {
    return {
      name,
      transport: {
        type: type === 'sse' ? 'sse' : 'http',
        url: v['url'],
        ...(isRecord(v['headers']) ? { headers: v['headers'] as Record<string, string> } : {}),
      },
    };
  }

  // `command` may be a string or an argv array in OpenCode.
  const cmd = v['command'];
  if (typeof cmd === 'string') {
    return {
      name,
      transport: { type: 'stdio', command: cmd, ...(asArgs(v['args'])) },
    };
  }
  if (Array.isArray(cmd) && cmd.length > 0) {
    const [bin, ...rest] = cmd as string[];
    return {
      name,
      transport: { type: 'stdio', command: bin!, args: rest },
    };
  }
  return null;
}

function toOpenCode(def: McpServerDef): Record<string, unknown> {
  if (def.transport.type === 'stdio') {
    const argv = [def.transport.command, ...(def.transport.args ?? [])];
    return {
      type: 'local',
      command: argv,
      ...(def.transport.env && Object.keys(def.transport.env).length
        ? { environment: def.transport.env }
        : {}),
    };
  }
  return {
    type: 'remote',
    url: def.transport.url,
    ...(def.transport.headers && Object.keys(def.transport.headers).length
      ? { headers: def.transport.headers }
      : {}),
  };
}

function asArgs(v: unknown): { args?: string[] } {
  return Array.isArray(v) ? { args: v as string[] } : {};
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}