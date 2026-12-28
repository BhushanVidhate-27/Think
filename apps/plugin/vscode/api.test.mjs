import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createClient, normalizeOrigin, validateToken, ApiError } from './client.mjs';

async function mock(handler) {
  const server = createServer(handler);
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).on('error', reject));
  const origin = 'http://127.0.0.1:' + server.address().port;
  return { origin, close: () => new Promise(resolve => server.close(resolve)) };
}
const json = (res, body, status = 200) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};

test('Chrome and VS Code use the same audited API client', async () => {
  assert.equal(await readFile(new URL('./client.mjs', import.meta.url), 'utf8'),
    await readFile(new URL('../chrome/client.mjs', import.meta.url), 'utf8'));
});

test('validates origins and tokens without accepting insecure remote or embedded credentials', () => {
  assert.equal(normalizeOrigin('http://localhost:8787/'), 'http://localhost:8787');
  assert.equal(normalizeOrigin('https://think.example.com'), 'https://think.example.com');
  assert.equal(normalizeOrigin('http://127.0.0.1:3000'), 'http://127.0.0.1:3000');
  assert.equal(normalizeOrigin('http://[::1]:8787'), 'http://[::1]:8787');
  for (const bad of ['http://evil.example', 'file:///etc/passwd', 'https://user@host.example/', 'https://host.example/path', 'https://host.example/#x', 'https://host.example/?key=x', 'http://localhost.example']) {
    assert.throws(() => normalizeOrigin(bad));
  }
  assert.equal(validateToken(' abc '), 'abc');
  assert.throws(() => validateToken('abc\r\nX: y'));
  assert.throws(() => validateToken(''));
});

test('client authenticates, creates sessions, and submits graduated mentor actions', async () => {
  const seen = [];
  const { origin, close } = await mock(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : null;
    seen.push({ path: req.url, method: req.method, auth: req.headers.authorization, cookie: req.headers.cookie, body });
    if (req.url === '/api/me') return json(res, { user: { id: 'u', email: 'student@example.test', analyticsEnabled: false } });
    if (req.url === '/api/sessions' && req.method === 'POST') return json(res, { session: { id: 'abc/123', title: body.title } }, 201);
    if (req.url === '/api/sessions') return json(res, { sessions: [] });
    if (req.url === '/api/sessions/abc%2F123') return json(res, { session: { id: 'abc/123' }, messages: [] });
    if (req.url === '/api/sessions/abc%2F123/messages')
      return json(res, { message: { role: 'assistant', content: 'Think about the invariant.' }, mode: body.action });
    return json(res, { error: 'not found' }, 404);
  });
  try {
    const client = createClient({ origin, token: 'test-token' });
    assert.equal((await client.me()).user.id, 'u');
    assert.deepEqual((await client.sessions()).sessions, []);
    const { session } = await client.newSession('Binary search');
    assert.equal(session.id, 'abc/123');
    await client.session(session.id);
    for (const action of ['ask', 'hint', 'solution']) {
      assert.equal((await client.message(session.id, 'help', action)).mode, action);
    }
    assert.equal(seen.length, 7);
    assert.ok(seen.every(x => x.auth === 'Bearer test-token' && !x.cookie));
    assert.deepEqual(seen.slice(-3).map(x => x.body.action), ['ask', 'hint', 'solution']);
    assert.throws(() => client.message(session.id, '', 'ask'));
    assert.throws(() => client.message(session.id, 'hi', 'invalid'));
  } finally { await close(); }
});

test('no bearer token is forwarded through a redirect, and server errors are safe', async () => {
  let redirected = false;
  const { origin, close } = await mock((req, res) => {
    if (req.url === '/api/me') {
      res.writeHead(302, { Location: '/redirect-target' });
      return res.end();
    }
    if (req.url === '/redirect-target') { redirected = true; return json(res, {}); }
    if (req.url === '/api/sessions') return json(res, { error: 'sensitive detail' }, 503);
    return json(res, { error: 'expired' }, 401);
  });
  try {
    const client = createClient({ origin, token: 'safe-test' });
    await assert.rejects(() => client.me(), ApiError);
    assert.equal(redirected, false);
    await assert.rejects(() => client.sessions(), err => err.status === 503 && !err.message.includes('sensitive detail'));
    await assert.rejects(() => client.session('unknown'), err => err.status === 401);
  } finally { await close(); }
});
