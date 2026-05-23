import { useState } from 'react'
import { ChevronDown, ChevronUp, User, Clock, FileText, Link2 } from 'lucide-react'
import type { Fact } from '@/store/useCaseStore'
import { cn } from '@/lib/utils'

const sourceTypeLabel: Record<string, string> = {
  indictment: '起诉书',
  witness: '证人证言',
  contract: '合同文件',
}

const sourceTypeColor: Record<string, string> = {
  indictment: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  witness: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
  contract: 'bg-green-500/20 text-green-400 border-green-500/30',
}

interface Props {
  fact: Fact
  index: number
  isLast: boolean
}

export default function EvidenceNode({ fact, index, isLast }: Props) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="relative flex gap-4">
      <div className="flex flex-col items-center">
        <div
          className={cn(
            'w-4 h-4 rounded-full border-2 z-10',
            fact.sourceType === 'indictment' && 'bg-blue-500 border-blue-400',
            fact.sourceType === 'witness' && 'bg-purple-500 border-purple-400',
            fact.sourceType === 'contract' && 'bg-green-500 border-green-400'
          )}
        />
        {!isLast && <div className="w-0.5 flex-1 bg-[#2a3a5c] mt-1" />}
      </div>

      <div className={cn('flex-1 pb-8', isLast && 'pb-0')}>
        <div
          className={cn(
            'bg-[#1a2744] rounded-lg border border-[#2a3a5c] overflow-hidden transition-all duration-200',
            'hover:border-[#d4af37]/40 cursor-pointer'
          )}
          onClick={() => setExpanded(!expanded)}
        >
          <div className="p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded text-xs font-medium border',
                      sourceTypeColor[fact.sourceType]
                    )}
                  >
                    {sourceTypeLabel[fact.sourceType]}
                  </span>
                  {fact.witnessName && (
                    <span className="text-xs text-gray-400 flex items-center gap-1">
                      <User size={12} />
                      {fact.witnessName}
                    </span>
                  )}
                  {fact.pageReference && (
                    <span className="text-xs text-gray-500">{fact.pageReference}</span>
                  )}
                </div>
                <p className="text-sm text-gray-200 leading-relaxed">
                  <span className="text-[#d4af37] font-medium">{fact.who}</span>
                  {fact.when && <span className="text-gray-400"> · {fact.when}</span>}
                </p>
                <p className="text-sm text-gray-300 mt-1 line-clamp-2">{fact.what}</p>
              </div>
              {expanded ? (
                <ChevronUp size={18} className="text-gray-500 shrink-0 mt-1" />
              ) : (
                <ChevronDown size={18} className="text-gray-500 shrink-0 mt-1" />
              )}
            </div>
          </div>

          {expanded && (
            <div className="px-4 pb-4 border-t border-[#2a3a5c] pt-4 space-y-3">
              <div className="flex items-start gap-2 text-sm">
                <Clock size={14} className="text-gray-500 mt-0.5 shrink-0" />
                <div>
                  <span className="text-gray-500">时间：</span>
                  <span className="text-gray-300">{fact.when || '未知'}</span>
                </div>
              </div>
              <div className="flex items-start gap-2 text-sm">
                <User size={14} className="text-gray-500 mt-0.5 shrink-0" />
                <div>
                  <span className="text-gray-500">人物：</span>
                  <span className="text-gray-300">{fact.who}</span>
                </div>
              </div>
              <div className="flex items-start gap-2 text-sm">
                <FileText size={14} className="text-gray-500 mt-0.5 shrink-0" />
                <div>
                  <span className="text-gray-500">行为：</span>
                  <span className="text-gray-300">{fact.what}</span>
                </div>
              </div>
              <div className="flex items-start gap-2 text-sm">
                <Link2 size={14} className="text-gray-500 mt-0.5 shrink-0" />
                <div>
                  <span className="text-gray-500">证据：</span>
                  <span className="text-gray-300">{fact.evidence}</span>
                </div>
              </div>
              <div className="mt-3 p-3 bg-[#0d1526] rounded-lg border border-[#2a3a5c]">
                <p className="text-xs text-gray-500 mb-1">原始文本引用</p>
                <p className="text-sm text-gray-400 italic">"{fact.originalText}"</p>
              </div>
              <div className="text-xs text-gray-500">
                来源：{fact.sourceFile}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}