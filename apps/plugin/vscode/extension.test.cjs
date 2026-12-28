'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const Module = require('node:module');

test('extension command bridge never sends selected code before learner submits it', async () => {
  const calls = [];
  const chat = [];
  let session;
  const server = createServer(async (req, res) => {
    const bytes = [];
    for await (const part of req) bytes.push(part);
    const body = bytes.length ? JSON.parse(Buffer.concat(bytes)) : null;
    calls.push({ route: req.method + ' ' + req.url, auth: req.headers.authorization, body });
    const json = (data, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    switch (req.method + ' ' + req.url) {
      case 'GET /api/me':
        return json({ user: { id: 'u1', email: 'learner@example.test', analyticsEnabled: false } });
      case 'GET /api/sessions':
        return json({ sessions: session ? [session] : [] });
      case 'POST /api/sessions':
        session = { id: 'session-1', title: body.title };
        return json({ session }, 201);
      case 'POST /api/sessions/session-1/messages': {
        const answer = { role: 'assistant', content: 'What does the variable represent?' };
        chat.push({ role: 'user', content: body.text }, answer);
        return json({ message: answer, mode: body.action });
      }
      case 'GET /api/sessions/session-1':
        return json({ session, messages: chat });
      default:
        return json({}, 404);
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const origin = 'http://127.0.0.1:' + server.address().port;
    const registered = new Map();
    const posts = [];
    const secrets = new Map();
    const saved = new Map();
    const input = [origin, 'local-test-token'];
    let handle;
    let html;
    const webview = {
      cspSource: 'vscode-test:',
      asWebviewUri: value => 'vscode-test:/' + value,
      set html(value) { html = value; },
      postMessage: async value => { posts.push(value); },
      onDidReceiveMessage: fn => { handle = fn; return { dispose() {} }; },
    };
    const panel = { webview, reveal() {}, onDidDispose() {} };
    const vscode = {
      Uri: { joinPath: (...parts) => parts.join('/'), parse: value => value },
      ViewColumn: { Beside: 2 },
      commands: {
        registerCommand: (name, fn) => { registered.set(name, fn); return { dispose() {} }; },
      },
      window: {
        createWebviewPanel: () => panel,
        showInputBox: async options => {
          const value = input.shift();
          assert.equal(options.validateInput(value), undefined);
          return value;
        },
        showInformationMessage() {},
        showWarningMessage() {},
        showErrorMessage(message) { assert.fail(message); },
        activeTextEditor: {
          selection: { from: 0, to: 10 },
          document: { languageId: 'javascript', getText: () => 'let count = 1;' },
        },
      },
      env: { openExternal: async () => true },
    };
    const context = {
      extensionUri: 'extension',
      subscriptions: [],
      secrets: {
        get: async key => secrets.get(key),
        store: async (key, value) => { secrets.set(key, value); },
        delete: async key => { secrets.delete(key); },
      },
      globalState: {
        get: (key, fallback) => saved.get(key) || fallback,
        update: async (key, value) => { saved.set(key, value); },
      },
    };
    // Substitute only the documented VS Code host interface. No native extension
    // host is installed in the test environment; this exercises the bridge logic.
    const original = Module._load;
    let extension;
    try {
      Module._load = function (name, ...args) {
        if (name === 'vscode') return vscode;
        return original.call(this, name, ...args);
      };
      extension = require('./extension.cjs');
    } finally { Module._load = original; }
    extension.activate(context);

    registered.get('think.openMentor')();
    assert.match(html, /Content-Security-Policy/);
    assert.match(html, /script-src 'nonce-/);
    await handle({ type: 'ready' });
    await registered.get('think.connect')();
    assert.deepEqual(calls.map(x=>x.route), ['GET /api/me', 'GET /api/sessions']);
    assert.deepEqual(JSON.parse(secrets.get('think.personalToken')), { origin, token: 'local-test-token' });

    registered.get('think.askSelection')();
    assert.equal(calls.length, 2, 'selecting code was local only');
    const draft = posts.findLast(x => x.type === 'draft');
    assert.match(draft.text, /let count = 1;/);
    assert.ok(posts.every(x => !JSON.stringify(x).includes('local-test-token')), 'token must not reach the webview');

    await handle({ type: 'send', text: draft.text, action: 'ask' });
    assert.equal(calls[3].body.action, 'ask');
    assert.match(calls[3].body.text, /let count = 1;/);
    await handle({ type: 'send', text: '', action: 'hint' });
    await handle({ type: 'send', text: '', action: 'solution' });
    assert.deepEqual(calls.filter(x=>x.route.includes('/messages')).map(x=>x.body.action), ['ask','hint','solution']);
    assert.ok(calls.every(x => x.auth === 'Bearer local-test-token'));

    await handle({ type: 'disconnect' });
    assert.equal(secrets.has('think.personalToken'), false);
    const state = posts.findLast(x => x.type === 'state');
    assert.equal(state.connected, false);
    assert.deepEqual(state.messages, []);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
