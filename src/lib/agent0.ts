import type { AgentConfig, LlmSettings, Task, VideoFormat, ChatMessage } from '../types'
import { activePrompt, effectiveFormat } from './util'
import { callClaude, extractTagged, isLive } from './llm'

/* ───────────────────────── Разбор команд владельца ───────────────────────── */

export interface Intent {
  format?: VideoFormat
  topic?: string
  budgetUsd?: number
  enable: string[]
  disable: string[]
  improve: string[] // agentIds, которым Agent 0 должен улучшить промпт
  improveInstruction?: string
  approve?: boolean
  advance?: boolean
  reset?: boolean
}

const ALIASES: Record<string, string[]> = {
  agent0: ['agent 0', 'агент 0', 'агента 0', 'дирижер', 'orchestrator', 'себя', 'свой промпт'],
  agent1_3: ['agent 1', 'agent 2', 'agent 3', 'agents 1', 'агент 1', 'агент 2', 'агент 3', 'агента 1', 'агента 2', 'агента 3', 'агенты 1', 'агентов 1', 'разведк', 'intelligence', 'тренд'],
  agent4: ['agent 4', 'агент 4', 'агента 4', 'продюсер', 'producer'],
  agent5: ['agent 5', 'агент 5', 'агента 5', 'hook hunter', 'хук', 'hook'],
  agent6: ['agent 6', 'агент 6', 'агента 6', 'сценарист', 'scriptwriter', 'сценари'],
  agent7: ['agent 7', 'агент 7', 'агента 7', 'visual designer', 'визуал', 'дизайнер', 'изображени'],
  agent8: ['agent 8', 'агент 8', 'агента 8', 'animation', 'анимац', 'аниматор'],
  agent9: ['agent 9', 'агент 9', 'агента 9', 'voice', 'озвучк', 'голос', 'диктор'],
  agent10: ['agent 10', 'агент 10', 'агента 10', 'video editor', 'монтаж', 'монтажер', 'editor'],
  owner_gate: ['owner gate', 'гейт', 'gate'],
  finctrl: ['financial controller', 'fin controller', 'финконтрол', 'финансов', 'финанс', 'смет', 'бухгалтер'],
}

/** «агента 6», «agent 1–3», «агентов 7, 8 и 9» → id. Номер важнее ключевых слов. */
function numericMentions(t: string): string[] {
  const found = new Set<string>()
  const byNum = (n: number) => (n === 0 ? 'agent0' : n <= 3 ? 'agent1_3' : n <= 10 ? `agent${n}` : null)
  for (const m of t.matchAll(/(?:agents?|агент[а-я]*)\s*((?:\d+\s*(?:[-–,]|и|and)?\s*)+)/g)) {
    for (const d of m[1].match(/\d+/g) ?? []) {
      const id = byNum(Number(d))
      if (id) found.add(id)
    }
  }
  return [...found]
}

export function findAgentMentions(text: string): string[] {
  const t = ' ' + text.toLowerCase().replace(/[ё]/g, 'е') + ' '
  const nums = numericMentions(t)
  if (nums.length) return nums
  const found = new Set<string>()
  // Сначала точные «agent 10», чтобы «agent 1» не перехватил
  for (const [id, keys] of Object.entries(ALIASES)) {
    for (const k of keys) {
      const key = k.replace(/[ё]/g, 'е')
      const re = new RegExp(`(^|[^a-zа-я0-9])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![0-9])`, 'i')
      if (re.test(t)) found.add(id)
    }
  }
  return [...found]
}

export function parseIntent(text: string): Intent {
  const t = text.toLowerCase()
  const intent: Intent = { enable: [], disable: [], improve: [] }

  // Если упомянуты оба формата («с Shorts на Long») — побеждает упомянутый последним
  const lastIdx = (re: RegExp) => {
    let idx = -1
    for (const m of t.matchAll(re)) idx = m.index ?? idx
    return idx
  }
  const sIdx = lastIdx(/shorts?|шортс|шорт|короткий ролик|вертикальн/g)
  const lIdx = lastIdx(/\blong\b|лонг|длинн|полноформат/g)
  if (sIdx >= 0 || lIdx >= 0) intent.format = sIdx > lIdx ? 'Shorts' : 'Long'

  const topic = /(?:^|[\s,])(?:тема|topic|про)(?=[\s:—-])\s*[:—-]?\s*["«]?([^"»\n.;,]+)["»]?/i.exec(text)
  if (topic && topic[1].trim().length > 2) intent.topic = topic[1].trim()

  const budget = /бюджет\D{0,10}(\d+[\d\s]*)\s*(\$|usd|долл)?/i.exec(text) ?? /\$\s?(\d+[\d\s]*)/.exec(text)
  if (budget) intent.budgetUsd = Number(budget[1].replace(/\s/g, ''))

  const mentions = findAgentMentions(text)
  if (/(улучш|доработ|апгрейд|прокачай|перепиш|оптимизир|improve|upgrade).{0,40}(промпт|prompt)|(промпт|prompt).{0,40}(улучш|доработ|апгрейд)/.test(t)) {
    intent.improve = mentions.length ? mentions : []
    intent.improveInstruction = text
  }
  if (/(выключ|отключ|disable|останов)/.test(t)) intent.disable = mentions
  else if (/(включ|enable|активируй)/.test(t)) intent.enable = mentions

  if (/(одобр|аппрув|approve|утверж)/.test(t)) intent.approve = true
  if (/(следующ.*шаг|дальше|next step|продолж)/.test(t)) intent.advance = true
  if (/(новая задача|начн[её]м заново|сброс задачи|reset)/.test(t)) intent.reset = true
  return intent
}

/* ───────────────────────── Апгрейд промптов ───────────────────────── */

const FORMAT_RULES: Record<VideoFormat, string> = {
  Long: `- Формат: Long (8–15 мин, 16:9).
- Структура: хук (0–15 с) → обещание ценности → 3–5 глав с открытыми петлями → итог + CTA.
- Удержание: паттерн-интеррапт каждые 45–60 с, тизер следующей главы перед каждым переходом.
- Указывай главы с таймкодами для описания.`,
  Shorts: `- Формат: Shorts (≤ 60 с, 9:16).
- Одна мысль на ролик. Хук в первые 1–2 с, без вступлений и приветствий.
- Темп: смена кадра/визуала каждые 1.5–3 с, субтитры крупно по центру.
- Финал зациклен на начало (loop), CTA — не голосом, а текстом на экране.`,
}

const MOCK_SECTION_START = '# ⚙ Адаптация Agent 0'

/** Детерминированная «доработка» для мок-режима: добавляет/обновляет секцию под формат. */
function mockImprove(agent: AgentConfig, base: string, instruction: string, format: VideoFormat, task: Task): string {
  const cleaned = base.split(MOCK_SECTION_START)[0].trimEnd()
  const fnList = agent.functions.filter((f) => f.enabled).map((f) => f.label).join(', ')
  const slots = agent.slots?.filter((s) => s.enabled).map((s) => s.label + (s.detail ? ` (${s.detail})` : '')).join(', ')
  return `${cleaned}

${MOCK_SECTION_START} (${format})
## Контекст задачи
- Тема: ${task.topic || '—'}
- Бюджет: $${task.budgetUsd}
- Активные функции: ${fnList || '—'}${slots ? `\n- Активные слоты: ${slots}` : ''}

## Правила формата
${FORMAT_RULES[format]}
${agent.conditions.trim() ? `\n## Условия владельца\n${agent.conditions.trim()}\n` : ''}
## Запрос владельца
> ${instruction.replace(/\n/g, '\n> ')}

## Критерии готовности
- Ответ структурирован по разделам выше и проверяем Agent 9.
- Любая статья расходов помечается для Financial Controller.`
}

export interface ImproveResult {
  text: string
  rationale: string
  live: boolean
}

export async function improvePrompt(args: {
  agent: AgentConfig
  agent0: AgentConfig
  instruction: string
  format: VideoFormat
  task: Task
  settings: LlmSettings
}): Promise<ImproveResult> {
  const { agent, agent0, instruction, format, task, settings } = args
  const base = activePrompt(agent).text

  if (!isLive(settings)) {
    return {
      text: mockImprove(agent, base, instruction, format, task),
      rationale: `MOCK: добавлена секция адаптации под ${format}, контекст задачи и условия владельца.`,
      live: false,
    }
  }

  const system = `${activePrompt(agent0).text}

---
СЕЙЧАС ТЫ РАБОТАЕШЬ КАК РЕДАКТОР СИСТЕМНЫХ ПРОМПТОВ.
Тебе дают текущий системный промпт другого агента офиса, задачу и формат.
Перепиши промпт так, чтобы агент лучше выполнял задачу в этом формате.
Сохраняй язык, структуру и все важные правила оригинала; не выдумывай инструменты, которых у агента нет.
Ответ строго в двух тегах:
<rationale>2–5 пунктов: что и зачем изменено</rationale>
<prompt>ПОЛНЫЙ новый текст промпта</prompt>`

  const user = `Агент: ${agent.code} — ${agent.name} (${agent.role})
Формат: ${format}
Тема задачи: ${task.topic || '—'}; бюджет: $${task.budgetUsd}
Включённые функции: ${agent.functions.filter((f) => f.enabled).map((f) => f.label).join(', ') || '—'}
${agent.slots ? `Слоты: ${agent.slots.filter((s) => s.enabled).map((s) => s.label).join(', ')}\n` : ''}Условия владельца:
${agent.conditions || '—'}

Запрос владельца:
${instruction}

<current_prompt>
${base}
</current_prompt>`

  const res = await callClaude(settings, system, [{ role: 'user', content: user }])
  const text = extractTagged(res.text, 'prompt') ?? res.text
  const rationale = extractTagged(res.text, 'rationale') ?? ''
  return { text, rationale, live: true }
}

/* ───────────────────────── Ответ Agent 0 в чате ───────────────────────── */

export async function agent0Reply(args: {
  agent0: AgentConfig
  agents: AgentConfig[]
  task: Task
  history: ChatMessage[]
  userText: string
  appliedSummary: string[]
  settings: LlmSettings
}): Promise<{ text: string; live: boolean }> {
  const { agent0, agents, task, history, userText, appliedSummary, settings } = args

  if (!isLive(settings)) {
    const lines = appliedSummary.length
      ? ['Принято. Обновил параметры:', ...appliedSummary.map((s) => '• ' + s)]
      : [
          'Понял. В мок-режиме я распознаю команды:',
          '• «Делаем Shorts, тема X» / «Переключаем на Long»',
          '• «Бюджет 300$»',
          '• «Улучши промпт агента 5 под Shorts: больше юмора»',
          '• «Выключи агента 8» / «Включи агента 8»',
          '• «Одобряю» (Owner Gate), «Дальше» (следующий шаг)',
          'Подключите API-ключ в ⚙ Настройках, чтобы я отвечал полноценно.',
        ]
    lines.push('', `Статус: ${task.status} · формат ${task.format} · бюджет $${task.budgetUsd}`)
    return { text: lines.join('\n'), live: false }
  }

  const office = agents
    .map((a) => `- ${a.code} ${a.name}: ${a.enabled ? 'ON' : 'OFF'}, формат ${effectiveFormat(a, task.format)}${a.formatMode !== 'sync' ? ' (оверрайд)' : ''}, промпт ${a.activeVersion}`)
    .join('\n')

  const system = `${activePrompt(agent0).text}
${agent0.conditions ? `\n# Условия владельца\n${agent0.conditions}\n` : ''}
---
Состояние офиса (обновляется приложением):
Задача: «${task.title}», тема: ${task.topic || '—'}, формат: ${task.format}, бюджет: $${task.budgetUsd}, статус: ${task.status}
Агенты:
${office}

Приложение уже распознало и применило из последнего сообщения владельца:
${appliedSummary.length ? appliedSummary.map((s) => '- ' + s).join('\n') : '- ничего'}

Подтверди изменения и дай краткий план/рекомендацию. Не пиши новые промпты в чате — для этого владелец нажимает «Улучшить через Agent 0».`

  const msgs = history
    .filter((m) => m.role !== 'system')
    .slice(-16)
    .map((m) => ({ role: m.role === 'owner' ? ('user' as const) : ('assistant' as const), content: m.text }))
  // API требует, чтобы диалог начинался с user
  while (msgs.length && msgs[0].role !== 'user') msgs.shift()
  msgs.push({ role: 'user', content: userText })

  const res = await callClaude(settings, system, msgs)
  return { text: res.text, live: true }
}
