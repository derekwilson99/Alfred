import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

const PATHS = {
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  recipes: 'M6 4h12v16H6zM9 8h6M9 12h6M9 16h3',
  groceries: 'M4 9h16l-2 11H6zM8 9l3-5M16 9l-3-5',
  household: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6',
  chore: 'M6 5h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  done: 'M5 12l5 5L20 7',
  home: 'M5 10h14v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM2 12h3M19 12h3M9 6c0-1.5 1.5-1.5 1.5-3M13.5 6c0-1.5 1.5-1.5 1.5-3',
  restaurant: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2.5 1.5-3.5 5-3.5 9H17',
  repeat: 'M4 11a7 7 0 0 1 12-4l3 3M19 5v5h-5M20 13a7 7 0 0 1-12 4l-3-3M5 19v-5h5',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6L6 18',
  up: 'M12 19V5M6 11l6-6 6 6',
  plus: 'M12 5v14M5 12h14',
};
export type IconName = keyof typeof PATHS;
export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
);

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  useEffect(() => {
    const el = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    el.showModal();
    return () => { el.close(); opener?.focus?.(); };
  }, []);
  // When one step replaces another, the focused control disappears; keep keyboard and screen reader users in place.
  useEffect(() => { if (!ref.current!.contains(document.activeElement)) heading.current?.focus(); }, [title]);
  return (
    <dialog ref={ref} aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header className="dialog-head">
        <h2 ref={heading} id={titleId} tabIndex={-1}>{title}</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </header>
      {children}
    </dialog>
  );
}

export const ErrorText = ({ children }: { children?: string }) => (children ? <p className="error" role="alert">{children}</p> : null);

export function Loading({ error, retry }: { error?: string; retry: () => void }) {
  if (!error) return <p className="muted" role="status">Loading…</p>;
  return <div className="empty"><ErrorText>{error}</ErrorText><button onClick={retry}>Try again</button></div>;
}

/** Asks for a second click before doing something that can't be undone. */
export function ConfirmButton({ label, question, confirm, busy, onConfirm }:
{ label: string; question: string; confirm: string; busy?: boolean; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className="danger" onClick={() => setAsking(true)}>{label}</button>;
  return (
    <div className="confirm" role="group" aria-label={question}>
      <p>{question}</p>
      <button type="button" className="danger solid" disabled={busy} autoFocus onClick={onConfirm}>{confirm}</button>
      <button type="button" onClick={() => setAsking(false)}>Cancel</button>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

export function LinkBox({ label, path }: { label: string; path: string }) {
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const copy = async () => {
    input.current!.select();
    // The clipboard API is missing on plain http; the selected text can still be copied by hand.
    try { await navigator.clipboard.writeText(input.current!.value); setCopied(true); } catch { /* text stays selected */ }
  };
  return (
    <div className="link-box">
      <Field label={label}><input ref={input} readOnly value={`${location.origin}${path}`} onFocus={(e) => e.target.select()} /></Field>
      <button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
    </div>
  );
}
