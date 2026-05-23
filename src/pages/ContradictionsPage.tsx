import { useState, useEffect, useRef } from 'react'
import { AlertTriangle, Search, Users, Clock, MapPin, GitBranch, Loader2, Eye } from 'lucide-react'
import { useCaseStore, type Contradiction } from '@/store/useCaseStore'
import ContradictionCard from '@/components/ContradictionCard'
import RebuttalPanel from '@/components/RebuttalPanel'
import { cn } from '@/lib/utils'

export default function ContradictionsPage() {
  const { contradictions, facts, isDetecting, detection, setContradictions, setIsDetecting, setDetectionTask, setDetectionProgress, setDetectionActive, setSelectedContradiction, selectedContradiction } = useCaseStore()
  const [filterType, setFilterType] = useState<string>('all')
  const [rebuttalOpen, setRebuttalOpen] = useState(false)
  const esRef = useRef<EventSource | null>(null)

  useEffect(() => {
    return () => {
      if (esRef.current) {
        esRef.current.close()
      }
    }
  }, [])

  useEffect(() => {
    if (contradictions.length === 0 && facts.length > 0 && !detection.isActive) {
      detectContradictions()
    }
  }, [])

  const detectContradictions = async () => {
    setIsDetecting(true)
    setDetectionActive(true)
    try {
      const res = await fetch('/api/cases/detect-contradictions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const data = await res.json()

      if (data.success && data.taskId) {
        setDetectionTask(data.taskId)
        startDetectionStream(data.taskId)
      }
    } catch (err) {
      console.error('Detection failed:', err)
      setIsDetecting(false)
      setDetectionActive(false)
    }
  }

  const startDetectionStream = (taskId: string) => {
    if (esRef.current) {
      esRef.current.close()
    }

    const es = new EventSource(`/api/cases/detect-contradictions/stream/${taskId}`)
    esRef.current = es

    es.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data)

        if (parsed.type === 'progress') {
          setDetectionProgress(parsed.progress)
        } else if (parsed.type === 'completed') {
          if (parsed.result?.success) {
            const result = parsed.result.data as Contradiction[]
            if (Array.isArray(result)) {
              setContradictions(result)
            }
          }
          setIsDetecting(false)
          setDetectionActive(false)
          es.close()
          esRef.current = null
        } else if (parsed.type === 'failed') {
          console.error('Detection failed:', parsed.error)
          setIsDetecting(false)
          setDetectionActive(false)
          es.close()
          esRef.current = null
        }
      } catch (err) {
        console.warn('Parse SSE message failed:', err)
      }
    }

    es.onerror = () => {
      setIsDetecting(false)
      setDetectionActive(false)
      es.close()
      esRef.current = null
    }
  }

  const filteredContradictions = filterType === 'all'
    ? contradictions
    : contradictions.filter((c) => c.type === filterType)

  const stats = {
    total: contradictions.length,
    time: contradictions.filter((c) => c.type === 'time').length,
    location: contradictions.filter((c) => c.type === 'location').length,
    event: contradictions.filter((c) => c.type === 'event').length,
    high: contradictions.filter((c) => c.severity === 'high').length,
  }

  if (facts.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center max-w-md">
          <AlertTriangle size={48} className="text-gray-600 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-300 mb-2">请先进行 AI 分析</h3>
          <p className="text-sm text-gray-500">请先在"文件上传"页面上传并解析案卷文件，然后到"证据链条"页面确认事实抽取完成。</p>
        </div>
      </div>
    )
  }

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex items-start justify-between mb-8">
        <div>
          <h2 className="text-2xl font-bold mb-2 text-[#d4af37]" style={{ fontFamily: '"Noto Serif SC", serif' }}>
            矛盾检测
          </h2>
          <p className="text-gray-400">AI 自动对比不同证人的陈述，识别时间、地点和事件描述中的矛盾点</p>
        </div>
        {contradictions.length === 0 && !detection.isActive && (
          <button
            onClick={detectContradictions}
            className="px-4 py-2 bg-[#d4af37] text-[#1a2744] rounded-lg text-sm font-medium hover:bg-[#d4af37]/90 transition-all"
          >
            开始检测矛盾
          </button>
        )}
      </div>

      <div className="grid grid-cols-5 gap-4 mb-8">
        <div className="bg-[#1a2744] rounded-lg p-4 border border-[#2a3a5c]">
          <div className="text-2xl font-bold text-gray-200">{stats.total}</div>
          <div className="text-xs text-gray-500 mt-1">矛盾总数</div>
        </div>
        <div className="bg-[#1a2744] rounded-lg p-4 border border-red-500/30">
          <div className="flex items-center gap-2 mb-1">
            <Clock size={14} className="text-red-400" />
            <span className="text-xs text-gray-500">时间矛盾</span>
          </div>
          <div className="text-2xl font-bold text-red-400">{stats.time}</div>
        </div>
        <div className="bg-[#1a2744] rounded-lg p-4 border border-orange-500/30">
          <div className="flex items-center gap-2 mb-1">
            <MapPin size={14} className="text-orange-400" />
            <span className="text-xs text-gray-500">地点矛盾</span>
          </div>
          <div className="text-2xl font-bold text-orange-400">{stats.location}</div>
        </div>
        <div className="bg-[#1a2744] rounded-lg p-4 border border-yellow-500/30">
          <div className="flex items-center gap-2 mb-1">
            <GitBranch size={14} className="text-yellow-400" />
            <span className="text-xs text-gray-500">事件矛盾</span>
          </div>
          <div className="text-2xl font-bold text-yellow-400">{stats.event}</div>
        </div>
        <div className="bg-[#1a2744] rounded-lg p-4 border border-red-500/50">
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle size={14} className="text-red-500" />
            <span className="text-xs text-gray-500">高危矛盾</span>
          </div>
          <div className="text-2xl font-bold text-red-500">{stats.high}</div>
        </div>
      </div>

      {detection.isActive && detection.progress && (
        <div className="mb-6 p-3 bg-[#1a2744] rounded-lg border border-[#d4af37]/30">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm text-[#d4af37]">{detection.progress.message}</span>
            <span className="text-sm text-gray-400">{detection.progress.percent}%</span>
          </div>
          <div className="w-full bg-[#0d1526] rounded-full h-2">
            <div
              className="bg-[#d4af37] h-2 rounded-full transition-all duration-300"
              style={{ width: `${detection.progress.percent}%` }}
            />
          </div>
        </div>
      )}

      {contradictions.length > 0 && (
        <div className="mb-6 flex items-center gap-2">
          <span className="text-sm text-gray-400">筛选：</span>
          {['all', 'time', 'location', 'event'].map((type) => (
            <button
              key={type}
              onClick={() => setFilterType(type)}
              className={cn(
                'px-3 py-1.5 rounded text-xs font-medium border transition-all',
                filterType === type
                  ? 'bg-[#d4af37]/20 text-[#d4af37] border-[#d4af37]/50'
                  : 'bg-transparent text-gray-400 border-[#2a3a5c] hover:border-[#d4af37]/30'
              )}
            >
              {type === 'all' ? '全部' : type === 'time' ? '时间' : type === 'location' ? '地点' : '事件'}
            </button>
          ))}
        </div>
      )}

      {detection.isActive ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 size={32} className="text-[#d4af37] animate-spin" />
          <span className="ml-3 text-gray-400">AI 正在分析证人陈述...</span>
        </div>
      ) : filteredContradictions.length === 0 ? (
        <div className="text-center py-16 bg-[#1a2744] rounded-lg border border-[#2a3a5c]">
          {contradictions.length === 0 ? (
            <>
              <Eye size={32} className="text-gray-600 mx-auto mb-3" />
              <p className="text-gray-400">未检测到矛盾点</p>
              <p className="text-xs text-gray-600 mt-1">AI 分析发现各证人陈述一致</p>
            </>
          ) : (
            <>
              <Search size={32} className="text-gray-600 mx-auto mb-3" />
              <p className="text-gray-400">当前筛选条件下无矛盾记录</p>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredContradictions.map((contradiction) => (
            <ContradictionCard
              key={contradiction.id}
              contradiction={contradiction}
              onGenerateRebuttal={(c) => {
                setSelectedContradiction(c)
                setRebuttalOpen(true)
              }}
            />
          ))}
        </div>
      )}

      {selectedContradiction && (
        <RebuttalPanel
          open={rebuttalOpen}
          onClose={() => setRebuttalOpen(false)}
          contradiction={selectedContradiction}
        />
      )}
    </div>
  )
}