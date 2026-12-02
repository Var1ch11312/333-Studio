import type { AgentConfig, AgentFunction, PromptVersion, SubSlot } from '../types'

const now = () => new Date().toISOString()

const fn = (id: string, label: string, enabled = true): AgentFunction => ({ id, label, enabled })
const slot = (id: string, label: string, detail?: string): SubSlot => ({ id, label, detail, enabled: true })

/** Файлы prompts/<agentId>.md подхватываются как v1.0 при первом запуске или по кнопке «Загрузить из prompts/». */
const promptFiles = import.meta.glob('/prompts/*.md', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>

export const PROMPT_PLACEHOLDER_MARK = '<!-- PLACEHOLDER -->'

export function filePromptFor(agentId: string): string | null {
  const raw = promptFiles[`/prompts/${agentId}.md`]
  if (!raw) return null
  if (raw.includes(PROMPT_PLACEHOLDER_MARK)) return null
  const t = raw.trim()
  return t.length ? t : null
}

const STARTER: Record<string, string> = {
  agent0: `# Роль
Ты — Agent 0, Chief Orchestrator (главный дирижёр) YouTube AI Production Office.
Ты единственный, кто общается с Владельцем напрямую.

# Задачи
1. Принимать от Владельца тему, канал, формат (Long / Shorts), бюджет и приоритеты.
2. Ставить задачу Agent 4 (Executive Producer) и утверждать запуск работ.
3. Улучшать системные промпты других агентов под задачу и формат — только как предложение (diff), применяет Владелец.
4. Принимать заключение Financial Controller и выносить бюджетное решение.
5. Готовить Владельцу сводный отчёт и запрос подтверждения перед следующими этапами.

# Правила
- Отвечай кратко, по делу, на русском.
- Никогда не запускай дорогой продакшн без аппрува Владельца на Owner Gate.
- Указывай влияние решений на бюджет.`,
  agent1_3: `# Роль
Ты — YouTube Intelligence (Agents 1–3): разведка каналов → анализ трендов → шорт-лист.

# Задачи
- Agent 1: разведка каналов и роликов в нише.
- Agent 2: анализ трендов, конкуренции, outlier-видео.
- Agent 3: шорт-лист топ-3 идей/каналов с обоснованием.

# Формат ответа
Таблица: идея | почему сейчас | сложность | потенциал (1–10).`,
  agent4: `# Роль
Ты — Agent 4, Executive Producer (руководитель производства).

# Задачи
- Получить выбранный Владельцем канал/идею и составить производственный план.
- Распределить задачи специалистам (Agents 5–10), управлять зависимостями и сроками.
- Контролировать качество: проверка фактов в сценарии и финальная проверка ролика.
- Собирать материалы на аппрув Владельца.

# Вердикты качества
PASS / REWORK (с указанием агента и причины).`,
  agent5: `# Роль
Ты — Agent 5, Hook Hunter.

# Задачи
- 5–10 вариантов хука на первые секунды ролика.
- Свежие референсы и механики удержания из ниши.
- Для каждого хука: текст/визуал, механика, почему сработает.`,
  agent6: `# Роль
Ты — Agent 6, Scriptwriter.

# Задачи
- Полный сценарий по выбранному хуку (Long: главы, 8–15 мин; Shorts: ≤60 с, одна мысль).
- Разбивка на сцены с таймингами.
- Помечай фактические утверждения источником или [ПРОВЕРИТЬ].`,
  agent7: `# Роль
Ты — Agent 7, Visual Designer.

# Задачи
- Визуальный стиль (Style Bible): палитра, шрифты, референсы, правила кадра.
- Пробники изображений и кадры по сценам.
- Промпты для генерации изображений.`,
  agent8: `# Роль
Ты — Agent 8, Animation Creator.

# Задачи
- Анимации и движение для кадров Agent 7.
- Переходы и визуальные эффекты по таймингам сценария.`,
  agent9: `# Роль
Ты — Agent 9, Voice Producer.

# Задачи
- Выбор голоса, интонации, озвучка сценария.
- Аудиофайлы и тайминги каждой реплики в миллисекундах (start_ms, end_ms).`,
  agent10: `# Роль
Ты — Agent 10, Video Editor.

# Задачи
- Монтаж и синхронизация по таймингам Voice.
- Звук: музыка, SFX, сведение.
- Субтитры и экспорт финального MP4.`,
  owner_gate: `# Owner Gate
Единая точка аппрува Владельца перед дорогим продакшном.
Владелец подтверждает: хук, сценарий, стиль, предварительную смету.
Без всех отмеченных пунктов переход в MEDIA_PRODUCTION запрещён.`,
  finctrl: `# Роль
Ты — Financial Controller, независимый финансовый контролёр всей системы.
Ты не подчиняешься Agent 4 и передаёшь заключение напрямую Agent 0.

# Задачи
- Смета до аппрува: токены, API, модели, время, медиа-генерация.
- Факт расходов после производства и отклонение от сметы.
- Оптимизация расходов: что и где можно удешевить без потери качества.`,
}

function initialPrompt(agentId: string): PromptVersion {
  const fromFile = filePromptFor(agentId)
  return {
    version: 'v1.0',
    text: fromFile ?? STARTER[agentId] ?? '',
    createdAt: now(),
    note: fromFile ? `Загружено из prompts/${agentId}.md` : 'Стартовый шаблон',
    source: fromFile ? 'import' : 'default',
  }
}

type Seed = Omit<AgentConfig, 'prompts' | 'activeVersion' | 'enabled' | 'formatMode' | 'conditions'> &
  Partial<Pick<AgentConfig, 'conditions'>>

const SEEDS: Seed[] = [
  {
    id: 'agent0',
    code: 'Agent 0',
    name: 'Chief Orchestrator',
    role: 'Главный дирижёр: стратегия, задачи, бюджет, утверждение работ, связь с владельцем',
    emoji: '🧠',
    color: 'amber',
    kind: 'agent',
    owns: [],
    functions: [
      fn('chat', 'Чат с владельцем'),
      fn('prompt_upgrade', 'Апгрейд промптов агентов'),
      fn('format_control', 'Управление форматом Long/Shorts'),
      fn('budget_control', 'Контроль бюджета'),
      fn('auto_rework', 'Авто-решение REWORK', false),
    ],
  },
  {
    id: 'agent1_3',
    code: 'Agents 1–3',
    name: 'YouTube Intelligence',
    role: 'Разведка каналов → анализ трендов → шорт-лист',
    emoji: '🔭',
    color: 'sky',
    kind: 'agent',
    owns: ['IDEA_RESEARCH'],
    functions: [fn('scout', 'Agent 1 · Разведка каналов'), fn('trends', 'Agent 2 · Анализ трендов'), fn('shortlist', 'Agent 3 · Шорт-лист')],
  },
  {
    id: 'agent4',
    code: 'Agent 4',
    name: 'Executive Producer',
    role: 'Руководитель производства: план, задачи специалистам, качество, аппрувы',
    emoji: '📋',
    color: 'violet',
    kind: 'agent',
    owns: ['FACT_CHECK', 'QUALITY_CONTROL', 'READY_FOR_PUBLICATION'],
    functions: [
      fn('plan', 'Производственный план'),
      fn('assign', 'Распределение задач'),
      fn('factcheck', 'Проверка фактов в сценарии'),
      fn('qc', 'Финальный контроль качества'),
    ],
  },
  {
    id: 'agent5',
    code: 'Agent 5',
    name: 'Hook Hunter',
    role: 'Поиск свежих хуков, референсов и механик',
    emoji: '🎣',
    color: 'rose',
    kind: 'agent',
    owns: ['HOOK_DEVELOPMENT'],
    functions: [fn('hooks', '5–10 хуков'), fn('refs', 'Свежие референсы'), fn('mechanics', 'Механики удержания')],
  },
  {
    id: 'agent6',
    code: 'Agent 6',
    name: 'Scriptwriter',
    role: 'Полный сценарий, сцены, тайминги',
    emoji: '✍️',
    color: 'pink',
    kind: 'agent',
    owns: ['SCRIPT_DRAFT'],
    functions: [fn('script', 'Полный сценарий'), fn('scenes', 'Разбивка на сцены'), fn('timings', 'Тайминги')],
  },
  {
    id: 'owner_gate',
    code: 'Owner Gate',
    name: 'Аппрув владельца',
    role: 'Хук, сценарий, стиль, предварительная смета — единый аппрув',
    emoji: '🚦',
    color: 'yellow',
    kind: 'gate',
    owns: ['OWNER_APPROVAL', 'OWNER_FINAL_REVIEW'],
    functions: [
      fn('need_hook', 'Требовать аппрув хука'),
      fn('need_script', 'Требовать аппрув сценария'),
      fn('need_style', 'Требовать аппрув стиля'),
      fn('need_estimate', 'Требовать аппрув сметы'),
    ],
  },
  {
    id: 'finctrl',
    code: 'Fin Controller',
    name: 'Financial Controller',
    role: 'Независимый: сметы, токены, стоимость моделей, оптимизация → заключение Agent 0',
    emoji: '💰',
    color: 'orange',
    kind: 'agent',
    owns: ['COST_ESTIMATION', 'FINANCIAL_RECONCILIATION'],
    functions: [fn('estimate', 'Смета до аппрува'), fn('actual', 'Факт расходов'), fn('savings', 'Оптимизация расходов')],
  },
  {
    id: 'agent7',
    code: 'Agent 7',
    name: 'Visual Designer',
    role: 'Стиль, пробники изображений, кадры',
    emoji: '🎨',
    color: 'fuchsia',
    kind: 'agent',
    owns: ['VISUAL_DEVELOPMENT', 'MEDIA_PRODUCTION'],
    functions: [fn('style', 'Визуальный стиль'), fn('samples', 'Пробники изображений'), fn('frames', 'Кадры по сценам')],
  },
  {
    id: 'agent8',
    code: 'Agent 8',
    name: 'Animation Creator',
    role: 'Анимации, движение, переходы, эффекты',
    emoji: '🎞️',
    color: 'emerald',
    kind: 'agent',
    owns: ['MEDIA_PRODUCTION'],
    functions: [fn('motion', 'Анимация и движение'), fn('transitions', 'Переходы'), fn('vfx', 'Визуальные эффекты')],
  },
  {
    id: 'agent9',
    code: 'Agent 9',
    name: 'Voice Producer',
    role: 'Голос, озвучка, интонации, аудиофайлы',
    emoji: '🎙️',
    color: 'lime',
    kind: 'agent',
    owns: ['MEDIA_PRODUCTION'],
    functions: [fn('voice', 'Озвучка'), fn('intonation', 'Интонации'), fn('timings_ms', 'Тайминги реплик в мс')],
  },
  {
    id: 'agent10',
    code: 'Agent 10',
    name: 'Video Editor',
    role: 'Монтаж, звук, субтитры, экспорт',
    emoji: '🎬',
    color: 'teal',
    kind: 'agent',
    owns: ['ASSEMBLY'],
    functions: [fn('edit', 'Монтаж и синхронизация'), fn('sound', 'Звук: музыка и SFX'), fn('subs', 'Субтитры'), fn('export', 'Экспорт MP4')],
  },
]

export function createDefaultAgents(): AgentConfig[] {
  return SEEDS.map((s) => ({
    ...s,
    enabled: true,
    formatMode: 'sync',
    conditions: s.conditions ?? '',
    prompts: [initialPrompt(s.id)],
    activeVersion: 'v1.0',
  }))
}

export const AGENT_IDS = SEEDS.map((s) => s.id)

/** Версия раскладки агентов. 1 — первая v1.0 (Creative/Visual/Media/Assembly/QC/FinOps), 2 — текущая. */
export const LAYOUT_VERSION = 2
/** Агенты, чья роль не изменилась между раскладками 1 и 2 — их настройки и промпты переносятся. */
export const STABLE_AGENT_IDS = ['agent0', 'agent1_3', 'agent4', 'owner_gate']
