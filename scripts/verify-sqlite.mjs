import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../packages/registry/dist/index.js';

const directory = await mkdtemp(join(tmpdir(), 'think-sqlite-ci-'));
const dbPath = join(directory, 'think.db');
let store;

try {
  store = await createStore({ kind: 'sqlite', dbPath });

  const skill = {
    name: 'ci-sqlite-skill',
    description: 'SQLite integration verification',
    tags: ['ci'],
    triggers: ['sqlite'],
    origin: 'registry',
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  await store.putSkill(skill);
  assert.equal((await store.getSkill(skill.name))?.description, skill.description);
  assert.equal((await store.searchSkills('sqlite'))[0]?.record.name, skill.name);

  const mcp = {
    name: 'ci-sqlite-mcp',
    description: 'SQLite MCP round-trip',
    def: { name: 'ci-sqlite-mcp', transport: { type: 'stdio', command: 'node', args: ['server.js'] } },
    tags: ['ci'],
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  await store.putMcp(mcp);
  assert.equal((await store.getMcp(mcp.name))?.def.transport.command, 'node');
  assert.equal((await store.listMcps()).length, 1);
  assert.equal(await store.deleteSkill(skill.name), true);
  assert.equal(await store.getSkill(skill.name), null);

  console.log('SQLite integration passed: schema, skill CRUD/search, MCP round-trip.');
} finally {
  await store?.close();
  await stat(dbPath);
  await rm(directory, { recursive: true, force: true });
}
