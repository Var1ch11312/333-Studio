import { useRef, useState } from 'react'
import { useOffice } from '../store'
import { Btn, Segmented, Toggle } from './ui'
import { PIPELINE, SPECIAL, STATUS_LABEL, statusColor, canTransition } from '../data/stateMachine'
import { downloadJson, readFileText } from '../lib/util'
import { isLive } from '../lib/llm'
import { BulkPromptsModal, SettingsModal } from './Modals'
import type { PersistedConfig, TaskStatus, VideoFormat } from '../types'

export function TopBar() {
  const { task, setTask, setTaskFormat, settings, advance, busyAgentId, autoRun, setAutoRun, newTask, exportConfig, importConfig, log } = useOffice()
  const [modal, setModal] = useState<'prompts' | 'settings' | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const live = isLive(settings)

  const onImport = async (f?: File) => {
    if (!f) return
    try {
      importConfig(JSON.parse(await readFileText(f)) as PersistedConfig)
    } catch (e) {
      log('error', 'system', `Импорт не удался: ${e instanceof Error ? e.message : String(e)}`)
      alert('Не удалось импортировать файл: ' + (e instanceof Error ? e.message : String(e)))
    }
  }

  return (
    <header className="flex flex-wrap items-center gap-3 border-b border-slate-800 bg-slate-900 px-4 py-2">
      <div className="mr-2">
        <div className="text-sm font-bold text-slate-100">▶ YouTube AI Production Office <span className="text-amber-400">v1.0</span></div>
        <div className={`text-[10px] font-semibold ${live ? 'text-emerald-400' : 'text-slate-400'}`}>{live ? `● LIVE · ${settings.model}` : '○ MOCK-симуляция'}</div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/60 px-2 py-1">
        <input
          value={task.topic}
          onChange={(e) => setTask({ topic: e.target.value, title: e.target.value.slice(0, 60) || 'Новый ролик' }, 'owner')}
          placeholder="Тема ролика"
          className="w-48 rounded bg-transparent px-1 text-sm text-slate-100 focus:outline-none"
        />
        <Segmented<VideoFormat> value={task.format} onChange={(v) => setTaskFormat(v, 'owner')} options={[{ value: 'Long', label: 'Long' }, { value: 'Shorts', label: 'Shorts' }]} />
        <label className="flex items-center gap-1 text-xs text-slate-400">
          $
          <input
            type="number"
            min={0}
            value={task.budgetUsd}
            onChange={(e) => setTask({ budgetUsd: Number(e.target.value) || 0 }, 'owner')}
            className="w-16 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-xs text-slate-100"
          />
        </label>
        <span className="text-[11px] text-slate-400">
          смета ${task.cost.estimatedUsd} · факт <span className={task.cost.actualUsd > task.budgetUsd ? 'text-red-400' : 'text-slate-200'}>${task.cost.actualUsd}</span>
        </span>
      </div>

      <div className="flex items-center gap-2">
        <Btn variant="primary" disabled={!!busyAgentId} onClick={() => advance()} title="Выполнить текущий шаг стейт-машины">
          {busyAgentId ? '⚙ Работает…' : '▶ Шаг'}
        </Btn>
        <Toggle small on={autoRun} onChange={setAutoRun} label={<span className="text-xs">Авто</span>} />
        <Btn variant="ghost" onClick={() => confirm('Начать новую задачу? Артефакты текущей будут очищены.') && newTask()}>＋ Задача</Btn>
      </div>

      <div className="ml-auto flex items-center gap-1">
        <Btn variant="amber" onClick={() => setModal('prompts')}>📥 Промпты</Btn>
        <Btn variant="ghost" onClick={() => downloadJson(`yt-office-config-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, exportConfig())}>⇩ Export JSON</Btn>
        <Btn variant="ghost" onClick={() => fileRef.current?.click()}>⇧ Import JSON</Btn>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { onImport(e.target.files?.[0]); e.target.value = '' }} />
        <Btn variant="ghost" onClick={() => setModal('settings')} title="Настройки LLM">⚙</Btn>
      </div>

      {modal === 'prompts' && <BulkPromptsModal onClose={() => setModal(null)} />}
      {modal === 'settings' && <SettingsModal onClose={() => setModal(null)} />}
    </header>
  )
}

export function PipelineBar() {
  const { task, transition } = useOffice()
  const curIdx = PIPELINE.indexOf(task.status as (typeof PIPELINE)[number])
  const resumeIdx = task.resumeStatus ? PIPELINE.indexOf(task.resumeStatus) : -1
  const pointer = curIdx >= 0 ? curIdx : resumeIdx

  return (
    <div className="flex items-center gap-2 border-b border-slate-800 bg-slate-900/70 px-4 py-2">
      <span className={`shrink-0 rounded border px-2 py-0.5 text-xs font-bold ${statusColor(task.status)}`}>{task.status}</span>
      <div className="flex flex-1 items-center gap-0.5 overflow-x-auto">
        {PIPELINE.map((s, i) => (
          <div
            key={s}
            title={`${s} — ${STATUS_LABEL[s]}`}
            className={`flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] whitespace-nowrap ${
              i === pointer ? (curIdx >= 0 ? 'bg-sky-500 font-bold text-white' : 'bg-orange-500/60 font-bold text-white') : i < pointer ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-500'
            } ${s === 'OWNER_APPROVAL' || s === 'OWNER_FINAL_REVIEW' ? 'ring-1 ring-amber-500/60' : ''}`}
          >
            {i < pointer ? '✓' : i + 1} {STATUS_LABEL[s]}
          </div>
        ))}
      </div>
      <select
        value=""
        onChange={(e) => e.target.value && transition(e.target.value as TaskStatus, 'owner', 'ручной перевод')}
        className="shrink-0 rounded border border-slate-700 bg-slate-800 px-1 py-0.5 text-[11px] text-slate-300"
        title="Ручной перевод статуса (с валидацией стейт-машины)"
      >
        <option value="">Перевести статус…</option>
        {[...SPECIAL, ...PIPELINE].map((s) => (
          <option key={s} value={s} disabled={!canTransition(task.status, s)}>
            {s}
          </option>
        ))}
      </select>
    </div>
  )
}

export function LogPanel() {
  const logs = useOffice((s) => s.logs)
  const color = { info: 'text-slate-300', change: 'text-amber-300', warn: 'text-orange-400', error: 'text-red-400', llm: 'text-emerald-300' }
  return (
    <div className="h-full overflow-y-auto bg-slate-950 px-3 py-2 font-mono text-[11px]">
      {logs.length === 0 && <div className="text-slate-600">Лог пуст. Нажмите «▶ Шаг» или напишите Agent 0.</div>}
      {[...logs].reverse().map((l) => (
        <div key={l.id} className={color[l.level]}>
          <span className="text-slate-600">{new Date(l.at).toLocaleTimeString('ru-RU')}</span> <span className="text-slate-500">[{l.source}]</span> {l.text}
        </div>
      ))}
    </div>
  )
}
