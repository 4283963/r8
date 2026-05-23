import { useState, useEffect } from 'react'
import { GitBranch, Filter, AlertCircle, Loader2 } from 'lucide-react'
import { useCaseStore } from '@/store/useCaseStore'
import EvidenceNode from '@/components/EvidenceNode'
import { cn } from '@/lib/utils'

export default function EvidenceChainPage() {
  const { facts, files, isExtracting, selectedSources, toggleSource, setFacts } = useCaseStore()
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (facts.length === 0 && files.some((f) => f.status === 'parsed')) {
      loadEvidenceChain()
    }
  }, [])

  const loadEvidenceChain = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/cases/evidence-chain')
      const data = await res.json()
      if (data.success) {
        setFacts(data.chain)
      }
    } catch (err) {
      console.error('Failed to load evidence chain:', err)
    } finally {
      setLoading(false)
    }
  }

  const availableSources = Array.from(new Set(facts.map((f) => f.sourceFile)))

  const filteredFacts = selectedSources.length > 0
    ? facts.filter((f) => selectedSources.includes(f.sourceFile))
    : facts

  const sourceTypeStats = {
    indictment: facts.filter((f) => f.sourceType === 'indictment').length,
    witness: facts.filter((f) => f.sourceType === 'witness').length,
    contract: facts.filter((f) => f.sourceType === 'contract').length,
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <Loader2 size={32} className="text-[#d4af37] animate-spin mx-auto mb-4" />
          <p className="text-gray-400">加载证据链中...</p>
        </div>
      </div>
    )
  }

  if (facts.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center max-w-md">
          <GitBranch size={48} className="text-gray-600 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-300 mb-2">暂无证据数据</h3>
          <p className="text-sm text-gray-500">请先在"文件上传"页面上传并解析案卷文件，然后点击"AI 抽取要素"生成证据链。</p>
        </div>
      </div>
    )
  }

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="flex items-start justify-between mb-8">
        <div>
          <h2 className="text-2xl font-bold mb-2 text-[#d4af37]" style={{ fontFamily: '"Noto Serif SC", serif' }}>
            证据链条
          </h2>
          <p className="text-gray-400">按时间顺序展示 AI 抽取的案件事实，构建完整的证据链条</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-3 text-sm">
            <span className="flex items-center gap-1.5 text-blue-400">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
              起诉 {sourceTypeStats.indictment}
            </span>
            <span className="flex items-center gap-1.5 text-purple-400">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
              证言 {sourceTypeStats.witness}
            </span>
            <span className="flex items-center gap-1.5 text-green-400">
              <span className="w-2.5 h-2.5 rounded-full bg-green-500" />
              合同 {sourceTypeStats.contract}
            </span>
          </div>
          {isExtracting && (
            <span className="flex items-center gap-2 text-sm text-[#d4af37]">
              <Loader2 size={16} className="animate-spin" />
              AI 分析中
            </span>
          )}
        </div>
      </div>

      {availableSources.length > 1 && (
        <div className="mb-6 p-4 bg-[#1a2744] rounded-lg border border-[#2a3a5c]">
          <div className="flex items-center gap-2 mb-3">
            <Filter size={14} className="text-gray-500" />
            <span className="text-sm text-gray-400">按来源筛选</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => {
                if (selectedSources.length > 0) {
                  availableSources.forEach((s) => {
                    if (!selectedSources.includes(s)) toggleSource(s)
                  })
                } else {
                  availableSources.forEach((s) => toggleSource(s))
                }
              }}
              className={cn(
                'px-3 py-1.5 rounded text-xs font-medium border transition-all',
                selectedSources.length === 0
                  ? 'bg-[#d4af37] text-[#1a2744] border-[#d4af37]'
                  : 'bg-transparent text-gray-400 border-[#2a3a5c] hover:border-[#d4af37]/50'
              )}
            >
              全部
            </button>
            {availableSources.map((source) => (
              <button
                key={source}
                onClick={() => toggleSource(source)}
                className={cn(
                  'px-3 py-1.5 rounded text-xs font-medium border transition-all',
                  selectedSources.includes(source)
                    ? 'bg-[#d4af37]/20 text-[#d4af37] border-[#d4af37]/50'
                    : 'bg-transparent text-gray-400 border-[#2a3a5c] hover:border-[#d4af37]/30'
                )}
              >
                {source}
              </button>
            ))}
          </div>
        </div>
      )}

      {filteredFacts.length === 0 ? (
        <div className="text-center py-12">
          <AlertCircle size={32} className="text-gray-600 mx-auto mb-3" />
          <p className="text-gray-500">当前筛选条件下无匹配的证据节点</p>
        </div>
      ) : (
        <div className="relative">
          {filteredFacts.map((fact, idx) => (
            <EvidenceNode
              key={fact.id}
              fact={fact}
              index={idx}
              isLast={idx === filteredFacts.length - 1}
            />
          ))}
        </div>
      )}
    </div>
  )
}