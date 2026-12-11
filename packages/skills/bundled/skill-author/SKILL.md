---
name: skill-author
description: "Use when creating, scaffolding, or validating a new skill, or when an existing skill fails to load or trigger. Generates a correctly structured SKILL.md with valid frontmatter, enforces the name character rules that silently break skill loading, creates the references/scripts/assets tree, and validates before writing. Also used to repair a malformed skill or rewrite a description that never triggers."
metadata:
  version: 0.1.0
  tags:
    - meta
    - authoring
    - validation
---

# Skill Author

Produce skills that actually load and actually trigger. The failure modes are boring and specific: a control character in the name, a description that never states *when* to use it, or a folder missing its SKILL.md siblings.

## When this applies

- "Make a skill that does X"
- A skill is not appearing in the skill list.
- A skill exists but never triggers.
- Restructuring a dumped pile of instructions into a proper skill.

## Procedure

1. **Scaffold:**

   ```bash
   think skill new <name> --description "<when to use this>" --tags a,b
   ```

   This validates the name against the real character rules and writes a skeleton. If the name is invalid the command fails immediately — that is the point, a silent failure later is worse.

2. **Write the description for triggering, not for reading.** The description is the only text the model sees before deciding to open the skill. Front-load the situations:

   - Weak: "A skill about database migrations."
   - Strong: "Use when changing a database schema, writing or debugging a migration, or when a deploy fails on a migration step."

   Include the verbs a user would actually type.

3. **Keep the body procedural.** Steps that can be executed, not prose that can be admired. Number them. Put conditional detail behind a `references/` file so it only loads when needed.

4. **Validate:**

   ```bash
   think skill validate <name>
   ```

   Hard errors block installation. Warnings (short description, no "when" phrasing, `<`/`>` in text) are shown but do not block — they are predictions of the failure modes above.

5. **Install** with `think skill add <name>`, then confirm it appears with `think skill list`.

## Name rules

Names that fail to load, and therefore must be rejected at author time:

| Rejected | Why |
|---|---|
| control characters | runtime drops the skill |
| zero-width spaces | invisible, breaks matching |
| bidi control chars | breaks menu rendering |
| `<`, `>`, private-use glyphs | menu escapes or drops them |
| two consecutive spaces | runtime refuses |
| leading or trailing space | runtime refuses |
| uppercase, underscores, dots | must be lowercase alphanumeric with hyphens |

Valid: `find-skills`, `skill-author`, `esp-overlay-v2`.

## Structure

```
<name>/
├── SKILL.md            required
├── references/         loaded on demand, markdown only
├── scripts/            executable helpers the skill calls
└── assets/             templates, fixtures
```

Skills reference siblings by relative path. Always copy the whole directory — see `find-skills` step 3 for why.

## References

- `references/frontmatter.md` — every field, required vs optional, length limits.
- `references/trigger-writing.md` — how descriptions are matched, with examples.