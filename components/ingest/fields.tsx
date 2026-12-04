"use client";

// Building blocks shared by the Ingest page's Title, Series and Licensor forms.
import { startTransition, useId, useMemo, useState, type ReactNode } from "react";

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

export function CountrySelect({ name, label, countries, error }: { name: string; label: string; countries: { code: string; name: string }[]; error?: string }) {
  return (
    <div>
      <Label htmlFor={name}>{label}</Label>
      <select id={name} name={name} defaultValue="US" aria-invalid={!!error} className={inputCls}>
        <option value="">—</option>
        {countries.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}
      </select>
      <Hint error={error} />
    </div>
  );
}

// ── Genres: pick from the Roku list; chips keep the order ─────────────────────
export function GenrePicker({ genres, error }: { genres: string[]; error?: string }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [text, setText] = useState("");
  const byLower = useMemo(() => new Map(genres.map((g) => [g.toLowerCase(), g])), [genres]);
  const add = (value: string) => {
    const g = byLower.get(value.trim().toLowerCase());
    if (g && !picked.includes(g)) setPicked([...picked, g]);
    if (g) setText("");
  };
  return (
    <div className="sm:col-span-2">
      <Label htmlFor="genre-input">Genres</Label>
      <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-line bg-background px-2 py-1.5 focus-within:border-accent">
        {picked.map((g) => (
          <span key={g} className="inline-flex items-center gap-1 rounded bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent">
            {g}
            <button type="button" aria-label={`Remove ${g}`} onClick={() => setPicked(picked.filter((x) => x !== g))} className="hover:text-foreground">×</button>
            <input type="hidden" name="genres" value={g} />
          </span>
        ))}
        <input
          id="genre-input"
          list="genre-options"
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
        <datalist id="genre-options">
          {genres.filter((g) => !picked.includes(g)).map((g) => <option key={g} value={g} />)}
        </datalist>
      </div>
      <Hint error={error}>{text.trim() && !byLower.has(text.trim().toLowerCase()) ? "Not a Roku genre yet. Keep typing or pick from the list." : "The first genre is the main one."}</Hint>
    </div>
  );
}

// ── Small building blocks ───────────────────────────────────────────────────
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-lg border border-line bg-surface p-5">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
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
  return (
    <div className={className}>
      <Label htmlFor={name}>{label}{required && <span className="text-red-500"> *</span>}</Label>
      <input id={name} name={name} required={required} aria-invalid={!!error} className={inputCls} {...rest} />
      <Hint error={error}>{hint}</Hint>
    </div>
  );
}

export function Select({ name, label, options, error, value, onChange }: {
  name: string; label: string; options: string[]; error?: string; value?: string; onChange?: (v: string) => void;
}) {
  const controlled = value !== undefined ? { value, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onChange?.(e.target.value) } : { defaultValue: "" };
  return (
    <div>
      <Label htmlFor={name}>{label}</Label>
      <select id={name} name={name} aria-invalid={!!error} className={inputCls} {...controlled}>
        <option value="">—</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
      <Hint error={error} />
    </div>
  );
}

export function Text({ name, label, max, error }: { name: string; label: string; max: number; error?: string }) {
  const [length, setLength] = useState(0);
  const id = useId();
  return (
    <div className="sm:col-span-2">
      <div className="flex items-baseline justify-between">
        <Label htmlFor={id}>{label}</Label>
        <span className={`text-xs ${length > max ? "text-red-600 dark:text-red-400" : "text-muted"}`}>{length}/{max}</span>
      </div>
      <textarea id={id} name={name} rows={name === "synopsis" ? 3 : 2} onChange={(e) => setLength(e.target.value.length)} aria-invalid={!!error || length > max} className={inputCls} />
      <Hint error={error} />
    </div>
  );
}
