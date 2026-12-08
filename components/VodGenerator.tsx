"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";

// Avails / MDU generator: search titles, keep a selection across searches, generate a file with /api/vod/generate.

type Template = { id: string; platform: string; kind: "avails" | "mdu"; label: string; format: string };
type Row = {
  id: string; title: string; type: string | null; licensor: string | null; series: string | null;
  season: number | null; episode: number | null; release_date: string | null;
  rights_start: string | null; rights_end: string | null; territories: string[];
};
type Problem = { title: string; field: string; message: string };
type Filters = { licensor: string; series: string; title: string; type: string; ids: string };

const EMPTY: Filters = { licensor: "", series: "", title: "", type: "", ids: "" };
const inputCls = "w-full rounded-md border border-line bg-background px-3 py-1.5 text-sm outline-none focus:border-accent";
const btn = "rounded-md border border-line px-3 py-1.5 text-sm hover:border-accent hover:text-accent disabled:opacity-50 disabled:hover:border-line disabled:hover:text-current";
const today = () => new Date().toISOString().slice(0, 10);

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const csv = (rows: string[][]) => rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");

export function VodGenerator({ templates, types, initial }: {
  templates: Template[]; types: string[]; initial: { rows: Row[]; truncated: boolean };
}) {
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [rows, setRows] = useState<Row[]>(initial.rows);
  const [truncated, setTruncated] = useState(initial.truncated);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Map<string, Row>>(new Map());
  const [onlySelected, setOnlySelected] = useState(false);
  const [template, setTemplate] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ file: string; titles: number; problems: Problem[] } | null>(null);
  const [genError, setGenError] = useState<string | null>(null);

  // The first 500 titles come from the server (initial); searches fetch /api/vod/titles.
  const load = useCallback(async (f: Filters) => {
    const p = new URLSearchParams({ limit: "500" });
    for (const k of ["licensor", "series", "title", "type"] as const) if (f[k].trim()) p.set(k, f[k].trim());
    const ids = f.ids.split(/[\s,]+/).filter(Boolean);
    if (ids.length) p.set("ids", ids.join(","));
    try {
      const res = await fetch(`/api/vod/titles?${p}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setRows(body.data);
      setTruncated(body.truncated);
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const search = (f: Filters) => { setLoading(true); setOnlySelected(false); void load(f); };

  const shown = onlySelected ? [...selected.values()] : rows;
  const allShownSelected = shown.length > 0 && shown.every((r) => selected.has(r.id));
  const toggle = (r: Row) => setSelected((s) => { const n = new Map(s); if (n.has(r.id)) n.delete(r.id); else n.set(r.id, r); return n; });
  const toggleAll = () => setSelected((s) => {
    const n = new Map(s);
    if (allShownSelected) shown.forEach((r) => n.delete(r.id)); else shown.forEach((r) => n.set(r.id, r));
    return n;
  });

  const groups = useMemo(() => ({
    avails: templates.filter((t) => t.kind === "avails"),
    mdu: templates.filter((t) => t.kind === "mdu"),
  }), [templates]);

  async function generate() {
    if (!template || !selected.size) return;
    setBusy(true);
    setGenError(null);
    setResult(null);
    try {
      const res = await fetch("/api/vod/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ template, title_ids: [...selected.keys()] }),
      });
      const body = await res.json();
      if (!res.ok) {
        const details = body.details && typeof body.details === "object" ? ` ${Object.values(body.details).join(" ")}` : "";
        throw new Error(`${body.error ?? `HTTP ${res.status}`}${details}`);
      }
      const d = body.data as { file_name: string; content_type: string; file_base64: string; titles: number; problems: Problem[] };
      const bytes = Uint8Array.from(atob(d.file_base64), (c) => c.charCodeAt(0));
      download(d.file_name, new Blob([bytes], { type: d.content_type }));
      setResult({ file: d.file_name, titles: d.titles, problems: d.problems });
    } catch (e) {
      setGenError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const set = (k: keyof Filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setFilters((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="space-y-5">
      {/* Filters */}
      <form
        className="grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6"
        onSubmit={(e) => { e.preventDefault(); search(filters); }}
      >
        <label className="text-xs text-muted lg:col-span-1">Licensor<input className={`${inputCls} mt-1`} value={filters.licensor} onChange={set("licensor")} placeholder="e.g. Prof G" /></label>
        <label className="text-xs text-muted lg:col-span-1">Series<input className={`${inputCls} mt-1`} value={filters.series} onChange={set("series")} placeholder="Series name" /></label>
        <label className="text-xs text-muted lg:col-span-1">Title<input className={`${inputCls} mt-1`} value={filters.title} onChange={set("title")} /></label>
        <label className="text-xs text-muted lg:col-span-1">Type
          <select className={`${inputCls} mt-1`} value={filters.type} onChange={set("type")}>
            <option value="">Any</option>
            {types.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label className="text-xs text-muted sm:col-span-2 lg:col-span-2">Title GUIDs<textarea rows={1} className={`${inputCls} mt-1 resize-y`} value={filters.ids} onChange={set("ids")} placeholder="Paste GUIDs, separated by spaces or new lines" /></label>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-6">
          <button type="submit" className="rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-white hover:opacity-90">Search</button>
          <button type="button" className={btn} onClick={() => { setFilters(EMPTY); search(EMPTY); }}>Clear filters</button>
        </div>
      </form>

      {/* Generate */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface p-4">
        <span className="text-sm"><strong className="tabular-nums">{selected.size}</strong> selected</span>
        <button type="button" className={btn} disabled={!selected.size} onClick={() => setOnlySelected((v) => !v)}>
          {onlySelected ? "Show search results" : "Show selected"}
        </button>
        <button type="button" className={btn} disabled={!selected.size} onClick={() => { setSelected(new Map()); setOnlySelected(false); }}>Clear selection</button>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <select aria-label="Template" className={`${inputCls} w-64`} value={template} onChange={(e) => setTemplate(e.target.value)}>
            <option value="">Choose a template…</option>
            <optgroup label="Avails">{groups.avails.map((t) => <option key={t.id} value={t.id}>{t.label} (.{t.format})</option>)}</optgroup>
            <optgroup label="MDUs">{groups.mdu.map((t) => <option key={t.id} value={t.id}>{t.label} (.{t.format})</option>)}</optgroup>
          </select>
          <button
            type="button"
            disabled={!template || !selected.size || busy}
            onClick={generate}
            className="flex items-center gap-2 rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {busy && <span className="size-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden />}
            {busy ? "Generating…" : "Generate file"}
          </button>
        </div>
      </div>

      {genError && <p role="alert" className="rounded-md bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-400">{genError}</p>}
      {result && (
        <div className={`rounded-md px-3 py-2 text-sm ${result.problems.length ? "bg-amber-400/15" : "bg-emerald-500/10"}`}>
          <p>
            Downloaded <strong>{result.file}</strong> ({result.titles} title{result.titles === 1 ? "" : "s"}).{" "}
            {result.problems.length ? `${result.problems.length} problem${result.problems.length === 1 ? "" : "s"} to check before sending it:` : "No problems found."}
            {result.problems.length > 0 && (
              <button type="button" className="ml-2 underline hover:text-accent" onClick={() => download(`problems-${today()}.csv`, new Blob([csv([["title", "field", "problem"], ...result.problems.map((p) => [p.title, p.field, p.message])])], { type: "text/csv" }))}>
                Download as CSV
              </button>
            )}
          </p>
          {result.problems.length > 0 && (
            <ul className="mt-2 max-h-56 space-y-0.5 overflow-y-auto text-xs">
              {result.problems.map((p, i) => <li key={i}><span className="font-medium">{p.title}</span> · {p.field}: {p.message}</li>)}
            </ul>
          )}
        </div>
      )}

      {/* Titles */}
      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="border-b border-line text-left text-xs text-muted">
            <tr>
              <th className="w-10 px-3 py-2"><input type="checkbox" aria-label="Select all shown" checked={allShownSelected} onChange={toggleAll} disabled={!shown.length} className="size-4 accent-accent" /></th>
              <th className="px-2 py-2 font-medium">Licensor</th>
              <th className="px-2 py-2 font-medium">Type</th>
              <th className="px-2 py-2 font-medium">Title</th>
              <th className="px-2 py-2 font-medium">Series</th>
              <th className="px-2 py-2 font-medium">S/E</th>
              <th className="px-2 py-2 font-medium">Released</th>
              <th className="px-2 py-2 font-medium">Rights</th>
              <th className="px-2 py-2 font-medium">Territories</th>
            </tr>
          </thead>
          <tbody>
            {loading && !onlySelected ? (
              <tr><td colSpan={9} className="px-3 py-8 text-center text-muted">Loading titles…</td></tr>
            ) : loadError && !onlySelected ? (
              <tr><td colSpan={9} className="px-3 py-8 text-center text-red-600">{loadError}</td></tr>
            ) : shown.length === 0 ? (
              <tr><td colSpan={9} className="px-3 py-8 text-center text-muted">No titles match.</td></tr>
            ) : (
              shown.map((r) => {
                const on = selected.has(r.id);
                const expired = r.rights_end && r.rights_end < today();
                return (
                  <tr key={r.id} className={`border-b border-line/60 last:border-0 ${on ? "bg-accent/5" : "hover:bg-subtle/50"}`} onClick={() => toggle(r)}>
                    <td className="px-3 py-1.5"><input type="checkbox" aria-label={`Select ${r.title}`} checked={on} onChange={() => toggle(r)} onClick={(e) => e.stopPropagation()} className="size-4 accent-accent" /></td>
                    <td className="px-2 py-1.5 whitespace-nowrap">{r.licensor ?? "—"}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-muted">{r.type ?? "—"}</td>
                    <td className="max-w-80 truncate px-2 py-1.5">
                      <Link href={`/titles-tracker/titles/${r.id}`} onClick={(e) => e.stopPropagation()} className="hover:text-accent" title={r.title}>{r.title}</Link>
                    </td>
                    <td className="max-w-52 truncate px-2 py-1.5 text-muted" title={r.series ?? ""}>{r.series ?? "—"}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap tabular-nums text-muted">{r.season != null && r.episode != null ? `S${r.season} E${r.episode}` : "—"}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap tabular-nums text-muted">{r.release_date ?? "—"}</td>
                    <td className={`px-2 py-1.5 whitespace-nowrap tabular-nums ${expired ? "text-red-600" : "text-muted"}`} title={expired ? "Rights have ended" : undefined}>
                      {r.rights_start || r.rights_end ? `${r.rights_start ?? "?"} → ${r.rights_end ?? "?"}` : "No deal"}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-muted">{r.territories.join(", ") || "—"}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {!onlySelected && truncated && <p className="text-xs text-muted">Showing the first 500 matches; narrow the search to see the rest.</p>}
    </div>
  );
}
