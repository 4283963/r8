import express, { type Request, type Response } from 'express';
import multer from 'multer';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pdfParse from 'pdf-parse';
import { fileStore, factStore, contradictionStore, configStore } from '../repositories/store.js';
import { extractFacts, detectContradictions, generateRebuttal } from '../services/llmService.js';
import { taskQueue } from '../services/taskQueue.js';
import type { UploadedFile, Fact, Contradiction, LLMConfig, RebuttalRequest } from '../shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const uploadDir = path.join(__dirname, '..', '..', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadDir);
  },
  filename: (_req, _file, cb) => {
    cb(null, `${randomUUID()}-${_file.originalname}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'));
    }
  },
});

const router = express.Router();

router.post('/upload', upload.array('files', 20), (req: Request, res: Response) => {
  try {
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      res.status(400).json({ success: false, error: 'No files uploaded' });
      return;
    }

    const uploaded: UploadedFile[] = files.map((f) => {
      const file: UploadedFile = {
        id: randomUUID(),
        name: f.originalname,
        size: f.size,
        status: 'pending',
      };
      fileStore.add(file);
      return file;
    });

    res.json({ success: true, files: uploaded });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/parse', async (req: Request, res: Response) => {
  try {
    const { fileIds } = req.body as { fileIds?: string[] };
    const files = fileIds
      ? fileIds.map((id) => fileStore.get(id)).filter(Boolean) as UploadedFile[]
      : fileStore.getAll().filter((f) => f.status === 'pending');

    if (files.length === 0) {
      res.json({ success: true, results: [] });
      return;
    }

    const results: Array<{ fileId: string; text: string; pages: number }> = [];

    for (const file of files) {
      fileStore.update(file.id, { status: 'parsing' });

      try {
        const filePath = path.join(uploadDir, `${file.id}-${file.name}`);
        if (fs.existsSync(filePath)) {
          const dataBuffer = fs.readFileSync(filePath);
          const pdfData = await pdfParse(dataBuffer);

          fileStore.update(file.id, {
            status: 'parsed',
            text: pdfData.text,
            pages: pdfData.numpages,
          });

          results.push({
            fileId: file.id,
            text: pdfData.text.substring(0, 200),
            pages: pdfData.numpages,
          });
        } else {
          fileStore.update(file.id, { status: 'error' });
        }
      } catch {
        fileStore.update(file.id, { status: 'error' });
      }
    }

    res.json({ success: true, results });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/extract', async (req: Request, res: Response) => {
  try {
    const { fileIds } = req.body as { fileIds?: string[] };
    const files = fileIds
      ? fileIds.map((id) => fileStore.get(id)).filter(Boolean) as UploadedFile[]
      : fileStore.getAll().filter((f) => f.status === 'parsed');

    if (files.length === 0) {
      res.json({ success: true, facts: [], taskId: null });
      return;
    }

    const task = taskQueue.submit(
      'extract-facts',
      async (ctx) => {
        const allFacts: Fact[] = [];

        for (let i = 0; i < files.length; i++) {
          if (ctx.signal.aborted) break;

          const file = files[i];
          if (!file.text) continue;

          ctx.updateProgress(i, files.length, `正在分析: ${file.name}`);

          try {
            const facts = await extractFacts(file.id, file.text, file.name, ctx);
            for (const fact of facts) {
              factStore.add(fact);
              allFacts.push(fact);
            }
          } catch (err) {
            console.warn(`File ${file.name} extraction failed:`, err);
          }

          ctx.updateProgress(i + 1, files.length, `已完成: ${file.name}`);
        }

        return { success: true, data: allFacts };
      },
      {
        onPartialResult: (_task, partial) => {
          const facts = partial as Fact[];
          for (const f of facts) {
            factStore.add(f);
          }
        },
      }
    );

    res.json({
      success: true,
      taskId: task.id,
      message: 'Extraction task started',
      facts: [],
    });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.get('/extract/stream/:taskId', (req: Request, res: Response) => {
  const { taskId } = req.params;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const task = taskQueue.getTask(taskId);
  if (!task) {
    res.write(`data: ${JSON.stringify({ type: 'error', message: 'Task not found' })}\n\n`);
    res.end();
    return;
  }

  res.write(`data: ${JSON.stringify({ type: 'status', task: { id: task.id, status: task.status, progress: task.progress } })}\n\n`);

  const sendEvent = (type: string, data: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
  };

  const offProgress = (t: typeof task, progress: typeof task.progress) => {
    if (t.id === taskId) {
      sendEvent('progress', { progress });
    }
  };
  const offPartial = (t: typeof task, partial: unknown) => {
    if (t.id === taskId) {
      sendEvent('partial', { data: partial });
    }
  };
  const offCompleted = (t: typeof task, result: unknown) => {
    if (t.id === taskId) {
      sendEvent('completed', { result });
      res.end();
      taskQueue.off('progress', offProgress);
      taskQueue.off('partial', offPartial);
      taskQueue.off('completed', offCompleted);
      taskQueue.off('failed', offFailed);
    }
  };
  const offFailed = (t: typeof task, error: unknown) => {
    if (t.id === taskId) {
      sendEvent('failed', { error });
      res.end();
      taskQueue.off('progress', offProgress);
      taskQueue.off('partial', offPartial);
      taskQueue.off('completed', offCompleted);
      taskQueue.off('failed', offFailed);
    }
  };

  taskQueue.on('progress', offProgress);
  taskQueue.on('partial', offPartial);
  taskQueue.on('completed', offCompleted);
  taskQueue.on('failed', offFailed);

  if (task.status === 'completed') {
    sendEvent('completed', { result: task.result });
    res.end();
    return;
  }
  if (task.status === 'failed') {
    sendEvent('failed', { error: task.result?.error });
    res.end();
    return;
  }

  req.on('close', () => {
    taskQueue.off('progress', offProgress);
    taskQueue.off('partial', offPartial);
    taskQueue.off('completed', offCompleted);
    taskQueue.off('failed', offFailed);
  });
});

router.get('/tasks/:id', (_req: Request, res: Response) => {
  try {
    const { id } = _req.params;
    const task = taskQueue.getTask(id);
    if (!task) {
      res.status(404).json({ success: false, error: 'Task not found' });
      return;
    }
    res.json({ success: true, task });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.delete('/tasks/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const cancelled = taskQueue.cancel(id);
    res.json({ success: cancelled, cancelled });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.get('/evidence-chain', (_req: Request, res: Response) => {
  try {
    const facts = factStore.getAll();
    const sorted = facts.sort((a, b) => {
      const parseDate = (s: string) => {
        const m = s.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
        if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
        return 0;
      };
      return parseDate(a.when) - parseDate(b.when);
    });
    res.json({ success: true, chain: sorted });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/detect-contradictions', async (_req: Request, res: Response) => {
  try {
    const facts = factStore.getAll();

    const task = taskQueue.submit(
      'detect-contradictions',
      async (ctx) => {
        const results = await detectContradictions(facts, ctx);

        const contradictions: Contradiction[] = (results as Array<Record<string, unknown>>).map((r, idx) => ({
          id: String(r.id) || `contradiction-${idx}`,
          type: (r.type as 'time' | 'location' | 'event') || 'event',
          description: String(r.description || ''),
          factA: {
            id: String((r.factA as Record<string, unknown>)?.id || ''),
            who: String((r.factA as Record<string, unknown>)?.who || ''),
            when: String((r.factA as Record<string, unknown>)?.when || ''),
            what: String((r.factA as Record<string, unknown>)?.what || ''),
            witnessName: String((r.factA as Record<string, unknown>)?.witnessName || ''),
          },
          factB: {
            id: String((r.factB as Record<string, unknown>)?.id || ''),
            who: String((r.factB as Record<string, unknown>)?.who || ''),
            when: String((r.factB as Record<string, unknown>)?.when || ''),
            what: String((r.factB as Record<string, unknown>)?.what || ''),
            witnessName: String((r.factB as Record<string, unknown>)?.witnessName || ''),
          },
          severity: (r.severity as 'high' | 'medium' | 'low') || 'medium',
        }));

        for (const c of contradictions) {
          contradictionStore.add(c);
        }

        return { success: true, data: contradictions };
      }
    );

    res.json({
      success: true,
      taskId: task.id,
      message: 'Contradiction detection task started',
      contradictions: [],
    });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.get('/detect-contradictions/stream/:taskId', (req: Request, res: Response) => {
  const { taskId } = req.params;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const task = taskQueue.getTask(taskId);
  if (!task) {
    res.write(`data: ${JSON.stringify({ type: 'error', message: 'Task not found' })}\n\n`);
    res.end();
    return;
  }

  res.write(`data: ${JSON.stringify({ type: 'status', task: { id: task.id, status: task.status, progress: task.progress } })}\n\n`);

  const sendEvent = (type: string, data: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
  };

  const offProgress = (t: typeof task, progress: typeof task.progress) => {
    if (t.id === taskId) sendEvent('progress', { progress });
  };
  const offCompleted = (t: typeof task, result: unknown) => {
    if (t.id === taskId) {
      sendEvent('completed', { result });
      res.end();
      cleanup();
    }
  };
  const offFailed = (t: typeof task, error: unknown) => {
    if (t.id === taskId) {
      sendEvent('failed', { error });
      res.end();
      cleanup();
    }
  };

  const cleanup = () => {
    taskQueue.off('progress', offProgress);
    taskQueue.off('completed', offCompleted);
    taskQueue.off('failed', offFailed);
  };

  taskQueue.on('progress', offProgress);
  taskQueue.on('completed', offCompleted);
  taskQueue.on('failed', offFailed);

  if (task.status === 'completed') {
    sendEvent('completed', { result: task.result });
    res.end();
    return;
  }
  if (task.status === 'failed') {
    sendEvent('failed', { error: task.result?.error });
    res.end();
    return;
  }

  req.on('close', cleanup);
});

router.get('/contradictions', (_req: Request, res: Response) => {
  try {
    const contradictions = contradictionStore.getAll();
    res.json({ success: true, contradictions });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/generate-rebuttal', async (req: Request, res: Response) => {
  try {
    const { contradictionId, targetWitness } = req.body as RebuttalRequest;

    if (!contradictionId || !targetWitness) {
      res.status(400).json({ success: false, error: 'Missing contradictionId or targetWitness' });
      return;
    }

    const contradiction = contradictionStore.get(contradictionId);
    if (!contradiction) {
      res.status(404).json({ success: false, error: 'Contradiction not found' });
      return;
    }

    const task = taskQueue.submit(
      'generate-rebuttal',
      async (ctx) => {
        ctx.updateProgress(0, 1, `正在为${targetWitness === 'A' ? contradiction.factA.witnessName : contradiction.factB.witnessName}生成反驳词`);

        const speech = await generateRebuttal(contradiction, targetWitness, ctx.signal);

        ctx.updateProgress(1, 1, '反驳词生成完成');

        return {
          success: true,
          data: {
            contradictionId,
            targetWitness,
            speech,
            generatedAt: new Date().toISOString(),
          },
        };
      }
    );

    res.json({
      success: true,
      taskId: task.id,
      message: 'Rebuttal generation task started',
    });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.get('/generate-rebuttal/stream/:taskId', (req: Request, res: Response) => {
  const { taskId } = req.params;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const task = taskQueue.getTask(taskId);
  if (!task) {
    res.write(`data: ${JSON.stringify({ type: 'error', message: 'Task not found' })}\n\n`);
    res.end();
    return;
  }

  res.write(`data: ${JSON.stringify({ type: 'status', task: { id: task.id, status: task.status, progress: task.progress } })}\n\n`);

  const sendEvent = (type: string, data: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
  };

  const offProgress = (t: typeof task, progress: typeof task.progress) => {
    if (t.id === taskId) sendEvent('progress', { progress });
  };
  const offCompleted = (t: typeof task, result: unknown) => {
    if (t.id === taskId) {
      sendEvent('completed', { result });
      res.end();
      cleanup();
    }
  };
  const offFailed = (t: typeof task, error: unknown) => {
    if (t.id === taskId) {
      sendEvent('failed', { error });
      res.end();
      cleanup();
    }
  };

  const cleanup = () => {
    taskQueue.off('progress', offProgress);
    taskQueue.off('completed', offCompleted);
    taskQueue.off('failed', offFailed);
  };

  taskQueue.on('progress', offProgress);
  taskQueue.on('completed', offCompleted);
  taskQueue.on('failed', offFailed);

  if (task.status === 'completed') {
    sendEvent('completed', { result: task.result });
    res.end();
    return;
  }
  if (task.status === 'failed') {
    sendEvent('failed', { error: task.result?.error });
    res.end();
    return;
  }

  req.on('close', cleanup);
});

router.get('/files', (_req: Request, res: Response) => {
  try {
    const files = fileStore.getAll();
    res.json({ success: true, files });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.get('/config/llm', (_req: Request, res: Response) => {
  try {
    const config = configStore.get();
    res.json({ success: true, config });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.put('/config/llm', (req: Request, res: Response) => {
  try {
    const config = req.body as Partial<LLMConfig>;
    configStore.update(config);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.delete('/files/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const file = fileStore.get(id);
    if (file) {
      const filePath = path.join(uploadDir, `${id}-${file.name}`);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      factStore.getAll()
        .filter((f) => f.fileId === id)
        .forEach((f) => factStore['delete']?.(f.id));
      fileStore['delete']?.(id);
    }
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

export default router;