import type { AgentConfig, LlmSettings, PipelineStatus, Task, VideoFormat } from '../types'
import { STATUS_LABEL } from '../data/stateMachine'
import { activePrompt, effectiveFormat } from './util'
import { callClaude, isLive } from './llm'

export interface StepResult {
  output: string
  costUsd: number
  live: boolean
  /** Для FACT_CHECK / QC мок может вернуть REWORK */
  verdict?: 'PASS' | 'REWORK'
}

/** Смета по включённым медиа-агентам (USD) */
export function estimateCost(format: VideoFormat, agents: AgentConfig[]): { item: string; usd: number }[] {
  const ag = (id: string) => agents.find((a) => a.id === id)
  const on = (id: string, fnId?: string) => {
    const a = ag(id)
    if (!a?.enabled) return false
    return fnId ? a.functions.find((f) => f.id === fnId)?.enabled !== false : true
  }
  const k = format === 'Long' ? 1 : 0.15
  const lines: { item: string; usd: number }[] = [{ item: 'LLM: хуки, сценарий, проверки', usd: round(format === 'Long' ? 6 : 1.5) }]
  if (on('agent7')) lines.push({ item: 'Agent 7 · изображения и кадры', usd: round(45 * k) })
  if (on('agent8')) lines.push({ item: 'Agent 8 · анимация', usd: round(60 * k) })
  if (on('agent9')) lines.push({ item: 'Agent 9 · озвучка (TTS)', usd: round(18 * k) })
  if (on('agent10', 'sound')) lines.push({ item: 'Agent 10 · музыка и SFX', usd: round(12 * k) })
  if (on('agent10')) lines.push({ item: 'Agent 10 · монтаж / рендер', usd: round(format === 'Long' ? 4 : 1) })
  return lines
}

const MEDIA_COST: Record<string, string> = { agent7: 'изображения', agent8: 'анимация', agent9: 'озвучка' }

const round = (n: number) => Math.round(n * 100) / 100

function mockOutput(status: PipelineStatus, agentId: string, task: Task, format: VideoFormat, agents: AgentConfig[]): StepResult {
  const topic = task.topic || 'тема не задана'
  const L = format === 'Long'
  switch (status) {
    case 'IDEA_RESEARCH':
      return {
        output: `Шорт-лист (${format}) по теме «${topic}»:
1. «${topic}: 5 ошибок, которые делают все» — потенциал 8/10, конкуренция средняя
2. «Я проверил ${topic} за 30 дней» — потенциал 9/10, outlier-формат
3. «${topic} — объяснение за ${L ? '10 минут' : '45 секунд'}» — потенциал 7/10`,
        costUsd: 0.4,
        live: false,
      }
    case 'HOOK_DEVELOPMENT':
      return {
        output: `Хуки (свежие механики из ниши):
A. «Вы ${L ? 'годами' : 'точно'} делали ${topic} неправильно — и вот доказательство.»
B. «${L ? 'За 10 минут' : 'За 30 секунд'} покажу то, что скрывают про ${topic}.»
C. Визуальный хук: стоп-кадр результата → «как я к этому пришёл».
Рекомендация: B.`,
        costUsd: 0.2,
        live: false,
      }
    case 'SCRIPT_DRAFT':
      return {
        output: L
          ? `Сценарий Long (~11 мин): Хук (0:00) → Обещание (0:15) → Гл.1 Контекст (0:40) → Гл.2 Ошибки (3:00) → Гл.3 Решение (6:30) → Гл.4 Кейс (8:45) → Итог+CTA (10:30). 1 640 слов.`
          : `Сценарий Shorts (52 с): 0–2 с хук B → 2–40 с 3 факта с визуальными перебивками → 40–52 с вывод, loop на начало. 128 слов.`,
        costUsd: L ? 1.8 : 0.4,
        live: false,
      }
    case 'FACT_CHECK':
      return { output: `Agent 4 · проверка фактов: утверждений ${L ? 23 : 5}, подтверждено ${L ? 21 : 5}, [ПРОВЕРИТЬ] ${L ? 2 : 0}. Вердикт: PASS.`, costUsd: 0.5, live: false, verdict: 'PASS' }
    case 'VISUAL_DEVELOPMENT':
      return {
        output: `Визуальный стиль: тёмный фон #0F172A, акцент #F59E0B, шрифт Inter Black.
Пробники: 4 изображения в стиле, утверждённая палитра.
Кадры: раскладка на ${L ? 64 : 14} сцен.`,
        costUsd: 0.6,
        live: false,
      }
    case 'COST_ESTIMATION': {
      const lines = estimateCost(format, agents)
      const total = round(lines.reduce((s, l) => s + l.usd, 0))
      return {
        output: `Предварительная смета (${format}):\n${lines.map((l) => `• ${l.item}: $${l.usd}`).join('\n')}\nИТОГО: $${total} из бюджета $${task.budgetUsd}${total > task.budgetUsd ? ' ⚠ ПРЕВЫШЕНИЕ' : ''}`,
        costUsd: 0.1,
        live: false,
      }
    }
    case 'MEDIA_PRODUCTION': {
      const line = estimateCost(format, agents).find((l) => l.item.includes(MEDIA_COST[agentId] ?? '—'))
      const costUsd = round((line?.usd ?? 0) * 1.07)
      if (agentId === 'agent7') return { output: `Изображения ✓ ${L ? 64 : 14} кадров по раскладке сцен.`, costUsd, live: false }
      if (agentId === 'agent8') return { output: `Анимация ✓ движение для ${L ? 38 : 9} кадров, ${L ? 22 : 6} переходов.`, costUsd, live: false }
      return {
        output: `Озвучка ✓ ${L ? 42 : 9} реплик. Тайминги: [0 ms – ${L ? 1800 : 1400} ms] «хук», … всего ${L ? 655000 : 52000} ms`,
        costUsd,
        live: false,
      }
    }
    case 'ASSEMBLY':
      return { output: `Монтаж ✓ синхронизация по таймингам озвучки. Музыка и SFX ✓. Субтитры (SRT) ✓. Экспорт MP4 ${L ? '1920×1080, 10:58' : '1080×1920, 0:52'}.`, costUsd: L ? 4 : 1, live: false }
    case 'QUALITY_CONTROL':
      return { output: `Agent 4 · QC: хук в первые ${L ? 3 : 1.5} с ✓, громкость −14 LUFS ✓, субтитры ✓, визуальный стиль ✓. Вердикт: PASS.`, costUsd: 0.3, live: false, verdict: 'PASS' }
    case 'FINANCIAL_RECONCILIATION':
      return { output: `Факт vs смета: ${round(task.cost.actualUsd)}$ vs ${task.cost.estimatedUsd}$. Экономия: кэширование промптов, повторное использование Style Bible.`, costUsd: 0.1, live: false }
    case 'READY_FOR_PUBLICATION':
      return { output: 'Пакет готов к публикации.', costUsd: 0, live: false }
    default:
      return { output: `${STATUS_LABEL[status]} — выполнено.`, costUsd: 0, live: false }
  }
}

export async function runStep(args: {
  status: PipelineStatus
  agent: AgentConfig
  agents: AgentConfig[]
  task: Task
  settings: LlmSettings
}): Promise<StepResult> {
  const { status, agent, agents, task, settings } = args
  const format = effectiveFormat(agent, task.format)
  const mock = mockOutput(status, agent.id, task, format, agents)
  if (!isLive(settings) || status === 'COST_ESTIMATION' || status === 'READY_FOR_PUBLICATION') return mock

  const prev = Object.entries(task.artifacts)
    .map(([k, v]) => `## ${k}\n${v}`)
    .join('\n\n')
  const system = `${activePrompt(agent).text}
${agent.conditions ? `\n# Условия владельца\n${agent.conditions}\n` : ''}
# Активные функции
${agent.functions.filter((f) => f.enabled).map((f) => '- ' + f.label).join('\n')}
`
  const user = `Задача: «${task.title}». Тема: ${task.topic || '—'}. Формат: ${format}. Бюджет: $${task.budgetUsd}.
Текущий шаг стейт-машины: ${status} (${STATUS_LABEL[status]}).
${prev ? `Артефакты предыдущих шагов:\n${prev}\n` : ''}
Выполни свой шаг. Ответ — компактный артефакт (до 400 слов). В последней строке напиши VERDICT: PASS или VERDICT: REWORK.`
  const res = await callClaude(settings, system, [{ role: 'user', content: user }])
  const verdict = /VERDICT:\s*REWORK/i.test(res.text) ? 'REWORK' : 'PASS'
  const tokCost = res.usage ? (res.usage.input * 4 + res.usage.output * 20) / 1_000_000 : 0
  return { output: res.text, costUsd: round(Math.max(tokCost, 0.01) + (status === 'MEDIA_PRODUCTION' ? mock.costUsd : 0)), live: true, verdict }
}
