import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export function Dialog({ open, onClose, title, children, labelledBy }: { open: boolean; onClose: () => void; title: string; children: ReactNode; labelledBy?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={labelledBy ?? id}
      onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
    >
      <div className="dialog__body">
        <h2 id={id} className="dialog__title">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export function TagInput({ label, values, max, placeholder, onChange, color }: { label: string; values: string[]; max: number; placeholder: string; onChange: (v: string[]) => void; color: string }) {
  const [draft, setDraft] = useState('');
  const id = useId();
  const full = values.length >= max;
  const add = () => {
    const t = draft.trim();
    if (!t || full) return;
    if (!values.some((v) => v.toLocaleLowerCase('fr') === t.toLocaleLowerCase('fr'))) onChange([...values, t]);
    setDraft('');
  };
  return (
    <fieldset className="tags" style={{ ['--dim' as string]: `var(--ik-${color})`, ['--dimT' as string]: `var(--ik-${color}T)` }}>
      <legend className="label tags__legend">{label} <span className="tags__count">{values.length}/{max}</span></legend>
      <ul className="chips" aria-label={`${label} ajoutées`}>
        {values.map((v) => (
          <li key={v}>
            <span className="chip chip--tag">
              {v}
              <button type="button" className="chip__x" onClick={() => onChange(values.filter((x) => x !== v))} aria-label={`Retirer ${v}`}>
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
              </button>
            </span>
          </li>
        ))}
      </ul>
      <div className="tags__add">
        <label htmlFor={id} className="sr-only">Ajouter dans {label}</label>
        <input
          id={id}
          className="input"
          value={draft}
          maxLength={60}
          disabled={full}
          placeholder={full ? 'Liste complète' : placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
          enterKeyHint="done"
          autoComplete="off"
        />
        <button type="button" className="btn btn--ghost" onClick={add} disabled={full || !draft.trim()}>Ajouter</button>
      </div>
    </fieldset>
  );
}

export function AutoTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.max(el.scrollHeight + 2, 140) + 'px';
  }, [props.value]);
  return (
    <textarea
      ref={ref}
      {...props}
      onFocus={(e) => {
        props.onFocus?.(e);
        const el = e.currentTarget;
        // Laisse le clavier virtuel s'ouvrir, puis garde le champ visible.
        setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 320);
      }}
    />
  );
}

export const Arrow = ({ dir = 'right' }: { dir?: 'right' | 'left' }) => (
  <svg className="icon" viewBox="0 0 20 20" aria-hidden="true">
    {dir === 'right' ? <path d="M4 10h11M11 5l5 5-5 5" /> : <path d="M16 10H5M9 5l-5 5 5 5" />}
  </svg>
);
