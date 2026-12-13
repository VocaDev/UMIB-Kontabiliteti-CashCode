import type { NodeOptions } from "@sentry/nextjs";
import { scrubEvent } from "./scrub";

// The options for the server and the browser (#250). Error tracking is off unless a DSN is set:
// with the variable empty there is no client, nothing is sent and nothing is loaded.
// The DSN is public by design (it can only send events); it is an env var so each environment
// has its own project and so that nothing about the tracker is hard-coded.
export function sentryOptions(dsn: string | undefined) {
  const clean = dsn?.trim();
  return {
    dsn: clean || undefined,
    enabled: Boolean(clean),
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV,
    release: process.env.RENDER_GIT_COMMIT || undefined,
    // Errors only: no performance traces, no replays, no breadcrumbs of what the user did.
    tracesSampleRate: 0,
    maxBreadcrumbs: 0,
    // Sentry v11 collects everything unless told otherwise, so every category is switched off.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
      stackFrameVariables: false,
      graphQL: { document: false, variables: false },
    },
    beforeSend: scrubEvent,
  } satisfies NodeOptions;
}
