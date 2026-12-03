import { useState } from 'react'
import { useOffice } from '../store'
import { Btn, ConfirmBtn, Modal, Toggle } from './ui'
import { downloadJson, readFileText } from '../lib/util'
import { DEFAULT_MODEL, ENV_API_KEY, IS_ARTIFACT } from '../lib/llm'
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
        {IS_ARTIFACT && (
          <p className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-200">
            Это опубликованная страница: браузер блокирует запросы к Claude, поэтому здесь работает только MOCK-симуляция.
            Реальный LLM работает при локальном запуске (npm run dev).
          </p>
        )}
        <div className={IS_ARTIFACT ? 'pointer-events-none opacity-40' : ''}>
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
          <ConfirmBtn
            variant="danger"
            confirmText="Точно сбросить? Нажмите ещё раз"
            onConfirm={() => {
              resetAll()
              onClose()
            }}
          >
            Сбросить всё к умолчанию
          </ConfirmBtn>
          <p className="mt-1 text-[11px] text-slate-500">Агенты, промпты и задача вернутся к значениям по умолчанию. Сначала сделайте экспорт, если нужно.</p>
        </div>
      </div>
    </Modal>
  )
}

/* ───────────── Экспорт / импорт конфига ───────────── */

export function ExportImportModal({ onClose }: { onClose: () => void }) {
  const { exportConfig, importConfig } = useOffice()
  const json = JSON.stringify(exportConfig(), null, 2)
  const [paste, setPaste] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const doImport = (text: string) => {
    try {
      importConfig(JSON.parse(text))
      setMsg({ ok: true, text: 'Конфиг импортирован' })
      setPaste('')
    } catch (e) {
      setMsg({ ok: false, text: 'Не удалось импортировать: ' + (e instanceof Error ? e.message : String(e)) })
    }
  }

  return (
    <Modal wide title="⇅ Export / Import JSON" onClose={onClose}>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="mb-1 text-sm font-semibold text-slate-200">Экспорт</h3>
          <p className="mb-2 text-[11px] text-slate-500">Все агенты, версии промптов, задача, чат и логи. API-ключ не попадает в файл.</p>
          <textarea readOnly value={json} className="h-56 w-full rounded border border-slate-700 bg-slate-950 p-2 font-mono text-[10px]" />
          <div className="mt-2 flex flex-wrap gap-2">
            <Btn
              variant="primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(json)
                  setMsg({ ok: true, text: 'JSON скопирован в буфер обмена' })
                } catch {
                  setMsg({ ok: false, text: 'Буфер недоступен — выделите текст в поле и скопируйте вручную' })
                }
              }}
            >
              ⧉ Скопировать JSON
            </Btn>
            <Btn variant="ghost" onClick={() => downloadJson(`yt-office-config-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, JSON.parse(json))}>
              ⇩ Скачать файл
            </Btn>
          </div>
          {IS_ARTIFACT && <p className="mt-1 text-[11px] text-slate-500">На опубликованной странице скачивание может быть заблокировано — используйте «Скопировать».</p>}
        </div>
        <div>
          <h3 className="mb-1 text-sm font-semibold text-slate-200">Импорт</h3>
          <p className="mb-2 text-[11px] text-slate-500">Вставьте JSON или выберите файл. Текущее состояние будет заменено.</p>
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Вставьте экспортированный JSON…" className="h-56 w-full rounded border border-slate-700 bg-slate-950 p-2 font-mono text-[10px]" />
          <div className="mt-2 flex flex-wrap gap-2">
            <Btn variant="amber" disabled={!paste.trim()} onClick={() => doImport(paste)}>⇧ Импортировать</Btn>
            <label className="cursor-pointer rounded-md bg-slate-700 px-3 py-1.5 text-sm hover:bg-slate-600">
              Из файла
              <input type="file" hidden accept="application/json,.json" onChange={async (e) => { const f = e.target.files?.[0]; if (f) doImport(await readFileText(f)); e.target.value = '' }} />
            </label>
          </div>
        </div>
      </div>
      {msg && <p className={`mt-3 text-sm ${msg.ok ? 'text-emerald-300' : 'text-red-300'}`}>{msg.text}</p>}
    </Modal>
  )
}
