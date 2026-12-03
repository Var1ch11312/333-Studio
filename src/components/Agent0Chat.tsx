import { useEffect, useRef, useState } from 'react'
import { useOffice } from '../store'
import { Btn } from './ui'
import { agent0Reply, improvePrompt, parseIntent } from '../lib/agent0'
import { isLive } from '../lib/llm'
import { timeShort, effectiveFormat } from '../lib/util'

const QUICK = [
  'Делаем Shorts, тема: почему кошки мурчат, бюджет 40$',
  'Переключаем на Long',
  'Улучши промпт агента 5 под Shorts: хуки агрессивнее',
  'Выключи агента 8',
  'Дальше',
]

export default function Agent0Chat() {
  const store = useOffice()
  const { chat, proposals, openProposal, settings } = store
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chat.length])

  const send = async (raw?: string) => {
    const msg = (raw ?? text).trim()
    if (!msg || busy) return
    setText('')
    const s = useOffice.getState()
    s.addChat({ role: 'owner', text: msg })
    const agent0 = s.agents.find((a) => a.id === 'agent0')!
    if (!agent0.enabled) {
      s.addChat({ role: 'system', text: 'Agent 0 выключен. Включите его в инспекторе.' })
      return
    }
    const can = (id: string) => agent0.functions.find((f) => f.id === id)?.enabled !== false

    setBusy(true)
    const intent = parseIntent(msg)
    const applied: string[] = []
    try {
      // 1. параметры задачи
      if (intent.reset) {
        s.newTask()
        applied.push('создана новая задача')
      }
      if (intent.format && can('format_control')) {
        const before = useOffice.getState().task.format
        if (before !== intent.format) {
          s.setTaskFormat(intent.format, 'Agent 0')
          const st = useOffice.getState()
          const overrides = st.agents.filter((a) => a.formatMode !== 'sync' && a.formatMode !== intent.format)
          applied.push(`формат ${before} → ${intent.format}` + (overrides.length ? ` (оверрайд за столом сохранён: ${overrides.map((a) => a.code).join(', ')})` : ''))
        } else applied.push(`формат уже ${intent.format}`)
      }
      if (intent.topic) {
        s.setTask({ topic: intent.topic, title: intent.topic.slice(0, 60) }, 'Agent 0')
        applied.push(`тема: «${intent.topic}»`)
      }
      if (intent.budgetUsd && can('budget_control')) {
        s.setTask({ budgetUsd: intent.budgetUsd }, 'Agent 0')
        applied.push(`бюджет: $${intent.budgetUsd}`)
      }
      for (const id of intent.disable) {
        if (id === 'agent0') continue
        s.setAgentEnabled(id, false, 'Agent 0')
        applied.push(`выключен ${s.agents.find((a) => a.id === id)?.code}`)
      }
      for (const id of intent.enable) {
        s.setAgentEnabled(id, true, 'Agent 0')
        applied.push(`включён ${s.agents.find((a) => a.id === id)?.code}`)
      }
      if (intent.approve) {
        const st = useOffice.getState()
        const gate = st.task.status === 'WAITING_APPROVAL' ? st.task.resumeStatus : st.task.status
        if (gate === 'OWNER_APPROVAL' || gate === 'OWNER_FINAL_REVIEW') {
          if (gate === 'OWNER_APPROVAL') (['hook', 'script', 'style', 'estimate'] as const).forEach((k) => st.setApproval(k, true))
          const ok = st.approveGate('Agent 0 по слову владельца')
          applied.push(ok ? (gate === 'OWNER_APPROVAL' ? 'аппрув получен (хук, сценарий, стиль, смета) — продакшн запущен' : 'одобрено к публикации') : 'аппрув не прошёл — см. лог')
        } else applied.push('сейчас нечего одобрять')
      } else if (intent.advance) {
        await useOffice.getState().advance()
        applied.push(`выполнен шаг → ${useOffice.getState().task.status}`)
      }

      // 2. апгрейд промптов
      if (intent.improveInstruction) {
        if (!can('prompt_upgrade')) {
          applied.push('апгрейд промптов: функция у Agent 0 выключена')
        } else if (!intent.improve.length) {
          applied.push('апгрейд промпта: не понял, какого агента — укажите «агента 5» и т.п.')
        } else {
          for (const id of intent.improve) {
            const st = useOffice.getState()
            const agent = st.agents.find((a) => a.id === id)!
            const fmt = intent.format ?? effectiveFormat(agent, st.task.format)
            const res = await improvePrompt({ agent, agent0: st.agents.find((a) => a.id === 'agent0')!, instruction: msg, format: fmt, task: st.task, settings: st.settings })
            const pid = st.addProposal({ agentId: id, baseVersion: agent.activeVersion, proposedText: res.text, instruction: msg, format: fmt, rationale: res.rationale })
            st.addChat({ role: 'agent0', text: `Апгрейд промпта ${agent.code} (${fmt}) готов. ${res.rationale}`, proposalId: pid })
            applied.push(`подготовлен апгрейд промпта ${agent.code} — ждёт вашего решения`)
            st.openProposal(pid)
          }
        }
      }

      // 3. ответ
      const st = useOffice.getState()
      const reply = await agent0Reply({
        agent0: st.agents.find((a) => a.id === 'agent0')!,
        agents: st.agents,
        task: st.task,
        history: st.chat.slice(0, -1),
        userText: msg,
        appliedSummary: applied,
        settings: st.settings,
      })
      st.addChat({ role: 'agent0', text: reply.text })
      if (reply.live) st.log('llm', 'Agent 0', 'Ответ в чате (LLM)')
    } catch (e) {
      const err = e instanceof Error ? e.message : String(e)
      useOffice.getState().addChat({ role: 'system', text: `Ошибка: ${err}${applied.length ? `\nПрименено до ошибки: ${applied.join('; ')}` : ''}` })
      useOffice.getState().log('error', 'Agent 0', err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-slate-800 bg-amber-500/10 px-4 py-2">
        <span className="text-2xl">🧠</span>
        <div className="flex-1">
          <div className="text-sm font-semibold text-amber-200">Agent 0 — Chief Orchestrator</div>
          <div className="text-[10px] text-slate-400">{isLive(settings) ? `LLM · ${settings.model}` : 'MOCK-режим (распознавание команд)'}</div>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {chat.map((m) => {
          const p = m.proposalId ? proposals.find((x) => x.id === m.proposalId) : undefined
          return (
            <div key={m.id} className={`flex ${m.role === 'owner' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[88%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap ${
                  m.role === 'owner'
                    ? 'bg-sky-600 text-white'
                    : m.role === 'agent0'
                      ? 'border border-amber-500/30 bg-slate-800 text-slate-100'
                      : 'bg-slate-800/50 text-xs text-slate-400 italic'
                }`}
              >
                {m.text}
                {p && (
                  <div className="mt-2">
                    <Btn variant={p.status === 'pending' ? 'amber' : 'ghost'} className="text-xs" onClick={() => openProposal(p.id)}>
                      {p.status === 'pending' ? '🔍 Открыть diff и решить' : p.status === 'applied' ? '✓ Применено — посмотреть' : '✗ Отклонено — посмотреть'}
                    </Btn>
                  </div>
                )}
                <div className={`mt-1 text-[9px] ${m.role === 'owner' ? 'text-sky-200' : 'text-slate-500'}`}>{timeShort(m.at)}</div>
              </div>
            </div>
          )
        })}
        {busy && <div className="text-xs text-amber-300">Agent 0 думает…</div>}
        <div ref={endRef} />
      </div>

      <div className="border-t border-slate-800 p-2">
        <div className="mb-2 flex gap-1 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible lg:pb-0">
          {QUICK.map((q) => (
            <button key={q} onClick={() => send(q)} disabled={busy} className="shrink-0 rounded-full border border-slate-700 px-2 py-0.5 text-[10px] whitespace-nowrap text-slate-400 hover:border-amber-500 hover:text-amber-200 disabled:opacity-40">
              {q}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
          className="flex gap-2"
        >
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              }
            }}
            rows={2}
            placeholder="Напишите Agent 0… (Enter — отправить, Shift+Enter — перенос)"
            className="flex-1 resize-none rounded-md border border-slate-600 bg-slate-950 p-2 text-sm focus:border-amber-500 focus:outline-none"
          />
          <Btn type="submit" variant="amber" disabled={busy || !text.trim()}>
            ➤
          </Btn>
        </form>
      </div>
    </div>
  )
}
