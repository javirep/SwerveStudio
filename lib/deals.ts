// Readable label for a deal: the counterparty, then the dates,
// e.g. "Michael Fanone (Lower West Terrace) · 2026-08-12 → open". Safe to use on the client.
export type DealSummary = { id: string; counterparty: string | null; start_date: string | null; end_date: string | null };

export function dealLabel(d: Omit<DealSummary, "id">): string {
  const dates = d.start_date || d.end_date ? `${d.start_date ?? "?"} → ${d.end_date ?? "open"}` : "no dates";
  return `${d.counterparty ?? "Deal"} · ${dates}`;
}
