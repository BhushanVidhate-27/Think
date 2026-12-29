import type { SkillHit, SkillRecord } from '@think/core';

/**
 * BM25 over the four searchable fields, plus a fuzzy fallback for typos.
 * Field weights matter more than the model: a name match should always beat
 * an incidental word in a long description.
 */
const FIELD_WEIGHTS = {
  name: 8,
  tags: 4,
  triggers: 3,
  description: 1,
} as const;

const K1 = 1.5;
const B = 0.75;

interface Doc {
  record: SkillRecord;
  fields: {
    name: string[];
    description: string[];
    tags: string[];
    triggers: string[];
  };
  length: number;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 1);
}

function buildDoc(record: SkillRecord): Doc {
  const fields = {
    name: tokenize(record.name.replace(/-/g, ' ')),
    description: tokenize(record.description),
    tags: record.tags.flatMap(tokenize),
    triggers: record.triggers.flatMap(tokenize),
  };
  const length =
    fields.name.length +
    fields.description.length +
    fields.tags.length +
    fields.triggers.length;
  return { record, fields, length };
}

/** Damerau-lite distance: enough to catch transpositions and one edit. */
function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;

  const prev = Array.from<number>({ length: b.length + 1 });
  const curr = Array.from<number>({ length: b.length + 1 });
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j]!;
  }
  return prev[b.length]!;
}

function fuzzyMatches(term: string, vocab: Set<string>): string[] {
  if (term.length < 4) return [];
  const out: string[] = [];
  for (const candidate of vocab) {
    if (Math.abs(candidate.length - term.length) > 2) continue;
    if (editDistance(term, candidate) <= 1) out.push(candidate);
  }
  return out;
}

export class SkillSearchIndex {
  private docs: Doc[] = [];
  private df = new Map<string, number>();
  private avgLength = 0;
  private vocabulary = new Set<string>();

  constructor(records: SkillRecord[] = []) {
    this.rebuild(records);
  }

  rebuild(records: SkillRecord[]): void {
    this.docs = records.map(buildDoc);
    this.df.clear();
    this.vocabulary.clear();

    let total = 0;
    for (const doc of this.docs) {
      total += doc.length;
      const terms = new Set<string>([
        ...doc.fields.name,
        ...doc.fields.description,
        ...doc.fields.tags,
        ...doc.fields.triggers,
      ]);
      for (const term of terms) {
        this.df.set(term, (this.df.get(term) ?? 0) + 1);
        this.vocabulary.add(term);
      }
    }
    this.avgLength = this.docs.length > 0 ? total / this.docs.length : 0;
  }

  get size(): number {
    return this.docs.length;
  }

  search(query: string, limit = 10): SkillHit[] {
    const terms = tokenize(query);
    if (terms.length === 0) return [];

    // Expand with fuzzy neighbours so "skils" still finds "skills".
    const expanded = new Set<string>(terms);
    for (const term of terms) {
      for (const near of fuzzyMatches(term, this.vocabulary)) expanded.add(near);
    }

    const hits: SkillHit[] = [];

    for (const doc of this.docs) {
      let score = 0;
      const matchedOn = new Set<SkillHit['matchedOn'][number]>();

      for (const term of expanded) {
        const idf = this.idf(term);
        if (idf === 0) continue;

        for (const field of ['name', 'description', 'tags', 'triggers'] as const) {
          const tf = countOccurrences(doc.fields[field], term);
          if (tf === 0) continue;
          matchedOn.add(field);

          const weight = FIELD_WEIGHTS[field];
          const norm = 1 - B + B * (doc.length / (this.avgLength || 1));
          score += weight * idf * ((tf * (K1 + 1)) / (tf + K1 * norm));
        }
      }

      // Partial-name bonus: substring of the name is a strong signal.
      const q = query.toLowerCase().trim();
      if (q.length >= 2 && doc.record.name.includes(q.replace(/\s+/g, '-'))) {
        score += 12;
        matchedOn.add('name');
      }

      if (score > 0) {
        hits.push({
          record: doc.record,
          score: Math.round(score * 1000) / 1000,
          matchedOn: Array.from(matchedOn),
        });
      }
    }

    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, limit);
  }

  private idf(term: string): number {
    const n = this.docs.length;
    const df = this.df.get(term) ?? 0;
    if (df === 0) return 0;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  }
}

function countOccurrences(haystack: string[], needle: string): number {
  let n = 0;
  for (const token of haystack) if (token === needle) n++;
  return n;
}

/** Convenience wrapper for one-shot searches. */
export function searchSkills(records: SkillRecord[], query: string, limit = 10): SkillHit[] {
  return new SkillSearchIndex(records).search(query, limit);
}