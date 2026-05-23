export interface StreamProgress {
  current: number;
  total: number;
  message: string;
  percent: number;
}

export interface StreamEvent {
  type: 'status' | 'progress' | 'partial' | 'completed' | 'failed' | 'error';
  progress?: StreamProgress;
  data?: unknown;
  result?: { success: boolean; data?: unknown; error?: string };
  error?: string;
  task?: { id: string; status: string; progress: StreamProgress };
}

export class EventStreamClient {
  private eventSource: EventSource | null = null;
  private listeners: Map<string, Set<(data: unknown) => void>> = new Map();

  connect(url: string): void {
    this.close();
    this.eventSource = new EventSource(url);

    this.eventSource.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data) as StreamEvent;
        this.emit(parsed.type, parsed);
      } catch (err) {
        console.warn('Failed to parse SSE message:', err);
      }
    };

    this.eventSource.onerror = (err) => {
      console.warn('SSE error:', err);
      this.emit('error', err);
    };
  }

  close(): void {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
  }

  on(type: string, callback: (data: unknown) => void): void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type)!.add(callback);
  }

  off(type: string, callback: (data: unknown) => void): void {
    this.listeners.get(type)?.delete(callback);
  }

  private emit(type: string, data: unknown): void {
    this.listeners.get(type)?.forEach((cb) => cb(data));
  }
}

export const streamClient = new EventStreamClient();