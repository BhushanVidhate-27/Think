# THINK

THINK aims to help programmers reason through a problem before asking AI for a solution. The first building block is a local library of teaching skills that developer tools can discover and reuse.

**Current scope** — This branch contains TypeScript libraries. [Draft PR #1](https://github.com/BhushanVidhate-27/Think/pull/1) explores a web mentor, plugins and learning analytics. There is no standalone web app or CLI here. The root doctor and web scripts target absent workspaces.

## Try it locally

Use Node.js 24 and pnpm 10.34.6. From a fresh checkout of this branch, run the following in a POSIX shell. No account, API key or database server is required.

```sh
npm install --global pnpm@10.34.6
pnpm install --frozen-lockfile
pnpm build:packages
pnpm test
pnpm typecheck
node --input-type=module <<'JS'
import { scanSkillDir } from './packages/skills/dist/index.js'
const { records, broken } = await scanSkillDir('packages/skills/bundled', 'bundled')
console.log(records.map(skill => skill.name))
if (broken.length || !records.length) process.exitCode = 1
JS
```

Expect `find-skills` and `skill-author`. Inspect their SKILL.md files in packages/skills/bundled to see how a description and instructions become a searchable record.

## How the pieces fit

- **core** defines contracts for skills, hosts and storage.
- **skills** parses, validates, searches and installs skill directories.
- **registry** persists records locally. JSON is the default. SQLite requires a separate driver.
- **hosts** handles editor and agent configuration, including VS Code, Cursor, Codex and OpenCode.
- **mcp** provides Model Context Protocol client and server primitives.

Configuration comes from the process environment. See [.env.example](.env.example). No AI provider is wired into these packages. Only launch trusted MCP commands because they inherit the parent environment.

## Release status

Pre-release. Apache 2.0 is proposed pending owner approval and rights review. This proposal grants no license. Please keep credentials and real learner data out of issues and contributions.

## Project guides

[Architecture and storage](docs/ARCHITECTURE.md) · [First contribution](docs/FIRST_CONTRIBUTION.md) · [Contribution workflow](CONTRIBUTING.md) · [Support](SUPPORT.md) · [Security](SECURITY.md) · [Roadmap](ROADMAP.md) · [Release checklist](OPEN_SOURCE_READINESS.md) · [Proposed terms](docs/LICENSING.md)
