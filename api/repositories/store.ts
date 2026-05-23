import type { UploadedFile, Fact, Contradiction, LLMConfig } from '../shared/types.js';

interface StoreData {
  files: Map<string, UploadedFile>;
  facts: Map<string, Fact>;
  contradictions: Map<string, Contradiction>;
  llmConfig: LLMConfig;
}

const store: StoreData = {
  files: new Map(),
  facts: new Map(),
  contradictions: new Map(),
  llmConfig: {
    endpoint: process.env.LLM_ENDPOINT || 'http://localhost:11434/v1/chat/completions',
    apiKey: process.env.LLM_API_KEY || 'ollama',
    model: process.env.LLM_MODEL || 'qwen2.5',
  },
};

export const fileStore = {
  add(file: UploadedFile): void {
    store.files.set(file.id, file);
  },
  get(id: string): UploadedFile | undefined {
    return store.files.get(id);
  },
  getAll(): UploadedFile[] {
    return Array.from(store.files.values());
  },
  update(id: string, data: Partial<UploadedFile>): void {
    const file = store.files.get(id);
    if (file) {
      store.files.set(id, { ...file, ...data });
    }
  },
  clear(): void {
    store.files.clear();
    store.facts.clear();
    store.contradictions.clear();
  },
};

export const factStore = {
  add(fact: Fact): void {
    store.facts.set(fact.id, fact);
  },
  get(id: string): Fact | undefined {
    return store.facts.get(id);
  },
  getAll(): Fact[] {
    return Array.from(store.facts.values());
  },
  getByFileId(fileId: string): Fact[] {
    return Array.from(store.facts.values()).filter((f) => f.fileId === fileId);
  },
  clear(): void {
    store.facts.clear();
  },
};

export const contradictionStore = {
  add(contradiction: Contradiction): void {
    store.contradictions.set(contradiction.id, contradiction);
  },
  get(id: string): Contradiction | undefined {
    return store.contradictions.get(id);
  },
  getAll(): Contradiction[] {
    return Array.from(store.contradictions.values());
  },
  clear(): void {
    store.contradictions.clear();
  },
};

export const configStore = {
  get(): LLMConfig {
    return { ...store.llmConfig };
  },
  update(config: Partial<LLMConfig>): void {
    store.llmConfig = { ...store.llmConfig, ...config };
  },
};