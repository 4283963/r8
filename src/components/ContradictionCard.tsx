import { AlertTriangle, Clock, MapPin, GitBranch, ChevronRight, Gavel } from 'lucide-react'
import type { Contradiction } from '@/store/useCaseStore'
import { cn } from '@/lib/utils'

const typeConfig = {
  time: { icon: Clock, label: '时间矛盾', color: 'text-red-400', bg: 'bg-red-500/10', border: 'border-red-500/30' },
  location: { icon: MapPin, label: '地点矛盾', color: 'text-orange-400', bg: 'bg-orange-500/10', border: 'border-orange-500/30' },
  event: { icon: GitBranch, label: '事件矛盾', color: 'text-yellow-400', bg: 'bg-yellow-500/10', border: 'border-yellow-500/30' },
}

const severityConfig = {
  high: { label: '高', color: 'bg-red-500 text-white' },
  medium: { label: '中', color: 'bg-orange-500 text-white' },
  low: { label: '低', color: 'bg-yellow-500 text-[#1a2744]' },
}

interface Props {
  contradiction: Contradiction
  onSelect?: (contradiction: Contradiction) => void
  onGenerateRebuttal?: (contradiction: Contradiction) => void
}

export default function ContradictionCard({ contradiction, onSelect, onGenerateRebuttal }: Props) {
  const config = typeConfig[contradiction.type]
  const severity = severityConfig[contradiction.severity]
  const TypeIcon = config.icon

  const handleGenerateClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    onGenerateRebuttal?.(contradiction)
  }

  return (
    <div
      className={cn(
        'bg-[#1a2744] rounded-lg border transition-all duration-200 cursor-pointer',
        'hover:shadow-lg hover:shadow-red-500/10',
        config.border
      )}
      onClick={() => onSelect?.(contradiction)}
    >
      <div className="p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className={cn('p-1.5 rounded', config.bg)}>
              <TypeIcon size={16} className={config.color} />
            </div>
            <span className={cn('text-sm font-medium', config.color)}>{config.label}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleGenerateClick}
              className="flex items-center gap-1 px-2 py-1 rounded bg-gold/10 text-gold text-xs hover:bg-gold/20 transition-colors"
            >
              <Gavel size={12} />
              生成反驳词
            </button>
            <span className={cn('px-2 py-0.5 rounded text-xs font-medium', severity.color)}>
              {severity.label}
            </span>
          </div>
        </div>

        <p className="text-sm text-gray-300 mb-4 leading-relaxed">{contradiction.description}</p>

        <div className="grid grid-cols-2 gap-4">
          <div className={cn('p-3 rounded-lg', config.bg, 'border', config.border)}>
            <div className="flex items-center gap-2 mb-2">
              <div className="w-2 h-2 rounded-full bg-red-400" />
              <span className="text-xs text-gray-400">{contradiction.factA.witnessName}</span>
            </div>
            <p className="text-xs text-gray-400 mb-1">
              <span className="text-gray-500">时间：</span>
              <span className="text-red-300">{contradiction.factA.when}</span>
            </p>
            <p className="text-xs text-gray-400">
              <span className="text-gray-500">陈述：</span>
              <span className="text-red-300">{contradiction.factA.what}</span>
            </p>
          </div>

          <div className={cn('p-3 rounded-lg', config.bg, 'border', config.border)}>
            <div className="flex items-center gap-2 mb-2">
              <div className="w-2 h-2 rounded-full bg-red-400" />
              <span className="text-xs text-gray-400">{contradiction.factB.witnessName}</span>
            </div>
            <p className="text-xs text-gray-400 mb-1">
              <span className="text-gray-500">时间：</span>
              <span className="text-red-300">{contradiction.factB.when}</span>
            </p>
            <p className="text-xs text-gray-400">
              <span className="text-gray-500">陈述：</span>
              <span className="text-red-300">{contradiction.factB.what}</span>
            </p>
          </div>
        </div>
      </div>

      <div className="px-4 py-2 border-t border-[#2a3a5c] flex items-center justify-end">
        <span className="text-xs text-gray-500 flex items-center gap-1">
          查看详情
          <ChevronRight size={12} />
        </span>
      </div>
    </div>
  )
}