import type { SkillRecord, McpRecord } from './skill.js';

/** A search hit with its score, so callers can set their own threshold. */
export interface SkillHit {
  record: SkillRecord;
  score: number;
  /** Which fields matched, for explainability in `find-skills`. */
  matchedOn: Array<'name' | 'description' | 'tags' | 'triggers'>;
}

/**
 * Storage contract. Two implementations exist: JsonStore (default) and
 * SqliteStore (gated behind THINK_STORE=sqlite). Business logic only ever
 * sees this interface, so swapping backends is a config change.
 */
export interface Storage {
  readonly kind: 'json' | 'sqlite';

  init(): Promise<void>;

  // Skills
  listSkills(): Promise<SkillRecord[]>;
  getSkill(name: string): Promise<SkillRecord | null>;
  putSkill(record: SkillRecord): Promise<void>;
  deleteSkill(name: string): Promise<boolean>;
  searchSkills(query: string, limit?: number): Promise<SkillHit[]>;

  // MCP servers
  listMcps(): Promise<McpRecord[]>;
  getMcp(name: string): Promise<McpRecord | null>;
  putMcp(record: McpRecord): Promise<void>;
  deleteMcp(name: string): Promise<boolean>;

  close(): Promise<void>;
}