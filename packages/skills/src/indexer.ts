import { readdir, readFile, stat } from 'node:fs/promises';
import { join, basename, dirname } from 'node:path';
import type { SkillManifest, SkillRecord } from '@think/core';
import { parseSkillFile } from './frontmatter.js';
import { validateFrontmatter, extractTriggers } from './validator.js';

/** Read one SKILL.md into a manifest. Throws on malformed frontmatter. */
export async function loadSkill(path: string, origin: SkillManifest['origin'] = 'installed'): Promise<SkillManifest> {
  const text = await readFile(path, 'utf8');
  const parsed = parseSkillFile(text, path);
  return {
    frontmatter: parsed.frontmatter,
    body: parsed.body,
    path,
    dir: dirname(path),
    origin,
  };
}

/** Convert a manifest into the compact registry record. */
export function toRecord(
  manifest: SkillManifest,
  overrides: Partial<SkillRecord> = {},
): SkillRecord {
  const fm = manifest.frontmatter;
  const now = new Date().toISOString();
  return {
    name: fm.name,
    description: fm.description,
    version: typeof fm.metadata?.version === 'string' ? fm.metadata.version : undefined,
    tags: Array.isArray(fm.metadata?.tags) ? (fm.metadata!.tags as string[]) : [],
    triggers: extractTriggers(fm.description),
    path: manifest.path,
    origin: manifest.origin,
    addedAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export interface ScanResult {
  records: SkillRecord[];
  /** Skills that failed to parse, with the reason. Never silently dropped. */
  broken: Array<{ path: string; error: string }>;
}

/**
 * Walk a directory one level deep looking for `<name>/SKILL.md`. That is the
 * layout every agent on this machine uses.
 */
export async function scanSkillDir(
  root: string,
  origin: SkillManifest['origin'] = 'installed',
): Promise<ScanResult> {
  const records: SkillRecord[] = [];
  const broken: ScanResult['broken'] = [];

  let entries: string[];
  try {
    entries = await readdir(root);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return { records, broken };
    throw err;
  }

  for (const entry of entries) {
    if (entry.startsWith('.')) continue;
    const dirPath = join(root, entry);
    const skillPath = join(dirPath, 'SKILL.md');

    let isDir = false;
    try {
      isDir = (await stat(dirPath)).isDirectory();
    } catch {
      continue;
    }
    if (!isDir) continue;

    try {
      const manifest = await loadSkill(skillPath, origin);
      const validation = validateFrontmatter(manifest.frontmatter);

      if (!validation.ok) {
        broken.push({ path: skillPath, error: validation.errors.join('; ') });
        continue;
      }

      // Directory name and frontmatter name should agree; warn loudly in the
      // record rather than failing, because the runtime allows the mismatch
      // but it confuses invocation.
      const dirName = basename(dirPath);
      const record = toRecord(manifest);
      if (record.name !== dirName) {
        record.tags = Array.from(new Set([...record.tags, `dir:${dirName}`]));
      }
      records.push(record);
    } catch (err) {
      broken.push({ path: skillPath, error: (err as Error).message });
    }
  }

  records.sort((a, b) => a.name.localeCompare(b.name));
  return { records, broken };
}

/** Scan multiple roots and merge, later roots winning on name collision. */
export async function scanMany(
  roots: Array<{ path: string; origin: SkillManifest['origin'] }>,
): Promise<ScanResult> {
  const byName = new Map<string, SkillRecord>();
  const broken: ScanResult['broken'] = [];

  for (const root of roots) {
    const result = await scanSkillDir(root.path, root.origin);
    broken.push(...result.broken);
    for (const record of result.records) byName.set(record.name, record);
  }

  return {
    records: Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name)),
    broken,
  };
}