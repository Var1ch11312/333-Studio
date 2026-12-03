import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import type {
  AgentConfig,
  ChatMessage,
  LlmSettings,
  LogEntry,
  LogLevel,
  PersistedConfig,
  PipelineStatus,
  PromptProposal,
  PromptVersion,
  Task,
  TaskStatus,
  VideoFormat,
  FormatMode,
} from './types'
import { createDefaultAgents, filePromptFor, LAYOUT_VERSION, STABLE_AGENT_IDS } from './data/agents'
import { canTransition, isPipeline, nextStatus, STATUS_LABEL, STATUS_OWNER, stepTeam } from './data/stateMachine'
import { bumpVersion, nowIso, uid, effectiveFormat, safeStorage } from './lib/util'
import { DEFAULT_MODEL } from './lib/llm'
import { runStep, estimateCost } from './lib/simulation'

const STORAGE_KEY = 'yt-ai-office/v1'
const KEY_STORAGE = 'yt-ai-office/api-key' // ключ хранится отдельно и НЕ попадает в экспорт

/**
 * Переносит пользовательские настройки (вкл/выкл, формат, условия, промпты, тумблеры функций)
 * из сохранённых агентов в актуальные дефолты. Имена, роли и состав функций берутся из кода.
 * ids — каким агентам разрешён перенос (при смене раскладки роль у одинаковых id могла измениться).
 */
function carryOver(saved: AgentConfig[] | undefined, ids: string[] | 'all'): AgentConfig[] {
  return createDefaultAgents().map((d) => {
    const old = saved?.find((a) => a.id === d.id)
    if (!old || (ids !== 'all' && !ids.includes(d.id))) return d
    const onlyDefaultPrompt = old.prompts?.length === 1 && old.prompts[0].source === 'default'
    return {
      ...d,
      enabled: old.enabled ?? d.enabled,
      formatMode: old.formatMode ?? d.formatMode,
      conditions: old.conditions ?? d.conditions,
      prompts: onlyDefaultPrompt || !old.prompts?.length ? d.prompts : old.prompts,
      activeVersion: onlyDefaultPrompt || !old.prompts?.length ? d.activeVersion : old.activeVersion,
      functions: d.functions.map((f) => ({ ...f, enabled: old.functions?.find((x) => x.id === f.id)?.enabled ?? f.enabled })),
      lastOutput: old.lastOutput,
    }
  })
}

const LEGACY_BACKUP_KEY = 'yt-ai-office/backup-layout-1'

function createTask(format: VideoFormat = 'Long'): Task {
  return {
    id: uid(),
    title: 'Новый ролик',
    topic: '',
    format,
    budgetUsd: 150,
    status: 'IDEA_RESEARCH',
    history: [{ at: nowIso(), from: null, to: 'IDEA_RESEARCH', by: 'system', note: 'Задача создана' }],
    artifacts: {},
    cost: { estimatedUsd: 0, actualUsd: 0, lines: [] },
    approvals: { hook: false, script: false, style: false, estimate: false },
  }
}

interface State {
  agents: AgentConfig[]
  task: Task
  chat: ChatMessage[]
  proposals: PromptProposal[]
  logs: LogEntry[]
  settings: LlmSettings
  // runtime (не сохраняется)
  selectedId: string | null
  highlights: Record<string, number>
  busyAgentId: string | null
  autoRun: boolean
  openProposalId: string | null
  rightTab: 'chat' | 'inspector'
}

interface Actions {
  select: (id: string | null) => void
  openProposal: (id: string | null) => void
  setRightTab: (t: 'chat' | 'inspector') => void
  log: (level: LogLevel, source: string, text: string) => void
  highlight: (ids: string[]) => void

  updateAgent: (id: string, patch: Partial<AgentConfig>, by?: string) => void
  setAgentEnabled: (id: string, enabled: boolean, by?: string) => void
  setFormatMode: (id: string, mode: FormatMode, by?: string) => void
  toggleFunction: (id: string, fnId: string) => void
  toggleSlot: (id: string, slotId: string) => void
  setConditions: (id: string, text: string) => void

  savePromptVersion: (agentId: string, text: string, note: string, source: PromptVersion['source']) => string
  setActiveVersion: (agentId: string, version: string) => void
  loadPromptsFromFiles: () => number

  setTask: (patch: Partial<Pick<Task, 'title' | 'topic' | 'budgetUsd'>>, by?: string) => void
  setTaskFormat: (format: VideoFormat, by: string) => void
  setApproval: (k: keyof Task['approvals'], v: boolean) => void
  transition: (to: TaskStatus, by: string, note?: string) => boolean
  advance: () => Promise<void>
  approveGate: (by?: string) => boolean
  setAutoRun: (v: boolean) => void
  newTask: () => void

  addChat: (m: Omit<ChatMessage, 'id' | 'at'>) => string
  addProposal: (p: Omit<PromptProposal, 'id' | 'status' | 'createdAt'>) => string
  applyProposal: (id: string, editedText?: string) => void
  rejectProposal: (id: string) => void

  setSettings: (patch: Partial<LlmSettings>) => void
  exportConfig: () => PersistedConfig
  importConfig: (cfg: PersistedConfig) => void
  resetAll: () => void
}

export const useOffice = create<State & Actions>()(
  persist(
    (set, get) => ({
      agents: createDefaultAgents(),
      task: createTask(),
      chat: [
        {
          id: uid(),
          role: 'agent0',
          at: nowIso(),
          text: 'Я Agent 0 — Chief Orchestrator. Скажите, что снимаем: «Делаем Shorts, тема X, бюджет 50$». Могу улучшить промпт любого агента: «Улучши промпт агента 6 (сценарист) под Shorts».',
        },
      ],
      proposals: [],
      logs: [],
      settings: { apiKey: safeStorage.getItem(KEY_STORAGE) ?? '', model: DEFAULT_MODEL, effort: 'medium', useLive: true },
      selectedId: null,
      highlights: {},
      busyAgentId: null,
      autoRun: false,
      openProposalId: null,
      rightTab: 'chat',

      select: (id) => set({ selectedId: id, rightTab: id ? 'inspector' : 'chat' }),
      openProposal: (id) => set({ openProposalId: id }),
      setRightTab: (t) => set({ rightTab: t }),

      log: (level, source, text) =>
        set((s) => ({ logs: [...s.logs.slice(-499), { id: uid(), at: nowIso(), level, source, text }] })),

      highlight: (ids) => {
        const t = Date.now()
        set((s) => ({ highlights: { ...s.highlights, ...Object.fromEntries(ids.map((i) => [i, t])) } }))
      },

      updateAgent: (id, patch) => set((s) => ({ agents: s.agents.map((a) => (a.id === id ? { ...a, ...patch } : a)) })),

      setAgentEnabled: (id, enabled, by = 'owner@desk') => {
        const a = get().agents.find((x) => x.id === id)
        if (!a || a.enabled === enabled) return
        get().updateAgent(id, { enabled })
        get().log('change', by, `${a.code}: ${enabled ? 'включён' : 'выключен'}`)
        get().highlight([id])
      },

      setFormatMode: (id, mode, by = 'owner@desk') => {
        const a = get().agents.find((x) => x.id === id)
        if (!a || a.formatMode === mode) return
        get().updateAgent(id, { formatMode: mode })
        const eff = effectiveFormat({ ...a, formatMode: mode }, get().task.format)
        get().log('change', by, `${a.code}: формат ${mode === 'sync' ? `синхронизирован с задачей (${eff})` : `оверрайд → ${mode}`}`)
        get().highlight([id])
      },

      toggleFunction: (id, fnId) => {
        const a = get().agents.find((x) => x.id === id)
        if (!a) return
        const functions = a.functions.map((f) => (f.id === fnId ? { ...f, enabled: !f.enabled } : f))
        const f = functions.find((x) => x.id === fnId)!
        get().updateAgent(id, { functions })
        get().log('change', 'owner@desk', `${a.code}: функция «${f.label}» ${f.enabled ? 'ON' : 'OFF'}`)
      },

      toggleSlot: (id, slotId) => {
        const a = get().agents.find((x) => x.id === id)
        if (!a?.slots) return
        const slots = a.slots.map((sl) => (sl.id === slotId ? { ...sl, enabled: !sl.enabled } : sl))
        const sl = slots.find((x) => x.id === slotId)!
        get().updateAgent(id, { slots })
        get().log('change', 'owner@desk', `${a.code}: слот ${sl.label} ${sl.enabled ? 'ON' : 'OFF'}`)
      },

      setConditions: (id, text) => get().updateAgent(id, { conditions: text }),

      savePromptVersion: (agentId, text, note, source) => {
        const a = get().agents.find((x) => x.id === agentId)
        if (!a) return ''
        const version = bumpVersion(a.prompts)
        const pv: PromptVersion = { version, text, note, source, createdAt: nowIso() }
        get().updateAgent(agentId, { prompts: [...a.prompts, pv], activeVersion: version })
        get().log('change', source === 'agent0' ? 'Agent 0' : 'owner@desk', `${a.code}: сохранён промпт ${version}${note ? ` — ${note}` : ''}`)
        get().highlight([agentId])
        return version
      },

      setActiveVersion: (agentId, version) => {
        const a = get().agents.find((x) => x.id === agentId)
        if (!a) return
        get().updateAgent(agentId, { activeVersion: version })
        get().log('change', 'owner@desk', `${a.code}: активная версия промпта → ${version}`)
      },

      loadPromptsFromFiles: () => {
        let n = 0
        for (const a of get().agents) {
          const t = filePromptFor(a.id)
          if (t && t !== a.prompts.find((p) => p.version === a.activeVersion)?.text) {
            get().savePromptVersion(a.id, t, `Импорт из prompts/${a.id}.md`, 'import')
            n++
          }
        }
        get().log('info', 'system', `Загрузка из prompts/: обновлено агентов — ${n}`)
        return n
      },

      setTask: (patch, by = 'owner') => {
        set((s) => ({ task: { ...s.task, ...patch } }))
        const parts = Object.entries(patch).map(([k, v]) => `${k}=${v}`)
        if (parts.length) get().log('change', by, `Задача: ${parts.join(', ')}`)
      },

      setTaskFormat: (format, by) => {
        const prev = get().task.format
        if (prev === format) return
        set((s) => ({ task: { ...s.task, format } }))
        const synced = get().agents.filter((a) => a.formatMode === 'sync')
        const overridden = get().agents.filter((a) => a.formatMode !== 'sync' && a.formatMode !== format)
        get().log('change', by, `Формат задачи: ${prev} → ${format}. Синхронизировано агентов: ${synced.length}${overridden.length ? `; оверрайд сохранён у: ${overridden.map((a) => a.code).join(', ')}` : ''}`)
        get().highlight(synced.map((a) => a.id))
      },

      setApproval: (k, v) => {
        set((s) => ({ task: { ...s.task, approvals: { ...s.task.approvals, [k]: v } } }))
        get().log('change', 'Owner Gate', `Аппрув «${k}»: ${v ? '✓' : '✗'}`)
      },

      transition: (to, by, note) => {
        const { task } = get()
        if (!canTransition(task.status, to)) {
          get().log('warn', by, `Переход ${task.status} → ${to} запрещён стейт-машиной`)
          return false
        }
        // Дорогой продакшн — только через аппрув, из любого исходного статуса
        if (to === 'MEDIA_PRODUCTION') {
          const gate = get().agents.find((a) => a.id === 'owner_gate')!
          const need = { hook: 'need_hook', script: 'need_script', style: 'need_style', estimate: 'need_estimate' } as const
          const missing = (Object.keys(need) as (keyof typeof need)[]).filter(
            (k) => gate.functions.find((f) => f.id === need[k])?.enabled && !task.approvals[k],
          )
          if (missing.length) {
            get().log('warn', 'Owner Gate', `Нет аппрува: ${missing.join(', ')}. Дорогой продакшн заблокирован.`)
            return false
          }
        }
        const resumeStatus =
          (to === 'BLOCKED' || to === 'REWORK' || to === 'WAITING_APPROVAL') && isPipeline(task.status)
            ? task.status
            : task.resumeStatus
        set((s) => ({
          task: {
            ...s.task,
            status: to,
            resumeStatus: isPipeline(to) ? undefined : resumeStatus,
            history: [...s.task.history, { at: nowIso(), from: s.task.status, to, by, note }],
          },
        }))
        get().log('info', by, `Статус: ${task.status} → ${to}${note ? ` (${note})` : ''}`)
        if (isPipeline(to)) get().highlight(stepTeam(to))
        return true
      },

      advance: async () => {
        const s = get()
        if (s.busyAgentId) return
        const { task } = s
        let status = task.status
        // Гейты проходит только явный аппрув владельца (approveGate)
        if (status === 'OWNER_APPROVAL' || status === 'OWNER_FINAL_REVIEW' || status === 'WAITING_APPROVAL') {
          if (status !== 'WAITING_APPROVAL') s.transition('WAITING_APPROVAL', 'Owner Gate', 'ждём решения владельца')
          s.log('warn', 'Owner Gate', 'Нужно решение владельца: откройте Owner Gate или напишите Agent 0 «Одобряю»')
          s.highlight(['owner_gate'])
          set({ autoRun: false })
          return
        }
        // из спецстатусов возвращаемся в конвейер
        if (!isPipeline(status)) {
          if (status === 'CANCELLED' || status === 'FAILED') {
            s.log('warn', 'Agent 4', `Задача в статусе ${status}. Создайте новую задачу или переведите статус вручную.`)
            return
          }
          // REWORK откатывает на шаг, который надо переделать
          const REWORK_TARGET: Partial<Record<PipelineStatus, PipelineStatus>> = {
            FACT_CHECK: 'SCRIPT_DRAFT',
            OWNER_APPROVAL: 'HOOK_DEVELOPMENT',
            QUALITY_CONTROL: 'ASSEMBLY',
            OWNER_FINAL_REVIEW: 'ASSEMBLY',
          }
          const resume = task.resumeStatus ?? 'IDEA_RESEARCH'
          const back = status === 'REWORK' ? (REWORK_TARGET[resume] ?? resume) : resume
          if (status === 'REWORK' && resume === 'OWNER_APPROVAL') {
            set((st) => ({ task: { ...st.task, approvals: { hook: false, script: false, style: false, estimate: false } } }))
          }
          if (!s.transition(back, 'Agent 4', 'возврат в конвейер')) return
          status = back
          if (status === 'OWNER_APPROVAL' || status === 'OWNER_FINAL_REVIEW') return
        }
        if (status === 'READY_FOR_PUBLICATION') {
          s.log('info', 'Agent 4', 'Ролик готов к публикации. Конвейер завершён.')
          set({ autoRun: false })
          return
        }

        const next = nextStatus(status)!
        const team = stepTeam(status)
          .map((id) => s.agents.find((a) => a.id === id))
          .filter((a): a is AgentConfig => !!a)
        const active = team.filter((a) => a.enabled)
        for (const off of team.filter((a) => !a.enabled)) s.log('warn', 'Agent 4', `${off.code} выключен — его часть шага ${status} пропущена`)
        if (!active.length) {
          s.transition(next, 'Agent 4', `пропуск: ${team.map((a) => a.code).join(', ')} OFF`)
          return
        }

        const outputs: string[] = []
        let verdict: 'PASS' | 'REWORK' = 'PASS'
        let lastCode = active[0].code
        for (const agent of active) {
          lastCode = agent.code
          set({ busyAgentId: agent.id })
          s.log('info', agent.code, `▶ ${STATUS_LABEL[status]} (${effectiveFormat(agent, task.format)})`)
          try {
            const res = await runStep({ status, agent, agents: get().agents, task: get().task, settings: get().settings })
            outputs.push(active.length > 1 ? `### ${agent.code} · ${agent.name}\n${res.output}` : res.output)
            if (res.verdict === 'REWORK') verdict = 'REWORK'
            set((st) => {
              const cost = { ...st.task.cost }
              if (status === 'COST_ESTIMATION') {
                cost.lines = estimateCost(effectiveFormat(agent, st.task.format), st.agents)
                cost.estimatedUsd = Math.round(cost.lines.reduce((x, l) => x + l.usd, 0) * 100) / 100
              }
              cost.actualUsd = Math.round((cost.actualUsd + res.costUsd) * 100) / 100
              return {
                task: { ...st.task, cost, artifacts: { ...st.task.artifacts, [status]: outputs.join('\n\n') } },
                agents: st.agents.map((a) => (a.id === agent.id ? { ...a, lastOutput: res.output } : a)),
              }
            })
            s.log(res.live ? 'llm' : 'info', agent.code, `✓ ${STATUS_LABEL[status]} · $${res.costUsd}${res.live ? ' · LLM' : ' · MOCK'}`)
          } catch (e) {
            s.log('error', agent.code, `Ошибка шага: ${e instanceof Error ? e.message : String(e)}`)
            s.transition('BLOCKED', agent.code, 'ошибка выполнения')
            set({ autoRun: false, busyAgentId: null })
            return
          }
        }
        set({ busyAgentId: null })

        if (verdict === 'REWORK' && (status === 'FACT_CHECK' || status === 'QUALITY_CONTROL')) {
          s.transition('REWORK', lastCode, 'вердикт REWORK')
          set({ autoRun: false })
          return
        }
        s.transition(next, lastCode)
        if (next === 'OWNER_APPROVAL' || next === 'OWNER_FINAL_REVIEW') {
          s.log('warn', 'Owner Gate', 'Требуется решение владельца — откройте Owner Gate')
          s.highlight(['owner_gate'])
          set({ autoRun: false })
        }
        if (status === 'COST_ESTIMATION') {
          const { estimatedUsd } = get().task.cost
          const { budgetUsd } = get().task
          s.log(estimatedUsd > budgetUsd ? 'warn' : 'info', 'Fin Controller', `Заключение для Agent 0: смета $${estimatedUsd} ${estimatedUsd > budgetUsd ? 'ПРЕВЫШАЕТ' : 'в пределах'} бюджета $${budgetUsd}`)
        }
      },

      approveGate: (by = 'owner') => {
        const { task } = get()
        const gate = task.status === 'WAITING_APPROVAL' ? task.resumeStatus : task.status
        if (gate !== 'OWNER_APPROVAL' && gate !== 'OWNER_FINAL_REVIEW') {
          get().log('warn', 'Owner Gate', 'Сейчас нечего одобрять — задача не на Owner Gate')
          return false
        }
        const ok = get().transition(nextStatus(gate)!, `Owner Gate (${by})`, gate === 'OWNER_APPROVAL' ? 'аппрув: продакшн запущен' : 'одобрено к публикации')
        if (ok) get().highlight([STATUS_OWNER[nextStatus(gate)!]])
        return ok
      },

      setAutoRun: (v) => set({ autoRun: v }),

      newTask: () => {
        const fmt = get().task.format
        set({ task: createTask(fmt), autoRun: false })
        set((s) => ({ agents: s.agents.map((a) => ({ ...a, lastOutput: undefined })) }))
        get().log('info', 'Agent 0', 'Создана новая задача')
      },

      addChat: (m) => {
        const id = uid()
        set((s) => ({ chat: [...s.chat.slice(-199), { ...m, id, at: nowIso() }] }))
        return id
      },

      addProposal: (p) => {
        const id = uid()
        set((s) => ({ proposals: [...s.proposals, { ...p, id, status: 'pending', createdAt: nowIso() }] }))
        const a = get().agents.find((x) => x.id === p.agentId)
        get().log('change', 'Agent 0', `Предложен апгрейд промпта для ${a?.code} (${p.format}) — ждёт решения владельца`)
        get().highlight([p.agentId])
        return id
      },

      applyProposal: (id, editedText) => {
        const p = get().proposals.find((x) => x.id === id)
        if (!p || p.status !== 'pending') return
        const v = get().savePromptVersion(p.agentId, editedText ?? p.proposedText, `Agent 0 · ${p.format} · ${p.instruction.slice(0, 60)}`, 'agent0')
        set((s) => ({ proposals: s.proposals.map((x) => (x.id === id ? { ...x, status: 'applied' } : x)) }))
        get().addChat({ role: 'system', text: `✓ Апгрейд применён: ${get().agents.find((a) => a.id === p.agentId)?.code} → ${v}` })
      },

      rejectProposal: (id) => {
        const p = get().proposals.find((x) => x.id === id)
        if (!p || p.status !== 'pending') return
        set((s) => ({ proposals: s.proposals.map((x) => (x.id === id ? { ...x, status: 'rejected' } : x)) }))
        get().log('info', 'owner', `Апгрейд промпта для ${get().agents.find((a) => a.id === p.agentId)?.code} отклонён`)
        get().addChat({ role: 'system', text: '✗ Апгрейд отклонён, промпт не изменён' })
      },

      setSettings: (patch) => {
        if (patch.apiKey !== undefined) {
          if (patch.apiKey) safeStorage.setItem(KEY_STORAGE, patch.apiKey)
          else safeStorage.removeItem(KEY_STORAGE)
        }
        set((s) => ({ settings: { ...s.settings, ...patch } }))
      },

      exportConfig: () => {
        const { agents, task, chat, proposals, logs, settings } = get()
        const { apiKey: _omit, ...safeSettings } = settings
        void _omit
        return { schema: 'yt-ai-office/v1', layout: LAYOUT_VERSION, exportedAt: nowIso(), agents, task, chat, proposals, logs, settings: safeSettings }
      },

      importConfig: (cfg) => {
        if (cfg?.schema !== 'yt-ai-office/v1' || !Array.isArray(cfg.agents)) throw new Error('Неверный формат файла')
        const sameLayout = cfg.layout === LAYOUT_VERSION
        const agents = carryOver(cfg.agents, sameLayout ? 'all' : STABLE_AGENT_IDS)
        const keep = new Set(sameLayout ? agents.map((a) => a.id) : STABLE_AGENT_IDS)
        set((s) => ({
          agents,
          task: cfg.task ?? s.task,
          chat: cfg.chat ?? s.chat,
          proposals: (cfg.proposals ?? []).filter((p) => keep.has(p.agentId)),
          logs: cfg.logs ?? [],
          settings: { ...s.settings, ...cfg.settings, apiKey: s.settings.apiKey },
        }))
        get().log('info', 'system', `Импортирован конфиг от ${cfg.exportedAt}`)
        if (!sameLayout) {
          get().log('warn', 'system', `Файл старой раскладки агентов: перенесены только ${STABLE_AGENT_IDS.join(', ')}; остальные роли изменились и получили стартовые промпты`)
        }
      },

      resetAll: () => {
        set({ agents: createDefaultAgents(), task: createTask(), proposals: [], logs: [], selectedId: null, autoRun: false })
        get().log('info', 'system', 'Сброс к настройкам по умолчанию')
      },
    }),
    {
      name: STORAGE_KEY,
      version: LAYOUT_VERSION,
      storage: createJSONStorage(() => safeStorage),
      migrate: (persisted, version) => {
        const p = (persisted ?? {}) as Partial<State>
        if (version < LAYOUT_VERSION) {
          // сохраняем старое состояние целиком — его можно вернуть через Import JSON
          try {
            safeStorage.setItem(LEGACY_BACKUP_KEY, JSON.stringify({ schema: 'yt-ai-office/v1', layout: 1, exportedAt: nowIso(), ...p }))
          } catch {
            /* переполнение localStorage — пропускаем бэкап */
          }
          return {
            ...p,
            agents: carryOver(p.agents, STABLE_AGENT_IDS),
            proposals: (p.proposals ?? []).filter((x) => STABLE_AGENT_IDS.includes(x.agentId)),
            logs: [
              ...(p.logs ?? []),
              {
                id: uid(),
                at: nowIso(),
                level: 'warn' as const,
                source: 'system',
                text: `Раскладка агентов обновлена. Настройки и промпты перенесены для: ${STABLE_AGENT_IDS.join(', ')}. Старое состояние сохранено в localStorage «${LEGACY_BACKUP_KEY}».`,
              },
            ],
          } as State
        }
        return p as State
      },
      partialize: (s) => ({
        agents: s.agents,
        task: s.task,
        chat: s.chat,
        proposals: s.proposals,
        logs: s.logs,
        settings: { ...s.settings, apiKey: '' },
      }),
      merge: (persisted, current) => {
        const p = persisted as Partial<State> | undefined
        return {
          ...current,
          ...p,
          settings: { ...current.settings, ...(p?.settings ?? {}), apiKey: current.settings.apiKey },
        }
      },
    },
  ),
)

export type { PipelineStatus }
