export interface TextChunk {
  id: string;
  index: number;
  text: string;
  charStart: number;
  charEnd: number;
  tokenEstimate: number;
}

export interface ChunkOptions {
  maxTokensPerChunk: number;
  overlapTokens: number;
  chunkBy: 'paragraph' | 'sentence' | 'char';
}

const DEFAULT_OPTIONS: ChunkOptions = {
  maxTokensPerChunk: 3500,
  overlapTokens: 200,
  chunkBy: 'paragraph',
};

function estimateTokens(text: string): number {
  const chineseChars = text.match(/[\u4e00-\u9fff]/g)?.length || 0;
  const englishChars = text.match(/[a-zA-Z]/g)?.length || 0;
  const otherChars = text.length - chineseChars - englishChars;
  return Math.ceil(chineseChars * 1.5 + englishChars * 0.25 + otherChars * 0.5);
}

function splitByParagraph(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

function splitBySentence(text: string): string[] {
  const sentences = text.match(/[^。！？.!?\n]+[。！？.!?]?/g) || [];
  return sentences.map((s) => s.trim()).filter((s) => s.length > 0);
}

function mergeUnits(units: string[], options: ChunkOptions): TextChunk[] {
  const chunks: TextChunk[] = [];
  let currentText = '';
  let currentTokens = 0;
  let charStart = 0;
  let chunkIndex = 0;

  const overlapChars = Math.ceil(options.overlapTokens * 2);

  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    const unitTokens = estimateTokens(unit);

    if (currentTokens + unitTokens > options.maxTokensPerChunk && currentText.length > 0) {
      chunks.push({
        id: `chunk-${chunkIndex}`,
        index: chunkIndex,
        text: currentText.trim(),
        charStart,
        charEnd: charStart + currentText.length,
        tokenEstimate: currentTokens,
      });

      if (overlapChars > 0 && currentText.length > overlapChars) {
        const overlapText = currentText.slice(-overlapChars);
        currentText = overlapText + unit;
        charStart = charStart + currentText.length - currentText.length + overlapChars;
        currentTokens = estimateTokens(overlapText) + unitTokens;
      } else {
        currentText = unit;
        charStart = charStart + currentText.length;
        currentTokens = unitTokens;
      }
      chunkIndex++;
    } else {
      if (currentText.length > 0) {
        currentText += '\n\n' + unit;
      } else {
        currentText = unit;
      }
      currentTokens += unitTokens;
    }
  }

  if (currentText.trim().length > 0) {
    chunks.push({
      id: `chunk-${chunkIndex}`,
      index: chunkIndex,
      text: currentText.trim(),
      charStart,
      charEnd: charStart + currentText.length,
      tokenEstimate: currentTokens,
    });
  }

  return chunks;
}

export function chunkDocument(
  text: string,
  customOptions?: Partial<ChunkOptions>
): TextChunk[] {
  const options = { ...DEFAULT_OPTIONS, ...customOptions };

  if (!text || text.trim().length === 0) {
    return [];
  }

  const totalTokens = estimateTokens(text);

  if (totalTokens <= options.maxTokensPerChunk) {
    return [
      {
        id: 'chunk-0',
        index: 0,
        text: text.trim(),
        charStart: 0,
        charEnd: text.length,
        tokenEstimate: totalTokens,
      },
    ];
  }

  let units: string[];
  switch (options.chunkBy) {
    case 'sentence':
      units = splitBySentence(text);
      break;
    case 'char':
      units = [text];
      break;
    case 'paragraph':
    default:
      units = splitByParagraph(text);
      if (units.length <= 1) {
        units = splitBySentence(text);
      }
      break;
  }

  let chunks = mergeUnits(units, options);

  if (chunks.some((c) => c.tokenEstimate > options.maxTokensPerChunk * 1.5)) {
    const fallbackUnits = splitBySentence(text);
    if (fallbackUnits.length > units.length) {
      chunks = mergeUnits(fallbackUnits, options);
    }
  }

  if (chunks.some((c) => c.tokenEstimate > options.maxTokensPerChunk * 2)) {
    const charOptions: ChunkOptions = { ...options, chunkBy: 'char' };
    const charSize = Math.floor(options.maxTokensPerChunk * 2);
    const charChunks: TextChunk[] = [];
    let pos = 0;
    let idx = 0;
    while (pos < text.length) {
      const end = Math.min(pos + charSize, text.length);
      const slice = text.slice(pos, end);
      charChunks.push({
        id: `chunk-${idx}`,
        index: idx,
        text: slice,
        charStart: pos,
        charEnd: end,
        tokenEstimate: estimateTokens(slice),
      });
      pos = end;
      idx++;
    }
    chunks = charChunks;
  }

  return chunks;
}

export { estimateTokens };