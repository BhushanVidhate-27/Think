import { homedir } from 'node:os';
import { join } from 'node:path';

export const HOME = homedir();

/** macOS Application Support root. Kept as a function so tests can override. */
export function appSupport(...parts: string[]): string {
  return join(HOME, 'Library', 'Application Support', ...parts);
}

export function posixConfig(...parts: string[]): string {
  return join(HOME, '.config', ...parts);
}

export function dotdir(...parts: string[]): string {
  return join(HOME, ...parts);
}

/**
 * Where every agent on this machine reads skills from. Claude Code's dir is
 * the de-facto shared location — Codex, OpenCode and the VS Code agents all
 * pick it up (or have it symlinked).
 */
export function sharedSkillDir(): string {
  return dotdir('.claude', 'skills');
}

export const paths = {
  vscodeConfig: () => appSupport('Code', 'User', 'mcp.json'),
  cursorConfig: () => appSupport('Cursor', 'User', 'mcp.json'),
  opencodeConfig: () => posixConfig('opencode', 'opencode.jsonc'),
  codexConfig: () => dotdir('.codex', 'config.toml'),
  antigravityConfig: () => appSupport('Antigravity', 'User', 'mcp.json'),
  windsurfConfig: () => posixConfig('windsurf', 'mcp.json'),
  sharedSkillDir,
};