import { useMemo, useState, useEffect } from 'react'
import { useOffice } from '../store'
import { Btn, Modal, Segmented } from './ui'
import { diffStats, lineDiff } from '../lib/diff'
import { activePrompt } from '../lib/util'

export default function DiffModal() {
  const { openProposalId, openProposal, proposals, agents, applyProposal, rejectProposal } = useOffice()
  const p = proposals.find((x) => x.id === openProposalId)
  const agent = agents.find((a) => a.id === p?.agentId)
  const [tab, setTab] = useState<'diff' | 'preview' | 'edit'>('diff')
  const [edited, setEdited] = useState('')

  useEffect(() => {
    if (p) {
      setEdited(p.proposedText)
      setTab('diff')
    }
  }, [p?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // для закрытых предложений сравниваем с версией, от которой они строились
  const base = !agent
    ? ''
    : p?.status === 'pending'
      ? activePrompt(agent).text
      : (agent.prompts.find((v) => v.version === p?.baseVersion)?.text ?? activePrompt(agent).text)
  const target = tab === 'edit' ? edited : (edited || p?.proposedText) ?? ''
  const d = useMemo(() => lineDiff(base, target), [base, target])
  const st = diffStats(d)

  if (!p || !agent) return null
  const pending = p.status === 'pending'
  const wasEdited = edited !== p.proposedText

  return (
    <Modal wide onClose={() => openProposal(null)} title={<>⬆ Апгрейд промпта · {agent.code} {agent.name} · {p.format}</>}>
      <div className="mb-3 space-y-1 text-xs text-slate-400">
        <div>
          Сравнение: активная <b className="text-slate-200">{agent.activeVersion}</b> → предложение Agent 0
          {p.baseVersion !== agent.activeVersion && <span className="text-amber-300"> (предложение строилось от {p.baseVersion})</span>}
          {' · '}
          <span className="text-emerald-400">+{st.added}</span> <span className="text-red-400">−{st.removed}</span> строк
        </div>
        <div>Запрос: «{p.instruction}»</div>
        {p.rationale && <div className="whitespace-pre-wrap text-amber-200/80">Обоснование: {p.rationale}</div>}
      </div>

      <div className="mb-3 flex items-center justify-between">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'diff', label: 'Diff' },
            { value: 'preview', label: 'Предпросмотр' },
            { value: 'edit', label: 'Править перед применением' },
          ]}
        />
        {!pending && <span className={`rounded px-2 py-1 text-xs ${p.status === 'applied' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700 text-slate-300'}`}>{p.status === 'applied' ? 'Применено' : 'Отклонено'}</span>}
      </div>

      {tab === 'diff' && (
        <div className="max-h-[55vh] overflow-auto rounded border border-slate-700 bg-slate-950 font-mono text-xs">
          {d.map((l, i) => (
            <div
              key={i}
              className={`flex whitespace-pre-wrap ${l.type === 'add' ? 'bg-emerald-500/15 text-emerald-200' : l.type === 'del' ? 'bg-red-500/15 text-red-200 line-through decoration-red-400/40' : 'text-slate-400'}`}
            >
              <span className="w-10 shrink-0 pr-2 text-right text-slate-600 select-none">{l.a ?? ''}</span>
              <span className="w-10 shrink-0 pr-2 text-right text-slate-600 select-none">{l.b ?? ''}</span>
              <span className="w-4 shrink-0 select-none">{l.type === 'add' ? '+' : l.type === 'del' ? '−' : ' '}</span>
              <span className="flex-1">{l.text || ' '}</span>
            </div>
          ))}
        </div>
      )}
      {tab === 'preview' && (
        <pre className="max-h-[55vh] overflow-auto rounded border border-slate-700 bg-slate-950 p-3 text-xs whitespace-pre-wrap text-slate-200">{target}</pre>
      )}
      {tab === 'edit' && (
        <textarea
          value={edited}
          onChange={(e) => setEdited(e.target.value)}
          disabled={!pending}
          className="h-[55vh] w-full rounded border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100"
        />
      )}

      <div className="mt-4 flex items-center justify-end gap-2">
        {wasEdited && pending && <span className="mr-auto text-xs text-amber-300">Вы правили предложение — будет применена ваша версия</span>}
        <Btn onClick={() => openProposal(null)} variant="ghost">Закрыть</Btn>
        <Btn
          variant="danger"
          disabled={!pending}
          onClick={() => {
            rejectProposal(p.id)
            openProposal(null)
          }}
        >
          ✕ Отклонить
        </Btn>
        <Btn
          variant="amber"
          disabled={!pending || !edited.trim()}
          onClick={() => {
            applyProposal(p.id, wasEdited ? edited : undefined)
            openProposal(null)
          }}
        >
          ✓ Применить к агенту (новая версия)
        </Btn>
      </div>
    </Modal>
  )
}
