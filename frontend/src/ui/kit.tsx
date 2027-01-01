import clsx from 'clsx'
import { AlertTriangle, ChevronDown, Inbox, X } from 'lucide-react'
import { Dialog as RDialog, Slider as RSlider, Switch as RSwitch, ToggleGroup as RToggle, Tooltip as RTooltip } from 'radix-ui'
import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'navy'
const VARIANT: Record<Variant, string> = {
  primary: 'bg-[#067f7c] text-white hover:bg-[#056b69] dark:bg-teal dark:text-navy dark:hover:bg-teal-ink',
  secondary: 'bg-surface text-ink border border-line-strong hover:bg-sunken',
  ghost: 'text-soft hover:text-ink hover:bg-sunken',
  danger: 'bg-surface text-critical-ink border border-line-strong hover:bg-critical-wash',
  navy: 'bg-navy text-white hover:bg-navy-2 dark:bg-ink dark:text-navy',
}
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant; size?: 'sm' | 'md' | 'lg'; busy?: boolean }
export function Button({ variant = 'secondary', size = 'md', busy, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button type="button" disabled={disabled || busy} aria-busy={busy || undefined}
      className={clsx('inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-[background-color,transform,color] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-7 px-2.5 text-xs' : size === 'lg' ? 'h-11 px-5 text-[15px]' : 'h-8 px-3', VARIANT[variant], className)} {...rest}>
      {children}
    </button>
  )
}
export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <Tip text={label}>
      <button type="button" aria-label={label} className={clsx('relative inline-grid size-8 shrink-0 place-items-center rounded-md text-soft transition-colors hover:bg-sunken hover:text-ink disabled:opacity-40', className)} {...rest}>{children}</button>
    </Tip>
  )
}
export function Tip({ text, children }: { text: ReactNode; children: ReactNode }) {
  return (
    <RTooltip.Root>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal><RTooltip.Content sideOffset={6} collisionPadding={8} className="anim-pop z-[80] max-w-64 rounded-md bg-navy px-2.5 py-1.5 text-xs leading-snug text-white shadow-lg dark:border dark:border-line-strong">{text}</RTooltip.Content></RTooltip.Portal>
    </RTooltip.Root>
  )
}

const FIELD = 'rounded-md border border-line-strong bg-surface px-2.5 text-ink placeholder:text-faint disabled:opacity-60'
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input className={clsx(FIELD, 'h-8', !/(^|\s)w-/.test(className ?? '') && 'w-full', className)} {...p} />
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className={clsx(FIELD, 'w-full py-2 leading-relaxed', className)} {...p} />
export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={clsx('relative inline-block', className)}>
      <select className={clsx(FIELD, 'h-8 w-full cursor-pointer appearance-none truncate pr-7')} {...p}>{children}</select>
      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
    </span>
  )
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return <div className="space-y-1"><label htmlFor={id} className="block font-medium">{label}</label>{children(id)}{hint && <p className="text-xs text-soft">{hint}</p>}</div>
}
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <RSwitch.Root checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={label} className="h-5 w-9 shrink-0 rounded-full bg-line-strong p-0.5 transition-colors data-[state=checked]:bg-teal disabled:opacity-50">
      <RSwitch.Thumb className="block size-4 rounded-full bg-white shadow transition-transform duration-150 data-[state=checked]:translate-x-4" />
    </RSwitch.Root>
  )
}
export function Slider({ value, onChange, min, max, step, label, dark }: { value: number; onChange: (v: number) => void; min: number; max: number; step: number; label: string; dark?: boolean }) {
  return (
    <RSlider.Root value={[value]} onValueChange={([v]) => onChange(v)} min={min} max={max} step={step} className="relative flex h-5 w-full touch-none items-center">
      <RSlider.Track className={clsx('relative h-1 grow rounded-full', dark ? 'bg-white/20' : 'bg-line-strong')}><RSlider.Range className="absolute h-full rounded-full bg-teal" /></RSlider.Track>
      <RSlider.Thumb aria-label={label} className="block size-4 rounded-full border-2 border-teal bg-white shadow transition-transform hover:scale-110" />
    </RSlider.Root>
  )
}

/** A bordered work area with an optional heading row. */
export function Panel({ title, note, actions, children, className, flush }: { title?: ReactNode; note?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={clsx('flex min-w-0 flex-col rounded-lg border border-line bg-surface', className)}>
      {title && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 pb-1 pt-3.5">
          <div className="min-w-0"><h2 className="text-sm font-semibold">{title}</h2>{note && <p className="mt-0.5 text-xs text-soft">{note}</p>}</div>
          {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
        </header>
      )}
      <div className={clsx('min-w-0 grow', !flush && 'p-4', title && !flush && 'pt-2.5')}>{children}</div>
    </section>
  )
}
export function PageHead({ title, note, actions }: { title: string; note?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 max-w-3xl"><h1 className="text-xl font-semibold tracking-[-0.01em]">{title}</h1>{note && <p className="mt-0.5 text-soft">{note}</p>}</div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
/** Headline numbers as one divided strip instead of a row of cards. */
export function StatStrip({ items, className }: { items: { label: string; value: ReactNode; note?: ReactNode; onClick?: () => void; tone?: string }[]; className?: string }) {
  return (
    <div className={clsx('grid gap-px overflow-hidden rounded-lg border border-line bg-line', className)}>
      {items.map((s) => {
        const body = <><span className="block text-xs text-soft">{s.label}</span><span className={clsx('num mt-1 block text-[22px] font-semibold leading-tight tracking-[-0.015em]', s.tone)}>{s.value}</span>{s.note && <span className="num mt-0.5 block text-xs text-soft">{s.note}</span>}</>
        return s.onClick
          ? <button key={s.label} type="button" onClick={s.onClick} className="flex min-w-0 flex-col items-start justify-start bg-surface px-4 py-3 text-left transition-colors hover:bg-sunken focus-visible:z-10">{body}</button>
          : <div key={s.label} className="min-w-0 bg-surface px-4 py-3">{body}</div>
      })}
    </div>
  )
}
export const Tag = ({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'teal' | 'ok' | 'warn' | 'bad' }) => (
  <span className={clsx('inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium', {
    plain: 'bg-sunken text-soft', teal: 'bg-teal-wash text-teal-ink', ok: 'bg-ok-wash text-ok-ink', warn: 'bg-emerging-wash text-emerging-ink', bad: 'bg-critical-wash text-critical-ink',
  }[tone])}>{children}</span>
)
export const Notice = ({ children, tone = 'plain', className }: { children: ReactNode; tone?: 'plain' | 'warn' | 'bad' | 'teal'; className?: string }) => (
  <div className={clsx('rounded-md border px-3 py-2', { plain: 'border-line bg-sunken text-soft', warn: 'border-emerging/40 bg-emerging-wash text-emerging-ink', bad: 'border-critical/40 bg-critical-wash text-critical-ink', teal: 'border-teal/30 bg-teal-wash text-teal-ink' }[tone], className)}>{children}</div>
)

export function Overlay({ open, onClose, title, note, children, side, wide, footer }: { open: boolean; onClose: () => void; title: string; note?: ReactNode; children: ReactNode; side?: boolean; wide?: boolean; footer?: ReactNode }) {
  return (
    <RDialog.Root open={open} onOpenChange={(v) => { if (!v) onClose() }}>
      <RDialog.Portal>
        <RDialog.Overlay className="anim-overlay fixed inset-0 z-50 bg-navy/45 dark:bg-black/60" />
        <RDialog.Content aria-describedby={undefined} className={clsx('fixed z-50 flex flex-col bg-surface shadow-2xl outline-none',
          side ? clsx('anim-drawer inset-y-0 right-0 w-full border-l border-line', wide ? 'max-w-3xl' : 'max-w-lg')
            : clsx('inset-x-3 top-[8vh] mx-auto max-h-[84vh] rounded-xl border border-line anim-pop', wide ? 'max-w-3xl' : 'max-w-lg'))}>
          <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-3.5">
            <div><RDialog.Title className="text-base font-semibold">{title}</RDialog.Title>{note && <p className="text-xs text-soft">{note}</p>}</div>
            <RDialog.Close asChild><button type="button" aria-label="Close" className="grid size-8 place-items-center rounded-md text-soft hover:bg-sunken"><X className="size-4" /></button></RDialog.Close>
          </header>
          <div className="thin-scroll min-h-0 grow overflow-y-auto px-5 py-4">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  )
}
/** A small set of choices where exactly one is on. */
export function Tabs({ value, onChange, items, label }: { value: string; onChange: (v: string) => void; items: { id: string; label: ReactNode }[]; label: string }) {
  return (
    <RToggle.Root type="single" value={value} onValueChange={(v) => { if (v) onChange(v) }} aria-label={label} className="inline-flex rounded-md border border-line-strong bg-sunken p-0.5">
      {items.map((t) => <RToggle.Item key={t.id} value={t.id} className="h-7 whitespace-nowrap rounded px-2.5 text-xs font-medium text-soft transition-colors hover:text-ink data-[state=on]:bg-surface data-[state=on]:text-ink data-[state=on]:shadow-sm dark:data-[state=on]:bg-line">{t.label}</RToggle.Item>)}
    </RToggle.Root>
  )
}
export const Empty = ({ title, hint, action }: { title: string; hint?: ReactNode; action?: ReactNode }) => (
  <div className="flex flex-col items-center px-6 py-12 text-center"><Inbox className="mb-3 size-6 text-faint" aria-hidden /><p className="font-medium">{title}</p>{hint && <p className="mt-1 max-w-sm text-soft">{hint}</p>}{action && <div className="mt-4">{action}</div>}</div>
)
export const Loading = ({ rows = 3 }: { rows?: number }) => (
  <div className="space-y-4" role="status" aria-label="Loading"><div className="skeleton h-7 w-64 rounded" /><div className="skeleton h-20 rounded-lg" />{Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton h-48 rounded-lg" />)}</div>
)
export const Failed = ({ error, retry }: { error: Error; retry?: () => void }) => (
  <div role="alert" className="mx-auto mt-16 max-w-md rounded-lg border border-line bg-surface p-6 text-center"><AlertTriangle className="mx-auto mb-3 size-6 text-high" aria-hidden /><p className="font-semibold">This did not load</p><p className="mt-1 text-soft">{error.message}</p>{retry && <Button className="mt-4" onClick={retry}>Try again</Button>}</div>
)
