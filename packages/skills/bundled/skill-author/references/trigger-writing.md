# Writing Descriptions That Trigger

The description is not documentation. It is a classifier feature. The model reads every installed skill's description and decides whether to open any of them. A description that reads well but names no situation will never fire.

## The test

Ask the question a user would type. If the description would not answer "should I open this?", it is wrong.

| User says | Description | Fires? |
|---|---|---|
| "make the layout tighter" | `A skill about CSS.` | no — no situation named |
| "make the layout tighter" | `Use when adjusting layout, spacing, or typography in a stylesheet.` | yes |
| "my tests are slow" | `Use when tests take too long, when CI is slow, or when a test suite needs profiling.` | yes |
| "my tests are slow" | `Testing utilities and helpers.` | no |

## Shape

```
Use when <situation>. <What it does.> <What it produces.>
```

Front-load the situations. Users do not read descriptions; they type verbs.

- Weak: `Generates database migrations.`
- Strong: `Use when changing a schema, writing a migration, or when a deploy fails at a migration step. Emits a versioned migration file and the down script.`

## Include the verbs

Users type what they want to do. Include the ones that map to this skill:

> find, search, discover, browse, locate, list, install

## Include the negatives

If the skill is easily confused with another, say what it is *not*:

> Not for backend-only or non-UI tasks.

This is the single highest-value line for reducing false triggers.

## Length

80–300 characters is the sweet spot. Under 60 and you have not named a situation. Over 400 and the signal is diluted — the model reads the first clause hardest.

## Common failure modes

| Symptom | Cause | Fix |
|---|---|---|
| Never triggers | description describes the skill, not the request | rewrite around situations |
| Triggers on everything | description is generic ("helps with code") | add negatives and concrete domains |
| Triggers but does the wrong thing | description promises more than the body delivers | narrow the description to the body's actual scope |
| Inconsistent triggering | description covers two unrelated jobs | split into two skills |

## Verifying

1. Write three phrasings of a real request this skill should catch. Trigger-test all three.
2. Write two phrasings of an adjacent request it should *not* catch. Verify silence.
3. If step 2 fires, add a negative clause rather than shortening the positive one.