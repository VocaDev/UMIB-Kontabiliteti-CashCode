import { createBrowserClient } from "@supabase/ssr";

// Browser client, for auth only. Accounting data is read and written on the server.
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
