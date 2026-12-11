/**
 * Adapter contract for local/remote model backends. Every backend speaks
 * something slightly different; this is the single shape the rest of the
 * system consumes.
 */

export interface ModelInfo {
  /** Opaque id the backend wants back in requests. */
  id: string;
  /** Human-readable label if the backend gives one. */
  label?: string;
  /** Max context window if known. */
  contextLength?: number;
  /** Quantization string if known (e.g. Q4_K_M). */
  quantization?: string;
  /** True when the backend reports it as currently loaded in memory. */
  loaded?: boolean;
}

export interface BackendInfo {
  /** Adapter id: 'openai-compat' | 'ollama' | 'openwebui'. */
  adapter: string;
  /** Base URL the adapter talks to. */
  url: string;
  /** Friendly name for the UI. */
  label: string;
  /** Whether the probe succeeded. */
  reachable: boolean;
  /** Error message when unreachable. */
  error?: string;
}

export type ChatRole = 'system' | 'user' | 'assistant' | 'tool';

export interface ChatMessage {
  role: ChatRole;
  content: string;
  name?: string;
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  /** Backend-specific escape hatch; merged into the request body. */
  extra?: Record<string, unknown>;
  signal?: AbortSignal;
}

export type ChatChunk =
  | { type: 'text'; text: string }
  | { type: 'reasoning'; text: string }
  | { type: 'tool_call'; name: string; arguments: unknown }
  | { type: 'usage'; promptTokens?: number; completionTokens?: number }
  | { type: 'done'; finishReason?: string }
  | { type: 'error'; message: string; code?: string };

export interface AgentAdapter {
  /** Stable id. */
  readonly id: string;
  /** Friendly name. */
  readonly label: string;

  /** Probe the backend. Never throws — reports reachability. */
  discover(url?: string): Promise<BackendInfo>;

  /** List models available on this backend. */
  listModels(baseUrl: string, opts?: { signal?: AbortSignal }): Promise<ModelInfo[]>;

  /** Stream a chat completion. Yields chunks until `done` or `error`. */
  chat(baseUrl: string, req: ChatRequest): AsyncGenerator<ChatChunk, void, unknown>;
}