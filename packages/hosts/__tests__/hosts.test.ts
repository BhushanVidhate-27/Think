import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, cp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VSCodeHost, CursorHost } from '../src/vscode-cursor.js';
import { OpenCodeHost } from '../src/opencode.js';
import { CodexHost } from '../src/codex.js';
import { AntigravityHost, WindsurfHost } from '../src/stubs.js';
import { reconcileHost } from '../src/reconcile.js';
import type { McpServerDef } from '@think/core';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

let tmp: string;

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'think-hosts-'));
});

afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

async function stage(fixture: string, target: string): Promise<string> {
  const dest = join(tmp, target);
  await cp(join(FIXTURES, fixture), dest);
  return dest;
}

const localModels: McpServerDef = {
  name: 'local-models',
  transport: { type: 'stdio', command: 'node', args: ['servers/local-models/dist/index.js'] },
};

describe('VSCodeHost', () => {
  it('parses the live config shape', async () => {
    const path = await stage('vscode-mcp.json', 'vscode/mcp.json');
    const host = new VSCodeHost(path);
    const cfg = await host.readConfig();
    expect(cfg.format).toBe('jsonc');
    expect(cfg.servers['agentrouter']).toEqual({
      name: 'agentrouter',
      transport: { type: 'http', url: 'https://mcp.agentrouter.to' },
    });
  });

  it('adds a server without touching existing keys', async () => {
    const path = await stage('vscode-mcp.json', 'vscode/mcp.json');
    const host = new VSCodeHost(path);
    await host.writeServer(localModels);

    const cfg = await host.readConfig();
    expect(cfg.servers['agentrouter']).toBeDefined();
    expect(cfg.servers['local-models']).toBeDefined();
    expect(cfg.servers['local-models']!.transport).toEqual(localModels.transport);
  });

  it('creates the file when absent', async () => {
    const path = join(tmp, 'fresh/mcp.json');
    const host = new VSCodeHost(path);
    await host.writeServer(localModels);
    const cfg = await host.readConfig();
    expect(cfg.servers['local-models']).toBeDefined();
  });

  it('removes only the named server', async () => {
    const path = await stage('vscode-mcp.json', 'vscode/mcp.json');
    const host = new VSCodeHost(path);
    await host.writeServer(localModels);
    await host.removeServer('local-models');
    const cfg = await host.readConfig();
    expect(cfg.servers['local-models']).toBeUndefined();
    expect(cfg.servers['agentrouter']).toBeDefined();
  });
});

describe('CursorHost', () => {
  it('reads an empty servers map', async () => {
    const path = await stage('cursor-empty.json', 'cursor/mcp.json');
    const host = new CursorHost(path);
    const cfg = await host.readConfig();
    expect(cfg.servers).toEqual({});
  });

  it('writes http transports with type preserved', async () => {
    const path = await stage('cursor-empty.json', 'cursor/mcp.json');
    const host = new CursorHost(path);
    await host.writeServer({
      name: 'agentrouter',
      transport: { type: 'http', url: 'https://mcp.agentrouter.to' },
    });
    const cfg = await host.readConfig();
    expect(cfg.servers['agentrouter']!.transport.type).toBe('http');
  });
});
describe('OpenCodeHost', () => {
  it('parses local + remote and maps them to stdio + http', async () => {
    const path = await stage('opencode.jsonc', 'opencode/opencode.jsonc');
    const host = new OpenCodeHost(path);
    const cfg = await host.readConfig();

    const pw = cfg.servers['playwright']!;
    expect(pw.transport.type).toBe('stdio');
    if (pw.transport.type === 'stdio') {
      expect(pw.transport.command).toBe('npx');
      expect(pw.transport.args).toEqual(['-y', '@playwright/mcp@latest']);
    }

    const notion = cfg.servers['notion']!;
    expect(notion.transport.type).toBe('http');
  });

  it('preserves comments and unrelated keys on write', async () => {
    const path = await stage('opencode.jsonc', 'opencode/opencode.jsonc');
    const host = new OpenCodeHost(path);
    await host.writeServer(localModels);

    const raw = await readFile(path, 'utf8');
    expect(raw).toContain('// Absolute unrestricted access configuration.');
    expect(raw).toContain('"max_iterations": 30');

    const cfg = await host.readConfig();
    expect(cfg.servers['local-models']).toBeDefined();
    expect(cfg.servers['playwright']).toBeDefined();
  });

  it('serializes stdio as a local argv array', async () => {
    const path = await stage('opencode.jsonc', 'opencode/opencode.jsonc');
    const host = new OpenCodeHost(path);
    await host.writeServer(localModels);
    const raw = JSON.parse(
      (await readFile(path, 'utf8')).replace(/^\s*\/\/.*$/gm, ''),
    ) as Record<string, any>;
    expect(raw.mcp.servers['local-models']).toEqual({
      type: 'local',
      command: ['node', 'servers/local-models/dist/index.js'],
    });
  });
describe('CodexHost', () => {
  it('parses [mcp_servers.*] including the nested env table', async () => {
    const path = await stage('codex-config.toml', 'codex/config.toml');
    const host = new CodexHost(path);
    const cfg = await host.readConfig();

    const repl = cfg.servers['node_repl']!;
    expect(repl.transport.type).toBe('stdio');
    if (repl.transport.type === 'stdio') {
      expect(repl.transport.command).toContain('node_repl');
      expect(repl.transport.env?.['CODEX_HOME']).toBe('/Users/bhushan/.codex');
    }
  });

  it('appends a new server table and keeps existing tables', async () => {
    const path = await stage('codex-config.toml', 'codex/config.toml');
    const host = new CodexHost(path);
    await host.writeServer(localModels);

    const cfg = await host.readConfig();
    expect(cfg.servers['local-models']).toBeDefined();
    expect(cfg.servers['node_repl']).toBeDefined();

    const raw = await readFile(path, 'utf8');
    expect(raw).toContain('[desktop]');
    expect(raw).toContain('followUpQueueMode');
  });

  it('removes a server table cleanly', async () => {
    const path = await stage('codex-config.toml', 'codex/config.toml');
    const host = new CodexHost(path);
    await host.writeServer(localModels);
    await host.removeServer('local-models');
    const cfg = await host.readConfig();
    expect(cfg.servers['local-models']).toBeUndefined();
    expect(cfg.servers['node_repl']).toBeDefined();
  });

  it('starts from empty when the file is absent', async () => {
    const path = join(tmp, 'fresh/config.toml');
    const host = new CodexHost(path);
    await host.writeServer(localModels);
    const cfg = await host.readConfig();
    expect(cfg.servers['local-models']).toBeDefined();
  });
});

describe('stubs', () => {
  it('report themselves undetected without throwing', async () => {
    expect(await new AntigravityHost(join(tmp, 'a.json')).detect()).toBe(false);
    expect(await new WindsurfHost(join(tmp, 'w.json')).detect()).toBe(false);
  });

  it('refuse writes with a clear code', async () => {
    const host = new AntigravityHost(join(tmp, 'a.json'));
    await expect(host.writeServer(localModels)).rejects.toMatchObject({
      code: 'HOST_NOT_FOUND',
    });
  });
});

describe('reconcileHost', () => {
  it('adds missing, leaves matching alone, reports errors per host', async () => {
    const path = await stage('vscode-mcp.json', 'vscode/mcp.json');
    const host = new VSCodeHost(path);

    const report = await reconcileHost(host, { servers: [localModels] });
    expect(report.detected).toBe(true);
    expect(report.added).toContain('local-models');
    expect(report.errors).toEqual([]);

    const second = await reconcileHost(host, { servers: [localModels] });
    expect(second.added).toEqual([]);
    expect(second.unchanged).toContain('local-models');
  });

  it('detects drift when a server definition changes', async () => {
    const path = await stage('vscode-mcp.json', 'vscode/mcp.json');
    const host = new VSCodeHost(path);
    await reconcileHost(host, { servers: [localModels] });

    const changed: McpServerDef = {
      name: 'local-models',
      transport: { type: 'stdio', command: 'node', args: ['different.js'] },
    };
    const report = await reconcileHost(host, { servers: [changed] });
    expect(report.updated).toContain('local-models');

    const cfg = await host.readConfig();
    expect(cfg.servers['local-models']!.transport).toEqual(changed.transport);
  });

  it('dry run writes nothing', async () => {
    const path = await stage('vscode-mcp.json', 'vscode/mcp.json');
    const before = await readFile(path, 'utf8');
    const host = new VSCodeHost(path);
    const report = await reconcileHost(host, { servers: [localModels] }, { dryRun: true });
    expect(report.added).toContain('local-models');
    expect(await readFile(path, 'utf8')).toBe(before);
  });

  it('skips removal of servers it does not manage', async () => {
    const path = await stage('vscode-mcp.json', 'vscode/mcp.json');
    const host = new VSCodeHost(path);
    const report = await reconcileHost(host, { servers: [] }, { managed: ['local-models'] });
    expect(report.removed).toEqual([]);
    const cfg = await host.readConfig();
    expect(cfg.servers['agentrouter']).toBeDefined();
  });
});
});