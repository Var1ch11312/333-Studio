import { useState } from 'react'
import { useOffice } from '../store'
import { Btn, Modal, Toggle } from './ui'
import { readFileText } from '../lib/util'
import { DEFAULT_MODEL, ENV_API_KEY } from '../lib/llm'
import type { LlmSettings } from '../types'

/* ───────────── Быстрая загрузка 4 готовых промптов ───────────── */

const DEFAULT_SLOTS = ['agent0', 'agent1_3', 'agent5', 'agent6']

export function BulkPromptsModal({ onClose }: { onClose: () => void }) {
  const { agents, savePromptVersion, loadPromptsFromFiles } = useOffice()
  const [slots, setSlots] = useState(DEFAULT_SLOTS.map((agentId) => ({ agentId, text: '' })))
  const [done, setDone] = useState<string | null>(null)
  const promptAgents = agents.filter((a) => a.kind === 'agent')

  const update = (i: number, patch: Partial<{ agentId: string; text: string }>) => setSlots((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)))

  const saveAll = () => {
    const saved: string[] = []
    for (const s of slots) {
      if (!s.text.trim()) continue
      const v = savePromptVersion(s.agentId, s.text.trim(), 'Загрузка готового промпта', 'import')
      saved.push(`${agents.find((a) => a.id === s.agentId)?.code} → ${v}`)
    }
    setDone(saved.length ? `Сохранено: ${saved.join(', ')}` : 'Нечего сохранять — все поля пусты')
    if (saved.length) setSlots(DEFAULT_SLOTS.map((agentId) => ({ agentId, text: '' })))
  }

  return (
    <Modal wide title="📥 Загрузить готовые промпты" onClose={onClose}>
      <p className="mb-3 text-xs text-slate-400">
        Вставьте свои промпты (или загрузите .md/.txt). Для каждого слота выберите агента. Каждый промпт станет новой активной версией (v1.1, v1.2…); прежние версии сохраняются.
        Альтернатива — положить файлы в папку <code className="text-amber-300">prompts/</code> (agent0.md, agent1_3.md, agent5.md, agent6.md…) и нажать кнопку ниже.
      </p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {slots.map((s, i) => (
          <div key={i} className="rounded-lg border border-slate-700 bg-slate-950/50 p-2">
            <div className="mb-1 flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-400">Слот {i + 1}</span>
              <select value={s.agentId} onChange={(e) => update(i, { agentId: e.target.value })} className="flex-1 rounded border border-slate-600 bg-slate-800 px-2 py-1 text-xs">
                {promptAgents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.name} (сейчас {a.activeVersion})
                  </option>
                ))}
              </select>
              <label className="cursor-pointer rounded bg-slate-700 px-2 py-1 text-[11px] hover:bg-slate-600">
                Файл
                <input type="file" hidden accept=".md,.txt,text/plain,text/markdown" onChange={async (e) => { const f = e.target.files?.[0]; if (f) update(i, { text: await readFileText(f) }); e.target.value = '' }} />
              </label>
            </div>
            <textarea
              value={s.text}
              onChange={(e) => update(i, { text: e.target.value })}
              placeholder={`Вставьте промпт для ${agents.find((a) => a.id === s.agentId)?.code}…`}
              className="h-44 w-full resize-y rounded border border-slate-700 bg-slate-950 p-2 font-mono text-[11px]"
            />
          </div>
        ))}
      </div>
      {done && <p className="mt-3 text-sm text-emerald-300">{done}</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Btn
          variant="ghost"
          onClick={() => {
            const n = loadPromptsFromFiles()
            setDone(n ? `Загружено из prompts/: ${n}` : 'В prompts/ нет новых промптов (файлы-заглушки игнорируются)')
          }}
        >
          ⟳ Загрузить из папки prompts/
        </Btn>
        <Btn variant="primary" onClick={saveAll}>💾 Сохранить все</Btn>
      </div>
    </Modal>
  )
}

/* ───────────── Настройки LLM ───────────── */

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const { settings, setSettings, resetAll } = useOffice()
  const [key, setKey] = useState(settings.apiKey)
  return (
    <Modal title="⚙ Настройки" onClose={onClose}>
      <div className="space-y-4 text-sm">
        <div>
          <label className="mb-1 block text-xs text-slate-400">Anthropic API key</label>
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            onBlur={() => setSettings({ apiKey: key.trim() })}
            placeholder={ENV_API_KEY ? 'используется ключ из .env (VITE_ANTHROPIC_API_KEY)' : 'sk-ant-…'}
            className="w-full rounded border border-slate-600 bg-slate-950 px-2 py-1.5 font-mono text-xs"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Хранится только в localStorage этого браузера и не попадает в Export JSON. Запросы идут напрямую из браузера в api.anthropic.com — используйте только локально, не публикуйте сборку с ключом.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs text-slate-400">Модель</label>
            <input value={settings.model} onChange={(e) => setSettings({ model: e.target.value })} placeholder={DEFAULT_MODEL} className="w-full rounded border border-slate-600 bg-slate-950 px-2 py-1.5 font-mono text-xs" />
            <div className="mt-1 flex flex-wrap gap-1">
              {['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'].map((m) => (
                <button key={m} onClick={() => setSettings({ model: m })} className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-slate-700">
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Effort (глубина размышлений)</label>
            <select value={settings.effort} onChange={(e) => setSettings({ effort: e.target.value as LlmSettings['effort'] })} className="w-full rounded border border-slate-600 bg-slate-950 px-2 py-1.5 text-xs">
              {['low', 'medium', 'high', 'xhigh', 'max'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </div>
        </div>
        <Toggle on={settings.useLive} onChange={(v) => setSettings({ useLive: v })} label="Использовать реальный LLM, если есть ключ (иначе — MOCK)" />
        <div className="border-t border-slate-700 pt-4">
          <Btn
            variant="danger"
            onClick={() => {
              if (confirm('Сбросить всех агентов, промпты и задачу к значениям по умолчанию? Сначала сделайте Export JSON, если нужно.')) {
                resetAll()
                onClose()
              }
            }}
          >
            Сбросить всё к умолчанию
          </Btn>
        </div>
      </div>
    </Modal>
  )
}
