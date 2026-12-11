/**
 * SKILL.md frontmatter. Mirrors what the installed skills on this machine
 * actually use — nothing speculative.
 */
export interface SkillFrontmatter {
  /** Required. Must be a valid skill name (see validator rules). */
  name: string;
  /** Required. Drives triggering; this is the whole search surface. */
  description: string;
  /** Optional. Set to true for skills only invokable by explicit command. */
  'disable-model-invocation'?: boolean;
  /** Optional free-form metadata block. */
  metadata?: {
    version?: string;
    tags?: string[];
    [key: string]: unknown;
  };
  /** Any other frontmatter keys, preserved verbatim. */
  [key: string]: unknown;
}

/** A parsed skill on disk. */
export interface SkillManifest {
  frontmatter: SkillFrontmatter;
  /** Markdown body after the closing `---`. */
  body: string;
  /** Absolute path to the SKILL.md file. */
  path: string;
  /** Absolute path to the skill directory. */
  dir: string;
  /** Where we found it. */
  origin: 'bundled' | 'installed' | 'registry';
}

/** Compact record used for search/index/registry storage. */
export interface SkillRecord {
  name: string;
  description: string;
  version?: string;
  tags: string[];
  /** Heuristic trigger phrases mined from the description. */
  triggers: string[];
  /** Where the skill body lives, if installed locally. */
  path?: string;
  /** Which host dir it is installed into, if any. */
  installedIn?: string[];
  origin: SkillManifest['origin'];
  /** Registration timestamp (ISO). */
  addedAt: string;
  /** Last time any byte of the skill changed (ISO). */
  updatedAt: string;
}

/** Registry entries for MCP servers. */
export interface McpRecord {
  name: string;
  description: string;
  /** Canonical definition we can materialize into any host. */
  def: McpServerDef;
  tags: string[];
  addedAt: string;
  updatedAt: string;
}

export type { McpServerDef } from './host.js';
import type { McpServerDef } from './host.js';