# THINK — Think beyond the answer.

A learning-first programming companion. It guides users through questions, reasoning and progressive hints, and gives direct answers on explicit request. The free local extensions and ChatGPT tools are intended to make learning accessible. The optional premium website analytics provide learning insights. Pricing and live billing are **not configured**.

## Start the working beta

Requires Node.js 22.13+ (tested with Node 24). The learning beta has no third-party runtime dependencies; the original TypeScript registry workspace remains separate.

```sh
cp .env.example .env
node --env-file-if-exists=.env apps/think-web/src/index.mjs
# open http://127.0.0.1:8787
```

To enable mentor responses, set `THINK_MODEL_BASE_URL` (an OpenAI-compatible base URL, e.g. `http://127.0.0.1:1234/v1` for LM Studio), `THINK_MODEL_ID` to a model you have already loaded or authorized, and optionally `THINK_MODEL_API_KEY`. The server makes no provider calls when no model is configured. Use local models to avoid API charges. The backend has persistent per-user/global daily request limits. No hosted service or paid plan is provisioned by this repository.

The website uses `data/think.sqlite` by default, separate from the JSON/SQLite developer-tool registry. Accounts, learning records and entitlements persist across restarts. The web app is a local beta, not an audited production auth or billing service.

## Free integrations

See [integration setup](docs/integrations.md). Chrome and VS Code can connect to the local server using a personal token created in the website account area. The optional local teaching skill uses the host model and never records telemetry. The free anonymous ChatGPT MCP endpoint is available at `POST /mcp`; it provides coaching plans, practice challenges and hints without retaining any learner history.

Build a skills-only plugin ZIP:

```sh
python3 scripts/package-chatgpt-plugin.py
```

For an MCP-connected package, see [ChatGPT publication](docs/chatgpt-publication.md). A real public HTTPS endpoint, verification and review are still required. Do not submit a placeholder domain or claim that account linking is already enabled.

## Analytics beta

Basic usage and self-reported solving counters are free. The detailed topic/week breakdown, independent outcome rate and estimated active time are premium. The backend enforces the entitlement.

For a **local test account only**, enable the premium entitlement after signing up:

```sh
node --env-file-if-exists=.env apps/think-web/src/entitlement.mjs YOUR_TEST_EMAIL on
```

Use `off` to revoke it. No customer is charged by this command. Live recurring billing, pricing, automated payment verification and entitlement reconciliation require a chosen billing provider and further integration. Independent outcomes are based on comparable user-recorded sessions and assistance observed within THINK; they cannot prove independent work outside the application.

## Checks

```sh
node --test apps/think-web/test/*.test.mjs apps/plugin/vscode/*.test.mjs apps/plugin/mentor-cli/*.test.mjs
python3 scripts/package-chatgpt-plugin.py --output /tmp/think-chatgpt.zip
```

For the original registry workspace, install via the project's pinned pnpm version, then run `pnpm build:packages`, `pnpm exec vitest run` and `pnpm typecheck`. The original registry dependencies must be downloaded; the above MVP tests do not require them.

## Boundaries

The MVP preserves the original host adapter, registry and MCP infrastructure. No automatic code execution, background monitoring, marketplace uploads, verified mastery scores, payment integration, or public deployment are implied. See [release gates](docs/release-gates.md).
