---
name: find-skills
description: "Use when the user asks what this agent can do, wants a capability it does not obviously have, or asks to find, search, discover, browse, or install a skill. Searches the local skill install and the think registry by description, ranks matches, and returns installable candidates with their exact SKILL.md path. Also handles 'is there a skill for X' and 'what skills do I have'."
metadata:
  version: 0.1.0
  tags:
    - discovery
    - registry
    - meta
---

# Find Skills

Locate skills by describing the need, not the name. The user says "I want to make an ESP overlay" — you find the skill that does that.

## When this applies

- "What skills do I have?" / "What can you do?"
- "Is there a skill for X?"
- "Find a skill that does X"
- A request that clearly needs domain instructions the current context lacks.

## Procedure

1. **Search locally first.** Run:

   ```bash
   think skill find "<query>" --json
   ```

   This scans `~/.claude/skills`, the bundled registry, and any registry entries, then returns ranked hits with scores and which field matched.

2. **Read the match, don't guess.** For the top 1–3 hits, read the `SKILL.md` frontmatter `description` in full. If the description does not actually cover the need, say so and keep looking — a wrong skill is worse than none.

3. **Install when the skill exists in the registry but not locally:**

   ```bash
   think skill add <name>
   ```

   This validates frontmatter and copies the whole folder (scripts, references) into the host skill dir. A bare SKILL.md would break any skill that references siblings.

4. **Report precisely.** Give the user the name, the one-line description, and the path. Do not summarise the skill body unless asked — that is what the body is for.

## If nothing matches

Say so plainly and offer `skill-author`:

> Nothing installed matches that. Want me to scaffold a new skill for it?

Do not invent a skill name that does not exist. Do not claim a skill covers something its description does not.

## Scoring notes

Results carry `matchedOn` (`name` / `description` / `tags` / `triggers`) and a numeric `score`. A name match outranks a description match by ~8x. If every hit shows only `description` matches with low scores, the registry genuinely lacks coverage — prefer scaffolding over forcing a poor fit.

## References

- `references/skill-anatomy.md` — what a well-formed skill contains, when you need to explain or judge quality.
- `references/registry-format.md` — registry entry schema, for adding entries by hand.