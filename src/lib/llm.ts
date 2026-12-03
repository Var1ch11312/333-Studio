import Anthropic from '@anthropic-ai/sdk'
import type { LlmSettings } from '../types'

export const DEFAULT_MODEL = (import.meta.env.VITE_ANTHROPIC_MODEL as string | undefined) || 'claude-opus-5-5'
/** Сборка для страницы claude.ai: внешние запросы там заблокированы, работает только MOCK */
export const IS_ARTIFACT = import.meta.env.MODE === 'artifact'

export const ENV_API_KEY = (import.meta.env.VITE_ANTHROPIC_API_KEY as string | undefined) || ''

/** Модели, у которых есть серверный fallback при отказе (stop_reason: "refusal"). */
const FALLBACK_MODELS = ['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-1', 'claude-fable-5-2']

export function resolveKey(s: LlmSettings): string {
  return s.apiKey.trim() || ENV_API_KEY.trim()
}

export function isLive(s: LlmSettings): boolean {
  return !IS_ARTIFACT && s.useLive && resolveKey(s).length > 0
}

export interface LlmCallResult {
  text: string
  usage?: { input: number; output: number }
  model?: string
}

export class LlmError extends Error {}

/**
 * Один вызов Claude из браузера.
 * Ключ уходит напрямую в api.anthropic.com — это прототип для локального использования.
 */
export async function callClaude(
  settings: LlmSettings,
  system: string,
  messages: Anthropic.Beta.BetaMessageParam[],
): Promise<LlmCallResult> {
  const apiKey = resolveKey(settings)
  if (!apiKey) throw new LlmError('Нет API-ключа')
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true })
  const model = settings.model || DEFAULT_MODEL
  const withFallback = FALLBACK_MODELS.includes(model)

  try {
    const stream = client.beta.messages.stream({
      model,
      max_tokens: 32000,
      system,
      messages,
      output_config: { effort: settings.effort },
      ...(withFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    })
    const msg = await stream.finalMessage()
    if (msg.stop_reason === 'refusal') {
      throw new LlmError(`Модель отказалась отвечать (${msg.stop_details?.category ?? 'без категории'})`)
    }
    const text = msg.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('\n')
      .trim()
    if (msg.stop_reason === 'max_tokens') {
      return { text: text + '\n\n[⚠ ответ обрезан по max_tokens]', model: msg.model }
    }
    return { text, usage: { input: msg.usage.input_tokens, output: msg.usage.output_tokens }, model: msg.model }
  } catch (e) {
    if (e instanceof LlmError) throw e
    if (e instanceof Anthropic.AuthenticationError) throw new LlmError('Неверный API-ключ (401)')
    if (e instanceof Anthropic.PermissionDeniedError) throw new LlmError('Нет доступа к модели (403)')
    if (e instanceof Anthropic.NotFoundError) throw new LlmError(`Модель «${model}» не найдена (404)`)
    if (e instanceof Anthropic.RateLimitError) throw new LlmError('Лимит запросов (429) — попробуйте позже')
    if (e instanceof Anthropic.BadRequestError) throw new LlmError(`Неверный запрос (400): ${e.message}`)
    if (e instanceof Anthropic.APIError) throw new LlmError(`Ошибка API ${e.status ?? ''}: ${e.message}`)
    throw new LlmError(e instanceof Error ? e.message : String(e))
  }
}

/** Достаёт содержимое между <prompt>...</prompt>, иначе весь текст. */
export function extractTagged(text: string, tag: string): string | null {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(text)
  return m ? m[1].trim() : null
}
