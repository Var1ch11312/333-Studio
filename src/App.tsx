import { useEffect } from 'react'
import { useOffice } from './store'
import OfficeMap from './components/OfficeMap'
import Inspector from './components/Inspector'
import Agent0Chat from './components/Agent0Chat'
import DiffModal from './components/DiffModal'
import { LogPanel, PipelineBar, TopBar } from './components/TopBar'

export default function App() {
  const { rightTab, setRightTab, selectedId, autoRun, busyAgentId, task, proposals } = useOffice()
  const pending = proposals.filter((p) => p.status === 'pending').length

  // Авто-режим: шаги идут сами, пока не упрёмся в Owner Gate / ошибку / конец
  useEffect(() => {
    if (!autoRun || busyAgentId) return
    const t = setTimeout(() => useOffice.getState().advance(), 900)
    return () => clearTimeout(t)
  }, [autoRun, busyAgentId, task.status])

  return (
    <div className="flex h-full flex-col">
      <TopBar />
      <PipelineBar />
      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <OfficeMap />
          </div>
          <div className="h-36 shrink-0 border-t border-slate-800">
            <LogPanel />
          </div>
        </main>
        <aside className="flex w-[480px] shrink-0 flex-col border-l border-slate-800 bg-slate-900">
          <div className="flex border-b border-slate-800 text-sm">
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
      <DiffModal />
    </div>
  )
}
