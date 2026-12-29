import { errors, type SkillFrontmatter } from '@think/core';

/**
 * Skill name rules, taken from what the runtime actually accepts. A name with
 * any of these characters silently fails to load, so we reject at creation
 * time rather than letting it disappear from the menu later.
 */
const FORBIDDEN_NAME_PATTERNS: Array<{ test: (s: string) => boolean; reason: string }> = [
  // oxlint-disable-next-line no-control-regex -- reject control characters in skill names
  { test: (s) => /[\u0000-\u001F\u007F]/.test(s), reason: 'contains a control character' },
  { test: (s) => /[\u200B-\u200D\uFEFF]/.test(s), reason: 'contains a zero-width character' },
  {
    test: (s) => /[\u202A-\u202E\u2066-\u2069]/.test(s),
    reason: 'contains a bidirectional control character',
  },
  { test: (s) => /[<>\uE000-\uF8FF]/.test(s), reason: 'contains `<`, `>`, or a private-use glyph' },
  { test: (s) => /\s{2,}/.test(s), reason: 'contains consecutive spaces' },
  { test: (s) => /^\s|\s$/.test(s), reason: 'has leading or trailing whitespace' },
  { test: (s) => /[\s/\\]/.test(s), reason: 'contains whitespace or a path separator' },
];

export const MAX_NAME_LENGTH = 64;
export const MAX_DESCRIPTION_LENGTH = 1024;

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

/** Validates the `name` field. Throws on the first hard failure. */
export function validateSkillName(name: string): void {
  if (typeof name !== 'string' || name.trim() === '') {
    throw errors.skillNameInvalid(String(name), 'name is empty');
  }
  if (name.length > MAX_NAME_LENGTH) {
    throw errors.skillNameInvalid(name, `exceeds ${MAX_NAME_LENGTH} characters`);
  }
  for (const rule of FORBIDDEN_NAME_PATTERNS) {
    if (rule.test(name)) throw errors.skillNameInvalid(name, rule.reason);
  }
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) {
    throw errors.skillNameInvalid(
      name,
      'must be lowercase alphanumeric with single hyphens, e.g. find-skills',
    );
  }
}

/** Non-throwing validation used by `skill-author` and the web form. */
export function validateFrontmatter(fm: SkillFrontmatter): ValidationResult {
  const errs: string[] = [];
  const warnings: string[] = [];

  try {
    validateSkillName(fm.name);
  } catch (e) {
    errs.push((e as Error).message);
  }

  if (typeof fm.description !== 'string' || fm.description.trim() === '') {
    errs.push('`description` is required.');
  } else {
    if (fm.description.length > MAX_DESCRIPTION_LENGTH) {
      errs.push(
        `\`description\` is ${fm.description.length} chars, max is ${MAX_DESCRIPTION_LENGTH}.`,
      );
    }
    if (fm.description.length < 60) {
      warnings.push(
        '`description` is short. It is the only thing the model sees before triggering, so front-load the situations where this skill applies.',
      );
    }
    if (!/\buse when\b|\bwhen\b|\bfor\b/i.test(fm.description)) {
      warnings.push(
        '`description` does not describe *when* to use the skill. Trigger phrases help matching.',
      );
    }
    if (/[<>]/.test(fm.description)) {
      warnings.push(
        '`description` contains `<` or `>`, which render escaped in some menus. Prefer plain words.',
      );
    }
  }

  if (fm.metadata !== undefined && (typeof fm.metadata !== 'object' || fm.metadata === null)) {
    errs.push('`metadata` must be a map.');
  }
  if (
    fm['disable-model-invocation'] !== undefined &&
    typeof fm['disable-model-invocation'] !== 'boolean'
  ) {
    errs.push('`disable-model-invocation` must be true or false.');
  }

  return { ok: errs.length === 0, errors: errs, warnings };
}

/**
 * Pull likely trigger phrases out of the description. Cheap heuristic: split
 * on separators, drop stopwords, keep 1-3 word chunks that look like nouns.
 */
const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'when', 'for', 'to', 'of', 'in', 'on',
  'with', 'by', 'from', 'as', 'is', 'are', 'be', 'been', 'this', 'that', 'these', 'those',
  'it', 'its', 'any', 'all', 'use', 'used', 'using', 'also', 'not', 'no', 'yes', 'do', 'does',
  'can', 'will', 'should', 'would', 'you', 'your', 'we', 'our', 'they', 'their', 'he', 'she',
  'skill', 'skills', 'task', 'tasks', 'work', 'works', 'want', 'wants', 'need', 'needs',
]);

export function extractTriggers(description: string, limit = 12): string[] {
  const words = description
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const out: string[] = [];

  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    if (w.length < 3 || STOPWORDS.has(w)) continue;
    if (seen.has(w)) continue;
    seen.add(w);
    out.push(w);
    if (out.length >= limit) break;
  }

  // Bigrams from adjacent non-stopword pairs catch things like "esp overlay".
  for (let i = 0; i < words.length - 1; i++) {
    const a = words[i]!;
    const b = words[i + 1]!;
    if (STOPWORDS.has(a) || STOPWORDS.has(b)) continue;
    if (a.length < 3 || b.length < 3) continue;
    const bigram = `${a}-${b}`;
    if (seen.has(bigram)) continue;
    seen.add(bigram);
    out.push(bigram);
    if (out.length >= limit * 2) break;
  }

  return out;
}