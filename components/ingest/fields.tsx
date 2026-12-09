"use client";

// Building blocks shared by the Ingest page's Title, Series and Licensor forms.
import { createContext, startTransition, useContext, useId, useMemo, useState, type ReactNode } from "react";

// Element ids are prefixed inside an <IdScope>, so a form can show the same fields more than once (several titles).
const IdPrefix = createContext("");
export const IdScope = IdPrefix.Provider;
export const useFieldId = (name: string) => useContext(IdPrefix) + name;

export const RATINGS = ["G", "PG", "PG13", "TV-G", "TV-PG", "TV-14"];

export const inputCls =
  "w-full rounded-md border border-line bg-background px-3 py-2 text-sm outline-none focus:border-accent aria-[invalid=true]:border-red-500";

// A form that submits to a server action without React's automatic reset,
// so typed values stay when there are errors.
export function ActionForm({ action, children }: { action: (data: FormData) => void; children: ReactNode }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-6"
      noValidate
    >
      {children}
    </form>
  );
}

export function SubmitRow({ pending, label, note }: { pending: boolean; label: string; note: string }) {
  return (
    <div className="flex items-center gap-3">
      <button type="submit" disabled={pending} className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60">
        {pending ? "Saving…" : label}
      </button>
      <span className="text-xs text-muted">{note}</span>
    </div>
  );
}

export function CountrySelect({ name, label, countries, error, defaultValue = "US" }: {
  name: string; label: string; countries: { code: string; name: string }[]; error?: string; defaultValue?: string;
}) {
  const id = useFieldId(name);
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <select id={id} name={name} defaultValue={defaultValue} aria-invalid={!!error} className={inputCls}>
        <option value="">—</option>
        {countries.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}
      </select>
      <Hint error={error} />
    </div>
  );
}

// ── Genres: pick from the Roku list; chips keep the order ─────────────────────
export function GenrePicker({ genres, error, initial = [] }: { genres: string[]; error?: string; initial?: string[] }) {
  const [picked, setPicked] = useState<string[]>(initial);
  const [text, setText] = useState("");
  const byLower = useMemo(() => new Map(genres.map((g) => [g.toLowerCase(), g])), [genres]);
  const inputId = useFieldId("genre-input"), listId = useFieldId("genre-options");
  const add = (value: string) => {
    const g = byLower.get(value.trim().toLowerCase());
    if (g && !picked.includes(g)) setPicked([...picked, g]);
    if (g) setText("");
  };
  return (
    <div className="sm:col-span-2">
      <Label htmlFor={inputId}>Genres</Label>
      <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-line bg-background px-2 py-1.5 focus-within:border-accent">
        {picked.map((g) => (
          <span key={g} className="inline-flex items-center gap-1 rounded bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent">
            {g}
            <button type="button" aria-label={`Remove ${g}`} onClick={() => setPicked(picked.filter((x) => x !== g))} className="hover:text-foreground">×</button>
            <input type="hidden" name="genres" value={g} />
          </span>
        ))}
        <input
          id={inputId}
          list={listId}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (byLower.has(e.target.value.trim().toLowerCase())) add(e.target.value); // picked from the list
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); add(text); }
            if (e.key === "Backspace" && !text && picked.length) setPicked(picked.slice(0, -1));
          }}
          placeholder={picked.length ? "" : "Type a Roku genre…"}
          className="min-w-32 flex-1 bg-transparent px-1 py-0.5 text-sm outline-none"
        />
        <datalist id={listId}>
          {genres.filter((g) => !picked.includes(g)).map((g) => <option key={g} value={g} />)}
        </datalist>
      </div>
      <Hint error={error}>{text.trim() && !byLower.has(text.trim().toLowerCase()) ? "Not a Roku genre yet. Keep typing or pick from the list." : "The first genre is the main one."}</Hint>
    </div>
  );
}

// ── Small building blocks ───────────────────────────────────────────────────
// aside: shown on the top-right of the border, opposite the title.
export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="relative rounded-lg border border-line bg-surface p-5">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {aside && <div className="absolute -top-[2px] right-4 bg-surface px-1">{aside}</div>}
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

export function Label({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return <label htmlFor={htmlFor} className="mb-1 block text-sm text-muted">{children}</label>;
}

export function Hint({ error, children }: { error?: string; children?: ReactNode }) {
  if (error) return <span role="alert" className="mt-1 block text-xs text-red-600 dark:text-red-400">{error}</span>;
  return children ? <span className="mt-1 block text-xs text-muted">{children}</span> : null;
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return <p role="alert" className="rounded-md bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-400">{children}</p>;
}

export type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { name: string; label: string; hint?: string; error?: string };
export function Input({ name, label, hint, error, className, required, ...rest }: InputProps) {
  const id = useFieldId(name);
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}{required && <span className="text-red-500"> *</span>}</Label>
      <input id={id} name={name} required={required} aria-invalid={!!error} className={inputCls} {...rest} />
      <Hint error={error}>{hint}</Hint>
    </div>
  );
}

export function Select({ name, label, options, error, value, onChange, defaultValue = "" }: {
  name: string; label: string; options: string[]; error?: string; value?: string; onChange?: (v: string) => void; defaultValue?: string;
}) {
  const controlled = value !== undefined ? { value, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onChange?.(e.target.value) } : { defaultValue };
  const id = useFieldId(name);
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <select id={id} name={name} aria-invalid={!!error} className={inputCls} {...controlled}>
        <option value="">—</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
      <Hint error={error} />
    </div>
  );
}

export function Text({ name, label, max, error, defaultValue = "" }: { name: string; label: string; max: number; error?: string; defaultValue?: string }) {
  const [length, setLength] = useState(defaultValue.length);
  const id = useId();
  return (
    <div className="sm:col-span-2">
      <div className="flex items-baseline justify-between">
        <Label htmlFor={id}>{label}</Label>
        <span className={`text-xs ${length > max ? "text-red-600 dark:text-red-400" : "text-muted"}`}>{length}/{max}</span>
      </div>
      <textarea id={id} name={name} defaultValue={defaultValue} rows={name === "synopsis" ? 3 : 2} onChange={(e) => setLength(e.target.value.length)} aria-invalid={!!error || length > max} className={inputCls} />
      <Hint error={error} />
    </div>
  );
}

// A value shown but not editable, with the reason (e.g. it's part of the file path).
export function Locked({ label, value, reason, mono, className }: { label: string; value: ReactNode; reason?: string; mono?: boolean; className?: string }) {
  return (
    <div className={className}>
      <span className="mb-1 block text-sm text-muted">{label} <span aria-hidden>🔒</span></span>
      <div aria-readonly className={`min-h-[38px] rounded-md border border-line bg-subtle px-3 py-2 text-sm break-all text-muted ${mono ? "font-mono text-xs leading-5" : ""}`}>
        {value || <span className="italic">—</span>}
      </div>
      {reason && <span className="mt-1 block text-xs text-muted">{reason}</span>}
    </div>
  );
}

// Delete with an inline "are you sure" step. Soft delete: the record is hidden, not removed.
export function DeleteButton({ action, what, note }: { action: () => Promise<{ error?: string } | void>; what: string; note?: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <div className="rounded-lg border border-red-500/30 p-5">
      <h3 className="text-sm font-semibold">Delete {what}</h3>
      <p className="mt-1 text-xs text-muted">{note ?? `The ${what} is hidden from the tracker. It stays in the database and can be restored there.`}</p>
      {error && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">{error}</p>}
      <div className="mt-3 flex items-center gap-2">
        {!confirming ? (
          <button type="button" onClick={() => setConfirming(true)} className="rounded-md border border-red-500/50 px-3 py-1.5 text-sm text-red-700 hover:bg-red-500/10 dark:text-red-400">
            Delete {what}
          </button>
        ) : (
          <>
            <span className="text-sm">Delete this {what}?</span>
            <button
              type="button" disabled={pending}
              onClick={() => {
                setPending(true);
                startTransition(async () => {
                  const res = await action();
                  if (res?.error) { setError(res.error); setPending(false); setConfirming(false); }
                });
              }}
              className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
            >
              {pending ? "Deleting…" : "Yes, delete"}
            </button>
            <button type="button" disabled={pending} onClick={() => setConfirming(false)} className="rounded-md px-3 py-1.5 text-sm text-muted hover:text-foreground">
              Cancel
            </button>
          </>
        )}
      </div>
    </div>
  );
}
