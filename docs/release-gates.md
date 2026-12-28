# Release gates and remaining work

## Included in the beta

- Creative Black × Rose responsive public website and learning workspace.
- Local accounts, password hashing, expiring session cookies and revocable personal tokens.
- SQLite learning sessions, conversations, self-reported attempts and analytics data.
- Configurable OpenAI-compatible provider, capped daily requests, guide/hint/direct solution policy.
- Backend-gated premium analytics with local operator entitlement command.
- Anonymous MCP server, original curated practice challenges and skills-only / remote packaging script.
- Free Chrome MV3, VS Code and opt-in local skill source.
- Local data export/delete and privacy/terms/support **beta draft** pages.

## Before any public deployment

- Verify real hostname, hosting account, storage persistence/backups/restore, HTTPS and reverse proxy configuration, provider and quotas. No deployment has been authorized or provisioned.
- Complete authentication security review, production email verification / recovery (not implemented), abuse protections, rate-limit design behind a trusted proxy, secret management, retention/deletion for backups, and accessibility/device review.
- Replace beta privacy, terms and support placeholders with accurate company identity, contact, data processing and hosting disclosures. No legal approval or regulatory compliance is claimed.
- Choose and approve analytics pricing, payment provider and recurring vs manual billing; implement authenticated checkout, signed/idempotent webhook verification, renewal/cancellation/refund states and entitlements. Keep plugins free. No payment integration is live.
- Install and test the extensions in actual Chrome and VS Code; don't publish until validated and publisher identities are available.
- Complete ChatGPT developer verification, public endpoint, domain challenge, live tool tests, review recording, submission and approval; see chatgpt-publication.md.
- For shared ChatGPT learning history, implement account OAuth with an established IdP, least-privilege scopes and consent. Anonymous public MCP stays intentionally stateless.
- Add real learning verification: original exercises, isolated sandboxed code evaluation, delayed unfamiliar transfer assessments and skill estimates. Do not call self-reported outcomes verified. No automatic code execution is enabled.
- Evaluate adaptive roadmaps and expand model providers only after the core learning loop works with learners. The current provider is configurable via the OpenAI-compatible protocol, not multi-provider routing/failover.

## Data and reasoning metrics

An independent self-reported solve is an outcome recorded before any mentor hints, guide or solution in that session. One successful outcome per session is counted. The rate divides independent solves by distinct attempted sessions; difficulty and external assistance are not verified. Recorded active minutes are an estimate based on short intervals between events in the same session, capped at two minutes per pair. Raw data export remains available even if premium analytics is not enabled. Do not optimize time spent instead of comprehension.
