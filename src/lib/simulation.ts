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

/** Смета по слотам Agent 7 (USD) */
export function estimateCost(format: VideoFormat, agents: AgentConfig[]): { item: string; usd: number }[] {
  const media = agents.find((a) => a.id === 'agent7')
  const on = (id: string) => media?.enabled !== false && media?.slots?.find((s) => s.id === id)?.enabled !== false
  const k = format === 'Long' ? 1 : 0.15
  const lines: { item: string; usd: number }[] = [{ item: 'LLM: сценарий, промпты, QC', usd: round(format === 'Long' ? 6 : 1.5) }]
  if (on('voice')) lines.push({ item: 'Voice (TTS)', usd: round(18 * k) })
  if (on('image')) lines.push({ item: 'Image (генерация кадров)', usd: round(45 * k) })
  if (on('animation')) lines.push({ item: 'Animation', usd: round(60 * k) })
  if (on('sound')) lines.push({ item: 'Sound Design', usd: round(12 * k) })
  lines.push({ item: 'Сборка / рендер', usd: round(format === 'Long' ? 4 : 1) })
  return lines
}

const round = (n: number) => Math.round(n * 100) / 100

function mockOutput(status: PipelineStatus, task: Task, format: VideoFormat, agents: AgentConfig[]): StepResult {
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
        output: `Хуки:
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
      return { output: `Проверено утверждений: ${L ? 23 : 5}. Подтверждено: ${L ? 21 : 5}. [ПРОВЕРИТЬ]: ${L ? 2 : 0}.`, costUsd: 0.5, live: false, verdict: 'PASS' }
    case 'VISUAL_DEVELOPMENT':
      return {
        output: `Style Bible: тёмный фон #0F172A, акцент #F59E0B, шрифт Inter Black.
Storyboard: ${L ? 64 : 14} кадров.
Thumbnail: 3 концепта (${L ? '16:9, лицо + 3 слова' : '9:16 обложка, крупный текст'}).`,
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
      const media = agents.find((a) => a.id === 'agent7')
      const slots = media?.slots?.filter((s) => s.enabled) ?? []
      return {
        output: slots
          .map((s) =>
            s.id === 'voice'
              ? `Voice ✓ ${L ? 42 : 9} реплик, тайминги: [0 ms – ${L ? 1800 : 1400} ms] «хук», … всего ${L ? 655000 : 52000} ms`
              : `${s.label} ✓`,
          )
          .join('\n') || 'Все слоты выключены',
        costUsd: round(estimateCost(format, agents).filter((l) => !l.item.startsWith('LLM') && !l.item.startsWith('Сборка')).reduce((s, l) => s + l.usd, 0) * 1.07),
        live: false,
      }
    }
    case 'ASSEMBLY':
      return { output: `MP4 ${L ? '1920×1080, 10:58' : '1080×1920, 0:52'} собран. SRT ✓. Превью ✓. SEO: заголовок, описание${L ? ', главы' : ''}, 15 тегов.`, costUsd: L ? 4 : 1, live: false }
    case 'QUALITY_CONTROL':
      return { output: `QC: хук в первые ${L ? 3 : 1.5} с ✓, громкость −14 LUFS ✓, субтитры ✓, Style Bible ✓. Вердикт: PASS.`, costUsd: 0.3, live: false, verdict: 'PASS' }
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
  const mock = mockOutput(status, task, format, agents)
  if (!isLive(settings) || status === 'COST_ESTIMATION' || status === 'READY_FOR_PUBLICATION') return mock

  const prev = Object.entries(task.artifacts)
    .map(([k, v]) => `## ${k}\n${v}`)
    .join('\n\n')
  const system = `${activePrompt(agent).text}
${agent.conditions ? `\n# Условия владельца\n${agent.conditions}\n` : ''}
# Активные функции
${agent.functions.filter((f) => f.enabled).map((f) => '- ' + f.label).join('\n')}
${agent.slots ? `# Слоты\n${agent.slots.filter((s) => s.enabled).map((s) => '- ' + s.label + (s.detail ? ` (${s.detail})` : '')).join('\n')}` : ''}`
  const user = `Задача: «${task.title}». Тема: ${task.topic || '—'}. Формат: ${format}. Бюджет: $${task.budgetUsd}.
Текущий шаг стейт-машины: ${status} (${STATUS_LABEL[status]}).
${prev ? `Артефакты предыдущих шагов:\n${prev}\n` : ''}
Выполни свой шаг. Ответ — компактный артефакт (до 400 слов). В последней строке напиши VERDICT: PASS или VERDICT: REWORK.`
  const res = await callClaude(settings, system, [{ role: 'user', content: user }])
  const verdict = /VERDICT:\s*REWORK/i.test(res.text) ? 'REWORK' : 'PASS'
  const tokCost = res.usage ? (res.usage.input * 4 + res.usage.output * 20) / 1_000_000 : 0
  return { output: res.text, costUsd: round(Math.max(tokCost, 0.01)) + (status === 'MEDIA_PRODUCTION' ? mock.costUsd : 0), live: true, verdict }
}
