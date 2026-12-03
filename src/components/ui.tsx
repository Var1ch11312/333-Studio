import { useEffect, useState, type ReactNode } from 'react'

export function Toggle({ on, onChange, label, small }: { on: boolean; onChange: (v: boolean) => void; label?: ReactNode; small?: boolean }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 select-none">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => onChange(!on)}
        className={`relative shrink-0 rounded-full transition-colors ${small ? 'h-4 w-7' : 'h-5 w-9'} ${on ? 'bg-emerald-500' : 'bg-slate-600'}`}
      >
        <span
          className={`absolute top-0.5 rounded-full bg-white transition-all ${small ? 'h-3 w-3' : 'h-4 w-4'} ${on ? (small ? 'left-3.5' : 'left-4.5') : 'left-0.5'}`}
        />
      </button>
      {label && <span className="text-sm text-slate-200">{label}</span>}
    </label>
  )
}

export function Btn({
  children,
  onClick,
  variant = 'default',
  disabled,
  title,
  className = '',
  type = 'button',
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'default' | 'primary' | 'danger' | 'ghost' | 'amber'
  disabled?: boolean
  title?: string
  className?: string
  type?: 'button' | 'submit'
}) {
  const v = {
    default: 'bg-slate-700 hover:bg-slate-600 text-slate-100',
    primary: 'bg-sky-600 hover:bg-sky-500 text-white',
    danger: 'bg-red-600/80 hover:bg-red-500 text-white',
    ghost: 'bg-transparent hover:bg-slate-700/60 text-slate-300',
    amber: 'bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold',
  }[variant]
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-md px-3 py-1.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${v} ${className}`}
    >
      {children}
    </button>
  )
}

/** Кнопка с подтверждением вторым нажатием (window.confirm в песочнице не работает) */
export function ConfirmBtn({
  children,
  confirmText = 'Нажмите ещё раз',
  onConfirm,
  variant = 'default',
  className = '',
}: {
  children: ReactNode
  confirmText?: string
  onConfirm: () => void
  variant?: 'default' | 'primary' | 'danger' | 'ghost' | 'amber'
  className?: string
}) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3500)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <Btn
      variant={armed ? 'danger' : variant}
      className={className}
      onClick={() => {
        if (armed) {
          setArmed(false)
          onConfirm()
        } else setArmed(true)
      }}
    >
      {armed ? confirmText : children}
    </Btn>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="inline-flex rounded-md border border-slate-600 bg-slate-800 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
            value === o.value ? 'bg-sky-600 text-white' : 'text-slate-300 hover:bg-slate-700'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Modal({ title, onClose, children, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onMouseDown={onClose}>
      <div
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl ${wide ? 'max-w-6xl' : 'max-w-2xl'}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-700 px-5 py-3">
          <h2 className="text-base font-semibold text-slate-100">{title}</h2>
          <button onClick={onClose} className="text-xl leading-none text-slate-400 hover:text-white" aria-label="Закрыть">
            ×
          </button>
        </div>
        <div className="flex-1 overflow-auto p-5">{children}</div>
      </div>
    </div>
  )
}

export function Section({ title, children, right }: { title: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="border-b border-slate-800 px-4 py-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  )
}

/** Tailwind не видит динамические классы — держим явную таблицу */
export const COLOR: Record<string, { ring: string; bg: string; text: string; border: string }> = {
  amber: { ring: 'ring-amber-400', bg: 'bg-amber-500/15', text: 'text-amber-300', border: 'border-amber-500/50' },
  sky: { ring: 'ring-sky-400', bg: 'bg-sky-500/15', text: 'text-sky-300', border: 'border-sky-500/50' },
  violet: { ring: 'ring-violet-400', bg: 'bg-violet-500/15', text: 'text-violet-300', border: 'border-violet-500/50' },
  rose: { ring: 'ring-rose-400', bg: 'bg-rose-500/15', text: 'text-rose-300', border: 'border-rose-500/50' },
  pink: { ring: 'ring-pink-400', bg: 'bg-pink-500/15', text: 'text-pink-300', border: 'border-pink-500/50' },
  fuchsia: { ring: 'ring-fuchsia-400', bg: 'bg-fuchsia-500/15', text: 'text-fuchsia-300', border: 'border-fuchsia-500/50' },
  yellow: { ring: 'ring-yellow-400', bg: 'bg-yellow-500/15', text: 'text-yellow-300', border: 'border-yellow-500/50' },
  emerald: { ring: 'ring-emerald-400', bg: 'bg-emerald-500/15', text: 'text-emerald-300', border: 'border-emerald-500/50' },
  teal: { ring: 'ring-teal-400', bg: 'bg-teal-500/15', text: 'text-teal-300', border: 'border-teal-500/50' },
  lime: { ring: 'ring-lime-400', bg: 'bg-lime-500/15', text: 'text-lime-300', border: 'border-lime-500/50' },
  orange: { ring: 'ring-orange-400', bg: 'bg-orange-500/15', text: 'text-orange-300', border: 'border-orange-500/50' },
}
