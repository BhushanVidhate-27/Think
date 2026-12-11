export * from './errors.js';
export * from './host.js';
export * from './skill.js';
export * from './storage.js';
export * from './agent.js';

/** Well-known local ports probed by `local-models` discovery. */
export const KNOWN_LOCAL_PORTS: ReadonlyArray<{ port: number; adapter: string; label: string }> = [
  { port: 1234, adapter: 'openai-compat', label: 'LM Studio' },
  { port: 11434, adapter: 'ollama', label: 'Ollama' },
  { port: 3000, adapter: 'openwebui', label: 'Open WebUI' },
  { port: 8080, adapter: 'openai-compat', label: 'llama.cpp / vLLM' },
  { port: 5000, adapter: 'openai-compat', label: 'LocalAI' },
  { port: 8000, adapter: 'openai-compat', label: 'vLLM' },
];

/** Bump when the on-disk registry schema changes. */
export const REGISTRY_SCHEMA_VERSION = 1;