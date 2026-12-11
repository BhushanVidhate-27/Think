import { mkdir, cp, readdir, rm, stat, access } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { errors, type SkillRecord } from '@think/core';
import { loadSkill } from './indexer.js';
import { validateFrontmatter } from './validator.js';

export interface InstallOptions {
  /** Source directory that contains `<name>/SKILL.md`. */
  sourceDir: string;
  /** Destination skill root, e.g. ~/.claude/skills. */
  targetDir: string;
  /** Overwrite an existing install. */
  force?: boolean;
  /** Only plan, do not touch disk. */
  dryRun?: boolean;
}

export interface InstallResult {
  name: string;
  path: string;
  action: 'created' | 'overwritten' | 'skipped';
  warnings: string[];
}

/**
 * Validate then copy a complete skill folder. We copy the whole directory
 * (scripts, references, assets) because skills reference siblings by relative
 * path — a bare SKILL.md would be broken.
 */
export async function installSkill(opts: InstallOptions): Promise<InstallResult> {
  const { sourceDir, targetDir, force = false, dryRun = false } = opts;

  const sourcePath = join(sourceDir, 'SKILL.md');
  const manifest = await loadSkill(sourcePath, 'registry');

  const validation = validateFrontmatter(manifest.frontmatter);
  if (!validation.ok) {
    throw errors.frontmatterInvalid(validation.errors.join('; '), sourcePath);
  }

  const name = manifest.frontmatter.name;
  const destDir = join(targetDir, name);

  const exists = await pathExists(destDir);
  if (exists && !force) {
    return {
      name,
      path: destDir,
      action: 'skipped',
      warnings: [`already installed at ${destDir} (use --force to overwrite)`],
    };
  }

  if (dryRun) {
    return {
      name,
      path: destDir,
      action: exists ? 'overwritten' : 'created',
      warnings: validation.warnings,
    };
  }

  await mkdir(targetDir, { recursive: true });
  if (exists && force) await rm(destDir, { recursive: true, force: true });
  await cp(sourceDir, destDir, { recursive: true });

  // Copying preserves a nested dir if the source sat in one; make sure the
  // SKILL.md landed where the runtime expects.
  if (!(await pathExists(join(destDir, 'SKILL.md')))) {
    throw errors.skillNotFound(`${destDir}/SKILL.md did not survive the copy`);
  }

  return {
    name,
    path: destDir,
    action: exists ? 'overwritten' : 'created',
    warnings: validation.warnings,
  };
}

export interface UninstallResult {
  name: string;
  path: string;
  action: 'removed' | 'absent';
}

export async function uninstallSkill(name: string, targetDir: string): Promise<UninstallResult> {
  const destDir = join(targetDir, name);
  if (!(await pathExists(destDir))) {
    return { name, path: destDir, action: 'absent' };
  }
  await rm(destDir, { recursive: true, force: true });
  return { name, path: destDir, action: 'removed' };
}

/** Scaffold a new skill directory from a template. Used by `skill-author`. */
export interface ScaffoldOptions {
  name: string;
  description: string;
  targetRoot: string;
  version?: string;
  tags?: string[];
  /** Create references/ and scripts/ subdirs. */
  withSubdirs?: boolean;
  body?: string;
}

export async function scaffoldSkill(opts: ScaffoldOptions): Promise<{ dir: string; path: string }> {
  const { name, description, targetRoot, version = '0.1.0', tags = [], withSubdirs = true } = opts;

  const check = validateFrontmatter({ name, description });
  if (!check.ok) {
    throw errors.frontmatterInvalid(check.errors.join('; '));
  }

  const dir = join(targetRoot, name);
  if (await pathExists(dir)) throw errors.skillExists(dir);

  await mkdir(dir, { recursive: true });
  if (withSubdirs) {
    await mkdir(join(dir, 'references'), { recursive: true });
    await mkdir(join(dir, 'scripts'), { recursive: true });
    await mkdir(join(dir, 'assets'), { recursive: true });
  }

  const yamlTags = tags.length > 0 ? `\n    tags:\n${tags.map((t) => `      - ${t}`).join('\n')}` : '';
  const frontmatter = [
    '---',
    `name: ${name}`,
    `description: "${description.replace(/"/g, '\\"')}"`,
    'metadata:',
    `  version: ${version}${yamlTags}`,
    '---',
    '',
  ].join('\n');

  const body =
    opts.body ??
    [
      `# ${name.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}`,
      '',
      'One sentence on what this skill produces.',
      '',
      '## When this applies',
      '',
      '- Concrete situation one.',
      '- Concrete situation two.',
      '',
      '## Procedure',
      '',
      '1. First step, specific enough to execute without guesswork.',
      '2. Second step.',
      '3. Verify the result before declaring done.',
      '',
      '## References',
      '',
      '- `references/notes.md` — loaded only when needed.',
      '',
    ].join('\n');

  const path = join(dir, 'SKILL.md');
  const { writeFile } = await import('node:fs/promises');
  await writeFile(path, frontmatter + body, 'utf8');

  return { dir, path };
}

/** Collect every skill record found under a root, for registry population. */
export async function listInstalledNames(root: string): Promise<string[]> {
  try {
    const entries = await readdir(root);
    const out: string[] = [];
    for (const entry of entries) {
      if (entry.startsWith('.')) continue;
      try {
        if ((await stat(join(root, entry))).isDirectory()) out.push(entry);
      } catch {
        /* skip unreadable */
      }
    }
    return out.sort();
  } catch {
    return [];
  }
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export { basename };