import type { AgentConfig, PromptVersion, VideoFormat } from '../types'

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
export const nowIso = () => new Date().toISOString()
export const timeShort = (iso: string) => new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

/** v1.0 → v1.1, v1.9 → v1.10 */
export function bumpVersion(versions: PromptVersion[]): string {
  let maxMajor = 1
  let maxMinor = -1
  for (const v of versions) {
    const m = /^v(\d+)\.(\d+)$/.exec(v.version)
    if (!m) continue
    const a = +m[1], b = +m[2]
    if (a > maxMajor || (a === maxMajor && b > maxMinor)) { maxMajor = a; maxMinor = b }
  }
  return `v${maxMajor}.${maxMinor + 1}`
}

export function activePrompt(a: AgentConfig): PromptVersion {
  return a.prompts.find((p) => p.version === a.activeVersion) ?? a.prompts[a.prompts.length - 1]
}

export function effectiveFormat(a: AgentConfig, taskFormat: VideoFormat): VideoFormat {
  return a.formatMode === 'sync' ? taskFormat : a.formatMode
}

/** localStorage, который не бросает исключений (в песочнице он может быть недоступен) */
export const safeStorage = {
  getItem(k: string): string | null {
    try {
      return window.localStorage.getItem(k)
    } catch {
      return null
    }
  },
  setItem(k: string, v: string) {
    try {
      window.localStorage.setItem(k, v)
    } catch {
      /* недоступно или переполнено */
    }
  },
  removeItem(k: string) {
    try {
      window.localStorage.removeItem(k)
    } catch {
      /* недоступно */
    }
  },
}

/** true, если браузер начал скачивание (в песочнице может молча не сработать) */
export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function readFileText(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result))
    r.onerror = () => rej(r.error)
    r.readAsText(file)
  })
}
