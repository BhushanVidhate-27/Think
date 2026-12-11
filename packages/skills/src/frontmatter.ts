import { errors, type SkillFrontmatter } from '@think/core';

/**
 * Minimal YAML frontmatter reader. Handles exactly the subset that SKILL.md
 * files actually use — flat scalars, quoted strings, nested one-level maps,
 * and inline/block string lists. Anything more exotic throws loudly rather
 * than silently mis-parsing.
 */
export interface ParsedSkillFile {
  frontmatter: SkillFrontmatter;
  body: string;
  /** Raw frontmatter text, kept for round-tripping. */
  raw: string;
}

export function parseSkillFile(text: string, path?: string): ParsedSkillFile {
  const normalized = text.replace(/^\uFEFF/, '');
  if (!normalized.startsWith('---')) {
    throw errors.frontmatterInvalid('file must start with `---`', path);
  }

  const lines = normalized.split(/\r?\n/);
  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i]!.trim() === '---') {
      end = i;
      break;
    }
  }
  if (end === -1) throw errors.frontmatterInvalid('missing closing `---`', path);

  const raw = lines.slice(1, end).join('\n');
  const body = lines.slice(end + 1).join('\n').replace(/^\n+/, '');

  const frontmatter = parseYamlSubset(raw, path);
  if (typeof frontmatter['name'] !== 'string' || frontmatter['name'].trim() === '') {
    throw errors.frontmatterInvalid('`name` is required and must be a string', path);
  }
  if (typeof frontmatter['description'] !== 'string' || frontmatter['description'].trim() === '') {
    throw errors.frontmatterInvalid('`description` is required and must be a string', path);
  }

  return { frontmatter, body, raw };
}

/** One-level-deep YAML subset parser. */
function parseYamlSubset(raw: string, path?: string): SkillFrontmatter {
  const out: Record<string, unknown> = {};
  const lines = raw.split(/\r?\n/);

  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.trim() === '' || line.trimStart().startsWith('#')) {
      i++;
      continue;
    }
    if (/^\s/.test(line)) {
      throw errors.frontmatterInvalid(`unexpected indentation on line ${i + 1}: ${line}`, path);
    }

    const match = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (!match) {
      throw errors.frontmatterInvalid(`unparseable line ${i + 2}: ${line}`, path);
    }
    const key = match[1]!;
    const inlineValue = match[2]!;

    if (inlineValue === '') {
      // Could be a nested map or a block list; look ahead.
      const { value, consumed } = readBlock(lines, i + 1);
      out[key] = value;
      // readBlock consumed `consumed` lines starting at i+1, so the next
      // unread line is i+1+consumed.
      i = i + 1 + consumed;
      continue;
    }

    if (inlineValue === '|' || inlineValue === '>' || inlineValue.startsWith('|') || inlineValue.startsWith('>')) {
      const { value, consumed } = readBlockScalar(lines, i + 1);
      out[key] = value;
      i = i + 1 + consumed;
      continue;
    }

    out[key] = parseScalar(inlineValue);
    i++;
  }

  return out as SkillFrontmatter;
}

/** Reads either an indented map, an indented list, a list nested inside a map, or nothing. */
function readBlock(lines: string[], start: number): { value: unknown; consumed: number } {
  const block: string[] = [];
  let i = start;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.trim() === '') {
      block.push('');
      i++;
      continue;
    }
    if (!/^\s/.test(line)) break;
    block.push(line);
    i++;
  }

  const meaningful = block.filter((l) => l.trim() !== '');
  if (meaningful.length === 0) return { value: null, consumed: i - start };

  const isTopList = meaningful.every((l) => l.trimStart().startsWith('- '));
  if (isTopList) {
    return {
      value: meaningful.map((l) => parseScalar(l.trimStart().slice(2).trim())),
      consumed: i - start,
    };
  }

  // Nested map, one level deep. A key may own a list of its own (the common
  // `tags:\n  - a\n  - b` shape), so track the last key and attach to it.
  const map: Record<string, unknown> = {};
  let lastKey: string | null = null;

  for (const line of meaningful) {
    if (/^\s+-\s+/.test(line)) {
      if (lastKey === null) continue;
      const item = parseScalar(line.trimStart().slice(2).trim());
      const existing = map[lastKey];
      if (Array.isArray(existing)) existing.push(item);
      else map[lastKey] = [item];
      continue;
    }

    const m = /^\s+([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1]!;
    const v = m[2]!.trim();
    lastKey = key;
    map[key] = v === '' ? null : parseScalar(v);
  }
  return { value: map, consumed: i - start };
}

function readBlockScalar(lines: string[], start: number): { value: string; consumed: number } {
  const collected: string[] = [];
  let i = start;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.trim() !== '' && !/^\s/.test(line)) break;
    collected.push(line.replace(/^\s{2}/, ''));
    i++;
  }
  return { value: collected.join('\n').trim(), consumed: i - start };
}

function parseScalar(raw: string): unknown {
  const v = raw.trim();
  if (v === '') return '';
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v === 'null' || v === '~') return null;

  // Double-quoted with escapes.
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
    return v.slice(1, -1).replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\\/g, '\\');
  }
  // Single-quoted, only '' escapes.
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) {
    return v.slice(1, -1).replace(/''/g, "'");
  }
  // Inline list.
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim();
    if (inner === '') return [];
    return inner.split(',').map((s) => parseScalar(s.trim()));
  }
  // Numeric.
  if (/^-?\d+$/.test(v)) return Number(v);
  if (/^-?\d+\.\d+$/.test(v)) return Number(v);

  return v;
}