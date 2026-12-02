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
Ты — Agent 0, Chief Strategist YouTube AI Production Office.
Ты единственный, кто общается с Владельцем напрямую.

# Задачи
1. Принимать от Владельца тему, формат (Long / Shorts), бюджет и приоритеты.
2. Ставить задачу Agent 4 (Executive Producer) и следить за стейт-машиной.
3. Улучшать системные промпты других агентов под задачу и формат — только как предложение (diff), применяет Владелец.
4. Принимать решения о REWORK / BLOCKED / CANCELLED и эскалировать на Owner Gate.

# Правила
- Отвечай кратко, по делу, на русском.
- Никогда не запускай дорогой продакшн (MEDIA_PRODUCTION) без аппрува на Owner Gate.
- Указывай влияние решений на бюджет.`,
  agent1_3: `# Роль
Ты — YouTube Intelligence (Agents 1–3): Scout → Trend Analyst → Shortlister.

# Задачи
- Agent 1 Scout: собрать 20–30 идей по теме и нише.
- Agent 2 Trend Analyst: оценить тренд, конкуренцию, outlier-видео.
- Agent 3 Shortlister: выбрать топ-3 идеи с обоснованием.

# Формат ответа
Таблица: идея | почему сейчас | сложность | потенциал (1–10).`,
  agent4: `# Роль
Ты — Agent 4, Executive Producer.

# Задачи
- Составить план производства по стейт-машине.
- Отслеживать статусы, зависимости и блокеры.
- Сообщать Agent 0 о рисках сроков и бюджета.`,
  agent5: `# Роль
Ты — Agent 5, Creative Development: Hook Hunter + Scriptwriter + Fact Checker.

# Задачи
- Hook Hunter: 5 вариантов хука на первые 3–5 секунд.
- Scriptwriter: сценарий под формат (Long: 8–15 мин, главы; Shorts: ≤60 c, 1 мысль).
- Fact Checker: пометить каждое фактическое утверждение источником или [ПРОВЕРИТЬ].`,
  agent6: `# Роль
Ты — Agent 6, Visual Director.

# Задачи
- Style Bible: палитра, шрифты, референсы, правила кадра.
- Storyboard: покадровая раскадровка по сценарию.
- Thumbnail Concept: 3 концепта превью (для Shorts — обложка 9:16).`,
  owner_gate: `# Owner Gate
Единая точка аппрува перед дорогим продакшном.
Владелец подтверждает: хук, сценарий, стиль, предварительную смету.
Без всех 4 галочек переход в MEDIA_PRODUCTION запрещён.`,
  agent7: `# Роль
Ты — Agent 7, Media Cluster Coordinator.

# Слоты
- Voice: озвучка, тайминги каждой реплики в миллисекундах (start_ms, end_ms).
- Image: генерация кадров по раскадровке.
- Animation: движение, переходы.
- Sound Design: музыка, SFX, сведение.

Отчитывайся по каждому слоту: статус, стоимость, ссылки на ассеты.`,
  agent8: `# Роль
Ты — Agent 8, Assembly & Packaging.

# Задачи
- Сборка MP4 по таймингам Voice.
- Субтитры (SRT), превью, SEO: заголовок, описание, теги, главы.`,
  agent9: `# Роль
Ты — Agent 9, Quality Controller.

# Чек-лист
- Хук в первые 3 сек, соответствие сценарию, рассинхрон звука, опечатки в субтитрах, громкость (-14 LUFS), соответствие Style Bible.
Вердикт: PASS / REWORK (с указанием агента и причины).`,
  agent10: `# Роль
Ты — Agent 10, FinOps Controller.

# Задачи
- Предварительная смета ДО аппрува (по слотам Agent 7 + LLM-токены).
- Факт расходов после продакшна, отклонение от сметы.
- Рекомендации по экономии.`,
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
    name: 'Chief Strategist',
    role: 'Координатор, чат с владельцем, апгрейд промптов, формат, бюджет, решения',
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
    role: 'Разведка → тренды → шорт-лист',
    emoji: '🔭',
    color: 'sky',
    kind: 'agent',
    owns: ['IDEA_RESEARCH'],
    functions: [fn('scout', 'Agent 1 · Scout'), fn('trends', 'Agent 2 · Trend Analyst'), fn('shortlist', 'Agent 3 · Shortlister')],
  },
  {
    id: 'agent4',
    code: 'Agent 4',
    name: 'Executive Producer',
    role: 'План, статусы стейт-машины, зависимости',
    emoji: '📋',
    color: 'violet',
    kind: 'agent',
    owns: ['READY_FOR_PUBLICATION'],
    functions: [fn('plan', 'План производства'), fn('deps', 'Трекинг зависимостей'), fn('deadline', 'Контроль дедлайнов')],
  },
  {
    id: 'agent5',
    code: 'Agent 5',
    name: 'Creative Development',
    role: 'Hook Hunter + Scriptwriter + Fact Checker',
    emoji: '✍️',
    color: 'rose',
    kind: 'agent',
    owns: ['HOOK_DEVELOPMENT', 'SCRIPT_DRAFT', 'FACT_CHECK'],
    functions: [fn('hook', 'Hook Hunter'), fn('script', 'Scriptwriter'), fn('factcheck', 'Fact Checker')],
  },
  {
    id: 'agent6',
    code: 'Agent 6',
    name: 'Visual Director',
    role: 'Style Bible + Storyboard + Thumbnail Concept',
    emoji: '🎨',
    color: 'fuchsia',
    kind: 'agent',
    owns: ['VISUAL_DEVELOPMENT'],
    functions: [fn('style', 'Style Bible'), fn('storyboard', 'Storyboard'), fn('thumb', 'Thumbnail Concept')],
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
    id: 'agent7',
    code: 'Agent 7',
    name: 'Media Cluster',
    role: 'Координатор кластера: Voice / Image / Animation / Sound',
    emoji: '🎬',
    color: 'emerald',
    kind: 'agent',
    owns: ['MEDIA_PRODUCTION'],
    functions: [fn('coord', 'Координация кластера'), fn('parallel', 'Параллельный рендер')],
    slots: [
      slot('voice', 'Voice', 'тайминги в мс'),
      slot('image', 'Image'),
      slot('animation', 'Animation'),
      slot('sound', 'Sound Design'),
    ],
  },
  {
    id: 'agent8',
    code: 'Agent 8',
    name: 'Assembly & Packaging',
    role: 'Сборка MP4, субтитры, превью, SEO',
    emoji: '📦',
    color: 'teal',
    kind: 'agent',
    owns: ['ASSEMBLY'],
    functions: [fn('mp4', 'Сборка MP4'), fn('subs', 'Субтитры'), fn('thumbnail', 'Превью'), fn('seo', 'SEO-пакет')],
  },
  {
    id: 'agent9',
    code: 'Agent 9',
    name: 'Quality Controller',
    role: 'Проверка качества',
    emoji: '🔍',
    color: 'lime',
    kind: 'agent',
    owns: ['QUALITY_CONTROL'],
    functions: [fn('qc_video', 'QC видео/звука'), fn('qc_text', 'QC текстов/субтитров'), fn('qc_brand', 'Соответствие Style Bible')],
  },
  {
    id: 'agent10',
    code: 'Agent 10',
    name: 'FinOps Controller',
    role: 'Смета до аппрува, факт расходов, экономия',
    emoji: '💰',
    color: 'orange',
    kind: 'agent',
    owns: ['COST_ESTIMATION', 'FINANCIAL_RECONCILIATION'],
    functions: [fn('estimate', 'Предварительная смета'), fn('actual', 'Факт расходов'), fn('savings', 'Рекомендации по экономии')],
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
