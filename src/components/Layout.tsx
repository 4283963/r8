import { NavLink, useLocation } from 'react-router-dom'
import { Upload, GitBranch, AlertTriangle, Settings } from 'lucide-react'
import { cn } from '@/lib/utils'

const navItems = [
  { path: '/upload', label: '文件上传', icon: Upload },
  { path: '/evidence-chain', label: '证据链条', icon: GitBranch },
  { path: '/contradictions', label: '矛盾检测', icon: AlertTriangle },
]

export default function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation()

  return (
    <div className="flex h-screen bg-[#0d1526] text-gray-200">
      <aside className="w-56 bg-[#1a2744] border-r border-[#2a3a5c] flex flex-col">
        <div className="p-6 border-b border-[#2a3a5c]">
          <h1 className="text-lg font-bold text-[#d4af37] tracking-wide" style={{ fontFamily: '"Noto Serif SC", serif' }}>
            律鉴 AI
          </h1>
          <p className="text-xs text-gray-500 mt-1">案卷智能审查系统</p>
        </div>

        <nav className="flex-1 py-4">
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive = location.pathname === item.path
            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={cn(
                  'flex items-center gap-3 px-6 py-3 text-sm transition-all duration-200 border-l-2',
                  isActive
                    ? 'border-[#d4af37] bg-[#d4af37]/10 text-[#d4af37]'
                    : 'border-transparent text-gray-400 hover:text-gray-200 hover:bg-white/5'
                )}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </nav>

        <div className="p-4 border-t border-[#2a3a5c]">
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <Settings size={14} />
            <span>LLM 配置</span>
          </div>
        </div>
      </aside>

      <main className="flex-1 overflow-auto">{children}</main>
    </div>
  )
}