"use client";

import { Fragment, useMemo, useState } from "react";
import { deleteBlockAction, saveBlockAction } from "@/app/actions/protocols";
import {
  BLOCK_TYPE_HELP, BLOCK_TYPE_NAMES, BLOCK_TYPES, DAY_NAMES, blockLength, clock, dayText, duration, findOverlap, hhmm,
  programLength, programProblem, weekSummary, type BlockProgram, type BlockType, type FixedBlock, type Protocol, type ProtocolSeries,
} from "@/lib/protocol-shared";
import { FLEX_STYLE, Label, Result, SectionHead, TYPE_COLORS, btnCls, ghostCls, inputCls, linkCls, moveItem, tdCls, thCls, useDragReorder, useSave } from "./common";

const SHORT: Record<BlockType, string> = { live: "live", placeholder: "premiere placeholder", episode: "newest episode" };

export function FixedBlocks({ slug, protocol, canEdit, today }: { slug: string; protocol: Protocol; canEdit: boolean; today: string }) {
  const [edit, setEdit] = useState<string | null>(null); // block id, or "new"
  const byId = useMemo(() => new Map(protocol.series.map((s) => [s.id, s])), [protocol.series]);
  const sum = weekSummary(protocol, today);
  const blocks = [...protocol.blocks].sort((a, b) => a.start_min - b.start_min || a.days[0] - b.days[0] || a.name.localeCompare(b.name));
  const h = (m: number) => `${(m / 60).toFixed(1)} h`;
  const pc = (m: number) => `${Math.round(m / 100.8)}%`;
  const est = sum.estimated ? "~" : "";

  return (
    <section aria-labelledby="h-blocks" className="space-y-3">
      <SectionHead
        id="h-blocks" title="Fixed blocks"
        hint="Recurring blocks that must air at a set time. Three types: Live Event (the live program), Premiere Placeholder (the show's placeholder, any number of airings) and Regular Episode (the newest episode's own program). Everything else is Flexible and plays the newest available episodes."
      />
      <div className="space-y-2 rounded-lg border border-line bg-surface p-3 text-sm">
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-muted">
          <span>Fixed <b className="text-foreground tabular-nums">{est}{h(sum.fixedMin)}</b> ({pc(sum.fixedMin)})</span>
          <span>Flexible <b className="text-foreground tabular-nums">{est}{h(sum.flexibleMin)}</b> ({pc(sum.flexibleMin)})</span>
          <span>of 168 h a week (Mon–Sun)</span>
        </div>
        <DayStrips blocks={blocks} byId={byId} editing={edit} onPick={(id) => setEdit(edit === id ? null : id)} />
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
          {BLOCK_TYPES.map((t) => (
            <span key={t} className="flex items-center gap-1.5 whitespace-nowrap">
              <i className={`inline-block size-2.5 rounded-sm ${TYPE_COLORS[t]}`} />{BLOCK_TYPE_NAMES[t]} <b className="tabular-nums">{sum.byType[t].airings}</b> airings · {sum.byType[t].exact ? "" : "~"}{h(sum.byType[t].min)}
            </span>
          ))}
          <span className="flex items-center gap-1.5 whitespace-nowrap"><i className="inline-block size-2.5 rounded-sm border border-muted" style={FLEX_STYLE} />Flexible <b className="tabular-nums">{est}{h(sum.flexibleMin)}</b></span>
        </div>
        <p className="text-xs text-muted">Hover a block to see it across the week; click it to edit. Fixed counts each program airing. ~ = includes Regular Episodes or programs with no length on file, so it&apos;s estimated.</p>
      </div>

      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-line">
            <tr><th className={thCls}>Block</th><th className={thCls}>Days</th><th className={thCls}>Starts (ET)</th><th className={`${thCls} text-right`}>Length</th><th className={thCls} /></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {!blocks.length && <tr><td colSpan={5} className={`${tdCls} text-muted`}>No fixed blocks yet. Everything is flexible.</td></tr>}
            {blocks.map((b) => (
              <Fragment key={b.id}>
                <BlockRow slug={slug} block={b} byId={byId} canEdit={canEdit} editing={edit === b.id} onEdit={() => setEdit(edit === b.id ? null : b.id)} />
                {edit === b.id && <tr className="bg-background"><td colSpan={5} className="p-3"><BlockForm slug={slug} protocol={protocol} block={b} byId={byId} onDone={() => setEdit(null)} /></td></tr>}
              </Fragment>
            ))}
            {edit === "new" && <tr className="bg-background"><td colSpan={5} className="p-3"><BlockForm slug={slug} protocol={protocol} block={null} byId={byId} onDone={() => setEdit(null)} /></td></tr>}
          </tbody>
        </table>
      </div>
      {canEdit && edit !== "new" && (
        protocol.series.length
          ? <button type="button" className={ghostCls} onClick={() => setEdit("new")}>Add fixed block</button>
          : <p className="text-sm text-muted">Add a series below before adding fixed blocks.</p>
      )}
    </section>
  );
}

function BlockRow({ slug, block: b, byId, canEdit, editing, onEdit }: {
  slug: string; block: FixedBlock; byId: Map<string, ProtocolSeries>; canEdit: boolean; editing: boolean; onEdit: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const { pending, state, save } = useSave();
  const len = blockLength(b.programs, byId);
  const problems = b.programs.map((p) => programProblem(p.type, byId.get(p.series_id))).filter(Boolean);
  return (
    <tr>
      <td className={`${tdCls} min-w-60`}>
        <div className="font-medium">{b.name}</div>
        {b.programs.length > 1 && <div className="text-xs text-muted">{b.programs.length} programs back to back</div>}
        {b.programs.map((p, i) => {
          const s = byId.get(p.series_id);
          const pid = p.type === "live" ? s?.live_program_id : p.type === "placeholder" ? s?.placeholder_program_id : null;
          return (
            <div key={i} className="text-xs text-muted">
              {b.programs.length > 1 ? `${i + 1}. ` : ""}{s?.name ?? "?"} · {SHORT[p.type]}{pid ? ` · program ${pid}` : ""}
            </div>
          );
        })}
        {problems.map((m) => <div key={m} className="text-xs text-amber-700 dark:text-amber-400">{m} The schedule task will flag it instead of guessing.</div>)}
        <Result state={state} />
      </td>
      <td className={`${tdCls} whitespace-nowrap`}>{dayText(b.days)}</td>
      <td className={`${tdCls} whitespace-nowrap font-mono text-xs`}>
        {clock(b.start_min)}
        <div className="text-[11px] text-muted">{b.start_tolerance_min === 0 ? "exact" : `±${b.start_tolerance_min} min`}</div>
      </td>
      <td className={`${tdCls} text-right whitespace-nowrap tabular-nums`}>{len.exact ? "" : "~"}{duration(len.min)}</td>
      <td className={`${tdCls} text-right whitespace-nowrap`}>
        {canEdit && (
          <>
            <button type="button" className={linkCls} onClick={onEdit}>{editing ? "Close" : "Edit"}</button>
            <span className="text-muted"> · </span>
            <button type="button" disabled={pending} className={`${linkCls} ${confirm ? "text-red-600" : ""}`}
              onClick={() => { if (!confirm) { setConfirm(true); return; } setConfirm(false); save(() => deleteBlockAction(slug, b.id)); }}>
              {pending ? "Removing…" : confirm ? "Confirm remove" : "Remove"}
            </button>
          </>
        )}
      </td>
    </tr>
  );
}

function BlockForm({ slug, protocol, block, byId, onDone }: {
  slug: string; protocol: Protocol; block: FixedBlock | null; byId: Map<string, ProtocolSeries>; onDone: () => void;
}) {
  const series = [...protocol.series].sort((a, b) => a.position - b.position);
  const [name, setName] = useState(block?.name ?? "");
  const [start, setStart] = useState(hhmm(block?.start_min ?? 1260));
  const [tol, setTol] = useState(String(block?.start_tolerance_min ?? protocol.default_tolerance_min));
  const [days, setDays] = useState<number[]>(block?.days ?? [1, 2, 3, 4, 5]);
  const [programs, setPrograms] = useState<(BlockProgram | { type: BlockType; series_id: "" })[]>(block?.programs ?? [{ type: "placeholder", series_id: "" }]);
  const [localError, setLocalError] = useState("");
  const { pending, state, save } = useSave();

  const startMin = (() => { const [hh, mm] = start.split(":").map(Number); return hh * 60 + mm; })();
  const complete = programs.every((p) => p.series_id) ? (programs as BlockProgram[]) : null;
  const len = complete ? blockLength(complete, byId) : null;
  const planned = programs.map((_, i) => clock(startMin + programs.slice(0, i).reduce((m, p) => m + programLength(p.type, byId.get(p.series_id)).min, 0)));

  const setProg = (i: number, patch: Partial<BlockProgram>) => setPrograms(programs.map((p, j) => (j === i ? { ...p, ...patch } as BlockProgram : p)));
  const dnd = useDragReorder((from, to) => setPrograms(moveItem(programs, from, to)));

  function submit() {
    setLocalError("");
    if (!days.length) return setLocalError("Pick at least one day.");
    if (!complete) return setLocalError("Pick the series for every program.");
    const overlap = findOverlap({ id: block?.id ?? null, name, start_min: startMin, days, programs: complete }, protocol.blocks, byId);
    if (overlap) return setLocalError(overlap);
    save(() => saveBlockAction(slug, block?.id ?? null, {
      name, start, start_tolerance_min: tol === "" ? 0 : Number(tol), days, programs: complete.map((p) => ({ type: p.type, series: p.series_id })),
    }), onDone);
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <Label label="Name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Don Lemon - Prime Time Block (blank: from the programs)" className={`${inputCls} w-80`} /></Label>
        <Label label="Starts (ET)"><input type="time" value={start} onChange={(e) => setStart(e.target.value || "00:00")} className={`${inputCls} w-32`} /></Label>
        <Label label="Start can move ± min">
          <input type="number" min={0} max={60} value={tol} onChange={(e) => setTol(e.target.value)} className={`${inputCls} w-20`}
            title="How many minutes earlier or later the block may start so the schedule fits exactly. 0 = exactly on time." />
        </Label>
        <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line px-2 py-1 text-xs text-muted">
          <legend className="px-1">Days</legend>
          {DAY_NAMES.map((d, i) => (
            <label key={d} className="flex items-center gap-1 text-sm text-foreground">
              <input type="checkbox" checked={days.includes(i + 1)} onChange={(e) => setDays(e.target.checked ? [...days, i + 1].sort() : days.filter((x) => x !== i + 1))} />{d}
            </label>
          ))}
        </fieldset>
      </div>

      <div className="grid gap-2 rounded-md border border-line p-2">
        <p className="text-xs text-muted">Programs, in play order. Each one starts the moment the one before it ends.</p>
        {programs.map((p, i) => {
          const s = byId.get(p.series_id);
          const l = programLength(p.type, s);
          const problem = p.series_id ? programProblem(p.type, s) : null;
          return (
            <div key={i} {...dnd.row(i)} className={`flex flex-wrap items-center gap-2 rounded-md bg-subtle/60 px-2 py-1.5 ${dnd.row(i).className}`}>
              {programs.length > 1 && <span {...dnd.grip(i, programs.length, `Move program ${i + 1}`)}>⋮⋮</span>}
              <span className="w-5 font-mono text-xs text-muted">{i + 1}.</span>
              <select aria-label={`Type of program ${i + 1}`} value={p.type} onChange={(e) => setProg(i, { type: e.target.value as BlockType })} className={inputCls} title={BLOCK_TYPE_HELP[p.type]}>
                {BLOCK_TYPES.map((t) => <option key={t} value={t}>{BLOCK_TYPE_NAMES[t]}</option>)}
              </select>
              <select aria-label={`Series of program ${i + 1}`} value={p.series_id} onChange={(e) => setProg(i, { series_id: e.target.value })} className={inputCls}>
                <option value="" disabled>Choose a series</option>
                {series.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
              <span className="text-xs text-muted">{p.series_id ? `${l.exact ? "" : "~"}${duration(l.min)} · starts ${planned[i]}` : ""}</span>
              {problem && <span className="text-xs text-amber-700 dark:text-amber-400">{problem}</span>}
              <span className="ml-auto flex gap-2">
                {programs.length > 1 && <button type="button" className={linkCls} onClick={() => setPrograms(programs.filter((_, j) => j !== i))}>Remove</button>}
              </span>
            </div>
          );
        })}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={ghostCls} onClick={() => setPrograms([...programs, { type: programs[programs.length - 1]?.type ?? "placeholder", series_id: "" }])}>Add program after</button>
          {len && (
            <span className="text-xs text-muted">
              Total {len.exact ? "" : "about "}{duration(len.min)}, ends {len.exact ? "" : "around "}{clock(startMin + len.min)}.
              {!len.exact && " When an episode runs shorter or longer, everything after it in this block moves with it, and the flexible time after the block absorbs the difference."}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btnCls} disabled={pending} onClick={submit}>{pending ? "Saving…" : block ? "Save" : "Add block"}</button>
        <button type="button" className={ghostCls} onClick={onDone}>Cancel</button>
        {localError && <span role="alert" className="text-xs text-red-600 dark:text-red-400">{localError}</span>}
        <Result state={state} />
      </div>
      <p className="text-xs text-muted">
        Types: Live Event = the series&apos; live program. Premiere Placeholder = its placeholder program (can air any number of times).
        Regular Episode = the newest episode&apos;s own program; its length varies. Program ids and lengths are set in each series&apos; Rules.
      </p>
    </div>
  );
}

// The fixed blocks laid out on the week: each program in its slot (Regular Episodes at the series' average length).
// A block running past midnight continues at the start of the next day (Sunday into Monday).
const HOUR_TICKS = [0, 3, 6, 9, 12, 15, 18, 21];
const hourText = (h: number) => (h === 0 ? "12 AM" : h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`);

type Seg = { blockId: string; block: string; type: BlockType; series: string; day: number; start: number; end: number; startClock: string };

function blockSegs(blocks: FixedBlock[], byId: Map<string, ProtocolSeries>): Seg[] {
  const out: Seg[] = [];
  for (const b of blocks) for (const d of b.days) {
    let start = b.start_min;
    for (const p of b.programs) {
      const s = byId.get(p.series_id);
      const len = programLength(p.type, s).min;
      const base = { blockId: b.id, block: b.name, type: p.type, series: s?.name ?? "Unknown series", startClock: clock(start) };
      if (start + len <= 1440) out.push({ ...base, day: d, start, end: start + len });
      else {
        if (start < 1440) out.push({ ...base, day: d, start, end: 1440 });
        out.push({ ...base, day: (d % 7) + 1, start: Math.max(0, start - 1440), end: start + len - 1440 });
      }
      start += len;
    }
  }
  return out;
}


// One 24 h bar per day, midnight to midnight, with the day's fixed hours on the right. Hatched = flexible time.
// Hovering a block highlights it on every day; clicking it opens its editor.
function DayStrips({ blocks, byId, editing, onPick }: {
  blocks: FixedBlock[]; byId: Map<string, ProtocolSeries>; editing: string | null; onPick: (id: string) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const segs = useMemo(() => blockSegs(blocks, byId), [blocks, byId]);
  const active = hover ?? editing;
  const pct = (m: number) => `${(m / 1440) * 100}%`;
  const row = "grid min-w-[640px] grid-cols-[2.5rem_minmax(0,1fr)_3rem] items-center gap-2";

  return (
    <div className="overflow-x-auto" onMouseLeave={() => setHover(null)}>
      <div className="space-y-1">
        {DAY_NAMES.map((d, i) => {
          const day = segs.filter((x) => x.day === i + 1);
          const fixed = day.reduce((a, x) => a + x.end - x.start, 0);
          return (
            <div key={d} className={row}>
              <span className="text-xs font-medium">{d}</span>
              <div className="relative h-6 overflow-hidden rounded border border-line" style={FLEX_STYLE}>
                {HOUR_TICKS.slice(1).map((h) => <i key={h} className="absolute inset-y-0 border-l border-line/70" style={{ left: pct(h * 60) }} />)}
                {day.map((x, k) => {
                  const dim = active && active !== x.blockId;
                  return (
                    <button
                      key={k} type="button"
                      onMouseEnter={() => setHover(x.blockId)} onFocus={() => setHover(x.blockId)} onClick={() => onPick(x.blockId)}
                      title={`${x.block}\n${x.series} · ${BLOCK_TYPE_NAMES[x.type]}\n${x.startClock}, ${duration(x.end - x.start)}`}
                      className={`absolute inset-y-0 transition-opacity ${TYPE_COLORS[x.type]} ${dim ? "opacity-25" : ""} ${active === x.blockId ? "ring-2 ring-inset ring-foreground/70" : ""}`}
                      style={{ left: pct(x.start), width: `calc(${pct(x.end - x.start)} - 1px)` }}
                    />
                  );
                })}
              </div>
              <span className="text-right text-xs tabular-nums text-muted" title="Fixed time this day">{(fixed / 60).toFixed(1)} h</span>
            </div>
          );
        })}
        <div className={row}>
          <span />
          <div className="relative h-4">
            {HOUR_TICKS.map((h) => (
              <span key={h} className={`absolute text-[10px] tabular-nums text-muted ${h === 0 ? "" : "-translate-x-1/2"}`} style={{ left: pct(h * 60) }}>{hourText(h)}</span>
            ))}
          </div>
          <span />
        </div>
      </div>
    </div>
  );
}
