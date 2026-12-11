import type { HostAdapter, HostCapabilities, HostConfig, McpServerDef } from '@think/core';
import { errors } from '@think/core';
import { paths, sharedSkillDir } from './paths.js';

/**
 * Stub adapters. Both agents are not installed on this machine, so their real
 * config schema is unverified. Each reports `detect() === false` and refuses
 * writes with a clear error rather than inventing a format.
 *
 * FILL IN: when installed, replace `configPath()` with the verified path and
 * implement read/write using json-servers.ts (if they use a `servers` map) or
 * a bespoke reader.
 */

abstract class UnverifiedHost implements HostAdapter {
  abstract readonly id: string;
  abstract readonly label: string;
  abstract readonly capabilities: HostCapabilities;

  abstract configPath(): string;

  async detect(): Promise<boolean> {
    return false;
  }

  async readConfig(): Promise<HostConfig> {
    throw errors.configNotFound(this.configPath());
  }

  async writeServer(server: McpServerDef): Promise<void> {
    throw errors.hostNotFound(`${this.id} (unverified config schema for "${server.name}")`);
  }

  async removeServer(_name: string): Promise<void> {
    throw errors.hostNotFound(`${this.id} (unverified config schema)`);
  }

  skillDir(): string {
    return sharedSkillDir();
  }
}

/** Not installed. Path is a best guess pending verification. */
export class AntigravityHost extends UnverifiedHost {
  readonly id = 'antigravity';
  readonly label = 'Antigravity';
  readonly capabilities: HostCapabilities = { mcp: false, skills: true, writable: false };
  configPath(): string {
    return paths.antigravityConfig();
  }
}

/** Not installed. Path is a best guess pending verification. */
export class WindsurfHost extends UnverifiedHost {
  readonly id = 'windsurf';
  readonly label = 'Windsurf';
  readonly capabilities: HostCapabilities = { mcp: false, skills: true, writable: false };
  configPath(): string {
    return paths.windsurfConfig();
  }
}