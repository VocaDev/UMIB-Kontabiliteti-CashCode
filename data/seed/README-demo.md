# Kontix Biznesi im demo

With Node 22, the project's dependencies installed, and the migrated local Supabase stack running, use your local env file from the repository root.

```powershell
node --env-file=.env.local data/seed/demo-biznesi-im.mjs
```

Set `DEMO_SEED_PASSWORD` (the password of the local demo user, at least 12 characters; the first run creates the user with it) and `SUPABASE_URL` to the local API origin, typically `http://127.0.0.1:54321`, and `SUPABASE_PUBLISHABLE_KEY` to the local publishable or legacy anon key. The `NEXT_PUBLIC_` versions of both variables also work.

For signup confirmation, the seed uses Mailpit on the same host at the API port plus 3. For example, API port `54421` uses Mailpit port `54424`. Set `MAILPIT_URL` to override the inbox origin. It must use HTTP or HTTPS on `localhost` or `127.0.0.1`. On reruns the seed checks the inbox before requesting a new confirmation email.

The local Python worker needs working Storage and AI credentials for the bank CSV and the three fictional invoice PDFs. If your worker only processes jobs on wake, call its usual authenticated `/wake` endpoint after the script says the jobs are queued. The seed waits for the worker and leaves the AI drafts pending for **Po**. Rerun the same command after an interruption. Run one copy at a time.

Sign in at `/kycu` as `biznesi-im@kontix.test` with the password you put in `DEMO_SEED_PASSWORD`. This local-only login opens **Biznesi im** for **Kafe Dardani Sh.p.k.**. The demo uses 30 November 2026 as its reference date, so view November 2026 to see the latest activity.
