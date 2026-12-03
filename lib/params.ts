// Helpers for reading URL search params (always strings or string arrays).
export type SearchParams = Record<string, string | string[] | undefined>;

export function str(sp: SearchParams, key: string): string | undefined {
  const v = sp[key];
  const s = (Array.isArray(v) ? v[0] : v)?.trim();
  return s ? s : undefined;
}

export function int(sp: SearchParams, key: string): number | undefined {
  const n = Number(str(sp, key));
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string | undefined): v is string => !!v && UUID.test(v);

// Build "?a=1&b=2" from the current params, overriding some keys (undefined removes a key).
export function withParams(sp: SearchParams, changes: Record<string, string | number | undefined>): string {
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    const s = Array.isArray(v) ? v[0] : v;
    if (s && !(k in changes)) out.set(k, s);
  }
  for (const [k, v] of Object.entries(changes)) {
    if (v !== undefined && v !== "") out.set(k, String(v));
  }
  const q = out.toString();
  return q ? `?${q}` : "";
}
