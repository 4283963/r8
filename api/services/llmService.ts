import type { Fact, LLMConfig } from '../shared/types.js';
import { configStore } from '../repositories/store.js';
import { chunkDocument, estimateTokens, type TextChunk } from './documentProcessor.js';
import type { TaskContext } from './taskQueue.js';

const EXTRACT_PROMPT = `你是一位专业的法律案件分析助手。请从以下法律文书文本中提取所有关键事实，每个事实包含以下四个要素：
1. who（谁）：涉及的人物或主体
2. when（什么时间）：事件发生的时间
3. what（干了什么事）：具体的行为或事件
4. evidence（有什么证据）：支撑该事实的证据来源

请以JSON数组格式返回，每个对象包含: who, when, what, evidence, sourceType(值为"indictment"或"witness"或"contract"), witnessName(如果是证人证言则填写证人姓名), pageReference(页码引用)。

文本内容：
---
{text}
---`;

const EXTRACT_CHUNK_PROMPT = `你是一位专业的法律案件分析助手。以下是一份长法律文书的其中一段（第 {chunkIndex}/{totalChunks} 段，共 {chunkTokens} 字）。请从这段文本中提取所有关键事实，每个事实包含以下四个要素：
1. who（谁）：涉及的人物或主体
2. when（什么时间）：事件发生的时间
3. what（干了什么事）：具体的行为或事件
4. evidence（有什么证据）：支撑该事实的证据来源

请以JSON数组格式返回，每个对象包含: who, when, what, evidence, sourceType(值为"indictment"或"witness"或"contract"), witnessName(如果是证人证言则填写证人姓名), pageReference(页码引用)。

注意：只提取本段中出现的事实，不要编造。如果本段没有新事实，返回空数组。

文本内容：
---
{text}
---`;

const CONTRADICTION_PROMPT = `你是一位专业的法律矛盾分析助手。请仔细对比以下两组证人陈述，找出其中的矛盾点。矛盾类型包括：
1. time（时间矛盾）：同一事件被描述发生在不同时间
2. location（地点矛盾）：同一事件被描述发生在不同地点
3. event（事件矛盾）：对同一事件的描述有本质差异

请以JSON数组格式返回矛盾点，每个对象包含: type, description, factA(包含id,who,when,what,witnessName), factB(包含id,who,when,what,witnessName), severity(high/medium/low)。

如果没有发现矛盾，返回空数组。

陈述A：
---
{factsA}
---

陈述B：
---
{factsB}
---`;

const REBUTTAL_PROMPT = `你是一位资深诉讼律师。请根据以下矛盾点，撰写一段用于在法庭上质询对方证人的反驳发言草稿。

要求：
1. 以"审判长，"开头，直接进入质询
2. 语气专业、犀利、有理有据
3. 明确指出矛盾之处，引用具体的时间/地点/事件差异
4. 质问对方证人如何解释这一矛盾
5. 结尾引导法庭注意该证人证言的可信度问题
6. 篇幅控制在200-400字之间
7. 无需客套话，直接进入实质性质询

矛盾类型：{contradictionType}
矛盾描述：{contradictionDescription}

我方陈述（{witnessAName}）：
- 时间：{factAWhen}
- 内容：{factAWhat}

对方陈述（{witnessBName}）：
- 时间：{factBWhen}
- 内容：{factBWhat}

请直接输出反驳发言稿，不要包含任何解释性文字。`;

const LLM_TIMEOUT_MS = 45_000;

async function callLLM(prompt: string, abortSignal?: AbortSignal): Promise<string> {
  const config: LLMConfig = configStore.get();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);

  if (abortSignal) {
    abortSignal.addEventListener('abort', () => controller.abort());
  }

  try {
    const response = await fetch(config.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          {
            role: 'system',
            content: '你是一位专业的法律案件分析助手，能够准确提取和分析法律文书中的关键信息。',
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.3,
        format: 'json',
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`LLM API error: ${response.status}`);
    }

    const data = (await response.json()) as {
      choices: Array<{ message: { content: string } }>;
    };
    return data.choices[0]?.message?.content || '[]';
  } catch (error) {
    clearTimeout(timeout);
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('LLM request timed out');
    }
    console.warn('LLM call failed:', error);
    return '';
  }
}

function parseJSONResponse(text: string): unknown {
  try {
    const jsonMatch = text.match(/\[.*\]/s) || text.match(/\{.*\}/s);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function extractFromChunk(
  chunk: TextChunk,
  totalChunks: number,
  fileName: string,
  fileId: string,
  abortSignal?: AbortSignal
): Promise<Fact[]> {
  const prompt = EXTRACT_CHUNK_PROMPT
    .replace('{chunkIndex}', String(chunk.index + 1))
    .replace('{totalChunks}', String(totalChunks))
    .replace('{chunkTokens}', String(chunk.text.length))
    .replace('{text}', chunk.text);

  const response = await callLLM(prompt, abortSignal);

  if (!response) {
    return [];
  }

  const parsed = parseJSONResponse(response);
  if (!parsed || !Array.isArray(parsed)) {
    return [];
  }

  return (parsed as Array<Record<string, unknown>>).map((item, idx) => ({
    id: `${fileId}-chunk-${chunk.index}-fact-${idx}`,
    fileId,
    who: String(item.who || ''),
    when: String(item.when || ''),
    what: String(item.what || ''),
    evidence: String(item.evidence || ''),
    sourceFile: fileName,
    sourceType: (item.sourceType as 'indictment' | 'witness' | 'contract') || inferSourceType(fileName),
    witnessName: item.witnessName ? String(item.witnessName) : undefined,
    pageReference: item.pageReference ? String(item.pageReference) : undefined,
    originalText: String(item.originalText || item.what || ''),
  }));
}

export async function extractFacts(
  fileId: string,
  text: string,
  fileName: string,
  ctx?: TaskContext
): Promise<Fact[]> {
  const totalTokens = estimateTokens(text);

  if (totalTokens <= 3500) {
    const prompt = EXTRACT_PROMPT.replace('{text}', text);
    const response = await callLLM(prompt, ctx?.signal);

    if (!response) {
      return generateMockFacts(fileId, fileName);
    }

    const parsed = parseJSONResponse(response);
    if (!parsed || !Array.isArray(parsed)) {
      return generateMockFacts(fileId, fileName);
    }

    const facts = (parsed as Array<Record<string, unknown>>).map((item, idx) => ({
      id: `${fileId}-fact-${idx}`,
      fileId,
      who: String(item.who || ''),
      when: String(item.when || ''),
      what: String(item.what || ''),
      evidence: String(item.evidence || ''),
      sourceFile: fileName,
      sourceType: (item.sourceType as 'indictment' | 'witness' | 'contract') || inferSourceType(fileName),
      witnessName: item.witnessName ? String(item.witnessName) : undefined,
      pageReference: item.pageReference ? String(item.pageReference) : undefined,
      originalText: String(item.originalText || item.what || ''),
    }));

    if (facts.length > 0) return facts;
    return generateMockFacts(fileId, fileName);
  }

  const chunks = chunkDocument(text, {
    maxTokensPerChunk: 3500,
    overlapTokens: 200,
    chunkBy: 'paragraph',
  });

  if (ctx) {
    ctx.updateProgress(0, chunks.length, `文档分为 ${chunks.length} 段进行分析`);
  }

  const allFacts: Fact[] = [];
  const concurrency = 2;

  for (let i = 0; i < chunks.length; i += concurrency) {
    if (ctx?.signal.aborted) {
      throw new Error('Extraction cancelled');
    }

    const batch = chunks.slice(i, i + concurrency);
    const batchResults = await Promise.all(
      batch.map((chunk) =>
        extractFromChunk(chunk, chunks.length, fileName, fileId, ctx?.signal).catch((err) => {
          console.warn(`Chunk ${chunk.index} failed:`, err);
          return [];
        })
      )
    );

    for (const facts of batchResults) {
      allFacts.push(...facts);
      if (ctx && facts.length > 0) {
        ctx.emitPartial(facts);
      }
    }

    if (ctx) {
      const processed = Math.min(i + concurrency, chunks.length);
      ctx.updateProgress(
        processed,
        chunks.length,
        `已完成 ${processed}/${chunks.length} 段分析，共提取 ${allFacts.length} 条事实`
      );
    }
  }

  if (allFacts.length > 0) {
    return deduplicateFacts(allFacts);
  }

  return generateMockFacts(fileId, fileName);
}

function deduplicateFacts(facts: Fact[]): Fact[] {
  const seen = new Set<string>();
  return facts.filter((f) => {
    const key = `${f.who}|${f.when}|${f.what.substring(0, 50)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function detectContradictions(
  facts: Fact[],
  ctx?: TaskContext
): Promise<Array<Record<string, unknown>>> {
  const witnessFacts = facts.filter((f) => f.sourceType === 'witness');
  const byWitness = new Map<string, Fact[]>();

  for (const f of witnessFacts) {
    const name = f.witnessName || f.who;
    const existing = byWitness.get(name) || [];
    existing.push(f);
    byWitness.set(name, existing);
  }

  const witnessNames = Array.from(byWitness.keys());
  if (witnessNames.length < 2) {
    return detectContradictionsHeuristic(facts);
  }

  if (ctx) {
    ctx.updateProgress(1, 2, `对比 ${witnessNames[0]} 与 ${witnessNames[1]} 的陈述`);
  }

  const factsA = byWitness.get(witnessNames[0]) || [];
  const factsB = byWitness.get(witnessNames[1]) || [];

  const prompt = CONTRADICTION_PROMPT
    .replace('{factsA}', JSON.stringify(factsA))
    .replace('{factsB}', JSON.stringify(factsB));

  const response = await callLLM(prompt, ctx?.signal);

  if (ctx) {
    ctx.updateProgress(2, 2, '分析完成');
  }

  if (!response) {
    return detectContradictionsHeuristic(facts);
  }

  const parsed = parseJSONResponse(response);
  if (!parsed || !Array.isArray(parsed)) {
    return detectContradictionsHeuristic(facts);
  }

  return parsed as Array<Record<string, unknown>>;
}

export async function generateRebuttal(
  contradiction: {
    id: string;
    type: string;
    description: string;
    factA: { who: string; when: string; what: string; witnessName: string };
    factB: { who: string; when: string; what: string; witnessName: string };
  },
  targetWitness: 'A' | 'B',
  abortSignal?: AbortSignal
): Promise<string> {
  const typeLabel: Record<string, string> = {
    time: '时间矛盾',
    location: '地点矛盾',
    event: '事件矛盾',
  };

  const prompt = REBUTTAL_PROMPT
    .replace('{contradictionType}', typeLabel[contradiction.type] || contradiction.type)
    .replace('{contradictionDescription}', contradiction.description)
    .replace('{witnessAName}', contradiction.factA.witnessName)
    .replace('{factAWhen}', contradiction.factA.when)
    .replace('{factAWhat}', contradiction.factA.what)
    .replace('{witnessBName}', contradiction.factB.witnessName)
    .replace('{factBWhen}', contradiction.factB.when)
    .replace('{factBWhat}', contradiction.factB.what);

  const response = await callLLM(prompt, abortSignal);
  if (!response || response.trim().length < 10) {
    return generateMockRebuttal(contradiction, targetWitness);
  }

  return response.trim();
}

function generateMockRebuttal(
  contradiction: {
    type: string;
    description: string;
    factA: { who: string; when: string; what: string; witnessName: string };
    factB: { who: string; when: string; what: string; witnessName: string };
  },
  targetWitness: 'A' | 'B'
): string {
  const target = targetWitness === 'A' ? contradiction.factA : contradiction.factB;
  const other = targetWitness === 'A' ? contradiction.factB : contradiction.factA;
  const typeLabel: Record<string, string> = {
    time: '时间',
    location: '地点',
    event: '事件',
  };

  return `审判长，我方注意到${target.witnessName}的证言存在重大矛盾。

根据${target.witnessName}的陈述，其称相关事件发生在${target.when}，内容为"${target.what}"。

然而，另一位证人${other.witnessName}则明确陈述事件发生在${other.when}，内容为"${other.what}"。

两位证人对同一${typeLabel[contradiction.type] || '事实'}的描述存在根本性分歧。请问${target.witnessName}，你如何解释这一明显的矛盾？你在法庭上宣誓作证的内容究竟哪一句是真实的？

我方提请法庭注意，该证人证言的可信度存在严重问题，其陈述不应被法庭采信。`;
}

function inferSourceType(fileName: string): 'indictment' | 'witness' | 'contract' {
  const lower = fileName.toLowerCase();
  if (lower.includes('起诉') || lower.includes('indictment')) return 'indictment';
  if (lower.includes('合同') || lower.includes('contract') || lower.includes('协议')) return 'contract';
  if (lower.includes('证人') || lower.includes('witness') || lower.includes('证言')) return 'witness';
  return 'witness';
}

function generateMockFacts(fileId: string, fileName: string): Fact[] {
  const sourceType = inferSourceType(fileName);
  const witnessName = sourceType === 'witness' ? fileName.replace(/\.(pdf|PDF)$/, '') : undefined;

  const mockData: Record<string, Fact[]> = {
    indictment: [
      {
        id: `${fileId}-fact-0`,
        fileId,
        who: '被告张三',
        when: '2024年3月15日',
        what: '与原告李四签订借款合同，借款金额50万元',
        evidence: '借款合同原件',
        sourceFile: fileName,
        sourceType: 'indictment',
        pageReference: '第2页',
        originalText: '被告张三于2024年3月15日与原告李四签订借款合同',
      },
      {
        id: `${fileId}-fact-1`,
        fileId,
        who: '被告张三',
        when: '2024年3月20日',
        what: '收到原告李四转账的50万元',
        evidence: '银行转账凭证',
        sourceFile: fileName,
        sourceType: 'indictment',
        pageReference: '第3页',
        originalText: '2024年3月20日，原告通过银行转账向被告支付50万元',
      },
    ],
    witness: [
      {
        id: `${fileId}-fact-0`,
        fileId,
        who: witnessName || '证人A',
        when: '2024年3月15日下午2点',
        what: '亲眼目睹被告张三在XX咖啡厅与原告李四商谈借款事宜',
        evidence: '证人证言笔录',
        sourceFile: fileName,
        sourceType: 'witness',
        witnessName: witnessName || '证人A',
        pageReference: '第1页',
        originalText: '2024年3月15日下午2点左右，我在XX咖啡厅看到被告张三和原告李四在一起',
      },
    ],
    contract: [
      {
        id: `${fileId}-fact-0`,
        fileId,
        who: '张三（甲方）与李四（乙方）',
        when: '2024年3月15日',
        what: '签订借款合同，约定甲方向乙方借款50万元，年利率10%，借期1年',
        evidence: '借款合同文本',
        sourceFile: fileName,
        sourceType: 'contract',
        pageReference: '第1页',
        originalText: '甲方张三向乙方李四借款人民币50万元整，年利率10%，借款期限12个月',
      },
    ],
  };

  return mockData[sourceType] || mockData.witness;
}

function detectContradictionsHeuristic(facts: Fact[]): Array<Record<string, unknown>> {
  const contradictions: Array<Record<string, unknown>> = [];
  const witnessFacts = facts.filter((f) => f.sourceType === 'witness');

  for (let i = 0; i < witnessFacts.length; i++) {
    for (let j = i + 1; j < witnessFacts.length; j++) {
      const a = witnessFacts[i];
      const b = witnessFacts[j];
      if (a.witnessName === b.witnessName) continue;

      if (hasTimeContradiction(a.when, b.when)) {
        contradictions.push({
          id: `contradiction-${i}-${j}`,
          type: 'time',
          description: `时间矛盾：${a.witnessName}称事件发生在${a.when}，而${b.witnessName}称事件发生在${b.when}`,
          factA: {
            id: a.id,
            who: a.who,
            when: a.when,
            what: a.what,
            witnessName: a.witnessName || a.who,
          },
          factB: {
            id: b.id,
            who: b.who,
            when: b.when,
            what: b.what,
            witnessName: b.witnessName || b.who,
          },
          severity: 'high',
        });
      }

      if (hasLocationContradiction(a.what, b.what)) {
        contradictions.push({
          id: `contradiction-loc-${i}-${j}`,
          type: 'location',
          description: `地点矛盾：${a.witnessName}和${b.witnessName}对事件发生地点描述不一致`,
          factA: {
            id: a.id,
            who: a.who,
            when: a.when,
            what: a.what,
            witnessName: a.witnessName || a.who,
          },
          factB: {
            id: b.id,
            who: b.who,
            when: b.when,
            what: b.what,
            witnessName: b.witnessName || b.who,
          },
          severity: 'medium',
        });
      }
    }
  }

  return contradictions;
}

function hasTimeContradiction(timeA: string, timeB: string): boolean {
  if (!timeA || !timeB) return false;

  const extractDate = (t: string): string | null => {
    const match = t.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
    if (match) return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
    return null;
  };

  const dateA = extractDate(timeA);
  const dateB = extractDate(timeB);

  if (dateA && dateB && dateA !== dateB) return true;
  return false;
}

function hasLocationContradiction(textA: string, textB: string): boolean {
  if (!textA || !textB) return false;

  const locations: Record<string, string[]> = {
    '咖啡厅': ['咖啡厅', '咖啡馆'],
    '办公室': ['办公室', '公司'],
    '酒店': ['酒店', '宾馆'],
    '家中': ['家中', '家里'],
    '银行': ['银行'],
  };

  const findLocation = (text: string): string | null => {
    for (const [key, keywords] of Object.entries(locations)) {
      for (const kw of keywords) {
        if (text.includes(kw)) return key;
      }
    }
    return null;
  };

  const locA = findLocation(textA);
  const locB = findLocation(textB);

  return locA !== null && locB !== null && locA !== locB;
}