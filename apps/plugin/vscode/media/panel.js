'use strict';
(() => {
  const vscode = acquireVsCodeApi();
  const $ = id => document.getElementById(id);
  const emit = (type, fields = {}) => vscode.postMessage({ type, ...fields });
  let lastChat = '';
  let lastSessions = '';

  function chat(messages) {
    const signature = JSON.stringify(messages);
    if (signature === lastChat) return;
    lastChat = signature;
    $('chat').replaceChildren();
    for (const item of messages) {
      if (!item || !['user', 'assistant'].includes(item.role) || typeof item.content !== 'string') continue;
      const article = document.createElement('article');
      article.dataset.role = item.role;
      const label = document.createElement('strong');
      label.textContent = item.role === 'user' ? 'You' : 'THINK';
      const content = document.createElement('pre');
      content.textContent = item.content;
      article.append(label, content);
      $('chat').append(article);
    }
    if (!$('chat').childElementCount) {
      const placeholder = document.createElement('p');
      placeholder.textContent = 'What would you like to understand today?';
      placeholder.className = 'tiny';
      $('chat').append(placeholder);
    }
    $('chat').scrollTop = $('chat').scrollHeight;
  }

  window.addEventListener('message', ({ data }) => {
    if (!data) return;
    if (data.type === 'status') $('status').textContent = String(data.text || '');
    if (data.type === 'draft') {
      $('prompt').value = String(data.text || '').slice(0, 8000);
      if (data.text) $('prompt').focus();
    }
    if (data.type !== 'state') return;
    $('connectPanel').hidden = data.connected;
    $('mentor').hidden = !data.connected;
    $('disconnect').hidden = !data.connected;
    $('account').textContent = String(data.account || '');
    const sessions = Array.isArray(data.sessions) ? data.sessions : [];
    const signature = JSON.stringify(sessions);
    if (signature !== lastSessions) {
      lastSessions = signature;
      $('sessions').replaceChildren(new Option('New learning session', ''));
      for (const session of sessions) $('sessions').append(new Option(session.title, session.id));
    }
    $('sessions').value = data.selectedId || '';
    $('mode').textContent = data.mode ? 'Mode: ' + data.mode : '';
    for (const control of document.querySelectorAll('button,select,textarea')) control.disabled = Boolean(data.busy);
    chat(Array.isArray(data.messages) ? data.messages : []);
  });

  $('connect').addEventListener('click', () => emit('connect'));
  $('disconnect').addEventListener('click', () => emit('disconnect'));
  $('newSession').addEventListener('click', () => emit('new'));
  $('sessions').addEventListener('change', () => $('sessions').value ? emit('session', { id: $('sessions').value }) : emit('new'));
  $('compose').addEventListener('submit', event => {
    event.preventDefault();
    emit('send', { text: $('prompt').value, action: 'ask' });
  });
  $('hint').addEventListener('click', () => emit('send', { text: $('prompt').value, action: 'hint' }));
  $('solution').addEventListener('click', () => emit('send', { text: $('prompt').value, action: 'solution' }));
  $('dashboard').addEventListener('click', () => emit('dashboard'));
  emit('ready');
})();
