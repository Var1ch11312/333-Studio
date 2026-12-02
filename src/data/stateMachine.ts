import type { PipelineStatus, SpecialStatus, TaskStatus } from '../types'

export const PIPELINE: PipelineStatus[] = [
  'IDEA_RESEARCH',
  'HOOK_DEVELOPMENT',
  'SCRIPT_DRAFT',
  'FACT_CHECK',
  'VISUAL_DEVELOPMENT',
  'COST_ESTIMATION',
  'OWNER_APPROVAL',
  'MEDIA_PRODUCTION',
  'ASSEMBLY',
  'QUALITY_CONTROL',
  'FINANCIAL_RECONCILIATION',
  'OWNER_FINAL_REVIEW',
  'READY_FOR_PUBLICATION',
]

export const SPECIAL: SpecialStatus[] = ['BLOCKED', 'REWORK', 'WAITING_APPROVAL', 'FAILED', 'CANCELLED']

export const STATUS_LABEL: Record<TaskStatus, string> = {
  IDEA_RESEARCH: 'Разведка идей',
  HOOK_DEVELOPMENT: 'Хуки',
  SCRIPT_DRAFT: 'Черновик сценария',
  FACT_CHECK: 'Фактчекинг',
  VISUAL_DEVELOPMENT: 'Визуал',
  COST_ESTIMATION: 'Предв. смета',
  OWNER_APPROVAL: 'Аппрув владельца',
  MEDIA_PRODUCTION: 'Медиа-продакшн',
  ASSEMBLY: 'Сборка',
  QUALITY_CONTROL: 'Контроль качества',
  FINANCIAL_RECONCILIATION: 'Сверка расходов',
  OWNER_FINAL_REVIEW: 'Финальный ревью',
  READY_FOR_PUBLICATION: 'Готово к публикации',
  BLOCKED: 'Заблокировано',
  REWORK: 'Доработка',
  WAITING_APPROVAL: 'Ждёт аппрува',
  FAILED: 'Ошибка',
  CANCELLED: 'Отменено',
}

/** Ведущий агент шага (подсветка «текущий шаг») */
export const STATUS_OWNER: Record<PipelineStatus, string> = {
  IDEA_RESEARCH: 'agent1_3',
  HOOK_DEVELOPMENT: 'agent5',
  SCRIPT_DRAFT: 'agent6',
  FACT_CHECK: 'agent4',
  VISUAL_DEVELOPMENT: 'agent7',
  COST_ESTIMATION: 'finctrl',
  OWNER_APPROVAL: 'owner_gate',
  MEDIA_PRODUCTION: 'agent7',
  ASSEMBLY: 'agent10',
  QUALITY_CONTROL: 'agent4',
  FINANCIAL_RECONCILIATION: 'finctrl',
  OWNER_FINAL_REVIEW: 'owner_gate',
  READY_FOR_PUBLICATION: 'agent4',
}

/** Все исполнители шага по порядку. MEDIA_PRODUCTION делают трое: изображения → анимация → голос. */
export function stepTeam(s: PipelineStatus): string[] {
  return s === 'MEDIA_PRODUCTION' ? ['agent7', 'agent8', 'agent9'] : [STATUS_OWNER[s]]
}

export const GATE_STATUSES: PipelineStatus[] = ['OWNER_APPROVAL', 'OWNER_FINAL_REVIEW']

export function isPipeline(s: TaskStatus): s is PipelineStatus {
  return (PIPELINE as string[]).includes(s)
}

export function nextStatus(s: PipelineStatus): PipelineStatus | null {
  const i = PIPELINE.indexOf(s)
  return i >= 0 && i < PIPELINE.length - 1 ? PIPELINE[i + 1] : null
}

/** Разрешённые переходы (валидация стейт-машины) */
export function canTransition(from: TaskStatus, to: TaskStatus): boolean {
  if (from === to) return false
  if (from === 'CANCELLED' || from === 'READY_FOR_PUBLICATION') return to === 'IDEA_RESEARCH' // перезапуск
  if (to === 'CANCELLED' || to === 'FAILED' || to === 'BLOCKED') return true
  if (to === 'REWORK') return isPipeline(from)
  if (to === 'WAITING_APPROVAL') return from === 'OWNER_APPROVAL' || from === 'OWNER_FINAL_REVIEW'
  if (isPipeline(to)) {
    if (!isPipeline(from)) return true // из BLOCKED/REWORK/WAITING/FAILED — назад в конвейер
    const fi = PIPELINE.indexOf(from)
    const ti = PIPELINE.indexOf(to)
    return ti === fi + 1 || ti < fi // вперёд на 1 шаг или откат назад
  }
  return false
}

export function statusColor(s: TaskStatus): string {
  switch (s) {
    case 'BLOCKED':
    case 'FAILED':
      return 'bg-red-500/20 text-red-300 border-red-500/40'
    case 'REWORK':
      return 'bg-orange-500/20 text-orange-300 border-orange-500/40'
    case 'WAITING_APPROVAL':
    case 'OWNER_APPROVAL':
    case 'OWNER_FINAL_REVIEW':
      return 'bg-amber-500/20 text-amber-300 border-amber-500/40'
    case 'CANCELLED':
      return 'bg-slate-500/20 text-slate-300 border-slate-500/40'
    case 'READY_FOR_PUBLICATION':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
    default:
      return 'bg-sky-500/20 text-sky-300 border-sky-500/40'
  }
}
