# Local architecture

```mermaid
flowchart LR
  Files[SKILL.md directories] --> Skills[skills parser and index]
  Skills --> Registry[registry rebuild]
  Registry --> JSON[JSON files]
  Registry --> SQLite[Optional SQLite]
  Hosts[hosts adapters] --> Config[Editor configuration]
  Client[mcp client] --> Server[Trusted stdio or HTTP server]
  Core[core contracts] -.-> Skills
  Core -.-> Registry
  Core -.-> Hosts
  Core -.-> Client
```

A caller supplies roots to scanMany. The skills package validates manifests and returns records plus broken paths. rebuildRegistry reconciles by name and may delete missing entries. Use dryRun first and back up data before changing roots. Editor reconciliation is separate. Antigravity and Windsurf adapters are stubs.

## Local persistence

Run from the repository root after building. Copy .env.example to .env only for overrides. Node must load that file explicitly. This example uses fresh JSON storage in the default registry-data directory.

```sh
node --input-type=module <<'JS'
import { createStore } from './packages/registry/dist/index.js'
const store = await createStore({ kind: 'json', dataDir: 'registry-data' })
console.log(await store.listSkills())
JS
```

JSON uses skills.json and mcps.json. No migration service is needed. SQLite is experimental. In a disposable checkout, install better-sqlite3 for @think/registry with pnpm, review its native build requirements, create the database parent directory and select THINK_STORE=sqlite. Initialization creates skills and mcps tables if missing. There is no versioned migration or automatic JSON conversion. Back up and validate records separately before switching.

## Provider boundary

No AI API client is selected by these libraries. MCP connects tools and does not select a model. Legacy LM Studio, Ollama, Open WebUI and web URL variables had no consumers here. Draft PR #1 has separate model configuration. Review that branch's privacy and network behavior before using any provider.
