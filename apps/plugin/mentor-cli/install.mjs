#!/usr/bin/env node
import { readFile, mkdir, writeFile, rmdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../../../packages/skills/bundled/think-mentor/SKILL.md', import.meta.url));
const usage = 'Usage: node apps/plugin/mentor-cli/install.mjs --target <verified-host-skill-directory> [--dry-run]';

function parse(argv) {
  let target, dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') return { help: true };
    if (arg === '--target') {
      if (target || !argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(usage);
      target = resolve(argv[++i]);
    } else if (arg === '--dry-run') dryRun = true;
    else throw new Error('Unknown argument. ' + usage);
  }
  if (!target) throw new Error(usage);
  return { target, dryRun };
}

async function main() {
  const options = parse(process.argv.slice(2));
  if (options.help) return console.log(usage);
  const data = await readFile(source, 'utf8');
  const frontmatter = /^---\n([\s\S]+?)\n---\n/.exec(data)?.[1];
  if (!frontmatter || !/^name: think-mentor$/m.test(frontmatter) || !/^description: ".+"$/m.test(frontmatter))
    throw new Error('Bundled THINK skill manifest is invalid.');
  const directory = join(options.target, 'think-mentor');
  const destination = join(directory, 'SKILL.md');
  if (options.dryRun) return console.log('Would install ' + destination + ' (never overwrites an existing directory).');
  await mkdir(options.target, { recursive: true });
  try {
    // Claim the destination atomically; existing directories, files and symlinks
    // all produce EEXIST. We never overwrite an installed skill.
    await mkdir(directory);
  } catch (err) {
    if (err.code === 'EEXIST') throw new Error('Existing THINK skill was not changed: ' + directory);
    throw err;
  }
  try {
    await writeFile(destination, data, { encoding: 'utf8', flag: 'wx' });
  } catch (err) {
    try { await rmdir(directory); } catch {}
    throw err;
  }
  console.log('Installed: ' + destination);
  console.log('Invoke the skill explicitly in a host that supports SKILL.md. This local skill does not synchronize analytics.');
}
main().catch((err) => { console.error(err.message); process.exitCode = 1; });
