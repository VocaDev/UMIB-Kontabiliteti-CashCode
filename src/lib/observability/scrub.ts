import type { ErrorEvent, EventHint } from "@sentry/nextjs";

// What may leave the app in an error report (#250). Kontix handles people's books, so a report
// carries the kind of error and where it happened, and nothing else: no request bodies, no
// cookies, no headers, no query strings, no user, no breadcrumbs, no document contents, no
// amounts or emails that slipped into an error message. Sentry's own switches are set off in
// sentry-options.ts; this is the second lock, run on every event right before it is sent.

const EMAIL = /[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+/g;
// Any number of three or more digits, with the separators money is written with: 1200.50, 1.200,50.
const NUMBER = /\d[\d.,']{2,}/g;
// Long opaque ids, tokens and keys.
const LONG_TOKEN = /\b[A-Za-z0-9_-]{32,}\b/g;
const MAX_MESSAGE = 200;

export function scrubText(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  return text.replace(EMAIL, "[email]").replace(LONG_TOKEN, "[id]").replace(NUMBER, "[n]").slice(0, MAX_MESSAGE);
}

// Only the address of the page without the query string or fragment: both can hold ids and names.
function bareUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  return url.split(/[?#]/)[0];
}

export function scrubEvent<T extends ErrorEvent>(event: T, _hint?: EventHint): T | null {
  void _hint;
  const request = event.request;
  event.request = request ? { method: request.method, url: bareUrl(request.url) } : undefined;
  delete event.user;
  delete event.extra;
  delete event.breadcrumbs;
  delete event.server_name;
  // Keep the technical contexts (runtime, browser, os), drop everything an app could have set itself.
  const { runtime, browser, os } = event.contexts ?? {};
  event.contexts = { ...(runtime && { runtime }), ...(browser && { browser }), ...(os && { os }) };
  event.tags = Object.fromEntries(Object.entries(event.tags ?? {}).filter(([name]) => ["runtime", "transaction"].includes(name)));
  event.message = scrubText(event.message);
  for (const exception of event.exception?.values ?? []) {
    exception.value = scrubText(exception.value);
    // No local variables in stack frames.
    for (const frame of exception.stacktrace?.frames ?? []) delete frame.vars;
  }
  return event;
}
