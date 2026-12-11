# Registry Format

`registry-data/` holds three JSON files. They are plain, diffable, and committed. The `Storage` interface abstracts them so a SQLite backend can be swapped in without touching business logic.

## `skills.json`

```json
{
  "schemaVersion": 1,
  "skills": [
    {
      "name": "find-skills",
      "description": "Use when the user asks what this agent can do...",
      "version": "0.1.0",
      "tags": ["discovery", "meta"],
      "triggers": ["find", "search", "discover", "capability"],
      "path": "/Users/you/.claude/skills/find-skills/SKILL.md",
      "installedIn": ["vscode", "codex"],
      "origin": "bundled",
      "addedAt": "2025-01-09T12:00:00.000Z",
      "updatedAt": "2025-01-09T12:00:00.000Z"
    }
  ]
}
```

| Field | Required | Notes |
|---|---|---|
| `name` | yes | matches frontmatter, unique key |
| `description` | yes | full description, ≤1024 chars |
| `version` | no | from `metadata.version` |
| `tags` | no | free-form labels, weighted in search |
| `triggers` | no | mined from description at index time |
| `path` | no | absolute, only set when installed locally |
| `installedIn` | no | host ids that have it |
| `origin` | yes | `bundled` \| `installed` \| `registry` |
| `addedAt` / `updatedAt` | yes | ISO 8601 |

## `mcps.json`

```json
{
  "schemaVersion": 1,
  "mcps": [
    {
      "name": "local-models",
      "description": "LM Studio and Ollama exposed as MCP tools.",
      "def": {
        "name": "local-models",
        "transport": {
          "type": "stdio",
          "command": "node",
          "args": ["/abs/path/servers/local-models/dist/index.js"]
        }
      },
      "tags": ["models", "local", "inference"],
      "addedAt": "2025-01-09T12:00:00.000Z",
      "updatedAt": "2025-01-09T12:00:00.000Z"
    }
  ]
}
```

The `def` block is canonical. `think sync` materialises it into each host's native format — VS Code JSON, OpenCode JSONC, Codex TOML.

## `index.json`

Generated, never hand-edited. A precomputed snapshot so the web app can serve search without running the indexer.

```json
{
  "schemaVersion": 1,
  "generatedAt": "2025-01-09T12:00:00.000Z",
  "skills": [{ "name": "...", "description": "...", "triggers": ["..."], "scoreHint": 0 }],
  "mcps": [{ "name": "...", "description": "...", "tags": ["..."] }]
}
```

Rebuild with `think registry rebuild`.

## Concurrency

Files are written atomically: write to `<file>.tmp`, `fsync`, `rename`. Two concurrent `think` invocations will not produce a torn file. There is no locking between processes — last writer wins on the whole file, which is acceptable at this scale and documented here so nobody assumes otherwise.