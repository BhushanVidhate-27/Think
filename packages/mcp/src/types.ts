/** MCP type definitions, matching the 2025-06-18 spec. */

export interface ServerInfo {
  name: string;
  version: string;
  title?: string;
}

export interface ServerCapabilities {
  tools?: { listChanged?: boolean };
  resources?: { subscribe?: boolean; listChanged?: boolean };
  prompts?: { listChanged?: boolean };
  logging?: Record<string, unknown>;
}

export interface InitializeResult {
  protocolVersion: string;
  capabilities: ServerCapabilities;
  serverInfo: ServerInfo;
  instructions?: string;
}

export interface ToolDefinition {
  name: string;
  title?: string;
  description?: string;
  inputSchema: {
    type: 'object';
    properties?: Record<string, unknown>;
    required?: string[];
    [key: string]: unknown;
  };
  outputSchema?: Record<string, unknown>;
  annotations?: {
    title?: string;
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
  };
}

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string }
  | { type: 'audio'; data: string; mimeType: string }
  | { type: 'resource'; resource: { uri: string; mimeType?: string; text?: string; blob?: string } }
  | { type: 'resource_link'; uri: string; name?: string; mimeType?: string };

export interface ToolCallResult {
  content: ContentBlock[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export interface ListToolsResult {
  tools: ToolDefinition[];
  nextCursor?: string;
}

export interface ResourceDefinition {
  uri: string;
  name: string;
  title?: string;
  description?: string;
  mimeType?: string;
}

export interface ListResourcesResult {
  resources: ResourceDefinition[];
  nextCursor?: string;
}

export interface PromptDefinition {
  name: string;
  title?: string;
  description?: string;
  arguments?: Array<{ name: string; description?: string; required?: boolean }>;
}

export interface ListPromptsResult {
  prompts: PromptDefinition[];
  nextCursor?: string;
}

/** A tool as implemented by one of our own servers. */
export interface ToolHandler {
  definition: ToolDefinition;
  handler: (args: Record<string, unknown>) => Promise<ToolCallResult>;
}

/** Convenience builders so server code stays terse. */
export function text(value: string): ContentBlock {
  return { type: 'text', text: value };
}

export function toolResult(...content: ContentBlock[]): ToolCallResult {
  return { content, isError: false };
}

export function toolError(message: string): ToolCallResult {
  return { content: [text(message)], isError: true };
}

export function jsonResult(value: unknown): ToolCallResult {
  return {
    content: [text(JSON.stringify(value, null, 2))],
    structuredContent: value as Record<string, unknown>,
  };
}