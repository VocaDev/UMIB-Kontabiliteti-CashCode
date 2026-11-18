// Wakes the AI worker (services/ai) after a job is added: POST {AI_SERVICE_URL}/wake with the
// shared token. It never throws and never blocks the user: failures only go to the server log.
//
// The worker's free Render plan sleeps. A wake sent while it sleeps can time out here, but it
// still starts the service, and the service looks for waiting jobs when it starts. So a lost
// wake costs time, not the job.
//
// Call it after the job row is saved, without awaiting it, for example `after(wakeWorker)`
// from "next/server" in the server action.

const DEFAULT_TIMEOUT_MS = 5000;

export async function wakeWorker(timeoutMs: number = DEFAULT_TIMEOUT_MS): Promise<void> {
  const url = process.env.AI_SERVICE_URL?.trim();
  const token = process.env.AI_SERVICE_TOKEN?.trim();
  if (!url || !token) {
    console.error("wakeWorker: AI_SERVICE_URL or AI_SERVICE_TOKEN is not set");
    return;
  }
  try {
    const response = await fetch(`${url.replace(/\/+$/, "")}/wake`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) console.error(`wakeWorker: the worker answered ${response.status}`);
  } catch (error) {
    // The error's name only (TimeoutError, TypeError...): never the URL or the token.
    console.error("wakeWorker failed:", error instanceof Error ? error.name : "unknown");
  }
}
