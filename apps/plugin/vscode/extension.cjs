'use strict';
const vscode = require('vscode');
const { randomBytes } = require('node:crypto');

const TOKEN = 'think.personalToken';
const ORIGIN = 'think.origin';

function activate(context) {
  let panel;
  let ready = false;
  let busy = false;
  let client;
  let pendingDraft = '';
  let account = '';
  let sessions = [];
  let selectedId = '';
  let messages = [];
  let mode = '';

  const clientModule = import('./client.mjs');
  const post = (data) => { if (panel && ready) void panel.webview.postMessage(data); };
  const status = (text) => post({ type: 'status', text });
  function render() {
    post({ type: 'state', connected: Boolean(client), account, sessions, selectedId, messages, mode, busy });
  }
  function reset() {
    client = undefined;
    pendingDraft = '';
    account = '';
    sessions = [];
    selectedId = '';
    messages = [];
    mode = '';
    render();
    post({ type: 'draft', text: '' });
  }
  async function run(work) {
    if (busy) {
      vscode.window.showInformationMessage('THINK is working. Try again in a moment.');
      return;
    }
    busy = true;
    render();
    status('');
    try {
      await work();
    } catch (err) {
      if (err?.status === 401) {
        await context.secrets.delete(TOKEN);
        reset();
      }
      const message = err?.message || 'THINK could not complete this request.';
      status(message);
      if (!ready) vscode.window.showErrorMessage(message);
    } finally {
      busy = false;
      render();
    }
  }

  async function loadSession(id) {
    if (!client) throw new Error('Connect to THINK first.');
    selectedId = id;
    messages = [];
    mode = '';
    if (id) {
      const data = await client.session(id);
      messages = Array.isArray(data.messages) ? data.messages : [];
    }
    render();
  }
  async function loadSessions(preferred = '') {
    const data = await client.sessions();
    sessions = (Array.isArray(data.sessions) ? data.sessions : [])
      .filter((s) => s && s.id != null)
      .map((s) => ({ id: String(s.id), title: String(s.title || 'Learning session') }));
    await loadSession(sessions.some((s) => s.id === preferred) ? preferred : sessions[0]?.id || '');
  }

  async function makeConnection(origin, token, persist = false) {
    const { createClient } = await clientModule;
    const next = createClient({ origin, token });
    const data = await next.me();
    if (!data.user || !data.user.email) throw new Error('The server did not return a THINK account.');
    if (persist) {
      // Both values come from this deliberate account connection, never workspace settings.
      // Persist them together to avoid ever pairing an old token with a new origin.
      await context.secrets.store(TOKEN, JSON.stringify({ origin: next.origin, token }));
      await context.globalState.update(ORIGIN, next.origin);
    }
    // Never leave a prior account's session data visible after switching.
    client = next;
    account = String(data.user.email);
    sessions = [];
    selectedId = '';
    messages = [];
    mode = '';
    render();
    await loadSessions();
    render();
  }
  async function restore() {
    if (client) { render(); return; }
    const saved = await context.secrets.get(TOKEN);
    if (!saved) return;
    let data;
    try { data = JSON.parse(saved); }
    catch { await context.secrets.delete(TOKEN); return; }
    if (!data || typeof data.origin !== 'string' || typeof data.token !== 'string') return;
    await makeConnection(data.origin, data.token);
  }
  async function connect() {
    const { DEFAULT_ORIGIN, normalizeOrigin, validateToken } = await clientModule;
    const url = await vscode.window.showInputBox({
      title: 'THINK server',
      prompt: 'Specify an origin you trust (HTTPS, or local loopback HTTP).',
      value: context.globalState.get(ORIGIN, DEFAULT_ORIGIN),
      ignoreFocusOut: true,
      validateInput: (value) => { try { normalizeOrigin(value); return undefined; } catch (err) { return err.message; } },
    });
    if (!url) return;
    const origin = normalizeOrigin(url);
    const token = await vscode.window.showInputBox({
      title: 'Connect THINK account',
      prompt: 'Paste a personal access token from your THINK web account. It will be sent only to ' + origin,
      password: true,
      ignoreFocusOut: true,
      validateInput: (value) => { try { validateToken(value); return undefined; } catch (err) { return err.message; } },
    });
    if (!token) return;
    await makeConnection(origin, validateToken(token), true);
    status('Account connected.');
  }

  async function send(input, action) {
    if (!client) throw new Error('Connect to THINK first.');
    if (!['ask', 'hint', 'solution'].includes(action) || typeof input !== 'string') return;
    let text = input.trim();
    if (!text && action !== 'ask' && selectedId)
      text = action === 'hint' ? 'Please give me a stronger hint.' : 'Please show me the complete answer.';
    if (!text || text.length > 8000) throw new Error('Enter a message of 1–8,000 characters.');
    if (!selectedId) {
      const data = await client.newSession(text.slice(0, 80));
      if (!data.session || data.session.id == null) throw new Error('Unexpected session response.');
      selectedId = String(data.session.id);
      sessions.unshift({ id: selectedId, title: String(data.session.title || 'Learning session') });
      render();
    }
    const id = selectedId;
    status('THINK is working…');
    const response = await client.message(id, text, action);
    post({ type: 'draft', text: '' });
    mode = String(response.mode || '');
    status('');
    try {
      const data = await client.session(id);
      messages = Array.isArray(data.messages) ? data.messages : [];
    } catch {
      messages = [...messages, { role: 'user', content: text }, response.message].filter(Boolean);
      status('Answer received. Reopen this session to refresh its history.');
    }
    render();
  }

  async function disconnect() {
    await context.secrets.delete(TOKEN);
    reset();
    status('Disconnected locally. Revoke the token in THINK settings to disable it everywhere.');
  }

  function openPanel() {
    if (panel) { panel.reveal(vscode.ViewColumn.Beside); return; }
    panel = vscode.window.createWebviewPanel('think.mentor', 'THINK Mentor', vscode.ViewColumn.Beside, {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'media')],
      retainContextWhenHidden: false,
    });
    ready = false;
    panel.webview.html = panelHtml(panel.webview, context.extensionUri);
    const subscription = panel.webview.onDidReceiveMessage(async (message) => {
      if (!message || typeof message !== 'object') return;
      if (message.type === 'ready') {
        ready = true;
        render();
        if (pendingDraft) { post({ type: 'draft', text: pendingDraft }); pendingDraft = ''; }
        if (!busy) await run(restore);
        return;
      }
      if (busy) return;
      switch (message.type) {
        case 'connect': return run(connect);
        case 'disconnect': return run(disconnect);
        case 'session':
          if (typeof message.id === 'string' && sessions.some(s => s.id === message.id))
            return run(() => loadSession(message.id));
          return;
        case 'new':
          if (client) { selectedId = ''; messages = []; mode = ''; post({ type: 'draft', text: '' }); render(); }
          return;
        case 'send':
          return run(() => send(message.text, message.action));
        case 'dashboard':
          if (client) await vscode.env.openExternal(vscode.Uri.parse(client.origin + '/'));
          return;
      }
    });
    panel.onDidDispose(() => {
      ready = false;
      panel = undefined;
      subscription.dispose();
    });
  }

  function selection() {
    if (busy) {
      vscode.window.showInformationMessage('Wait for your THINK request to finish first.');
      return;
    }
    const editor = vscode.window.activeTextEditor;
    const code = editor?.document.getText(editor.selection);
    if (!code) {
      vscode.window.showInformationMessage('Select a code snippet first, then run THINK: Ask about selected code.');
      return;
    }
    const draft = 'Help me reason about this selected ' + editor.document.languageId + ' code.\n\n' + code;
    if (draft.length > 8000) {
      vscode.window.showWarningMessage('Choose a smaller snippet (up to 8,000 characters with the prompt).');
      return;
    }
    // The selection remains inside VS Code until the user reviews it and hits Send.
    pendingDraft = draft;
    openPanel();
    if (ready) { post({ type: 'draft', text: pendingDraft }); pendingDraft = ''; }
    vscode.window.showInformationMessage('Review the selected code in THINK, remove secrets or private content, then send when ready.');
  }

  context.subscriptions.push(
    vscode.commands.registerCommand('think.openMentor', openPanel),
    vscode.commands.registerCommand('think.connect', () => { openPanel(); return run(connect); }),
    vscode.commands.registerCommand('think.askSelection', selection),
    vscode.commands.registerCommand('think.disconnect', () => run(disconnect)),
  );
}

function panelHtml(webview, extensionUri) {
  const media = (name) => webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', name));
  const nonce = randomBytes(24).toString('base64');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'">
<link href="${media('panel.css')}" rel="stylesheet">
<title>THINK Mentor</title>
</head>
<body>
<header><strong class="brand">think<span>.</span></strong><span id="account"></span><button id="disconnect" hidden>Disconnect</button></header>
<main>
<section id="connectPanel">
  <h1>Think beyond the answer.</h1>
  <p>Connect your THINK account and practise solving problems independently.</p>
  <button id="connect" class="primary" type="button">Connect account</button>
  <p class="tiny">Create a personal token in THINK's web account settings. Only questions or code you intentionally submit are sent.</p>
</section>
<section id="mentor" hidden>
  <div class="line">
    <label for="sessions">Session</label>
    <select id="sessions"><option value="">New learning session</option></select>
    <button id="newSession">New</button>
  </div>
  <div id="chat" role="log" aria-label="Mentor conversation" aria-live="polite"></div>
  <div id="mode" class="tiny"></div>
  <form id="compose">
    <label for="prompt" class="tiny">Your question or attempt</label>
    <textarea id="prompt" maxlength="8000" rows="5" placeholder="Describe a problem or paste your own attempt."></textarea>
    <div class="line actions">
      <button class="primary" type="submit">Ask THINK</button>
      <button type="button" id="hint">Hint</button>
      <button type="button" id="solution">Full answer</button>
    </div>
  </form>
  <p class="tiny">Review selected code before submitting. Remove secrets and any code you are not permitted to share.</p>
  <button id="dashboard" class="textButton">Open THINK dashboard ↗</button>
</section>
<p id="status" role="status" aria-live="polite"></p>
</main>
<script nonce="${nonce}" src="${media('panel.js')}"></script>
</body>
</html>`;
}

module.exports = { activate };
