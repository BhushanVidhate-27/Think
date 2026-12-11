# Frontmatter Reference

Every field, what it does, whether you need it.

## Required

### `name`
- Type: string, lowercase `[a-z0-9]` with single hyphens.
- Max 64 characters.
- Must match the containing directory name where practical.
- Invalid characters that silently break loading: control chars, zero-width spaces, bidi overrides, `<`, `>`, private-use glyphs, consecutive spaces, leading/trailing space, slashes, uppercase, underscores, dots.

### `description`
- Type: string, quoted.
- Max 1024 characters, but the useful range is 80–300.
- This is the entire trigger surface. State *when* to use the skill and what it produces.
- Rendered escaped in some menus, so `<` and `>` read badly — use words.

## Optional

### `metadata`
Free-form map. Two keys are interpreted:

```yaml
metadata:
  version: 0.1.0      # surfaced in `think skill list`
  tags:               # weighted in search
    - discovery
    - meta
```

Anything else under `metadata` is preserved untouched and ignored by the indexer.

### `disable-model-invocation`
- Type: boolean.
- `true` means the model will not auto-trigger the skill; the user must invoke it explicitly (`/skill-name`).
- Use for destructive or deliberate-only skills.
- Default is `false` (model may trigger).

## Complete example

```yaml
---
name: find-skills
description: "Use when the user asks what this agent can do, wants a capability it does not obviously have, or asks to find, search, discover, browse, or install a skill. Searches the local skill install and the think registry by description, ranks matches, and returns installable candidates with their exact SKILL.md path."
metadata:
  version: 0.1.0
  tags:
    - discovery
    - registry
    - meta
---
```

## What the parser accepts

The bundled parser handles the YAML subset these files actually use:

- flat scalars, quoted or bare
- `true` / `false` / `null`
- integers and floats
- double-quoted strings with `\"`, `\n`, `\\` escapes
- single-quoted strings with `''` escape
- one-level nested maps
- block lists (`- item` lines)
- inline lists (`[a, b, c]`)
- block scalars (`|` and `>`)

Anything deeper — multi-level nesting, anchors, aliases, merge keys — throws rather than silently mis-parsing. If you genuinely need those, switch the parser to `yaml` and update this document.