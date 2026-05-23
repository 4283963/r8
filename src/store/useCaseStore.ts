import { create } from 'zustand'
import type { StreamProgress } from '@/utils/eventStream'

export interface UploadedFile {
  id: string
  name: string
  size: number
  status: 'pending' | 'parsing' | 'parsed' | 'error'
  text?: string
  pages?: number
}

export interface Fact {
  id: string
  fileId: string
  who: string
  when: string
  what: string
  evidence: string
  sourceFile: string
  sourceType: 'indictment' | 'witness' | 'contract'
  witnessName?: string
  pageReference?: string
  originalText: string
}

export interface Contradiction {
  id: string
  type: 'time' | 'location' | 'event'
  description: string
  factA: {
    id: string
    who: string
    when: string
    what: string
    witnessName: string
  }
  factB: {
    id: string
    who: string
    when: string
    what: string
    witnessName: string
  }
  severity: 'high' | 'medium' | 'low'
}

export interface RebuttalResult {
  contradictionId: string
  targetWitness: 'A' | 'B'
  speech: string
  generatedAt: string
}

interface ExtractionState {
  isActive: boolean
  taskId: string | null
  progress: StreamProgress | null
}

interface RebuttalState {
  isGenerating: boolean
  taskId: string | null
  progress: StreamProgress | null
  result: RebuttalResult | null
}

interface CaseState {
  files: UploadedFile[]
  facts: Fact[]
  contradictions: Contradiction[]
  isUploading: boolean
  isParsing: boolean
  isExtracting: boolean
  isDetecting: boolean
  selectedSources: string[]
  extraction: ExtractionState
  detection: ExtractionState
  rebuttal: RebuttalState
  selectedContradiction: Contradiction | null

  setFiles: (files: UploadedFile[]) => void
  setFacts: (facts: Fact[]) => void
  addFacts: (facts: Fact[]) => void
  setContradictions: (contradictions: Contradiction[]) => void
  setIsUploading: (v: boolean) => void
  setIsParsing: (v: boolean) => void
  setIsExtracting: (v: boolean) => void
  setIsDetecting: (v: boolean) => void
  setExtractionTask: (taskId: string | null) => void
  setExtractionProgress: (progress: StreamProgress | null) => void
  setExtractionActive: (active: boolean) => void
  setDetectionTask: (taskId: string | null) => void
  setDetectionProgress: (progress: StreamProgress | null) => void
  setDetectionActive: (active: boolean) => void
  setSelectedContradiction: (c: Contradiction | null) => void
  setRebuttalTask: (taskId: string | null) => void
  setRebuttalProgress: (progress: StreamProgress | null) => void
  setRebuttalGenerating: (v: boolean) => void
  setRebuttalResult: (result: RebuttalResult | null) => void
  toggleSource: (source: string) => void
  addFile: (file: UploadedFile) => void
  updateFile: (id: string, data: Partial<UploadedFile>) => void
  reset: () => void
}

export const useCaseStore = create<CaseState>((set) => ({
  files: [],
  facts: [],
  contradictions: [],
  isUploading: false,
  isParsing: false,
  isExtracting: false,
  isDetecting: false,
  selectedSources: [],
  extraction: {
    isActive: false,
    taskId: null,
    progress: null,
  },
  detection: {
    isActive: false,
    taskId: null,
    progress: null,
  },
  rebuttal: {
    isGenerating: false,
    taskId: null,
    progress: null,
    result: null,
  },
  selectedContradiction: null,

  setFiles: (files) => set({ files }),
  setFacts: (facts) => set({ facts }),
  addFacts: (newFacts) =>
    set((state) => {
      const existingIds = new Set(state.facts.map((f) => f.id))
      const merged = [...state.facts]
      for (const f of newFacts) {
        if (!existingIds.has(f.id)) {
          merged.push(f)
          existingIds.add(f.id)
        }
      }
      return { facts: merged }
    }),
  setContradictions: (contradictions) => set({ contradictions }),
  setIsUploading: (v) => set({ isUploading: v }),
  setIsParsing: (v) => set({ isParsing: v }),
  setIsExtracting: (v) => set({ isExtracting: v }),
  setIsDetecting: (v) => set({ isDetecting: v }),
  setExtractionTask: (taskId) =>
    set((state) => ({ extraction: { ...state.extraction, taskId } })),
  setExtractionProgress: (progress) =>
    set((state) => ({ extraction: { ...state.extraction, progress } })),
  setExtractionActive: (active) =>
    set((state) => ({
      extraction: { ...state.extraction, isActive: active },
      isExtracting: active,
    })),
  setDetectionTask: (taskId) =>
    set((state) => ({ detection: { ...state.detection, taskId } })),
  setDetectionProgress: (progress) =>
    set((state) => ({ detection: { ...state.detection, progress } })),
  setDetectionActive: (active) =>
    set((state) => ({
      detection: { ...state.detection, isActive: active },
      isDetecting: active,
    })),
  setSelectedContradiction: (c) => set({ selectedContradiction: c }),
  setRebuttalTask: (taskId) =>
    set((state) => ({ rebuttal: { ...state.rebuttal, taskId } })),
  setRebuttalProgress: (p) =>
    set((state) => ({ rebuttal: { ...state.rebuttal, progress: p } })),
  setRebuttalGenerating: (v) =>
    set((state) => ({ rebuttal: { ...state.rebuttal, isGenerating: v } })),
  setRebuttalResult: (result) =>
    set((state) => ({ rebuttal: { ...state.rebuttal, result } })),

  toggleSource: (source) =>
    set((state) => ({
      selectedSources: state.selectedSources.includes(source)
        ? state.selectedSources.filter((s) => s !== source)
        : [...state.selectedSources, source],
    })),

  addFile: (file) =>
    set((state) => ({ files: [...state.files, file] })),

  updateFile: (id, data) =>
    set((state) => ({
      files: state.files.map((f) => (f.id === id ? { ...f, ...data } : f)),
    })),

  reset: () =>
    set({
      files: [],
      facts: [],
      contradictions: [],
      selectedSources: [],
      extraction: { isActive: false, taskId: null, progress: null },
      detection: { isActive: false, taskId: null, progress: null },
      rebuttal: { isGenerating: false, taskId: null, progress: null, result: null },
      selectedContradiction: null,
    }),
}))