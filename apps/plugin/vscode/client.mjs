/** Dependency-free client shared (byte-for-byte) by the Chrome and VS Code builds. */
export const DEFAULT_ORIGIN = 'http://localhost:8787';
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

export function normalizeOrigin(value) {
  let url;
  try { url = new URL(String(value).trim()); }
  catch { throw new Error('Enter a valid THINK server URL.'); }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/')
    throw new Error('Use the server origin only (no credentials, path, query, or fragment).');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOOPBACK.has(url.hostname)))
    throw new Error('Use HTTPS for a remote server. HTTP is allowed only on loopback.');
  return url.origin;
}

export function validateToken(value) {
  const token = String(value ?? '').trim();
  if (!token || token.length > 4096 || /[^\x21-\x7e]/.test(token))
    throw new Error('Paste a valid personal access token from THINK settings.');
  return token;
}

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function createClient({ origin, token, fetchImpl = globalThis.fetch, timeoutMs = 90000 }) {
  const base = normalizeOrigin(origin);
  const secret = validateToken(token);
  async function request(path, { method = 'GET', body } = {}) {
    let response;
    try {
      response = await fetchImpl(base + path, {
        method,
        headers: {
          Accept: 'application/json',
          Authorization: 'Bearer ' + secret,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new ApiError('Could not reach THINK. Check the server address and connection, or retry.');
    }
    if (response.status === 401) throw new ApiError('Your token is invalid or expired. Connect again with a new token.', 401);
    if (response.status === 429) throw new ApiError('Too many requests. Wait briefly and try again.', 429);
    let data = null;
    try { data = await response.json(); } catch {}
    if (!response.ok) {
      // Don't display arbitrary server/proxy content, stack traces or credentials.
      const messages = {
        400: 'THINK rejected the request. Check the message length and try again.',
        403: 'This request is not permitted by your account.',
        404: 'This learning session could not be found.',
        413: 'Your message was too large. Please shorten it.',
        503: 'The learning model is unavailable. Ask your THINK administrator to configure it.',
      };
      throw new ApiError(messages[response.status] || 'THINK could not complete this request. Try again.', response.status);
    }
    if (!data || typeof data !== 'object') throw new ApiError('Unexpected THINK server response.');
    return data;
  }
  return {
    origin: base,
    me: () => request('/api/me'),
    sessions: () => request('/api/sessions'),
    newSession: (title) => request('/api/sessions', { method: 'POST', body: { title } }),
    session: (id) => request('/api/sessions/' + encodeURIComponent(id)),
    message: (id, text, action = 'ask') => {
      if (!['ask', 'hint', 'solution'].includes(action)) throw new Error('Unknown mentor action.');
      if (typeof text !== 'string' || !text.trim() || text.length > 8000)
        throw new Error('Enter a message of 1–8,000 characters.');
      return request('/api/sessions/' + encodeURIComponent(id) + '/messages', {
        method: 'POST',
        body: { text: text.trim(), action },
      });
    },
  };
}
