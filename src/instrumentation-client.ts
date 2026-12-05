import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/observability/sentry-options";

// Error tracking in the browser (#250). NEXT_PUBLIC_SENTRY_DSN is read when the app is built;
// when it is empty nothing starts and the browser never contacts the tracker.
if (process.env.NEXT_PUBLIC_SENTRY_DSN) Sentry.init(sentryOptions(process.env.NEXT_PUBLIC_SENTRY_DSN));

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
