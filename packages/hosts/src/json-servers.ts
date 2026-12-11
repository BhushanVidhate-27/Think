import { readFile, writeFile, access, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { applyEdits, modify, parse as parseJsonc, type ParseError } from 'jsonc-parser';
import { errors, type McpServerDef } from '@think/core';

/**
 * Shared reader/writer for hosts that use a plain JSON object with a
 * `servers` map: VS Code and Cursor. Round-trips through jsonc-parser edit
 * ops so keys we don't own, comments, and formatting survive untouched.
 */
export interface JsonServersFile {
  /** Top-level text as read. Empty string when the file is absent. */
  raw: string;
  /** Parsed document, or `{}` when absent. */
  doc: Record<string, unknown>;
  /** True when the file did not exist. */
  missing: boolean;
  path: string;
}

export async function readJsonServersFile(path: string): Promise<JsonServersFile> {
  let raw = '';
  let missing = false;
  try {
    raw = await readFile(path, 'utf8');
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      missing = true;
      raw = '';
    } else {
      throw errors.configWrite(path, String(err));
    }
  }

  if (raw.trim() === '') {
    return { raw, doc: {}, missing, path };
  }

  const diagnostics: ParseError[] = [];
  const doc = parseJsonc(raw, diagnostics, { allowTrailingComma: true, disallowComments: false }) as
    | Record<string, unknown>
    | undefined;

  if (diagnostics.length > 0) {
    const first = diagnostics[0]!;
    throw errors.configParse(path, `offset ${first.offset}: error ${first.error}`);
  }
  if (doc === null || typeof doc !== 'object') {
    throw errors.configParse(path, 'root is not an object');
  }
  return { raw, doc, missing, path };
}

/** Extract the `servers` object from a parsed document. */
export function readServers(file: JsonServersFile): Record<string, McpServerDef> {
  const servers = file.doc['servers'];
  if (servers === undefined) return {};
  if (servers === null || typeof servers !== 'object') {
    throw errors.configParse(file.path, '`servers` is not an object');
  }
  const out: Record<string, McpServerDef> = {};
  for (const [name, value] of Object.entries(servers as Record<string, unknown>)) {
    const def = normalizeServerEntry(name, value);
    if (def) out[name] = def;
  }
  return out;
}

/**
 * Hosts express MCP servers with `type` + `url`/`command`. Missing `type`
 * means stdio for legacy compatibility.
 */
function normalizeServerEntry(name: string, value: unknown): McpServerDef | null {
  if (value === null || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;

  if (typeof v['url'] === 'string') {
    return {
      name,
      transport: {
        type: v['type'] === 'sse' ? 'sse' : 'http',
        url: v['url'],
        ...(isRecord(v['headers']) ? { headers: v['headers'] as Record<string, string> } : {}),
      },
    };
  }

  const command = v['command'];
  if (typeof command === 'string') {
    return {
      name,
      transport: {
        type: 'stdio',
        command,
        ...(Array.isArray(v['args']) ? { args: v['args'] as string[] } : {}),
        ...(isRecord(v['env']) ? { env: v['env'] as Record<string, string> } : {}),
      },
    };
  }

  return null;
}

/** Serialize a normalized server into the VS Code / Cursor shape. */
export function serializeServer(def: McpServerDef): Record<string, unknown> {
  if (def.transport.type === 'stdio') {
    return {
      type: 'stdio',
      command: def.transport.command,
      ...(def.transport.args?.length ? { args: def.transport.args } : {}),
      ...(def.transport.env && Object.keys(def.transport.env).length
        ? { env: def.transport.env }
        : {}),
    };
  }
  return {
    type: def.transport.type,
    url: def.transport.url,
    ...(def.transport.headers && Object.keys(def.transport.headers).length
      ? { headers: def.transport.headers }
      : {}),
  };
}

export async function writeJsonServersFile(path: string, def: McpServerDef): Promise<void> {
  const file = await readJsonServersFile(path);
  const edits = modify(
    file.raw.trim() === '' ? '{}' : file.raw,
    ['servers', def.name],
    serializeServer(def),
    { formattingOptions: { insertSpaces: true, tabSize: 2 } },
  );
  const base = file.raw.trim() === '' ? '{}' : file.raw;
  const next = applyEdits(base, edits);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, next, 'utf8');
}

export async function removeJsonServer(path: string, name: string): Promise<void> {
  const file = await readJsonServersFile(path);
  if (file.missing || file.raw.trim() === '') return;
  const edits = modify(file.raw, ['servers', name], undefined, {
    formattingOptions: { insertSpaces: true, tabSize: 2 },
  });
  if (edits.length === 0) return;
  await writeFile(path, applyEdits(file.raw, edits), 'utf8');
}

export async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}