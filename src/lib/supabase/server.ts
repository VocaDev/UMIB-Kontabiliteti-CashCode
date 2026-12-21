import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { FRAME_HEADER, frameIsStale, parseFrameHeader } from "../frame-guard";

/** A server action sent from a tab whose frame shows another company than the one open now (#386). */
export class OtherTabError extends Error {
  constructor() {
    super("The tab shows another company than the one open now");
    this.name = "OtherTabError";
  }
}

// A server action names the company its frame shows (FRAME_HEADER, set in app-shell.tsx). When another
// tab has opened another company since, nothing may be written: the action fails before it reads or writes.
async function checkFrame(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  let list: Awaited<ReturnType<typeof headers>>;
  try {
    list = await headers();
  } catch {
    return;
  }
  if (!list.get("next-action")) return;
  const frame = parseFrameHeader(list.get(FRAME_HEADER));
  if (frame && frameIsStale(frame, (name) => cookieStore.get(name)?.value)) throw new OtherTabError();
}

// Use this client in server components, server actions and route handlers. `anyTab` is only for signing
// out, which must work from any tab.
export async function createClient({ anyTab = false }: { anyTab?: boolean } = {}) {
  const cookieStore = await cookies();
  if (!anyTab) await checkFrame(cookieStore);

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Server components can't set cookies. Session refresh handles this later.
          }
        },
      },
    },
  );
}
