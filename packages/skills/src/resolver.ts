import type { SkillManifest, SkillRecord } from '@think/core';

/**
 * Builds the "available skills" block injected into a system prompt.
 *
 * Progressive disclosure: only name + description goes in the prompt. The body
 * is loaded on demand when the model actually invokes the skill. This keeps a
 * 40-skill install at a few hundred tokens instead of tens of thousands.
 */
export interface ResolveOptions {
  /** Only include skills whose name appears here. */
  only?: string[];
  /** Exclude these names. */
  exclude?: string[];
  /** Hard cap on how many skills to advertise. */
  limit?: number;
  /** Include skills marked disable-model-invocation. Default false. */
  includeNonInvocable?: boolean;
}

export interface ResolvedPrompt {
  text: string;
  included: string[];
  excluded: string[];
  estimatedTokens: number;
}

const HEADER = [
  'The following skills are installed. Each entry is `name: description`.',
  'When a request matches a description, read that skill\'s SKILL.md before acting.',
  'Do not read skill bodies speculatively — they are large.',
  '',
].join('\n');

export function resolvePrompt(
  records: SkillRecord[],
  manifests: Map<string, SkillManifest>,
  opts: ResolveOptions = {},
): ResolvedPrompt {
  const { only, exclude = [], limit = 100, includeNonInvocable = false } = opts;

  const included: string[] = [];
  const excluded: string[] = [];
  const lines: string[] = [];

  const candidates = records
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const record of candidates) {
    if (only && !only.includes(record.name)) {
      excluded.push(record.name);
      continue;
    }
    if (exclude.includes(record.name)) {
      excluded.push(record.name);
      continue;
    }

    const manifest = manifests.get(record.name);
    if (!includeNonInvocable && manifest?.frontmatter['disable-model-invocation'] === true) {
      excluded.push(record.name);
      continue;
    }

    if (included.length >= limit) {
      excluded.push(record.name);
      continue;
    }

    included.push(record.name);
    lines.push(`- ${record.name}: ${squash(record.description)}`);
  }

  const text = included.length > 0 ? HEADER + lines.join('\n') : '';
  return {
    text,
    included,
    excluded,
    estimatedTokens: estimateTokens(text),
  };
}

/**
 * Read a single skill body on demand. This is the second half of progressive
 * disclosure — call it only after the model decides the skill applies.
 */
export function loadSkillBody(manifest: SkillManifest): string {
  return manifest.body;
}

/** Rough token estimate: ~4 chars per token for English prose. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function squash(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}