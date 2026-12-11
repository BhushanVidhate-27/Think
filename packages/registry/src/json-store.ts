import { join } from 'node:path';
import type { McpRecord, SkillHit, SkillRecord, Storage } from '@think/core';
import { SkillSearchIndex } from '@think/skills';
import { readJsonOr, writeJsonAtomic, type SkillsFile, type McpsFile } from './fs.js';

/**
 * JSON-file storage. Default backend. Each collection is one file; writes are
 * atomic. Reads go through an in-memory cache that is invalidated on write so
 * repeated `think skill find` calls in one process stay cheap.
 */
export class JsonStore implements Storage {
  readonly kind = 'json' as const;

  private skillsCache: SkillRecord[] | null = null;
  private mcpsCache: McpRecord[] | null = null;

  private readonly skillsPath: string;
  private readonly mcpsPath: string;

  constructor(private readonly dataDir: string) {
    this.skillsPath = join(dataDir, 'skills.json');
    this.mcpsPath = join(dataDir, 'mcps.json');
  }

  async init(): Promise<void> {
    // Files are created lazily on first write.
  }

  async listSkills(): Promise<SkillRecord[]> {
    if (this.skillsCache) return this.skillsCache;
    const file = await readJsonOr<SkillsFile>(this.skillsPath, {
      schemaVersion: 1,
      skills: [],
    });
    this.skillsCache = (file.skills as SkillRecord[]) ?? [];
    return this.skillsCache;
  }

  async getSkill(name: string): Promise<SkillRecord | null> {
    const all = await this.listSkills();
    return all.find((s) => s.name === name) ?? null;
  }

  async putSkill(record: SkillRecord): Promise<void> {
    const all = await this.listSkills();
    const now = new Date().toISOString();
    const next = all.slice();
    const idx = next.findIndex((s) => s.name === record.name);

    if (idx >= 0) {
      next[idx] = { ...record, addedAt: next[idx]!.addedAt, updatedAt: now };
    } else {
      next.push({ ...record, addedAt: record.addedAt || now, updatedAt: now });
    }

    next.sort((a, b) => a.name.localeCompare(b.name));
    await writeJsonAtomic(this.skillsPath, { schemaVersion: 1, skills: next } satisfies SkillsFile);
    this.skillsCache = next;
  }

  async deleteSkill(name: string): Promise<boolean> {
    const all = await this.listSkills();
    const next = all.filter((s) => s.name !== name);
    if (next.length === all.length) return false;
    await writeJsonAtomic(this.skillsPath, { schemaVersion: 1, skills: next } satisfies SkillsFile);
    this.skillsCache = next;
    return true;
  }

  async searchSkills(query: string, limit = 10): Promise<SkillHit[]> {
    const all = await this.listSkills();
    if (all.length === 0) return [];
    return new SkillSearchIndex(all).search(query, limit);
  }

  async listMcps(): Promise<McpRecord[]> {
    if (this.mcpsCache) return this.mcpsCache;
    const file = await readJsonOr<McpsFile>(this.mcpsPath, { schemaVersion: 1, mcps: [] });
    this.mcpsCache = (file.mcps as McpRecord[]) ?? [];
    return this.mcpsCache;
  }

  async getMcp(name: string): Promise<McpRecord | null> {
    const all = await this.listMcps();
    return all.find((m) => m.name === name) ?? null;
  }

  async putMcp(record: McpRecord): Promise<void> {
    const all = await this.listMcps();
    const now = new Date().toISOString();
    const next = all.slice();
    const idx = next.findIndex((m) => m.name === record.name);

    if (idx >= 0) {
      next[idx] = { ...record, addedAt: next[idx]!.addedAt, updatedAt: now };
    } else {
      next.push({ ...record, addedAt: record.addedAt || now, updatedAt: now });
    }

    next.sort((a, b) => a.name.localeCompare(b.name));
    await writeJsonAtomic(this.mcpsPath, { schemaVersion: 1, mcps: next } satisfies McpsFile);
    this.mcpsCache = next;
  }

  async deleteMcp(name: string): Promise<boolean> {
    const all = await this.listMcps();
    const next = all.filter((m) => m.name !== name);
    if (next.length === all.length) return false;
    await writeJsonAtomic(this.mcpsPath, { schemaVersion: 1, mcps: next } satisfies McpsFile);
    this.mcpsCache = next;
    return true;
  }

  async close(): Promise<void> {
    this.skillsCache = null;
    this.mcpsCache = null;
  }
}