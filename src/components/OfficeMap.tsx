import { useEffect, useState } from 'react'
import { useOffice } from '../store'
import type { AgentConfig } from '../types'
import { COLOR } from './ui'
import { effectiveFormat } from '../lib/util'
import { isPipeline, stepTeam } from '../data/stateMachine'

/** Раскладка комнат на сетке из 12 колонок */
const ROOMS: { id: string; col: string; room: string }[] = [
  { id: 'agent0', col: 'col-span-12 sm:col-span-6 xl:col-span-4', room: 'Кабинет дирижёра' },
  { id: 'agent1_3', col: 'col-span-12 sm:col-span-6 xl:col-span-4', room: 'Отдел разведки' },
  { id: 'agent4', col: 'col-span-12 sm:col-span-6 xl:col-span-4', room: 'Продюсерская' },
  { id: 'agent5', col: 'col-span-12 sm:col-span-6 xl:col-span-3', room: 'Хук-лаборатория' },
  { id: 'agent6', col: 'col-span-12 sm:col-span-6 xl:col-span-3', room: 'Сценарная' },
  { id: 'owner_gate', col: 'col-span-12 sm:col-span-6 xl:col-span-3', room: 'Переговорная' },
  { id: 'finctrl', col: 'col-span-12 sm:col-span-6 xl:col-span-3', room: 'Финконтроль · независимый' },
  { id: 'agent7', col: 'col-span-12 sm:col-span-6 xl:col-span-3', room: 'Арт-студия' },
  { id: 'agent8', col: 'col-span-12 sm:col-span-6 xl:col-span-3', room: 'Анимационная' },
  { id: 'agent9', col: 'col-span-12 sm:col-span-6 xl:col-span-3', room: 'Студия звукозаписи' },
  { id: 'agent10', col: 'col-span-12 sm:col-span-6 xl:col-span-3', room: 'Монтажная' },
]

export default function OfficeMap() {
  const agents = useOffice((s) => s.agents)
  return (
    <div className="office-floor h-full overflow-auto p-3 lg:p-4">
      <div className="grid grid-cols-12 gap-3">
        {ROOMS.map((r) => {
          const a = agents.find((x) => x.id === r.id)
          if (!a) return null
          return (
            <div key={r.id} className={`${r.col} rounded-xl border border-slate-700/70 bg-slate-900/60 p-2`}>
              <div className="mb-1.5 px-1 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">{r.room}</div>
              <AgentDesk agent={a} />
            </div>
          )
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
        <span>Agent 0 → Agent 4 → специалисты 5–10</span>
        <span>·</span>
        <span>Financial Controller независим и отчитывается Agent 0</span>
      </div>
      <p className="mt-1 text-center text-xs text-slate-500">Кликните по столу агента, чтобы открыть инспектор · подсветка = изменения параметров</p>
    </div>
  )
}

function AgentDesk({ agent }: { agent: AgentConfig }) {
  const { task, selectedId, select, highlights, busyAgentId, proposals } = useOffice()
  const c = COLOR[agent.color] ?? COLOR.sky
  const fmt = effectiveFormat(agent, task.format)
  const isCurrent =
    (isPipeline(task.status) && stepTeam(task.status).includes(agent.id)) ||
    (agent.id === 'owner_gate' && task.status === 'WAITING_APPROVAL')
  const busy = busyAgentId === agent.id
  const pending = proposals.filter((p) => p.agentId === agent.id && p.status === 'pending').length

  // пульсация при изменении параметров
  const hl = highlights[agent.id]
  const [pulseKey, setPulseKey] = useState(0)
  useEffect(() => {
    if (hl) setPulseKey((k) => k + 1)
  }, [hl])

  return (
    <button
      key={pulseKey}
      onClick={() => select(agent.id)}
      className={`relative w-full rounded-lg border p-3 text-left transition-all hover:brightness-125 ${c.bg} ${c.border} ${
        selectedId === agent.id ? `ring-2 ${c.ring}` : ''
      } ${!agent.enabled ? 'opacity-40 grayscale' : ''} ${pulseKey > 0 ? 'highlight-pulse' : ''}`}
    >
      {/* «стол» */}
      <div className="flex items-start gap-3">
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 bg-slate-950 text-2xl ${c.border} ${busy ? 'agent-working' : ''}`}
        >
          {agent.emoji}
        </div>
        <div className="min-w-0 flex-1">
          <div className={`text-xs font-bold ${c.text}`}>{agent.code}</div>
          <div className="truncate text-sm font-semibold text-slate-100">{agent.name}</div>
          <div className="line-clamp-2 text-[11px] leading-tight text-slate-400">{agent.role}</div>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
        <span className={`rounded px-1.5 py-0.5 font-semibold ${agent.enabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-600/40 text-slate-400'}`}>
          {agent.enabled ? 'ON' : 'OFF'}
        </span>
        {agent.kind === 'agent' && (
          <span className={`rounded px-1.5 py-0.5 font-semibold ${fmt === 'Long' ? 'bg-indigo-500/25 text-indigo-200' : 'bg-pink-500/25 text-pink-200'}`}>
            {fmt}
            {agent.formatMode !== 'sync' && ' ✎'}
          </span>
        )}
        <span className="rounded bg-slate-700/70 px-1.5 py-0.5 text-slate-300">prompt {agent.activeVersion}</span>
        {pending > 0 && <span className="rounded bg-amber-500/30 px-1.5 py-0.5 font-semibold text-amber-200">⬆ {pending} апгрейд</span>}
        {isCurrent && <span className="rounded bg-sky-500/30 px-1.5 py-0.5 font-semibold text-sky-200">{busy ? '⚙ работает…' : '● текущий шаг'}</span>}
      </div>

      {agent.slots && (
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {agent.slots.map((s) => (
            <div
              key={s.id}
              className={`rounded border px-1.5 py-1 text-center text-[10px] ${
                s.enabled && agent.enabled ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-slate-600 bg-slate-800 text-slate-500'
              } ${busy && s.enabled ? 'agent-working' : ''}`}
            >
              <div className="font-semibold">{s.label}</div>
              {s.detail && <div className="text-[9px] opacity-70">{s.detail}</div>}
            </div>
          ))}
        </div>
      )}

      {agent.id === 'owner_gate' && (
        <div className="mt-2 grid grid-cols-4 gap-1 text-center text-[10px]">
          {(['hook', 'script', 'style', 'estimate'] as const).map((k) => (
            <div key={k} className={`rounded px-1 py-0.5 ${task.approvals[k] ? 'bg-emerald-500/25 text-emerald-200' : 'bg-slate-800 text-slate-500'}`}>
              {task.approvals[k] ? '✓' : '○'} {{ hook: 'хук', script: 'сцен.', style: 'стиль', estimate: 'смета' }[k]}
            </div>
          ))}
        </div>
      )}
    </button>
  )
}
