# Mail templates (#247)

The mails Kontix sends about an account. Supabase Auth sends them, so the live project reads them from its
dashboard, not from this repository. The files here are the source: change them here first, then paste them again.

| Mail | File in `supabase/templates/` | Where it goes in the dashboard |
|---|---|---|
| Confirm the email after sign-up | `confirmation.html` | Confirm sign up |
| New password | `recovery.html` | Reset password |
| Change of email | `email_change.html` | Change email address |
| Invitation | `invite.html` | Invite user |
| Request for a document | `document_request.html` | nowhere yet, see below |

## Paste them into the live project

1. Open the project in the Supabase dashboard, then **Authentication → Emails → Templates**.
2. Check **Authentication → URL Configuration → Site URL**: it must be `https://kontix.onrender.com`, without a slash at
   the end. The buttons are built from it.
3. For each mail: paste the subject below, then the whole content of the file as the body, and save.
4. Test it: sign up with an address of your own, open the mail on another device and press the button. Then do the
   same with "Keni harruar fjalëkalimin?" on the sign-in page.

The sender (SMTP) is a separate step: `supabase/auth-email.md`.

## Subjects

Confirm sign up:

```text
{{ if eq .Data.locale "en" }}Confirm your email for Kontix{{ else }}Konfirmoni emailin tuaj në Kontix{{ end }}
```

Reset password:

```text
{{ if eq .Data.locale "en" }}Set a new Kontix password{{ else }}Vendosni një fjalëkalim të ri në Kontix{{ end }}
```

Change email address:

```text
{{ if eq .Data.locale "en" }}Confirm your new Kontix email{{ else }}Konfirmoni emailin e ri në Kontix{{ end }}
```

Invite user:

```text
Ju kanë ftuar në Kontix / You are invited to Kontix
```

## How they work

- **Language.** The sign-up stores the language of the page in the account (`locale`). `{{ .Data.locale }}` reads it:
  English for `en`, Albanian for everything else, also for old accounts without it. The language chosen later in the
  settings is not used, because Supabase only sees the first one. The invitation has both languages, because the
  language of an invited person isn't known.
- **The link** goes to `/auth/confirm?token_hash=…`, which works in any browser: people sign up on a computer and open
  the mail on a phone. When the link has to carry a next page (sign-up through an invitation), Supabase's own link
  (`{{ .ConfirmationURL }}`) is used instead.
- **No names in the mails.** Anyone can type any name at sign-up, so a name in the mail would let a stranger send their
  own text from Kontix.
- **Local.** `supabase/config.toml` uses the same files, and the mails land in the local mailbox (`supabase start`).

## Not sent by Supabase

Supabase Auth only sends mails about the account. These wait for a mail service (#351); until then the request and the
report show inside Kontix.

**Request for a document:** `document_request.html`. The sender fills `Locale`, `Company`, `Document`, `Due` and `URL`.
Subjects:

```text
Kontabilisti ju kërkon një dokument
Your accountant asks for a document
```

**The month's report is ready:** texts only, in the same layout.

```text
Subjekti: Raporti i muajit është gati
Raporti për {muaji} është gati. Hapeni në Kontix, te Raportet.
Butoni: Hape raportin

Subject: The month's report is ready
The report for {month} is ready. Open it in Kontix, under Reports.
Button: Open the report
```
