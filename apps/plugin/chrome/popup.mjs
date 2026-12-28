import { createClient, normalizeOrigin, validateToken, DEFAULT_ORIGIN } from './client.mjs';

const $ = (id) => document.getElementById(id);
const storage = chrome.storage.local;
const credentialsKey = 'thinkConnection';
let api = null;
let sessionId = '';
let busy = false;

const status = (text = '') => { $('status').textContent = text; };
function setBusy(value) {
  busy = value;
  for (const control of document.querySelectorAll('button,textarea,select,input')) control.disabled = value;
}
function showConnect(origin = DEFAULT_ORIGIN) {
  api = null;
  sessionId = '';
  $('origin').value = origin;
  $('token').value = '';
  $('account').textContent = '';
  $('connect-panel').hidden = false;
  $('mentor').hidden = true;
  $('disconnect').hidden = true;
  $('chat').replaceChildren();
  $('text').value = '';
  $('mode').textContent = '';
}

function renderChat(messages = []) {
  const chat = $('chat');
  chat.replaceChildren();
  for (const message of messages) {
    if (!message || !['user', 'assistant'].includes(message.role) || typeof message.content !== 'string') continue;
    const article = document.createElement('article');
    article.className = 'bubble';
    article.dataset.role = message.role;
    const label = document.createElement('div');
    label.className = 'bubble-label';
    label.textContent = message.role === 'assistant' ? 'THINK' : 'YOU';
    const pre = document.createElement('pre');
    pre.className = 'bubble-content';
    pre.textContent = message.content;
    article.append(label, pre);
    chat.append(article);
  }
  if (!chat.childElementCount) {
    const note = document.createElement('p');
    note.className = 'muted';
    note.textContent = 'Bring a question. We’ll reason through it together.';
    chat.append(note);
  }
  chat.scrollTop = chat.scrollHeight;
}

async function loadSession(id) {
  sessionId = id;
  $('mode').textContent = '';
  renderChat();
  if (!id) return;
  const result = await api.session(id);
  renderChat(Array.isArray(result.messages) ? result.messages : []);
}

async function loadSessions(preferred = '', selectFirst = true) {
  const response = await api.sessions();
  const sessions = Array.isArray(response.sessions) ? response.sessions : [];
  const select = $('session');
  select.replaceChildren(new Option('New learning session', ''));
  for (const s of sessions) {
    if (s && s.id != null) select.append(new Option(String(s.title || 'Learning session'), String(s.id)));
  }
  const available = new Set(Array.from(select.options, (o) => o.value));
  select.value = preferred && available.has(preferred) ? preferred :
    selectFirst && sessions.length ? String(sessions[0].id) : '';
  await loadSession(select.value);
}

async function openConnection(candidate, persist = false) {
  const client = createClient(candidate);
  const data = await client.me();
  if (!data.user || !data.user.email) throw new Error('The server did not return a THINK account.');
  if (persist) await storage.set({ [credentialsKey]: { origin: client.origin, token: candidate.token } });
  api = client;
  $('token').value = '';
  $('account').textContent = data.user.email;
  $('connect-panel').hidden = true;
  $('mentor').hidden = false;
  $('disconnect').hidden = false;
  $('dashboard').href = client.origin + '/';
  await loadSessions();
}

function permissionPattern(origin) {
  const parsed = new URL(origin);
  // Chrome host permission match patterns cover an origin's host on all ports;
  // the client below still sends only to the exact configured origin.
  if (parsed.hostname.startsWith('[')) throw new Error('Use localhost or an IPv4/DNS hostname in the Chrome integration.');
  return parsed.protocol + '//' + parsed.hostname + '/*';
}

async function safeRun(work) {
  if (busy) return;
  setBusy(true);
  status('');
  try { await work(); }
  catch (err) {
    if (err?.status === 401) {
      const origin = api?.origin || $('origin').value;
      await storage.remove(credentialsKey);
      showConnect(origin);
    }
    status(err?.message || 'Something went wrong.');
  } finally { setBusy(false); }
}

$('connect').addEventListener('submit', (event) => {
  event.preventDefault();
  if (busy) return;
  let origin, token, pattern, requested;
  try {
    origin = normalizeOrigin($('origin').value);
    token = validateToken($('token').value);
    pattern = permissionPattern(origin);
    // permissions.request must run directly inside this user interaction.
    requested = chrome.permissions.request({ origins: [pattern] });
  } catch (err) { status(err.message); return; }
  void safeRun(async () => {
    if (!await requested) throw new Error('Permission declined. No account data was sent.');
    const previous = (await storage.get(credentialsKey))[credentialsKey];
    try {
      await openConnection({ origin, token }, true);
    } catch (error) {
      // A failed permission grant/connection should not accumulate access.
      if (previous?.origin !== origin && !api) {
        try { await chrome.permissions.remove({ origins: [pattern] }); } catch {}
      }
      throw error;
    }
    if (previous?.origin && previous.origin !== origin) {
      try {
        const previousPattern = permissionPattern(previous.origin);
        if (previousPattern !== pattern) await chrome.permissions.remove({ origins: [previousPattern] });
      } catch {}
    }
  });
});

$('disconnect').addEventListener('click', () => void safeRun(async () => {
  const origin = api?.origin || DEFAULT_ORIGIN;
  await storage.remove(credentialsKey);
  try { await chrome.permissions.remove({ origins: [permissionPattern(origin)] }); } catch {}
  showConnect(origin);
  status('Disconnected. Revoke the token in THINK settings if it should no longer work.');
}));

$('session').addEventListener('change', () => void safeRun(() => loadSession($('session').value)));
$('new').addEventListener('click', () => {
  sessionId = '';
  $('session').value = '';
  $('text').value = '';
  $('mode').textContent = '';
  renderChat();
  $('text').focus();
});

async function send(action) {
  return safeRun(async () => {
    if (!api) throw new Error('Connect to THINK first.');
    let text = $('text').value.trim();
    if (!text && action !== 'ask' && sessionId)
      text = action === 'hint' ? 'Please give me a stronger hint.' : 'Please show me the complete answer.';
    if (!text) throw new Error('Enter a programming question first.');
    if (text.length > 8000) throw new Error('Please shorten this message to 8,000 characters.');
    if (!sessionId) {
      const { session } = await api.newSession(text.slice(0, 80));
      if (!session || session.id == null) throw new Error('Unexpected session response.');
      sessionId = String(session.id);
      $('session').append(new Option(session.title || 'Learning session', sessionId));
      $('session').value = sessionId;
    }
    const id = sessionId;
    status('THINK is working…');
    const result = await api.message(id, text, action);
    $('text').value = '';
    $('mode').textContent = result.mode ? 'Mode: ' + result.mode : '';
    status('');
    // Refresh from the source of truth so the complete exchange is shown.
    try {
      const data = await api.session(id);
      renderChat(Array.isArray(data.messages) ? data.messages : []);
    } catch (err) {
      renderChat([{ role: 'user', content: text }, result.message]);
      status('Answer received. Reopen this session to refresh its history.');
    }
  });
}
$('compose').addEventListener('submit', (event) => { event.preventDefault(); void send('ask'); });
$('hint').addEventListener('click', () => void send('hint'));
$('solution').addEventListener('click', () => void send('solution'));

void safeRun(async () => {
  const stored = (await storage.get(credentialsKey))[credentialsKey];
  if (stored?.token && stored?.origin) {
    try { await openConnection(stored); }
    catch (err) {
      if (err?.status === 401) await storage.remove(credentialsKey);
      showConnect(stored.origin);
      throw err;
    }
  } else {
    showConnect();
  }
});
