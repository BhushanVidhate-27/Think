import { describe, it, expect } from 'vitest';
import { parseSkillFile } from '../src/frontmatter.js';
import { validateSkillName, validateFrontmatter, extractTriggers } from '../src/validator.js';
import { SkillSearchIndex } from '../src/search.js';
import type { SkillRecord } from '@think/core';

const SAMPLE = `---
name: find-skills
description: "Use when the user asks what this agent can do, or asks to find, search or discover a skill. Searches the local install and the registry."
metadata:
  version: 0.1.0
  tags:
    - discovery
    - meta
---

# Find Skills

Body text here.
`;

describe('parseSkillFile', () => {
  it('parses frontmatter and body', () => {
    const parsed = parseSkillFile(SAMPLE);
    expect(parsed.frontmatter.name).toBe('find-skills');
    expect(parsed.frontmatter.description).toContain('Use when the user asks');
    expect(parsed.frontmatter.metadata?.version).toBe('0.1.0');
    expect(parsed.frontmatter.metadata?.tags).toEqual(['discovery', 'meta']);
    expect(parsed.body.startsWith('# Find Skills')).toBe(true);
  });

  it('unquotes double-quoted scalars with escapes', () => {
    const text = `---\nname: x\ndescription: "has \\"quotes\\" and a newline\\nhere"\n---\nbody`;
    const parsed = parseSkillFile(text);
    expect(parsed.frontmatter.description).toContain('"quotes"');
    expect(parsed.frontmatter.description).toContain('\n');
  });

  it('handles single-quoted strings', () => {
    const text = `---\nname: x\ndescription: 'it''s fine'\n---\n`;
    expect(parseSkillFile(text).frontmatter.description).toBe("it's fine");
  });

  it('parses booleans and inline lists', () => {
    const text = `---\nname: x\ndescription: y\ndisable-model-invocation: true\nmetadata:\n  tags: [a, b, c]\n---\n`;
    const parsed = parseSkillFile(text);
    expect(parsed.frontmatter['disable-model-invocation']).toBe(true);
    expect(parsed.frontmatter.metadata?.tags).toEqual(['a', 'b', 'c']);
  });

  it('rejects a file without frontmatter', () => {
    expect(() => parseSkillFile('# no frontmatter')).toThrow(/must start with/);
  });

  it('rejects an unclosed frontmatter block', () => {
    expect(() => parseSkillFile('---\nname: x\ndescription: y\n')).toThrow(/missing closing/);
  });

  it('rejects a missing name', () => {
    expect(() => parseSkillFile('---\ndescription: y\n---\n')).toThrow(/`name` is required/);
  });

  it('rejects a missing description', () => {
    expect(() => parseSkillFile('---\nname: x\n---\n')).toThrow(/`description` is required/);
  });
});
describe('validateSkillName', () => {
  it('accepts valid names', () => {
    for (const name of ['find-skills', 'skill-author', 'esp-overlay-v2', 'a1']) {
      expect(() => validateSkillName(name)).not.toThrow();
    }
  });

  it('rejects names that break loading', () => {
    const bad: Array<[string, RegExp]> = [
      ['FindSkills', /lowercase/],
      ['find_skills', /lowercase/],
      ['find.skills', /lowercase/],
      ['find skills', /whitespace/],
      ['find  skills', /consecutive spaces/],
      [' find', /leading or trailing/],
      ['find\u200Bskills', /zero-width/],
      ['fin<d', /`<`, `>`/],
      ['', /empty/],
      ['a'.repeat(65), /exceeds/],
    ];
    for (const [name, pattern] of bad) {
      expect(() => validateSkillName(name)).toThrow(pattern);
    }
  });
});

describe('validateFrontmatter', () => {
  it('flags a short description', () => {
    const result = validateFrontmatter({ name: 'x', description: 'short' });
    expect(result.ok).toBe(true);
    expect(result.warnings.join(' ')).toMatch(/short/);
  });

  it('flags a missing when-phrasing', () => {
    const result = validateFrontmatter({ name: 'x', description: 'x'.repeat(80) });
    expect(result.warnings.join(' ')).toMatch(/when/i);
  });

  it('rejects an over-long description', () => {
    const result = validateFrontmatter({ name: 'x', description: 'a'.repeat(1100) });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/max is 1024/);
  });

  it('rejects a non-boolean disable-model-invocation', () => {
    const result = validateFrontmatter({
      name: 'x',
      description: 'Use when testing things that are long enough to pass.',
      'disable-model-invocation': 'yes' as unknown as boolean,
    });
    expect(result.ok).toBe(false);
  });
});

describe('extractTriggers', () => {
  it('mines single words and bigrams, skipping stopwords', () => {
    const triggers = extractTriggers(
      'Use when adjusting layout, spacing, or typography in a stylesheet.',
    );
    expect(triggers).toContain('layout');
    expect(triggers).toContain('spacing');
    expect(triggers).toContain('typography');
    expect(triggers).toContain('stylesheet');
    expect(triggers).not.toContain('when');
    expect(triggers).not.toContain('the');
  });
});
function rec(partial: Partial<SkillRecord> & { name: string }): SkillRecord {
  return {
    description: '',
    tags: [],
    triggers: [],
    origin: 'installed',
    addedAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    ...partial,
  };
}

describe('SkillSearchIndex', () => {
  const records: SkillRecord[] = [
    rec({
      name: 'find-skills',
      description: 'Use when the user asks what this agent can do or wants to find a skill.',
      triggers: ['find', 'search', 'discover', 'skills'],
      tags: ['discovery'],
    }),
    rec({
      name: 'skill-author',
      description: 'Use when creating or validating a new skill.',
      triggers: ['create', 'validate', 'author'],
      tags: ['authoring'],
    }),
    rec({
      name: 'esp-overlay',
      description: 'Use when building an ESP overlay or game overlay renderer.',
      triggers: ['overlay', 'esp', 'renderer', 'game'],
      tags: ['game'],
    }),
  ];

  const index = new SkillSearchIndex(records);

  it('ranks a name match first', () => {
    const hits = index.search('skill-author');
    expect(hits[0]?.record.name).toBe('skill-author');
    expect(hits[0]?.matchedOn).toContain('name');
  });

  it('finds by description words', () => {
    const hits = index.search('overlay renderer');
    expect(hits[0]?.record.name).toBe('esp-overlay');
  });

  it('finds by tag', () => {
    const hits = index.search('discovery');
    expect(hits[0]?.record.name).toBe('find-skills');
  });

  it('survives a typo via fuzzy expansion', () => {
    const hits = index.search('skils');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.map((h) => h.record.name)).toContain('find-skills');
  });

  it('returns nothing for an unrelated query', () => {
    expect(index.search('kubernetes helm chart')).toEqual([]);
  });

  it('respects the limit', () => {
    expect(index.search('skill', 1).length).toBe(1);
  });

  it('returns empty for an empty query', () => {
    expect(index.search('   ')).toEqual([]);
  });
});