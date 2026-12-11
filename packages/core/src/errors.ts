/**
 * Shared error taxonomy. Every package throws these so callers can branch
 * on the failure kind instead of string-matching messages.
 */
export type ThinkErrorCode =
  | 'HOST_NOT_FOUND'
  | 'CONFIG_NOT_FOUND'
  | 'CONFIG_PARSE_ERROR'
  | 'CONFIG_WRITE_ERROR'
  | 'FRONTMATTER_INVALID'
  | 'SKILL_NAME_INVALID'
  | 'SKILL_NOT_FOUND'
  | 'SKILL_EXISTS'
  | 'MCP_NOT_FOUND'
  | 'BACKEND_UNREACHABLE'
  | 'BACKEND_AUTH'
  | 'MODEL_NOT_LOADED'
  | 'ABORTED'
  | 'STORE_ERROR';

export class ThinkError extends Error {
  readonly code: ThinkErrorCode;
  readonly context: Record<string, unknown>;

  constructor(code: ThinkErrorCode, message: string, context: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ThinkError';
    this.code = code;
    this.context = context;
  }

  toJSON() {
    return { name: this.name, code: this.code, message: this.message, context: this.context };
  }
}

export const errors = {
  hostNotFound: (id: string) =>
    new ThinkError('HOST_NOT_FOUND', `Host "${id}" is not known.`, { id }),

  configNotFound: (path: string) =>
    new ThinkError('CONFIG_NOT_FOUND', `Config file does not exist: ${path}`, { path }),

  configParse: (path: string, cause: string) =>
    new ThinkError('CONFIG_PARSE_ERROR', `Could not parse ${path}: ${cause}`, { path, cause }),

  configWrite: (path: string, cause: string) =>
    new ThinkError('CONFIG_WRITE_ERROR', `Could not write ${path}: ${cause}`, { path, cause }),

  frontmatterInvalid: (reason: string, path?: string) =>
    new ThinkError('FRONTMATTER_INVALID', `Invalid SKILL.md frontmatter: ${reason}`, { reason, path }),

  skillNameInvalid: (name: string, reason: string) =>
    new ThinkError('SKILL_NAME_INVALID', `Skill name "${name}" is invalid: ${reason}`, { name, reason }),

  skillNotFound: (name: string) =>
    new ThinkError('SKILL_NOT_FOUND', `Skill "${name}" not found.`, { name }),

  skillExists: (path: string) =>
    new ThinkError('SKILL_EXISTS', `Skill already exists at ${path}`, { path }),

  mcpNotFound: (name: string) =>
    new ThinkError('MCP_NOT_FOUND', `MCP server "${name}" not found.`, { name }),

  backendUnreachable: (url: string, cause?: string) =>
    new ThinkError('BACKEND_UNREACHABLE', `Backend unreachable at ${url}`, { url, cause }),

  backendAuth: (url: string) =>
    new ThinkError('BACKEND_AUTH', `Backend at ${url} rejected credentials.`, { url }),

  modelNotLoaded: (model: string) =>
    new ThinkError('MODEL_NOT_LOADED', `Model "${model}" is not loaded.`, { model }),

  aborted: () => new ThinkError('ABORTED', 'Operation aborted.'),

  store: (cause: string) => new ThinkError('STORE_ERROR', `Storage failure: ${cause}`, { cause }),
};