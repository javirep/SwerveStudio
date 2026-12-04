// Readable label for a deal, e.g. "Rev Share · 2026-07-15 → 2029-07-15". Safe to use on the client.
export type DealSummary = { id: string; deal_type: string | null; start_date: string | null; end_date: string | null };

export function dealLabel(d: Omit<DealSummary, "id">): string {
  const dates = d.start_date || d.end_date ? `${d.start_date ?? "?"} → ${d.end_date ?? "open"}` : "no dates";
  return `${d.deal_type ?? "Deal"} · ${dates}`;
}
