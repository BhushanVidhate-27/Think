import { writeFile, rename, readFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { REGISTRY_SCHEMA_VERSION } from '@think/core';

/**
 * Atomic write: temp file, then rename. A crash mid-write leaves the old file
 * intact rather than a truncated one. Two concurrent writers race on the whole
 * file (last wins) — documented, acceptable at this scale.
 */
export async function writeJsonAtomic(path: string, data: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  await rename(tmp, path);
}

export async function readJsonOr<T>(path: string, fallback: T): Promise<T> {
  try {
    const raw = await readFile(path, 'utf8');
    if (raw.trim() === '') return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return fallback;
    throw err;
  }
}

export interface SkillsFile {
  schemaVersion: number;
  skills: unknown[];
}

export interface McpsFile {
  schemaVersion: number;
  mcps: unknown[];
}

export function emptySkillsFile(): SkillsFile {
  return { schemaVersion: REGISTRY_SCHEMA_VERSION, skills: [] };
}

export function emptyMcpsFile(): McpsFile {
  return { schemaVersion: REGISTRY_SCHEMA_VERSION, mcps: [] };
}