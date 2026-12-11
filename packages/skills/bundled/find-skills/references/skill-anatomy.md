# Skill Anatomy

A skill is a folder with a `SKILL.md`. Everything else is optional. The point is progressive disclosure: only the frontmatter `name` and `description` cost tokens at startup. The body loads when the skill is invoked.

## Minimum viable skill

```
my-skill/
└── SKILL.md
```

```markdown
---
name: my-skill
description: "Use when <concrete situation>. <What it produces.>"
---

# My Skill

1. First step.
2. Second step.
```

That is a complete, working skill. Nothing else is required.

## What separates a good one

**Description is the product.** It is the only text a model sees before deciding to open the skill. It must answer *when*, not *what*. Compare:

- `A skill for CSS.` — never triggers, no situation named.
- `Use when adjusting layout, spacing, typography, colour, or responsive behaviour in a stylesheet, or when a visual result does not match the intent.` — triggers on real requests.

**Body is procedural.** Numbered steps that can be executed. Prose that reads well but cannot be followed is decoration.

**Depth goes behind references.** Anything longer than a screen belongs in `references/` and is linked from the body. It loads only if the model opens it.

**Scripts are absolute.** Reference them as `<skill-dir>/scripts/thing` where `<skill-dir>` is the folder containing SKILL.md. Never assume the cwd.

## Layout

```
my-skill/
├── SKILL.md              required, frontmatter + body
├── references/           markdown, loaded on demand
│   ├── deep-dive.md
│   └── examples.md
├── scripts/              executables the body calls
│   └── run.sh
└── assets/               inputs: templates, fixtures, images
    └── template.md
```

## Anti-patterns

| Pattern | Why it fails |
|---|---|
| Everything in SKILL.md | every invocation pays for context it does not need |
| Vague description | skill never fires; user thinks it is broken |
| Duplicating the model's general knowledge | burns tokens to say nothing new |
| Assuming cwd | breaks the moment the skill runs from a subdirectory |
| Copying only SKILL.md on install | relative references break |
| Name with uppercase or dots | runtime refuses to load it |

## Testing a skill

1. `think skill validate <name>` — frontmatter and name rules.
2. `think skill add <name>` — installation.
3. Ask the model something the description should catch, in the words a real user would use. If it does not trigger, the description is wrong, not the model.
4. Ask something adjacent that it should *not* catch. If it fires there, the description is too broad.