import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/observability/sentry-options";

// Runs once when the server starts. Error tracking starts only when SENTRY_DSN is set (#250).
export function register() {
  if (process.env.SENTRY_DSN) Sentry.init(sentryOptions(process.env.SENTRY_DSN));
}

// Errors from server components, route handlers and server actions. With no DSN the SDK is not
// started and this does nothing. The report is cleaned in lib/observability/scrub.ts.
export const onRequestError = Sentry.captureRequestError;
