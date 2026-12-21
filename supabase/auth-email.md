# Auth email and sign-in limits (#250)

Kontix does not send mail itself. Sign-up confirmation, password reset and invitations are sent by
**Supabase Auth**. The sender is therefore set in the Supabase dashboard (hosted project), not in the app.
The built-in Supabase mailer is for tests: it allows about two mails an hour and sends from a shared address.

## Variables

The same names are used everywhere so the values live in one place (see `.env.example`):

| Variable | Meaning |
|---|---|
| `MAIL_SENDER_NAME` | The name people see, for example `Kontix` |
| `MAIL_SENDER_EMAIL` | The address mail comes from, on a domain you own, for example `no-reply@<your-domain>` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASSWORD` | The SMTP account of the mail provider |

The app does not read them. `supabase/config.toml` (commented block `[auth.email.smtp]`) reads them
for a local stack that should send real mail, and they are the values to type into the dashboard.

## Dashboard steps (hosted project)

1. **Authentication → Emails → SMTP Settings → Enable custom SMTP.** Fill in sender email = `MAIL_SENDER_EMAIL`,
   sender name = `MAIL_SENDER_NAME`, and host, port, user and password from the mail provider.
2. On the mail provider, verify the sending domain (SPF, DKIM, and ideally DMARC DNS records), or mail lands in spam.
3. **Authentication → Rate Limits.** With custom SMTP on, raise "Rate limit for sending emails" from the default
   (a sensible start is 30 an hour) and check "Rate limit for sign-ups and sign-ins" (default 30 per 5 minutes per IP).
4. Send yourself a sign-up mail and a reset mail from the live site and check the sender and that it is not in spam.

The texts of the mails are in `supabase/templates/`; how to paste them: `notes/mail-templates.md`.

## Sign-in limits in the app

The app adds its own limits on the sign-in, sign-up and password-reset forms
(`src/lib/rate-limit.ts`, `src/modules/tenancy/rate-limits.ts`):

- sign-in: the 6th failed try for one email inside a minute is refused (and 21 failures from one address);
- sign-up: 5 per address in 10 minutes; reset mail: 5 per address and 3 per email in 10 minutes.

They are kept in the memory of one server process. That is correct while Kontix runs as a single instance
on Render. With more instances each one counts alone, and the Supabase limits above are the shared backstop.
