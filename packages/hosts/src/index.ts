export { paths, HOME, appSupport, posixConfig, dotdir, sharedSkillDir } from './paths.js';
export {
  pathExists,
  readJsonServersFile,
  readServers,
  serializeServer,
  writeJsonServersFile,
  removeJsonServer,
} from './json-servers.js';
export { VSCodeHost, CursorHost } from './vscode-cursor.js';
export { OpenCodeHost } from './opencode.js';
export { CodexHost } from './codex.js';
export { AntigravityHost, WindsurfHost } from './stubs.js';
export { reconcileHost, detectAll, syncAll, type DesiredState } from './reconcile.js';

import { VSCodeHost, CursorHost } from './vscode-cursor.js';
import { OpenCodeHost } from './opencode.js';
import { CodexHost } from './codex.js';
import { AntigravityHost, WindsurfHost } from './stubs.js';
import type { HostAdapter } from '@think/core';
import { errors } from '@think/core';

/** Every host we know about, in display order. */
export function allHosts(): HostAdapter[] {
  return [
    new VSCodeHost(),
    new CursorHost(),
    new OpenCodeHost(),
    new CodexHost(),
    new AntigravityHost(),
    new WindsurfHost(),
  ];
}

export function getHost(id: string, hosts: HostAdapter[] = allHosts()): HostAdapter {
  const found = hosts.find((h) => h.id === id);
  if (!found) throw errors.hostNotFound(id);
  return found;
}