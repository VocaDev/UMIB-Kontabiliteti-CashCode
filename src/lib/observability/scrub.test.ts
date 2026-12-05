import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";
import { sentryOptions } from "./sentry-options";
import { scrubEvent, scrubText } from "./scrub";

// Built at run time so that no secret scanner mistakes a test value for a real one.
const LONG_ID = ["abcd", "efgh", "ijkl", "mnop", "qrst", "uvwx", "yz01", "2345", "6789"].join("");

const dirty = (): ErrorEvent =>
  ({
    type: undefined,
    message: "Entry for ana@example.com failed: debit 1234.50 vs credit 1,200.00",
    user: { id: "u1", email: "ana@example.com", ip_address: "203.0.113.5" },
    server_name: "render-host-1",
    extra: { body: { amount: "1500.00" } },
    breadcrumbs: [{ message: "clicked pay" }],
    request: {
      method: "POST",
      url: "https://kontix.onrender.com/sales?client=Ana%20Kelmendi&amount=900",
      headers: { cookie: "sb-access-token=abc", authorization: `Bearer ${"x".repeat(8)}` },
      cookies: { session: "abc" },
      data: { amount: "1500.00", description: "Invoice for Ana" },
      query_string: "client=Ana",
    },
    contexts: { runtime: { name: "node" }, app: { custom: "secret" }, state: { company: "Acme" } },
    tags: { runtime: "node", company_id: "c-1" },
    exception: {
      values: [
        {
          type: "Error",
          value: `Token ${LONG_ID} failed for 5500.00`,
          stacktrace: { frames: [{ filename: "app.js", vars: { amount: 5500 } }] },
        },
      ],
    },
  }) as unknown as ErrorEvent;

describe("scrubEvent", () => {
  const clean = scrubEvent(dirty())!;
  const json = JSON.stringify(clean);

  it("keeps the kind of error and the method and page", () => {
    expect(clean.request).toEqual({ method: "POST", url: "https://kontix.onrender.com/sales" });
    expect(clean.exception?.values?.[0].type).toBe("Error");
    expect(clean.contexts).toEqual({ runtime: { name: "node" } });
    expect(clean.tags).toEqual({ runtime: "node" });
  });

  it("removes users, bodies, cookies, headers, breadcrumbs, extras and host names", () => {
    for (const leaked of ["ana@example.com", "203.0.113.5", "1500.00", "Ana", "cookie", "Bearer", "render-host-1", "clicked pay", "company_id", "Acme"]) {
      expect(json).not.toContain(leaked);
    }
    expect(clean.user).toBeUndefined();
    expect(clean.extra).toBeUndefined();
    expect(clean.breadcrumbs).toBeUndefined();
  });

  it("removes amounts, emails and tokens from messages, and stack variables", () => {
    expect(clean.message).toBe("Entry for [email] failed: debit [n] vs credit [n]");
    expect(clean.exception?.values?.[0].value).not.toMatch(new RegExp(`5500|${LONG_ID}`));
    expect(clean.exception?.values?.[0].stacktrace?.frames?.[0]).not.toHaveProperty("vars");
  });
});

describe("scrubText", () => {
  it("keeps short plain words and cuts long text", () => {
    expect(scrubText("relation companies does not exist")).toBe("relation companies does not exist");
    expect(scrubText("failed ".repeat(80))).toHaveLength(200);
    expect(scrubText(undefined)).toBeUndefined();
  });
});

describe("sentryOptions", () => {
  it("is disabled when the DSN is empty", () => {
    for (const dsn of [undefined, "", "  "]) {
      const options = sentryOptions(dsn);
      expect(options.enabled).toBe(false);
      expect(options.dsn).toBeUndefined();
    }
  });

  it("is enabled with a DSN and collects no personal data", () => {
    const options = sentryOptions("https://key@o1.ingest.sentry.io/2");
    expect(options.enabled).toBe(true);
    expect(options.dataCollection).toMatchObject({ userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false });
    expect(options.tracesSampleRate).toBe(0);
    expect(options.beforeSend).toBe(scrubEvent);
  });
});
