import "server-only";

// Frequency Studio's API (the logged-in one Studio itself uses), for data the public EPG file doesn't have,
// such as past schedules. Signs in with FREQUENCY_ACCOUNT_NAME / FREQUENCY_EMAIL / FREQUENCY_PASSWORD
// (.env locally, Vercel env vars live). Tokens stay in this server's memory; never log or return them.

const API = "https://prd-freq.frequency.com/api";
const ACCOUNT_ID = "6835718968521935611"; // Swerve's Frequency account (not a secret)

type Session = { access: string; deviceId: string };
let session: Promise<Session> | null = null;

export const frequencyConfigured = () =>
  !!(process.env.FREQUENCY_ACCOUNT_NAME && process.env.FREQUENCY_EMAIL && process.env.FREQUENCY_PASSWORD);

async function login(): Promise<Session> {
  const res = await fetch(`${API}/2.1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      account_name: process.env.FREQUENCY_ACCOUNT_NAME?.trim(),
      email: process.env.FREQUENCY_EMAIL?.trim(),
      password: process.env.FREQUENCY_PASSWORD,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as { device_id?: string; token?: { token_access?: string }; message?: string };
  if (!res.ok || !body.token?.token_access || !body.device_id)
    throw new Error(`Couldn't sign in to Frequency (HTTP ${res.status}${body.message ? `: ${body.message}` : ""}). Check the FREQUENCY_* variables.`);
  return { access: body.token.token_access, deviceId: body.device_id };
}

// One sign-in shared by concurrent requests; a failed sign-in isn't kept, so the next request retries.
function getSession(fresh = false): Promise<Session> {
  if (fresh || !session) {
    session = login();
    session.catch(() => (session = null));
  }
  return session;
}

// GET a Studio API path, e.g. "/2.1/cms/linear_channels/1741/schedule?from=...". Signs in again once if the token expired.
export async function frequencyGet<T>(path: string): Promise<T> {
  return frequencyRequest<T>("GET", path);
}

// POST a JSON body, e.g. the CMS video search the Ingest Tracker uses ("/2.1/cms/videos/search?...").
export async function frequencyPost<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  return frequencyRequest<T>("POST", path, body, headers);
}

async function frequencyRequest<T>(method: "GET" | "POST", path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  if (!frequencyConfigured()) throw new Error("Frequency credentials aren't set (FREQUENCY_ACCOUNT_NAME, FREQUENCY_EMAIL, FREQUENCY_PASSWORD).");
  for (let attempt = 0; attempt < 2; attempt++) {
    const s = await getSession(attempt > 0);
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { "Content-Type": "application/json", "X-Frequency-Auth": s.access, "X-Frequency-DeviceId": s.deviceId, "X-Frequency-Account": ACCOUNT_ID, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 401 && attempt === 0) continue; // expired or revoked token: sign in again
    if (!res.ok) throw new Error(`Frequency API error (HTTP ${res.status}) for ${path.split("?")[0]}.`);
    return (await res.json()) as T;
  }
  throw new Error("Frequency rejected the API request after signing in again.");
}
