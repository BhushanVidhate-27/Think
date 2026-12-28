import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = name => readFile(new URL(name, import.meta.url), 'utf8');

test('Chrome MV3 extension has no browsing, content or automatic collection access', async () => {
  const manifest = JSON.parse(await read('./manifest.json'));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.content_scripts, undefined);
  assert.equal(manifest.background, undefined);
  assert.deepEqual(manifest.optional_host_permissions, ['https://*/*','http://localhost/*','http://127.0.0.1/*']);
  const html = await read('./' + manifest.action.default_popup);
  assert.match(html, /script type="module" src="popup.mjs"/);
  const js = await read('./popup.mjs');
  assert.match(js, /chrome\.permissions\.request/);
  assert.doesNotMatch(js, /chrome\.(tabs|scripting|history|webRequest|cookies|debugger)\b/);
  assert.doesNotMatch(js, /innerHTML/);
});
