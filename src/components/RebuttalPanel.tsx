import { useState, useRef, useEffect } from 'react'
import { X, Copy, Check, Loader2, User, AlertTriangle } from 'lucide-react'
import { useCaseStore, type Contradiction, type RebuttalResult } from '@/store/useCaseStore'

interface Props {
  open: boolean
  onClose: () => void
  contradiction: Contradiction
}

export default function RebuttalPanel({ open, onClose, contradiction }: Props) {
  const rebuttal = useCaseStore((s) => s.rebuttal)
  const setRebuttalGenerating = useCaseStore((s) => s.setRebuttalGenerating)
  const setRebuttalTask = useCaseStore((s) => s.setRebuttalTask)
  const setRebuttalProgress = useCaseStore((s) => s.setRebuttalProgress)
  const setRebuttalResult = useCaseStore((s) => s.setRebuttalResult)

  const [copied, setCopied] = useState(false)
  const esRef = useRef<EventSource | null>(null)

  const handleGenerate = async (target: 'A' | 'B') => {
    setRebuttalResult(null)
    setRebuttalGenerating(true)

    try {
      const res = await fetch('/api/cases/generate-rebuttal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contradictionId: contradiction.id, targetWitness: target }),
      })
      const data = await res.json()

      if (!data.success || !data.taskId) {
        setRebuttalGenerating(false)
        return
      }

      setRebuttalTask(data.taskId)

      esRef.current = new EventSource(`/api/cases/generate-rebuttal/stream/${data.taskId}`)

      esRef.current.onmessage = (e) => {
        try {
          const evt = JSON.parse(e.data)

          if (evt.type === 'progress' && evt.progress) {
            setRebuttalProgress(evt.progress)
          } else if (evt.type === 'completed' && evt.result?.success) {
            const result = evt.result.data as RebuttalResult
            setRebuttalResult(result)
            setRebuttalGenerating(false)
            setRebuttalProgress(null)
            esRef.current?.close()
          } else if (evt.type === 'failed' || evt.type === 'error') {
            setRebuttalGenerating(false)
            setRebuttalProgress(null)
            esRef.current?.close()
          }
        } catch {
          // ignore parse errors
        }
      }

      esRef.current.onerror = () => {
        setRebuttalGenerating(false)
        setRebuttalProgress(null)
        esRef.current?.close()
      }
    } catch {
      setRebuttalGenerating(false)
    }
  }

  const handleCopy = async () => {
    if (!rebuttal.result?.speech) return
    try {
      await navigator.clipboard.writeText(rebuttal.result.speech)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    return () => {
      esRef.current?.close()
    }
  }, [])

  if (!open) return null

  const targetAName = contradiction.factA.witnessName
  const targetBName = contradiction.factB.witnessName

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      <div className="relative w-full sm:max-w-2xl max-h-[85vh] bg-[#0f1a2e] border border-[#2a3a5c] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-slide-up">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#2a3a5c]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="text-amber-400" size={18} />
            <h2 className="text-base font-semibold text-gold">法庭反驳词生成器</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#1a2744] transition-colors text-gray-400 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-[#2a3a5c] bg-[#121d33]">
          <p className="text-xs text-gray-400 mb-2">矛盾类型</p>
          <p className="text-sm text-red-300 font-medium">{contradiction.description}</p>
        </div>

        <div className="px-5 py-4 border-b border-[#2a3a5c]">
          <p className="text-xs text-gray-400 mb-3">选择质询对象</p>
          <div className="flex gap-3">
            <button
              onClick={() => handleGenerate('A')}
              disabled={rebuttal.isGenerating}
              className="flex-1 flex items-center gap-2 px-4 py-3 rounded-lg bg-[#1a2744] border border-[#2a3a5c] hover:border-red-500/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <User size={16} className="text-red-400" />
              <div className="text-left">
                <p className="text-sm text-white">质询 {targetAName}</p>
                <p className="text-xs text-gray-500">基于 {targetBName} 的陈述反驳</p>
              </div>
            </button>
            <button
              onClick={() => handleGenerate('B')}
              disabled={rebuttal.isGenerating}
              className="flex-1 flex items-center gap-2 px-4 py-3 rounded-lg bg-[#1a2744] border border-[#2a3a5c] hover:border-red-500/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <User size={16} className="text-red-400" />
              <div className="text-left">
                <p className="text-sm text-white">质询 {targetBName}</p>
                <p className="text-xs text-gray-500">基于 {targetAName} 的陈述反驳</p>
              </div>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {rebuttal.isGenerating && (
            <div className="flex flex-col items-center justify-center py-12">
              <Loader2 className="animate-spin text-gold" size={28} />
              <p className="mt-3 text-sm text-gray-400">
                {rebuttal.progress?.message || '正在生成反驳词...'}
              </p>
              {rebuttal.progress?.percent !== undefined && (
                <div className="w-48 mt-3">
                  <div className="h-1.5 bg-[#2a3a5c] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gold rounded-full transition-all duration-300"
                      style={{ width: `${rebuttal.progress.percent}%` }}
                    />
                  </div>
                  <p className="text-xs text-gray-500 mt-1 text-center">
                    {rebuttal.progress.percent}%
                  </p>
                </div>
              )}
            </div>
          )}

          {!rebuttal.isGenerating && rebuttal.result && (
            <div>
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs text-gray-400">
                  生成时间：{new Date(rebuttal.result.generatedAt).toLocaleString('zh-CN')}
                </p>
                <button
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gold/10 text-gold hover:bg-gold/20 transition-colors text-sm"
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? '已复制' : '复制'}
                </button>
              </div>
              <div className="p-4 rounded-lg bg-[#1a2744] border border-[#2a3a5c]">
                <pre className="whitespace-pre-wrap text-sm text-gray-200 leading-relaxed font-sans">
                  {rebuttal.result.speech}
                </pre>
              </div>
              <p className="text-xs text-gray-500 mt-3">
                提示：以上内容由 AI 自动生成，仅供参考。请在使用前结合案件事实进行审核调整。
              </p>
            </div>
          )}

          {!rebuttal.isGenerating && !rebuttal.result && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <AlertTriangle size={32} className="text-gray-600 mb-3" />
              <p className="text-sm text-gray-500">请选择质询对象以生成反驳词</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}