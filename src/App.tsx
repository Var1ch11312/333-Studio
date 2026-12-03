import { useEffect, useState } from 'react'
import { useOffice } from './store'
import OfficeMap from './components/OfficeMap'
import Inspector from './components/Inspector'
import Agent0Chat from './components/Agent0Chat'
import DiffModal from './components/DiffModal'
import { LogPanel, PipelineBar, TopBar } from './components/TopBar'

/** На телефоне экраны переключаются вкладками снизу; на десктопе всё видно сразу. */
type MobileView = 'office' | 'chat' | 'inspector' | 'log'

export default function App() {
  const { rightTab, setRightTab, selectedId, autoRun, busyAgentId, task, proposals } = useOffice()
  const pending = proposals.filter((p) => p.status === 'pending').length
  const [view, setView] = useState<MobileView>('office')

  // Авто-режим: шаги идут сами, пока не упрёмся в Owner Gate / ошибку / конец
  useEffect(() => {
    if (!autoRun || busyAgentId) return
    const t = setTimeout(() => useOffice.getState().advance(), 900)
    return () => clearTimeout(t)
  }, [autoRun, busyAgentId, task.status])

  // клик по столу на телефоне сразу открывает инспектор
  useEffect(() => {
    if (selectedId) setView('inspector')
  }, [selectedId])

  const go = (v: MobileView) => {
    setView(v)
    if (v === 'chat' || v === 'inspector') setRightTab(v)
  }
  const panelVisible = view === 'chat' || view === 'inspector'

  return (
    <div className="flex h-full flex-col">
      <TopBar />
      <PipelineBar />
      <div className="flex min-h-0 flex-1">
        <main className={`${view === 'office' || view === 'log' ? 'flex' : 'hidden'} min-w-0 flex-1 flex-col lg:flex`}>
          <div className={`${view === 'log' ? 'hidden' : 'block'} min-h-0 flex-1 lg:block`}>
            <OfficeMap />
          </div>
          <div className={`${view === 'log' ? 'block flex-1' : 'hidden'} min-h-0 border-t border-slate-800 lg:block lg:h-36 lg:flex-none lg:shrink-0`}>
            <LogPanel />
          </div>
        </main>
        <aside className={`${panelVisible ? 'flex' : 'hidden'} w-full shrink-0 flex-col border-slate-800 bg-slate-900 lg:flex lg:w-[480px] lg:border-l`}>
          <div className="hidden border-b border-slate-800 text-sm lg:flex">
            <button onClick={() => setRightTab('chat')} className={`flex-1 py-2 ${rightTab === 'chat' ? 'border-b-2 border-amber-400 text-amber-200' : 'text-slate-400'}`}>
              🧠 Чат Agent 0{pending > 0 && <span className="ml-1 rounded-full bg-amber-500 px-1.5 text-[10px] text-slate-950">{pending}</span>}
            </button>
            <button onClick={() => setRightTab('inspector')} className={`flex-1 py-2 ${rightTab === 'inspector' ? 'border-b-2 border-sky-400 text-sky-200' : 'text-slate-400'}`}>
              🔧 Инспектор{selectedId ? '' : ' (выберите стол)'}
            </button>
          </div>
          <div className="min-h-0 flex-1">{rightTab === 'chat' ? <Agent0Chat /> : <Inspector />}</div>
        </aside>
      </div>

      <nav className="grid shrink-0 grid-cols-4 border-t border-slate-800 bg-slate-900 lg:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {(
          [
            ['office', '🏢', 'Офис'],
            ['chat', '🧠', 'Agent 0'],
            ['inspector', '🔧', 'Инспектор'],
            ['log', '📜', 'Лог'],
          ] as const
        ).map(([v, icon, label]) => (
          <button key={v} onClick={() => go(v)} className={`relative flex min-h-12 flex-col items-center justify-center text-[11px] ${view === v ? 'text-amber-300' : 'text-slate-400'}`}>
            <span className="text-lg leading-none">{icon}</span>
            {label}
            {v === 'chat' && pending > 0 && <span className="absolute top-1 right-[30%] rounded-full bg-amber-500 px-1 text-[9px] text-slate-950">{pending}</span>}
          </button>
        ))}
      </nav>
      <DiffModal />
    </div>
  )
}
