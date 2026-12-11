export { createStore, JsonStore, SqliteStore, readJsonOr, writeJsonAtomic, type StoreConfig } from './store.js';

import { join } from 'node:path';
import type { Storage, SkillRecord } from '@think/core';
import { scanMany, scanSkillDir, toRecord } from '@think/skills';

export interface RebuildOptions {
  dataDir: string;
  /** Local skill roots to scan, in priority order. */
  roots: Array<{ path: string; origin: 'bundled' | 'installed' | 'registry' }>;
  dryRun?: boolean;
}

export interface RebuildReport {
  scanned: number;
  written: number;
  broken: Array<{ path: string; error: string }>;
  skills: string[];
}

/**
 * Rescan skill roots and reconcile the registry. Additive by design: skills
 * present on disk but missing from the registry are added; registry entries
 * whose path no longer exists are removed. Hand-added registry entries with no
 * path are left alone.
 */
export async function rebuildRegistry(store: Storage, opts: RebuildOptions): Promise<RebuildReport> {
  const { records, broken } = await scanMany(opts.roots);
  const existing = await store.listSkills();
  const existingByName = new Map(existing.map((s) => [s.name, s]));

  const report: RebuildReport = { scanned: records.length, written: 0, broken, skills: [] };

  for (const record of records) {
    const prior = existingByName.get(record.name);
    const merged: SkillRecord = prior
      ? { ...record, addedAt: prior.addedAt, installedIn: prior.installedIn }
      : record;

    report.skills.push(record.name);
    if (!opts.dryRun) {
      await store.putSkill(merged);
      report.written++;
    }
  }

  for (const prior of existing) {
    if (!prior.path) continue;
    if (records.some((r) => r.name === prior.name)) continue;
    if (opts.dryRun) continue;
    await store.deleteSkill(prior.name);
  }

  return report;
}

/** Load every installed skill into memory, keyed by name. */
export async function loadManifests(root: string) {
  const { records } = await scanSkillDir(root, 'installed');
  return new Map(records.map((r) => [r.name, r]));
}

export { toRecord };

/** Default skill roots for this machine. */
export function defaultRoots(installRoot: string, bundledRoot: string) {
  return [
    { path: bundledRoot, origin: 'bundled' as const },
    { path: installRoot, origin: 'installed' as const },
  ];
}

export { join };