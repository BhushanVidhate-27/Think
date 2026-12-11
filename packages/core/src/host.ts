/** A normalized MCP server definition, as written into any host config. */
export interface McpServerDef {
  /** Key used in the host's config file. */
  name: string;
  /** Human description, stored in our registry (not always written to host). */
  description?: string;
  transport:
    | {
        type: 'stdio';
        command: string;
        args?: string[];
        env?: Record<string, string>;
      }
    | {
        type: 'http' | 'sse';
        url: string;
        headers?: Record<string, string>;
      };
  /** Where the definition came from, for `think doctor` traceability. */
  source?: 'builtin' | 'registry' | 'local';
}

/** What a host can actually do. Drives what `think sync` attempts. */
export interface HostCapabilities {
  mcp: boolean;
  skills: boolean;
  /** Whether the host config is a file we can write. */
  writable: boolean;
}

/** Parsed, normalized view of a host's current config. */
export interface HostConfig {
  /** Raw text as read off disk, for diagnostics. */
  raw: string;
  /** MCP servers currently declared in the host config. */
  servers: Record<string, McpServerDef>;
  /** The format we parsed, so writers know how to round-trip. */
  format: 'json' | 'jsonc' | 'toml';
}

/** One adapter per agent. Adding an agent = adding one file that implements this. */
export interface HostAdapter {
  /** Stable id: 'vscode' | 'opencode' | 'codex' | 'cursor' | 'antigravity' | 'windsurf'. */
  readonly id: string;
  /** Display name. */
  readonly label: string;
  /** What this host supports. */
  readonly capabilities: HostCapabilities;

  /** Absolute path to the config file we read/write. */
  configPath(): string;

  /** True when the host is installed on this machine. */
  detect(): Promise<boolean>;

  /** Read + parse the host config. Creates nothing. */
  readConfig(): Promise<HostConfig>;

  /** Insert or replace one MCP server, preserving comments/formatting. */
  writeServer(server: McpServerDef): Promise<void>;

  /** Remove one MCP server by name. No-op if absent. */
  removeServer(name: string): Promise<void>;

  /** Directory where skills for this host are dropped. */
  skillDir(): string;
}

/** Result of a sync pass across all detected hosts. */
export interface SyncReport {
  host: string;
  label: string;
  detected: boolean;
  added: string[];
  updated: string[];
  removed: string[];
  unchanged: string[];
  errors: { code: string; message: string }[];
}