export type VideoFormat = 'Long' | 'Shorts'

/** sync = следовать формату задачи от Agent 0; иначе — локальный оверрайд за столом */
export type FormatMode = 'sync' | VideoFormat

export type PipelineStatus =
  | 'IDEA_RESEARCH'
  | 'HOOK_DEVELOPMENT'
  | 'SCRIPT_DRAFT'
  | 'FACT_CHECK'
  | 'VISUAL_DEVELOPMENT'
  | 'COST_ESTIMATION'
  | 'OWNER_APPROVAL'
  | 'MEDIA_PRODUCTION'
  | 'ASSEMBLY'
  | 'QUALITY_CONTROL'
  | 'FINANCIAL_RECONCILIATION'
  | 'OWNER_FINAL_REVIEW'
  | 'READY_FOR_PUBLICATION'

export type SpecialStatus = 'BLOCKED' | 'REWORK' | 'WAITING_APPROVAL' | 'FAILED' | 'CANCELLED'

export type TaskStatus = PipelineStatus | SpecialStatus

export interface PromptVersion {
  version: string // v1.0, v1.1 ...
  text: string
  createdAt: string
  note: string
  source: 'default' | 'manual' | 'agent0' | 'import'
}

export interface AgentFunction {
  id: string
  label: string
  enabled: boolean
}

export interface SubSlot {
  id: string
  label: string
  detail?: string
  enabled: boolean
}

export interface AgentConfig {
  id: string // agent0, agent1_3, agent4 ... owner_gate
  code: string // "Agent 0", "Agents 1–3", "Gate"
  name: string
  role: string
  emoji: string
  color: string // tailwind color token, e.g. 'amber'
  kind: 'agent' | 'gate'
  enabled: boolean
  formatMode: FormatMode
  functions: AgentFunction[]
  slots?: SubSlot[]
  conditions: string
  prompts: PromptVersion[]
  activeVersion: string
  /** Статусы стейт-машины, за которые отвечает агент */
  owns: TaskStatus[]
  lastOutput?: string
}

export interface CostEstimate {
  estimatedUsd: number
  actualUsd: number
  lines: { item: string; usd: number }[]
}

export interface Task {
  id: string
  title: string
  topic: string
  format: VideoFormat
  budgetUsd: number
  status: TaskStatus
  /** статус, на котором мы стояли перед BLOCKED / REWORK / WAITING_APPROVAL */
  resumeStatus?: PipelineStatus
  history: { at: string; from: TaskStatus | null; to: TaskStatus; by: string; note?: string }[]
  artifacts: Record<string, string>
  cost: CostEstimate
  approvals: { hook: boolean; script: boolean; style: boolean; estimate: boolean }
}

export type ChatRole = 'owner' | 'agent0' | 'system'

export interface ChatMessage {
  id: string
  role: ChatRole
  text: string
  at: string
  /** привязанное предложение апгрейда промпта */
  proposalId?: string
}

export interface PromptProposal {
  id: string
  agentId: string
  baseVersion: string
  proposedText: string
  instruction: string
  format: VideoFormat
  status: 'pending' | 'applied' | 'rejected'
  createdAt: string
  rationale?: string
}

export type LogLevel = 'info' | 'change' | 'warn' | 'error' | 'llm'

export interface LogEntry {
  id: string
  at: string
  level: LogLevel
  source: string
  text: string
}

export interface LlmSettings {
  apiKey: string
  model: string
  effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
  /** false = всегда мок, даже при наличии ключа */
  useLive: boolean
}

export interface PersistedConfig {
  schema: 'yt-ai-office/v1'
  /** версия раскладки агентов; нет поля = раскладка 1 */
  layout?: number
  exportedAt: string
  agents: AgentConfig[]
  task: Task
  chat: ChatMessage[]
  proposals: PromptProposal[]
  logs: LogEntry[]
  settings: Omit<LlmSettings, 'apiKey'>
}
