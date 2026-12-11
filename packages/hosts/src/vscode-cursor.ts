import { errors, type HostAdapter, type HostCapabilities, type HostConfig, type McpServerDef } from '@think/core';
import { paths, sharedSkillDir } from './paths.js';
import {
  pathExists,
  readJsonServersFile,
  readServers,
  removeJsonServer,
  writeJsonServersFile,
} from './json-servers.js';

/**
 * VS Code reads MCP servers from `<User>/mcp.json` as `{"servers": {...}}`.
 * Verified against the live file at
 * ~/Library/Application Support/Code/User/mcp.json on this machine.
 */
export class VSCodeHost implements HostAdapter {
  readonly id = 'vscode';
  readonly label = 'VS Code';
  readonly capabilities: HostCapabilities = { mcp: true, skills: true, writable: true };

  constructor(private readonly configFile: string = paths.vscodeConfig()) {}

  configPath(): string {
    return this.configFile;
  }

  async detect(): Promise<boolean> {
    // The User directory exists even when mcp.json has not been created yet.
    return pathExists(this.configFile);
  }

  async readConfig(): Promise<HostConfig> {
    const file = await readJsonServersFile(this.configFile);
    return { raw: file.raw, servers: readServers(file), format: 'jsonc' };
  }

  async writeServer(server: McpServerDef): Promise<void> {
    await writeJsonServersFile(this.configFile, server);
  }

  async removeServer(name: string): Promise<void> {
    await removeJsonServer(this.configFile, name);
  }

  skillDir(): string {
    return sharedSkillDir();
  }
}

/**
 * Cursor uses the same schema as VS Code. Path verified to exist (User dir),
 * mcp.json itself is created on first write.
 */
export class CursorHost implements HostAdapter {
  readonly id = 'cursor';
  readonly label = 'Cursor';
  readonly capabilities: HostCapabilities = { mcp: true, skills: true, writable: true };

  constructor(private readonly configFile: string = paths.cursorConfig()) {}

  configPath(): string {
    return this.configFile;
  }

  async detect(): Promise<boolean> {
    // Detect the app rather than the config file: Cursor creates mcp.json lazily.
    const userDir = this.configFile.replace(/\/mcp\.json$/, '');
    return pathExists(userDir);
  }

  async readConfig(): Promise<HostConfig> {
    const file = await readJsonServersFile(this.configFile);
    return { raw: file.raw, servers: readServers(file), format: 'jsonc' };
  }

  async writeServer(server: McpServerDef): Promise<void> {
    await writeJsonServersFile(this.configFile, server);
  }

  async removeServer(name: string): Promise<void> {
    await removeJsonServer(this.configFile, name);
  }

  skillDir(): string {
    return sharedSkillDir();
  }
}

export { errors };