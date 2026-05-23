export interface UploadedFile {
  id: string;
  name: string;
  size: number;
  status: 'pending' | 'parsing' | 'parsed' | 'error';
  text?: string;
  pages?: number;
}

export interface Fact {
  id: string;
  fileId: string;
  who: string;
  when: string;
  what: string;
  evidence: string;
  sourceFile: string;
  sourceType: 'indictment' | 'witness' | 'contract';
  witnessName?: string;
  pageReference?: string;
  originalText: string;
}

export interface Contradiction {
  id: string;
  type: 'time' | 'location' | 'event';
  description: string;
  factA: {
    id: string;
    who: string;
    when: string;
    what: string;
    witnessName: string;
  };
  factB: {
    id: string;
    who: string;
    when: string;
    what: string;
    witnessName: string;
  };
  severity: 'high' | 'medium' | 'low';
}

export interface RebuttalRequest {
  contradictionId: string;
  targetWitness: 'A' | 'B';
}

export interface RebuttalResult {
  contradictionId: string;
  targetWitness: 'A' | 'B';
  speech: string;
  generatedAt: string;
}

export interface LLMConfig {
  endpoint: string;
  apiKey: string;
  model: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}