import { headers } from "next/headers";
import { createLimiter } from "../../lib/rate-limit";

// Limits on the public auth forms (#250). See src/lib/rate-limit.ts for what they can and cannot do.
// An email is limited on its own, so a guesser who rotates network addresses still hits the wall
// on the account they attack; the per-address limit is higher so a shared school or office network
// is not locked out by one person's typos.
const signInFailuresPerEmail = createLimiter({ max: 5, windowMs: 60_000 });
const signInFailuresPerClient = createLimiter({ max: 20, windowMs: 60_000 });
// A class or an office signing up together shares one address (#351), so this one is higher too.
const signUpPerClient = createLimiter({ max: 30, windowMs: 10 * 60_000 });
const resetPerClient = createLimiter({ max: 5, windowMs: 10 * 60_000 });
const resetPerEmail = createLimiter({ max: 3, windowMs: 10 * 60_000 });

// Render puts Cloudflare in front of the app, which sets cf-connecting-ip. Without it the first
// address of x-forwarded-for is the best guess. Only used as a counting key, never for access.
export async function clientKey(): Promise<string> {
  const list = await headers();
  return list.get("cf-connecting-ip") ?? list.get("x-real-ip") ?? list.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

const emailKey = (email: string) => email.trim().toLowerCase();

export const signInGuard = {
  blocked: (client: string, email: string) =>
    signInFailuresPerEmail.blocked(emailKey(email)) || signInFailuresPerClient.blocked(client),
  failed(client: string, email: string) {
    signInFailuresPerEmail.hit(emailKey(email));
    signInFailuresPerClient.hit(client);
  },
  succeeded: (email: string) => signInFailuresPerEmail.reset(emailKey(email)),
};

// Sign-up and reset count every try, because each one can send an email.
export const signUpGuard = {
  tooMany: (client: string) => !signUpPerClient.hit(client),
};

export const resetGuard = {
  tooMany: (client: string, email: string) => {
    const byClient = resetPerClient.hit(client);
    const byEmail = resetPerEmail.hit(emailKey(email));
    return !byClient || !byEmail;
  },
};

// Each invitation can send an email to an address the inviter types (#227), so the emails are limited
// per inviter and per address. Over the limit the invitation is still made; only the email is skipped,
// and the screen shows the link to copy.
const inviteEmailsPerUser = createLimiter({ max: 10, windowMs: 60 * 60_000 });
const inviteEmailsPerEmail = createLimiter({ max: 3, windowMs: 60 * 60_000 });

export const inviteGuard = {
  allowed: (userId: string, email: string) => {
    const byUser = inviteEmailsPerUser.hit(userId);
    const byEmail = inviteEmailsPerEmail.hit(emailKey(email));
    return byUser && byEmail;
  },
};
