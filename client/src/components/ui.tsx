import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Info, LoaderCircle, X, type LucideIcon } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import type { ApiError } from '../lib/api.ts';

/* ---------- Toasts, announced to screen readers ---------- */
type Toast = { id: number; text: string; tone: 'ok' | 'error' };
const ToastCtx = createContext<(text: string, tone?: Toast['tone']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, set] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = Date.now() + Math.random();
    set((x) => [...x.slice(-2), { id, text, tone }]);
    setTimeout(() => set((x) => x.filter((t) => t.id !== id)), 8000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-24 z-[1300] flex flex-col items-center gap-2">
        {items.map((t) => (
          <motion.div key={t.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="pointer-events-auto flex max-w-lg items-center gap-3 rounded-2xl bg-navy py-2 pr-2 pl-4 font-semibold text-white shadow-lg">
            {t.tone === 'ok' ? <CheckCircle2 className="size-5 shrink-0 text-teal" aria-hidden /> : <AlertTriangle className="size-5 shrink-0 text-amber" aria-hidden />}
            {t.text}
            <button className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-white/15" aria-label="Dismiss message" onClick={() => set((x) => x.filter((y) => y.id !== t.id))}><X className="size-4" aria-hidden /></button>
          </motion.div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Buttons and fields ---------- */
export function Button({ busy, variant = 'primary', small, className = '', children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean; small?: boolean; variant?: 'primary' | 'dark' | 'outline' | 'ghost' | 'danger' }) {
  return (
    <button type="button" {...p} disabled={busy || p.disabled} aria-busy={busy || undefined} className={`btn btn-${variant} ${small ? 'btn-sm' : ''} ${className}`}>
      {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}{children}
    </button>
  );
}

interface FieldShell { label: string; hint?: ReactNode; error?: string; optional?: boolean; className?: string }
function useField(error?: string, hint?: ReactNode) {
  const id = useId();
  return { id, aria: { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': [hint && `${id}-h`, error && `${id}-e`].filter(Boolean).join(' ') || undefined } as const };
}
function Shell({ id, label, hint, error, optional, className = '', children }: FieldShell & { id: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-bold text-navy">{label}{optional && <span className="font-medium text-muted"> (optional)</span>}</label>
      {hint && <p id={`${id}-h`} className="mb-1.5 text-sm text-muted">{hint}</p>}
      {children}
      <FieldError id={`${id}-e`} text={error} />
    </div>
  );
}
export const FieldError = ({ id, text }: { id?: string; text?: string }) => text ? <p id={id} className="mt-1.5 flex items-start gap-1.5 text-sm font-bold text-red-ink"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />{text}</p> : null;

export function Input({ label, hint, error, optional, className, ...p }: FieldShell & InputHTMLAttributes<HTMLInputElement>) {
  const f = useField(error, hint);
  return <Shell id={f.id} {...{ label, hint, error, optional, className }}><input {...p} {...f.aria} className="input" /></Shell>;
}
export function Textarea({ label, hint, error, optional, className, ...p }: FieldShell & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const f = useField(error, hint);
  return <Shell id={f.id} {...{ label, hint, error, optional, className }}><textarea rows={4} {...p} {...f.aria} className="input" /></Shell>;
}
export function Select({ label, hint, error, optional, className, children, ...p }: FieldShell & SelectHTMLAttributes<HTMLSelectElement>) {
  const f = useField(error, hint);
  return <Shell id={f.id} {...{ label, hint, error, optional, className }}><select {...p} {...f.aria} className="input">{children}</select></Shell>;
}
export function Choices({ legend, hint, error, children, columns = 'sm:grid-cols-2' }: { legend: string; hint?: string; error?: string; children: ReactNode; columns?: string }) {
  const id = useId();
  return (
    <fieldset aria-describedby={[hint && `${id}-h`, error && `${id}-e`].filter(Boolean).join(' ') || undefined}>
      <legend className="mb-1.5 font-bold text-navy">{legend}</legend>
      {hint && <p id={`${id}-h`} className="mb-2 text-sm text-muted">{hint}</p>}
      <div className={`grid gap-2 ${columns}`}>{children}</div>
      <FieldError id={`${id}-e`} text={error} />
    </fieldset>
  );
}
export function Choice({ children, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <label className="choice"><input type="checkbox" {...p} /><span>{children}</span></label>;
}
export function Switch({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div><span id={id} className="font-bold text-navy">{label}</span>{hint && <p id={`${id}-h`} className="text-sm text-muted">{hint}</p>}</div>
      <button type="button" role="switch" aria-checked={checked} aria-labelledby={id} aria-describedby={hint ? `${id}-h` : undefined} disabled={disabled} onClick={() => onChange(!checked)}
        className={`relative h-8 w-14 shrink-0 rounded-full border-2 transition-colors ${checked ? 'border-teal-ink bg-teal-ink' : 'border-control bg-surface'}`}>
        <span className={`absolute top-1 left-1 size-5 rounded-full transition-transform ${checked ? 'translate-x-6 bg-white' : 'bg-control'}`} />
      </button>
    </div>
  );
}

/* ---------- Dialog. The native element supplies the focus trap, Escape key and inert background. ---------- */
export function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}
      className={`m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-3xl bg-surface p-0 text-ink ${wide ? 'max-w-3xl' : 'max-w-xl'}`}>
      {open && (
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="p-5 sm:p-8">
          <div className="mb-5 flex items-start justify-between gap-4">
            <h2 id={id} className="text-2xl">{title}</h2>
            <button className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-teal-soft" aria-label="Close" onClick={onClose}><X className="size-5" aria-hidden /></button>
          </div>
          {children}
        </motion.div>
      )}
    </dialog>
  );
}
export function Confirm({ open, onClose, title, children, action, onConfirm, busy }: { open: boolean; onClose: () => void; title: string; children: ReactNode; action: string; onConfirm: () => void; busy?: boolean }) {
  return <Dialog open={open} onClose={onClose} title={title}><div className="mb-6">{children}</div><div className="flex flex-wrap justify-end gap-3"><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="danger" busy={busy} onClick={onConfirm}>{action}</Button></div></Dialog>;
}

/* ---------- States ---------- */
export const Notice = ({ tone = 'info', children, title, fixed }: { /** Part of the page from the start, so it is not announced as an alert. */ fixed?: boolean; tone?: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode; title?: string }) => {
  const [Icon, style] = ({ info: [Info, 'bg-teal-soft'], ok: [CheckCircle2, 'bg-teal-soft'], warn: [AlertTriangle, 'bg-amber-soft'], error: [AlertTriangle, 'bg-red-soft'] } as Record<string, [LucideIcon, string]>)[tone];
  return <div role={tone === 'error' && !fixed ? 'alert' : undefined} className={`flex gap-3 rounded-2xl p-4 text-navy ${style}`}><Icon className="mt-0.5 size-5 shrink-0" aria-hidden /><div className="min-w-0">{title && <p className="font-bold">{title}</p>}{children}</div></div>;
};
export const Skeletons = ({ n = 3, className = 'h-40' }: { n?: number; className?: string }) => <div role="status" className="contents"><span className="sr-only">Loading</span>{Array.from({ length: n }, (_, i) => <div key={i} aria-hidden className={`skeleton ${className}`} />)}</div>;
export const Empty = ({ icon: Icon = Info, title, children, action }: { icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="flex flex-col items-center rounded-2xl border border-dashed border-control px-6 py-10 text-center">
    <Icon className="mb-3 size-8 text-teal-ink" aria-hidden /><p className="text-lg font-bold text-navy">{title}</p>{children && <div className="mt-1 max-w-md text-muted">{children}</div>}{action && <div className="mt-5 flex flex-wrap justify-center gap-3">{action}</div>}
  </div>
);
export const ErrorState = ({ error, retry }: { error: ApiError | Error; retry?: () => void }) => (
  <div role="alert" className="rounded-2xl bg-red-soft p-6 text-navy"><p className="flex gap-2 font-bold"><AlertTriangle className="size-5 shrink-0 text-red-ink" aria-hidden />{error.message}</p>{retry && <Button variant="outline" small className="mt-4" onClick={retry}>Try again</Button>}</div>
);
/** Shows loading and error states, then the data. */
export function Load<T>({ q, children, skeleton }: { q: { data?: T; error: ApiError | null; isPending: boolean; refetch: () => unknown }; children: (data: T) => ReactNode; skeleton?: ReactNode }) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  return <>{skeleton ?? <div className="grid gap-4"><Skeletons /></div>}</>;
}
export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="mt-8 flex items-center justify-center gap-4">
      <Button variant="outline" small disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="size-4" aria-hidden />Previous</Button>
      <span className="font-semibold" aria-current="page">Page {page} of {pages}</span>
      <Button variant="outline" small disabled={page >= pages} onClick={() => onPage(page + 1)}>Next<ChevronRight className="size-4" aria-hidden /></Button>
    </nav>
  );
}

/* ---------- Small pieces ---------- */
export const Reveal = ({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) => (
  <motion.div className={className} initial={{ opacity: 0, y: 22 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '0px 0px -60px' }} transition={{ duration: 0.5, delay, ease: [0.2, 0.7, 0.2, 1] }}>{children}</motion.div>
);
export function Avatar({ name, image, size = 'size-10' }: { name: string; image?: string | null; size?: string }) {
  return image ? <img src={image} alt="" className={`${size} shrink-0 rounded-full object-cover`} /> : <span aria-hidden className={`${size} grid shrink-0 place-items-center rounded-full bg-navy font-bold text-white`}>{name.trim().charAt(0).toUpperCase()}</span>;
}
export const DemoTag = () => <span className="tag border border-navy bg-surface text-navy">Demo data</span>;
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; icon?: LucideIcon }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-2xl border border-line bg-surface p-1">
      {options.map((o) => <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-bold transition-colors ${value === o.value ? 'bg-navy text-white' : 'text-navy hover:bg-teal-soft'}`}>{o.icon && <o.icon className="size-4" aria-hidden />}{o.label}</button>)}
    </div>
  );
}
export const PageHeader = ({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) => (
  <header className="mb-8 flex flex-wrap items-end justify-between gap-4"><div className="max-w-2xl"><h1 className="text-3xl sm:text-4xl">{title}</h1>{children && <div className="mt-2 text-lg text-muted">{children}</div>}</div>{actions && <div className="flex flex-wrap gap-3">{actions}</div>}</header>
);
