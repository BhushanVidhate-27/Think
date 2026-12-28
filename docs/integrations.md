# THINK — free local integrations

These integrations use the same THINK account and mentor sessions as the website. They are free and do not enforce a premium analytics entitlement. Full analytics live on the website and are authorized by the backend, not the extensions.

## Prerequisites

1. Start the THINK web/API server from the repository using the setup in the root README. The default development origin is `http://localhost:8787`.
2. Register or sign in on the website. Configure a supported model on the server if it is not already configured by the operator.
3. Generate a personal access token from the signed-in web account. Copy it somewhere secure; the token may be shown only once.
4. Use the exact API origin, not an API path. Remote origins must use HTTPS. Local HTTP is restricted to loopback. Never connect to an origin you do not trust.

Personal tokens are separate from your login cookie. They expire after 30 days, can be revoked in web account settings, and cannot manage account credentials or export/delete the account. The extensions never need your THINK password, your model provider key, or your payment information.

## Chrome MV3 (local installation)

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode**, choose **Load unpacked**, and select the repository's `apps/plugin/chrome` directory.
3. Pin the THINK extension, open its popup, enter the THINK server origin and personal token, then select **Connect**.
4. Chrome prompts for permission to the selected server host. Accept only if it is your expected THINK server. The extension requests remote HTTPS host permission when you choose a server; local development also supports `localhost` and `127.0.0.1`.
5. Select a saved session or begin a new one. Enter a question, **Ask THINK**, request a **Hint**, or explicitly request the **Full answer**. The conversation is saved on the server, so it can be reopened from the website or VS Code.
6. Disconnect in the popup to remove cached credentials and release the current host permission. Revoke the token from the web account if no client should be able to use it anymore.

The popup deliberately does not have browser history, tabs, DOM reading, content-script, or clipboard-reading permissions. It accepts code only when you paste it into the input and choose to send. It stores the chosen server and personal token in Chrome extension local storage; browser local storage is not a dedicated secret vault. Do not use it on shared or untrusted browser profiles.

This directory is a sideloadable development build, not a published Chrome Web Store item. The browser-store package, final screenshots, store review, supported-domain permission minimization and release testing are still required before a public listing. Closing the popup can interrupt its in-flight UI; reopen your session to see whatever the server successfully saved.

## VS Code (local development extension)

With VS Code installed (version 1.89 or higher), open the repository and run from its root:

```sh
code --new-window --extensionDevelopmentPath="$(pwd)/apps/plugin/vscode"
```

In the extension development window, open the Command Palette and select **THINK: Connect account**. Enter the origin and the personal token. This extension stores the secret in VS Code's SecretStorage; an untrusted repository cannot change the selected server using workspace settings.

Commands:
- **THINK: Open mentor** opens the synchronized conversation panel.
- **THINK: Ask about selected code** fills the mentor draft with the exact selection. Nothing is transmitted until you review it and press a send button.
- **THINK: Disconnect** removes the locally stored token.

The mentor allows choosing a previous session, asking questions, requesting hints, and revealing full answers. Use the dashboard link to review web analytics. The extension never reads an entire file or repository, watches keystrokes, or collects background telemetry.

To publish eventually, reserve/verify the actual publisher identity, create an approved VSIX package, test on supported OS and IDE versions, then submit through the Marketplace. The `think` publisher in the development manifest is a provisional identifier, not a claim that a Marketplace publisher is reserved. No Marketplace upload or live credentials are included here.

## Local learning skill (no backend required)

The bundled `packages/skills/bundled/think-mentor/SKILL.md` is an opt-in, host-neutral learning instruction file for hosts supporting the SKILL.md format. Review your specific host's documentation to identify its supported skill directory. Do **not** assume that all agent hosts load the same path.

For example, if your host reads the shared `~/.claude/skills` directory:

```sh
node apps/plugin/mentor-cli/install.mjs --target "$HOME/.claude/skills" --dry-run
node apps/plugin/mentor-cli/install.mjs --target "$HOME/.claude/skills"
```

The installer never replaces an existing skill, never rewrites host configurations, and never touches remote services. Inspect the installed file and invoke it explicitly using the host's skill UI. The host's normal model responds with a question or a hint first, then a complete answer when requested. Host behavior and skill-loading support depend on the installed agent and version.

**Local skill behavior is not synchronized to THINK analytics.** Use the web/Chrome/VS Code mentor to track account-linked interactions. No agent conversation history is collected in the background.

## Validation

Dependency-free checks:

```sh
node --check apps/plugin/chrome/popup.mjs
node --check apps/plugin/vscode/extension.cjs
node --check apps/plugin/vscode/media/panel.js
node --test apps/plugin/chrome/manifest.test.mjs apps/plugin/vscode/api.test.mjs apps/plugin/vscode/extension.test.cjs apps/plugin/mentor-cli/install.test.mjs
```

The tests exercise account authentication, session create/read, ask/hint/solution calls, exact bearer headers, safe redirect rejection, error handling, API-client parity across extensions, the VS Code command bridge, Chrome permission declaration and non-destructive skill installation. They use only local mock HTTP servers and temporary directories.

Real Chrome and VS Code plugin UI installation, permission prompts, and native-host behavior still need manual testing on the target machine before distribution.
