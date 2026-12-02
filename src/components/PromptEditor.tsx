import { useEffect, useRef, useState } from 'react'
import { useOffice } from '../store'
import type { AgentConfig, VideoFormat } from '../types'
import { Btn, Segmented } from './ui'
import { activePrompt, effectiveFormat, readFileText, timeShort } from '../lib/util'
import { improvePrompt } from '../lib/agent0'
import { isLive } from '../lib/llm'

export default function PromptEditor({ agent }: { agent: AgentConfig }) {
  const { savePromptVersion, setActiveVersion, task, settings, agents, addProposal, openProposal, proposals, log, addChat } = useOffice()
  const active = activePrompt(agent)
  const [viewVersion, setViewVersion] = useState(agent.activeVersion)
  const viewed = agent.prompts.find((p) => p.version === viewVersion) ?? active
  const [draft, setDraft] = useState(viewed.text)
  const [note, setNote] = useState('')
  const [instruction, setInstruction] = useState('')
  const [improveFormat, setImproveFormat] = useState<VideoFormat>(effectiveFormat(agent, task.format))
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  // при смене агента / появлении новой версии — синхронизируем
  useEffect(() => {
    setViewVersion(agent.activeVersion)
  }, [agent.id, agent.activeVersion])
  useEffect(() => {
    setDraft(viewed.text)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent.id, viewVersion, viewed.text])
  useEffect(() => {
    setImproveFormat(effectiveFormat(agent, task.format))
  }, [agent.id, agent.formatMode, task.format])

  const dirty = draft !== viewed.text
  const pending = proposals.filter((p) => p.agentId === agent.id && p.status === 'pending')

  const save = () => {
    if (!draft.trim()) return
    savePromptVersion(agent.id, draft, note.trim() || 'Ручная правка', 'manual')
    setNote('')
  }

  const pasteFromClipboard = async () => {
    try {
      const t = await navigator.clipboard.readText()
      if (t) setDraft(t)
    } catch {
      log('warn', 'browser', 'Нет доступа к буферу обмена — вставьте вручную (Ctrl+V)')
    }
  }

  const onFile = async (f: File | undefined) => {
    if (!f) return
    setDraft(await readFileText(f))
    setNote(`Из файла ${f.name}`)
  }

  const improve = async () => {
    const agent0 = agents.find((a) => a.id === 'agent0')!
    if (!agent0.functions.find((f) => f.id === 'prompt_upgrade')?.enabled) {
      log('warn', 'Agent 0', 'Функция «Апгрейд промптов» у Agent 0 выключена')
      return
    }
    setBusy(true)
    const instr = instruction.trim() || `Улучши промпт под формат ${improveFormat} и текущую задачу`
    try {
      // за основу берём текущий черновик, если он изменён
      const base = dirty ? { ...agent, prompts: [...agent.prompts, { ...active, text: draft }] } : agent
      const res = await improvePrompt({ agent: base, agent0, instruction: instr, format: improveFormat, task, settings })
      const id = addProposal({
        agentId: agent.id,
        baseVersion: agent.activeVersion + (dirty ? ' + черновик' : ''),
        proposedText: res.text,
        instruction: instr,
        format: improveFormat,
        rationale: res.rationale,
      })
      addChat({ role: 'agent0', text: `Подготовил апгрейд промпта для ${agent.code} (${improveFormat}). ${res.rationale}`, proposalId: id })
      openProposal(id)
      setInstruction('')
    } catch (e) {
      log('error', 'Agent 0', `Апгрейд не удался: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={viewVersion}
          onChange={(e) => setViewVersion(e.target.value)}
          className="rounded border border-slate-600 bg-slate-800 px-2 py-1 text-xs"
        >
          {[...agent.prompts].reverse().map((p) => (
            <option key={p.version} value={p.version}>
              {p.version} {p.version === agent.activeVersion ? '● активная' : ''} · {p.source} · {timeShort(p.createdAt)}
            </option>
          ))}
        </select>
        {viewVersion !== agent.activeVersion && (
          <Btn variant="ghost" className="text-xs" onClick={() => setActiveVersion(agent.id, viewVersion)}>
            Сделать активной
          </Btn>
        )}
        <span className="truncate text-[11px] text-slate-500" title={viewed.note}>
          {viewed.note}
        </span>
      </div>

      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        spellCheck={false}
        placeholder="Вставьте сюда готовый системный промпт агента…"
        className="h-72 w-full resize-y rounded-md border border-slate-600 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-100 focus:border-sky-500 focus:outline-none"
      />

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Комментарий к версии (необязательно)"
          className="min-w-40 flex-1 rounded border border-slate-600 bg-slate-800 px-2 py-1.5 text-xs"
        />
        <Btn variant="primary" disabled={!dirty || !draft.trim()} onClick={save}>
          💾 Сохранить как новую версию
        </Btn>
      </div>
      <div className="flex flex-wrap gap-2">
        <Btn variant="ghost" className="text-xs" onClick={pasteFromClipboard}>📋 Вставить из буфера</Btn>
        <Btn variant="ghost" className="text-xs" onClick={() => fileRef.current?.click()}>📄 Из файла .md/.txt</Btn>
        <Btn variant="ghost" className="text-xs" onClick={() => navigator.clipboard.writeText(draft)}>⧉ Копировать</Btn>
        <Btn variant="ghost" className="text-xs" disabled={!dirty} onClick={() => setDraft(viewed.text)}>↺ Отменить правки</Btn>
        <input ref={fileRef} type="file" accept=".md,.txt,text/plain,text/markdown" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = '' }} />
      </div>
      <div className="text-[11px] text-slate-500">{draft.length.toLocaleString('ru-RU')} символов · ~{Math.ceil(draft.length / 3.5).toLocaleString('ru-RU')} токенов{dirty && ' · есть несохранённые изменения'}</div>

      {/* Апгрейд через Agent 0 */}
      <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-semibold text-amber-300">🧠 Улучшить через Agent 0</span>
          <span className="text-[10px] text-slate-400">{isLive(settings) ? `LLM · ${settings.model}` : 'MOCK'}</span>
        </div>
        <textarea
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder="Что улучшить? Напр.: «сделай хуки агрессивнее, добавь проверку на кликбейт»"
          className="mb-2 h-16 w-full resize-y rounded border border-slate-600 bg-slate-950 p-2 text-xs"
        />
        <div className="flex items-center justify-between gap-2">
          <Segmented value={improveFormat} onChange={setImproveFormat} options={[{ value: 'Long', label: 'Long' }, { value: 'Shorts', label: 'Shorts' }]} />
          <Btn variant="amber" disabled={busy} onClick={improve}>
            {busy ? 'Agent 0 думает…' : 'Предложить улучшение'}
          </Btn>
        </div>
        {pending.length > 0 && (
          <div className="mt-2 space-y-1">
            {pending.map((p) => (
              <button key={p.id} onClick={() => openProposal(p.id)} className="block w-full rounded bg-amber-500/15 px-2 py-1 text-left text-xs text-amber-200 hover:bg-amber-500/25">
                ⬆ Ожидает решения: {p.format} · {p.instruction.slice(0, 50)}… — открыть diff
              </button>
            ))}
          </div>
        )}
        <p className="mt-2 text-[10px] text-slate-500">Agent 0 никогда не перезаписывает промпт сам — вы увидите diff и решите: применить (новая версия) или отклонить.</p>
      </div>
    </div>
  )
}
