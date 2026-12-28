# ChatGPT plugin publication preparation

The public plugin has a deliberately narrow free, anonymous learning scope. It uses ChatGPT's model, not THINK's external model API, and makes no account claims. It uses the Agent Plugins package shape and a stateless Streamable HTTP MCP server. The website and local extensions use separate account authentication.

## Local test

Start the Node server as shown in the README. Test the transport:

```sh
curl -i http://127.0.0.1:8787/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"think-test","version":"0.1"}}}'
curl http://127.0.0.1:8787/mcp -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'
```

The Node test suite also covers the five tool definitions, explicit solution requests and missing challenges. It is not a replacement for MCP Inspector or testing inside ChatGPT.

## Prepare for public MCP distribution

1. Choose and control a real public HTTPS domain and deploy the service with a persistent database and correctly configured proxy. Set `THINK_PUBLIC_ORIGIN` to its HTTPS origin and `THINK_HOST=0.0.0.0` when appropriate. Do not expose a development instance publicly.
2. Before public registration, complete the production security, privacy and policy review in release-gates.md. Finalize the product website's legal pages and support channel.
3. Record an actual demo walkthrough and host it where reviewers can access it. Use the verified publisher identity.
4. Generate the package using real URLs (do not copy the placeholders literally):
```sh
python3 scripts/package-chatgpt-plugin.py --remote-origin "$THINK_PUBLIC_ORIGIN" --publisher "$VERIFIED_PUBLISHER" --support-url "$PUBLIC_SUPPORT_URL" --demo-url "$REVIEW_VIDEO_URL" --output dist/think-chatgpt.zip
```
5. In ChatGPT's Plugins settings, add the server at the actual HTTPS origin plus `/mcp`. Test the discovered tools against direct and indirect prompts and inspect tool outputs. The anonymous MCP tools are read-only and do not accept a user API token.
6. In the OpenAI developer submission portal, upload the generated ZIP to a draft, connect the server and complete the real domain-verification challenge. Set `THINK_OPENAI_CHALLENGE` to the supplied token to serve it as plain text at `/.well-known/openai-apps-challenge`. Do not commit the token.
7. Resolve all automated findings, attach the real review video and test the positive/negative cases inside ChatGPT, then request approval. Only publish after review and approval.

## Account-linked analytics in ChatGPT

Do not put website personal tokens in plugin metadata, fixed bearer headers, public manifests or assistant prompts. Public MCP linking needs OAuth 2.1, PKCE S256, protected resource metadata, authorization discovery, scopes and an established identity provider. Implement and test that separately, with explicit consent for recording a learning event, before attaching any private user data. The current anonymous plugin cannot sync sessions to the website. The free local editor/browser extensions can.

Official documentation (verify again when submitting):
- https://developers.openai.com/plugins/deploy/connect-chatgpt
- https://developers.openai.com/plugins/deploy/submission
- https://developers.openai.com/plugins/build/auth
