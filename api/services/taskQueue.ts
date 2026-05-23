import { randomUUID } from 'crypto';
import { EventEmitter } from 'events';

export type TaskStatus = 'queued' | 'processing' | 'completed' | 'failed';

export interface TaskProgress {
  current: number;
  total: number;
  message: string;
  percent: number;
}

export interface TaskResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface Task<T = unknown> {
  id: string;
  type: string;
  status: TaskStatus;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  progress: TaskProgress;
  result?: TaskResult<T>;
  partialResults: unknown[];
}

export interface TaskHandlers {
  onProgress?: (task: Task, progress: TaskProgress) => void;
  onPartialResult?: (task: Task, partial: unknown) => void;
  onComplete?: (task: Task, result: TaskResult) => void;
  onError?: (task: Task, error: string) => void;
}

type TaskFn = (ctx: TaskContext) => Promise<TaskResult>;

export interface TaskContext {
  task: Task;
  updateProgress: (current: number, total: number, message?: string) => void;
  emitPartial: (data: unknown) => void;
  signal: AbortSignal;
}

interface QueueEntry {
  task: Task;
  fn: TaskFn;
  handlers: TaskHandlers;
  abortController: AbortController;
}

class TaskQueue extends EventEmitter {
  private queue: QueueEntry[] = [];
  private running = new Map<string, QueueEntry>();
  private maxConcurrent = 3;
  private taskTimeoutMs = 120_000;

  setMaxConcurrent(n: number): void {
    this.maxConcurrent = n;
  }

  getTask(id: string): Task | undefined {
    const running = this.running.get(id);
    if (running) return running.task;
    const queued = this.queue.find((e) => e.task.id === id);
    if (queued) return queued.task;
    return undefined;
  }

  getAllTasks(): Task[] {
    return [
      ...this.queue.map((e) => e.task),
      ...Array.from(this.running.values()).map((e) => e.task),
    ];
  }

  submit<T>(type: string, fn: TaskFn, handlers: TaskHandlers = {}): Task<T> {
    const task: Task = {
      id: randomUUID(),
      type,
      status: 'queued',
      createdAt: Date.now(),
      progress: { current: 0, total: 0, message: '排队中', percent: 0 },
      partialResults: [],
    };

    const entry: QueueEntry = {
      task,
      fn,
      handlers,
      abortController: new AbortController(),
    };

    this.queue.push(entry);
    this.emit('queued', task);
    handlers.onProgress?.(task, task.progress);

    this.processQueue();

    return task as Task<T>;
  }

  cancel(id: string): boolean {
    const queuedIdx = this.queue.findIndex((e) => e.task.id === id);
    if (queuedIdx >= 0) {
      const [entry] = this.queue.splice(queuedIdx, 1);
      entry.task.status = 'failed';
      entry.task.completedAt = Date.now();
      entry.handlers.onError?.(entry.task, 'Task cancelled');
      this.emit('cancelled', entry.task);
      return true;
    }

    const running = this.running.get(id);
    if (running) {
      running.abortController.abort();
      return true;
    }

    return false;
  }

  private async processQueue(): Promise<void> {
    while (this.running.size < this.maxConcurrent && this.queue.length > 0) {
      const entry = this.queue.shift();
      if (!entry) break;

      this.running.set(entry.task.id, entry);
      this.runTask(entry);
    }
  }

  private async runTask(entry: QueueEntry): Promise<void> {
    const { task, fn, handlers, abortController } = entry;
    task.status = 'processing';
    task.startedAt = Date.now();
    this.emit('started', task);
    handlers.onProgress?.(task, task.progress);

    const timeout = setTimeout(() => {
      abortController.abort();
    }, this.taskTimeoutMs);

    try {
      const ctx: TaskContext = {
        task,
        updateProgress: (current: number, total: number, message?: string) => {
          task.progress = {
            current,
            total,
            message: message || task.progress.message,
            percent: total > 0 ? Math.round((current / total) * 100) : 0,
          };
          handlers.onProgress?.(task, task.progress);
          this.emit('progress', task, task.progress);
        },
        emitPartial: (data: unknown) => {
          task.partialResults.push(data);
          handlers.onPartialResult?.(task, data);
          this.emit('partial', task, data);
        },
        signal: abortController.signal,
      };

      const result = await fn(ctx);
      clearTimeout(timeout);

      task.status = result.success ? 'completed' : 'failed';
      task.completedAt = Date.now();
      task.result = result;

      if (result.success) {
        handlers.onComplete?.(task, result);
        this.emit('completed', task, result);
      } else {
        handlers.onError?.(task, result.error || 'Unknown error');
        this.emit('failed', task, result.error);
      }
    } catch (err) {
      clearTimeout(timeout);
      task.status = 'failed';
      task.completedAt = Date.now();
      const errorMsg = err instanceof Error ? err.message : String(err);
      task.result = { success: false, error: errorMsg };
      handlers.onError?.(task, errorMsg);
      this.emit('failed', task, errorMsg);
    } finally {
      this.running.delete(task.id);
      this.processQueue();
    }
  }
}

export const taskQueue = new TaskQueue();
taskQueue.setMaxListeners(50);