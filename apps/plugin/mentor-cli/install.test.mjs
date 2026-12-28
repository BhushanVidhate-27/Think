import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, mkdir, symlink, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const script = fileURLToPath(new URL('./install.mjs', import.meta.url));
const run = (...args) => execFileSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('dry run creates nothing; install is exclusive and does not replace existing skill', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'think-install-'));
  try {
    const target = join(dir, 'skills');
    const dest = join(target, 'think-mentor', 'SKILL.md');
    assert.match(run('--target', target, '--dry-run'), /Would install/);
    await assert.rejects(access(target));
    assert.match(run('--target', target), /Installed:/);
    assert.match(await readFile(dest, 'utf8'), /name: think-mentor/);
    await writeFile(dest, 'my local customization');
    assert.throws(() => run('--target', target), /Existing THINK skill was not changed/);
    assert.equal(await readFile(dest, 'utf8'), 'my local customization');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('existing skill symlink is never overwritten or followed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'think-install-'));
  try {
    const target = join(dir, 'skills');
    const other = join(dir, 'other');
    await mkdir(target);
    await mkdir(other);
    await writeFile(join(other, 'SKILL.md'), 'another skill');
    await symlink(other, join(target, 'think-mentor'), 'dir');
    assert.throws(() => run('--target', target), /Existing THINK skill was not changed/);
    assert.equal(await readFile(join(other, 'SKILL.md'), 'utf8'), 'another skill');
  } finally { await rm(dir, { recursive: true, force: true }); }
});
