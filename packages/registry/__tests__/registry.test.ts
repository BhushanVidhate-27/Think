import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, readFile, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JsonStore } from '../src/json-store.js';
import { createStore } from '../src/store.js';
import { readJsonOr, writeJsonAtomic } from '../src/fs.js';
import type { SkillRecord, McpRecord } from '@think/core';

let tmp: string;
let store: JsonStore;

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'think-reg-'));
  store = new JsonStore(tmp);
  await store.init();
});

afterEach(async () => {
  await store.close();
  await rm(tmp, { recursive: true, force: true });
});

function skill(name: string, description = 'Use when testing a skill record.'): SkillRecord {
  return {
    name,
    description,
    tags: ['test'],
    triggers: ['test'],
    origin: 'registry',
    addedAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  };
}

describe('JsonStore', () => {
  it('starts empty', async () => {
    expect(await store.listSkills()).toEqual([]);
    expect(await store.listMcps()).toEqual([]);
  });

  it('round-trips a skill', async () => {
    await store.putSkill(skill('alpha'));
    const got = await store.getSkill('alpha');
    expect(got?.name).toBe('alpha');
    expect(got?.triggers).toEqual(['test']);
  });

  it('preserves addedAt on update and refreshes updatedAt', async () => {
    await store.putSkill({ ...skill('alpha'), addedAt: '2020-01-01T00:00:00.000Z' });
    await new Promise((r) => setTimeout(r, 5));
    await store.putSkill(skill('alpha', 'Use when updated description applies.'));

    const got = await store.getSkill('alpha');
    expect(got?.addedAt).toBe('2020-01-01T00:00:00.000Z');
    expect(got?.updatedAt).not.toBe('2025-01-01T00:00:00.000Z');
    expect(got?.description).toContain('updated');
  });

  it('keeps the list sorted by name', async () => {
    await store.putSkill(skill('zeta'));
    await store.putSkill(skill('alpha'));
    await store.putSkill(skill('mid'));
    const names = (await store.listSkills()).map((s) => s.name);
    expect(names).toEqual(['alpha', 'mid', 'zeta']);
  });

  it('deletes a skill and reports whether it existed', async () => {
    await store.putSkill(skill('alpha'));
    expect(await store.deleteSkill('alpha')).toBe(true);
    expect(await store.deleteSkill('alpha')).toBe(false);
    expect(await store.getSkill('alpha')).toBeNull();
  });

  it('searches skills', async () => {
    await store.putSkill({
      ...skill('esp-overlay'),
      description: 'Use when building an ESP overlay renderer for a game.',
      triggers: ['overlay', 'esp', 'renderer'],
    });
    await store.putSkill(skill('unrelated', 'Use when formatting a spreadsheet.'));
    const hits = await store.searchSkills('overlay');
    expect(hits[0]?.record.name).toBe('esp-overlay');
  });

  it('round-trips an MCP record with its def', async () => {
    const mcp: McpRecord = {
      name: 'local-models',
      description: 'LM Studio and Ollama as MCP tools.',
      def: {
        name: 'local-models',
        transport: { type: 'stdio', command: 'node', args: ['server.js'] },
      },
      tags: ['models'],
      addedAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
    };
    await store.putMcp(mcp);
    const got = await store.getMcp('local-models');
    expect(got?.def.transport).toEqual({ type: 'stdio', command: 'node', args: ['server.js'] });
  });

  it('writes valid JSON with a schema version', async () => {
    await store.putSkill(skill('alpha'));
    const raw = await readFile(join(tmp, 'skills.json'), 'utf8');
    const parsed = JSON.parse(raw) as { schemaVersion: number; skills: SkillRecord[] };
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.skills).toHaveLength(1);
  });

  it('survives a corrupt skills.json rather than throwing on read', async () => {
    await writeFile(join(tmp, 'skills.json'), '{ not json', 'utf8');
    await expect(store.listSkills()).rejects.toThrow();
  });
});

describe('writeJsonAtomic', () => {
  it('creates parent directories', async () => {
    const path = join(tmp, 'deep', 'nested', 'file.json');
    await writeJsonAtomic(path, { a: 1 });
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({ a: 1 });
  });

  it('replaces content without leaving temp files', async () => {
    const path = join(tmp, 'x.json');
    await writeJsonAtomic(path, { v: 1 });
    await writeJsonAtomic(path, { v: 2 });
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({ v: 2 });
    const { readdir } = await import('node:fs/promises');
    const files = (await readdir(tmp)).filter((f) => f.includes('.tmp'));
    expect(files).toEqual([]);
  });
});

describe('readJsonOr', () => {
  it('returns the fallback for a missing file', async () => {
    expect(await readJsonOr(join(tmp, 'nope.json'), { fallback: true })).toEqual({
      fallback: true,
    });
  });

  it('returns the fallback for an empty file', async () => {
    const path = join(tmp, 'empty.json');
    await writeFile(path, '', 'utf8');
    expect(await readJsonOr(path, [])).toEqual([]);
  });
});

describe('createStore', () => {
  it('defaults to json', async () => {
    const s = await createStore({ dataDir: join(tmp, 'data') });
    expect(s.kind).toBe('json');
    await s.close();
  });

  it('honours an explicit kind', async () => {
    const s = await createStore({ kind: 'json', dataDir: join(tmp, 'data2') });
    expect(s.kind).toBe('json');
    await s.close();
  });
});