import { useOffice } from '../store'
import { Btn, COLOR, Section, Segmented, Toggle } from './ui'
import PromptEditor from './PromptEditor'
import type { FormatMode } from '../types'
import { effectiveFormat } from '../lib/util'
import { STATUS_LABEL, STATUS_OWNER, isPipeline } from '../data/stateMachine'

export default function Inspector() {
  const { agents, selectedId, select, task, setAgentEnabled, setFormatMode, toggleFunction, toggleSlot, setConditions, logs } = useOffice()
  const agent = agents.find((a) => a.id === selectedId)
  if (!agent) {
    return <div className="p-6 text-sm text-slate-400">Выберите агента на карте офиса.</div>
  }
  const c = COLOR[agent.color] ?? COLOR.sky
  const eff = effectiveFormat(agent, task.format)
  const agentLogs = logs.filter((l) => l.source === agent.code || l.text.startsWith(agent.code)).slice(-8).reverse()

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className={`flex items-center gap-3 border-b border-slate-800 px-4 py-3 ${c.bg}`}>
        <span className="text-3xl">{agent.emoji}</span>
        <div className="min-w-0 flex-1">
          <div className={`text-xs font-bold ${c.text}`}>{agent.code}</div>
          <div className="font-semibold text-slate-100">{agent.name}</div>
          <div className="text-xs text-slate-400">{agent.role}</div>
        </div>
        <button onClick={() => select(null)} className="text-xl text-slate-400 hover:text-white" aria-label="Закрыть">×</button>
      </div>

      <Section title="Состояние">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Toggle on={agent.enabled} onChange={(v) => setAgentEnabled(agent.id, v)} label={agent.enabled ? 'Агент включён' : 'Агент выключен'} />
          {agent.kind === 'agent' && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Формат:</span>
              <Segmented<FormatMode>
                value={agent.formatMode}
                onChange={(v) => setFormatMode(agent.id, v)}
                options={[
                  { value: 'sync', label: `⟳ Задача (${task.format})` },
                  { value: 'Long', label: 'Long' },
                  { value: 'Shorts', label: 'Shorts' },
                ]}
              />
            </div>
          )}
        </div>
        {agent.kind === 'agent' && (
          <p className="mt-2 text-[11px] text-slate-500">
            Эффективный формат: <b className="text-slate-300">{eff}</b>
            {agent.formatMode === 'sync' ? ' — следует за задачей от Agent 0' : ' — локальный оверрайд за столом (Agent 0 его не перезапишет)'}
          </p>
        )}
        {agent.owns.length > 0 && (
          <p className="mt-1 text-[11px] text-slate-500">
            Шаги: {agent.owns.map((s) => STATUS_LABEL[s]).join(' · ')}
            {isPipeline(task.status) && STATUS_OWNER[task.status] === agent.id && <span className="ml-1 text-sky-300">← текущий</span>}
          </p>
        )}
      </Section>

      {agent.id === 'owner_gate' && <OwnerGatePanel />}

      <Section title="Функции">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {agent.functions.map((f) => (
            <Toggle key={f.id} small on={f.enabled} onChange={() => toggleFunction(agent.id, f.id)} label={f.label} />
          ))}
        </div>
      </Section>

      {agent.slots && (
        <Section title="Слоты медиа-кластера">
          <div className="grid grid-cols-2 gap-2">
            {agent.slots.map((s) => (
              <Toggle key={s.id} small on={s.enabled} onChange={() => toggleSlot(agent.id, s.id)} label={<>{s.label}{s.detail && <span className="text-slate-500"> · {s.detail}</span>}</>} />
            ))}
          </div>
        </Section>
      )}

      <Section title="Правила / условия (conditions)">
        <textarea
          value={agent.conditions}
          onChange={(e) => setConditions(agent.id, e.target.value)}
          placeholder={'Напр.:\n- не использовать слово «шок» в хуках\n- для Shorts — не более 120 слов\n- если смета > бюджета → REWORK'}
          className="h-24 w-full resize-y rounded-md border border-slate-600 bg-slate-950 p-2 text-xs"
        />
        <p className="text-[10px] text-slate-500">Добавляются к системному промпту при каждом вызове агента и учитываются Agent 0 при апгрейде.</p>
      </Section>

      {agent.kind === 'agent' && (
        <Section title={`Системный промпт · активная ${agent.activeVersion}`}>
          <PromptEditor agent={agent} />
        </Section>
      )}

      {agent.lastOutput && (
        <Section title="Последний результат">
          <pre className="max-h-60 overflow-auto rounded bg-slate-950 p-2 text-xs whitespace-pre-wrap text-slate-300">{agent.lastOutput}</pre>
        </Section>
      )}

      {agentLogs.length > 0 && (
        <Section title="Лог агента">
          <ul className="space-y-0.5 text-[11px] text-slate-400">
            {agentLogs.map((l) => (
              <li key={l.id}>
                <span className="text-slate-600">{new Date(l.at).toLocaleTimeString('ru-RU')}</span> {l.text}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}

function OwnerGatePanel() {
  const { task, setApproval, transition, approveGate, busyAgentId } = useOffice()
  const atGate = task.status === 'OWNER_APPROVAL' || task.status === 'OWNER_FINAL_REVIEW' || task.status === 'WAITING_APPROVAL'
  const final = task.status === 'OWNER_FINAL_REVIEW' || task.resumeStatus === 'OWNER_FINAL_REVIEW'
  const items: { k: keyof typeof task.approvals; label: string; art?: string }[] = [
    { k: 'hook', label: 'Хук', art: task.artifacts.HOOK_DEVELOPMENT },
    { k: 'script', label: 'Сценарий', art: task.artifacts.SCRIPT_DRAFT },
    { k: 'style', label: 'Стиль (Style Bible)', art: task.artifacts.VISUAL_DEVELOPMENT },
    { k: 'estimate', label: `Предв. смета — $${task.cost.estimatedUsd} / бюджет $${task.budgetUsd}`, art: task.artifacts.COST_ESTIMATION },
  ]
  return (
    <Section title={final ? 'Финальный ревью владельца' : 'Аппрув перед дорогим продакшном'}>
      {!final && (
        <div className="space-y-2">
          {items.map((it) => (
            <details key={it.k} className="rounded border border-slate-700 bg-slate-950/60">
              <summary className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-sm">
                <input type="checkbox" checked={task.approvals[it.k]} onChange={(e) => setApproval(it.k, e.target.checked)} onClick={(e) => e.stopPropagation()} />
                {it.label}
                {!it.art && <span className="ml-auto text-[10px] text-slate-500">нет артефакта</span>}
              </summary>
              {it.art && <pre className="max-h-40 overflow-auto px-2 pb-2 text-[11px] whitespace-pre-wrap text-slate-300">{it.art}</pre>}
            </details>
          ))}
        </div>
      )}
      {final && task.artifacts.FINANCIAL_RECONCILIATION && (
        <pre className="max-h-40 overflow-auto rounded bg-slate-950 p-2 text-[11px] whitespace-pre-wrap text-slate-300">{task.artifacts.FINANCIAL_RECONCILIATION}</pre>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Btn variant="amber" disabled={!atGate || !!busyAgentId} onClick={() => approveGate('owner')}>
          ✓ {final ? 'Одобрить к публикации' : 'Одобрить и запустить продакшн'}
        </Btn>
        <Btn disabled={!atGate} onClick={() => transition('REWORK', 'Owner Gate', 'владелец вернул на доработку')}>↩ На доработку</Btn>
        <Btn variant="danger" disabled={!atGate} onClick={() => transition('CANCELLED', 'Owner Gate', 'отменено владельцем')}>✕ Отменить</Btn>
      </div>
      {!atGate && <p className="mt-2 text-[11px] text-slate-500">Кнопки активны, когда задача стоит на Owner Gate.</p>}
    </Section>
  )
}
