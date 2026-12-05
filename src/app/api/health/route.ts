// Health check for the uptime monitor (#250): 200 only when the database answers.
// Public on purpose and it says nothing but "ok" or "down": no versions, no errors, no config.
// The probe calls public.health_ping() (migration 20261205120000), which anon may run and which
// reads no data; it proves PostgREST and Postgres are alive. The tables themselves are closed to anon.
export const dynamic = "force-dynamic";

const TIMEOUT_MS = 3000;
const NO_STORE = { "Cache-Control": "no-store" };

async function databaseAnswers(): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return false;
  try {
    const response = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/health_ping`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: "{}",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function answer() {
  const up = await databaseAnswers();
  return Response.json({ status: up ? "ok" : "down" }, { status: up ? 200 : 503, headers: NO_STORE });
}

export const GET = answer;
export const HEAD = answer;
