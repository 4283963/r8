import { useState, useCallback, useRef, useEffect } from 'react'
import { Upload, X, FileText, CheckCircle, AlertCircle, Loader2 } from 'lucide-react'
import { useCaseStore, type Fact } from '@/store/useCaseStore'
import { cn } from '@/lib/utils'

const statusConfig = {
  pending: { icon: FileText, color: 'text-gray-400', label: '待解析' },
  parsing: { icon: Loader2, color: 'text-blue-400 animate-spin', label: '解析中' },
  parsed: { icon: CheckCircle, color: 'text-green-400', label: '已解析' },
  error: { icon: AlertCircle, color: 'text-red-400', label: '解析失败' },
}

export default function FileUpload() {
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const esRef = useRef<EventSource | null>(null)
  const {
    files, isUploading, isParsing, isExtracting,
    extraction, addFile, updateFile,
    setIsUploading, setIsParsing, setIsExtracting,
    setFacts, addFacts, setContradictions,
    setExtractionTask, setExtractionProgress, setExtractionActive,
  } = useCaseStore()

  useEffect(() => {
    return () => {
      if (esRef.current) {
        esRef.current.close()
      }
    }
  }, [])

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
  }, [])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const droppedFiles = Array.from(e.dataTransfer.files).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    )
    if (droppedFiles.length > 0) {
      uploadFiles(droppedFiles)
    }
  }, [])

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || [])
    if (selectedFiles.length > 0) {
      uploadFiles(selectedFiles)
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }, [])

  const uploadFiles = async (fileList: File[]) => {
    setIsUploading(true)
    const formData = new FormData()
    fileList.forEach((f) => formData.append('files', f))

    try {
      const res = await fetch('/api/cases/upload', {
        method: 'POST',
        body: formData,
      })
      const data = await res.json()
      if (data.success) {
        data.files.forEach((f: { id: string; name: string; size: number; status: string }) => {
          addFile({ ...f, status: f.status as 'pending' | 'parsing' | 'parsed' | 'error' })
        })
      }
    } catch (err) {
      console.error('Upload failed:', err)
    } finally {
      setIsUploading(false)
    }
  }

  const parseAllFiles = async () => {
    setIsParsing(true)
    try {
      const res = await fetch('/api/cases/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileIds: files.filter((f) => f.status === 'pending').map((f) => f.id) }),
      })
      const data = await res.json()
      if (data.success) {
        data.results.forEach((r: { fileId: string; pages: number }) => {
          updateFile(r.fileId, { status: 'parsed', pages: r.pages })
        })
      }
    } catch (err) {
      console.error('Parse failed:', err)
    } finally {
      setIsParsing(false)
    }
  }

  const extractFacts = async () => {
    setIsExtracting(true)
    setExtractionActive(true)
    try {
      const res = await fetch('/api/cases/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const data = await res.json()

      if (data.success && data.taskId) {
        setExtractionTask(data.taskId)
        startExtractionStream(data.taskId)
      }
    } catch (err) {
      console.error('Extract failed:', err)
      setIsExtracting(false)
      setExtractionActive(false)
    }
  }

  const startExtractionStream = (taskId: string) => {
    if (esRef.current) {
      esRef.current.close()
    }

    const es = new EventSource(`/api/cases/extract/stream/${taskId}`)
    esRef.current = es

    es.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data)

        if (parsed.type === 'progress') {
          setExtractionProgress(parsed.progress)
        } else if (parsed.type === 'partial') {
          const newFacts = parsed.data as Fact[]
          if (Array.isArray(newFacts) && newFacts.length > 0) {
            addFacts(newFacts)
          }
        } else if (parsed.type === 'completed') {
          if (parsed.result?.success) {
            const allFacts = parsed.result.data as Fact[]
            if (Array.isArray(allFacts) && allFacts.length > 0) {
              setFacts(allFacts)
            }
          }
          setIsExtracting(false)
          setExtractionActive(false)
          es.close()
          esRef.current = null
        } else if (parsed.type === 'failed') {
          console.error('Extraction failed:', parsed.error)
          setIsExtracting(false)
          setExtractionActive(false)
          es.close()
          esRef.current = null
        }
      } catch (err) {
        console.warn('Parse SSE message failed:', err)
      }
    }

    es.onerror = () => {
      setIsExtracting(false)
      setExtractionActive(false)
      es.close()
      esRef.current = null
    }
  }

  const pendingCount = files.filter((f) => f.status === 'pending').length
  const parsedCount = files.filter((f) => f.status === 'parsed').length

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <h2 className="text-2xl font-bold mb-2 text-[#d4af37]" style={{ fontFamily: '"Noto Serif SC", serif' }}>
        文件上传
      </h2>
      <p className="text-gray-400 mb-8">上传起诉书、证人证言、合同等 PDF 格式的案卷文件</p>

      <div
        className={cn(
          'relative border-2 border-dashed rounded-xl p-12 text-center transition-all duration-300 cursor-pointer',
          isDragging
            ? 'border-[#d4af37] bg-[#d4af37]/10'
            : 'border-[#2a3a5c] hover:border-[#d4af37]/50 hover:bg-white/[0.02]'
        )}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={handleFileSelect}
        />
        <Upload className={cn('mx-auto mb-4', isDragging ? 'text-[#d4af37]' : 'text-gray-500')} size={48} />
        <p className="text-lg text-gray-300 mb-2">拖拽 PDF 文件到此处，或点击上传</p>
        <p className="text-sm text-gray-500">支持多文件同时上传，单个文件最大 50MB</p>
      </div>

      {files.length > 0 && (
        <div className="mt-8">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-gray-200">已上传文件 ({files.length})</h3>
            <div className="flex gap-3">
              {pendingCount > 0 && (
                <button
                  onClick={parseAllFiles}
                  disabled={isParsing}
                  className={cn(
                    'px-4 py-2 rounded-lg text-sm font-medium transition-all border',
                    isParsing
                      ? 'bg-gray-700 border-gray-600 text-gray-400 cursor-not-allowed'
                      : 'bg-transparent border-[#d4af37] text-[#d4af37] hover:bg-[#d4af37]/10'
                  )}
                >
                  {isParsing ? '解析中...' : `开始解析 (${pendingCount})`}
                </button>
              )}
              {parsedCount > 0 && (
                <button
                  onClick={extractFacts}
                  disabled={isExtracting}
                  className={cn(
                    'px-4 py-2 rounded-lg text-sm font-medium transition-all',
                    isExtracting
                      ? 'bg-gray-700 text-gray-400 cursor-not-allowed'
                      : 'bg-[#d4af37] text-[#1a2744] hover:bg-[#d4af37]/90'
                  )}
                >
                  {isExtracting ? '抽取中...' : 'AI 抽取要素'}
                </button>
              )}
            </div>
          </div>

          {extraction.isActive && extraction.progress && (
            <div className="mb-4 p-3 bg-[#1a2744] rounded-lg border border-[#d4af37]/30">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-[#d4af37]">{extraction.progress.message}</span>
                <span className="text-sm text-gray-400">{extraction.progress.percent}%</span>
              </div>
              <div className="w-full bg-[#0d1526] rounded-full h-2">
                <div
                  className="bg-[#d4af37] h-2 rounded-full transition-all duration-300"
                  style={{ width: `${extraction.progress.percent}%` }}
                />
              </div>
              <div className="flex items-center gap-2 mt-2 text-xs text-gray-500">
                <Loader2 size={12} className="animate-spin" />
                <span>
                  {extraction.progress.current}/{extraction.progress.total} 文件
                </span>
              </div>
            </div>
          )}

          <div className="space-y-3">
            {files.map((file) => {
              const StatusIcon = statusConfig[file.status].icon
              return (
                <div
                  key={file.id}
                  className="flex items-center gap-4 p-4 bg-[#1a2744] rounded-lg border border-[#2a3a5c]"
                >
                  <div className={cn('p-2 rounded-lg bg-[#0d1526]', statusConfig[file.status].color)}>
                    <StatusIcon size={20} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-200 truncate">{file.name}</p>
                    <p className="text-xs text-gray-500">
                      {(file.size / 1024).toFixed(1)} KB
                      {file.pages ? ` · ${file.pages} 页` : ''}
                      {` · ${statusConfig[file.status].label}`}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>

          {parsedCount > 0 && !extraction.isActive && (
            <div className="mt-6 p-4 bg-[#1a2744] rounded-lg border border-[#d4af37]/30">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-300">文件解析完成</p>
                  <p className="text-xs text-gray-500 mt-1">{parsedCount} 个文件已就绪，可以进行 AI 要素抽取</p>
                </div>
                <button
                  onClick={extractFacts}
                  disabled={isExtracting}
                  className={cn(
                    'px-6 py-3 rounded-lg text-sm font-medium transition-all',
                    isExtracting
                      ? 'bg-gray-700 text-gray-400 cursor-not-allowed'
                      : 'bg-[#d4af37] text-[#1a2744] hover:bg-[#d4af37]/90'
                  )}
                >
                  {isExtracting ? 'AI 分析中...' : '开始 AI 分析'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}