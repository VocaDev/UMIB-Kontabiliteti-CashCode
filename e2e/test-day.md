# Kontix test day script

Deadline for all results: **Sunday 29 November 2026, 18:00 (Kosovo time)**. Issue: #127.

**Where:** https://kontix.onrender.com/kycu (the live app). **Accounts and password:** see `Creds.md` (never write the password anywhere else). Two demo companies: *Arberia Tech* and *Dardania Logistics*. The demo month is October 2026.

## How to use this file

1. Copy this file (or open the issue's results comment) and do **only your own section**. Tick each box when the step gives the expected result.
2. Write what you saw in **Result / notes**. If it fails, fill the bug report (end of file) and open an issue.
3. **Needs** = the issue or PR the step depends on. If it isn't merged and live on test day, mark the step `SKIP (not live)` and move on. Do not count a skipped step as a failure.
4. Do not refresh or sign out in the middle of a flow unless a step says so.

| Section | Who | Role in the companies |
|---|---|---|
| A. Company admin | Genti, Arianiti | `admin` (can post, seal, everything) |
| B. Accountant | Alberti, Albatriti | `accountant` (posts, no invites, no settings) |
| C. Owner | Edoniki, Learti | `owner` (view only) |
| D. Platform admin | Genti | platform admin pages |

Short names: ✅ expected to work · ⛔ expected to be refused.

---

## Before test day (Genti)

- [ ] Merge #111 (demo roles and companies). Merge #114 (loading and error pages).
- [ ] `supabase db push --dry-run` on live `kontix`, then `db push` for the pending migrations. Check each demo account sees only its role (#106).
- [ ] Load the October demo month into the live companies (#115). Check the journal shows entries and `verify_chain` returns OK.
- [ ] #108 tables merged and pushed (documents, drafts, `ai_decisions`, jobs, Storage bucket with a 10 MB limit and allowed file types).
- [ ] #112 merged and the worker deployed on Render: worker login set, `AI_SERVICE_URL` and `AI_SERVICE_TOKEN` set on the web service, `/wake` answers. Run one real photo through it yourself (it costs AI credits).
- [ ] #107, #109, #110, #116, #118 merged and deployed to https://kontix.onrender.com. Note which ones are not live, then skip the steps that need them.
- [ ] Seal **September 2026** on Arberia Tech (no screen for it yet): call the ledger's seal function with a reason, from the Supabase SQL editor. Needed for steps A6 and A7.
- [ ] Supabase Auth settings, only if #66 is live: Site URL `https://kontix.onrender.com`; redirect URLs for it and `http://localhost:3000`; custom SMTP sender. The demo accounts do not need this.
- [ ] Put two test files on a shared drive: a clear photo of a purchase invoice with VAT (e.g. rent or electricity) and a blurry/dark photo. Keep both under 10 MB.
- [ ] Tell the team the time slot and that the data is demo data and may be reset.

---

## A. Company admin (Genti: gentian@kontix.com, Arianiti: arianit@kontix.com)

Company: **Arberia Tech**. Use "Shiko si → Biznesi im" if the account opens another mode.

| # | Step | Expected result | Needs | Done | Result / notes |
|---|---|---|---|---|---|
| A1 | Open `/kycu`, sign in with the demo account (password in `Creds.md`). | You land in the app, your name shows bottom left. Signing out and opening an app page sends you back to `/kycu`. | #76 (live) | [ ] | |
| A2 | Open **Përmbledhja** (summary). | Numbers load from the database (no "demo" placeholder). Revenue, expenses, profit and bank/cash are shown. They match the October demo data. | #109, #115 | [ ] | |
| A3 | Open **Regjistrimet** (journal) in the accountant view. | 8 posted October entries, each open with accounts, debit and credit. Every entry: total debit = total credit. | #109, #115 | [ ] | |
| A4 | **Upload → draft.** Open **Dokumentet**, press *Fotografo* / choose the clear invoice photo. | The file appears as "Duke u lexuar", then within ~1 minute as a draft with supplier, date, amounts and VAT, plus a "Pse?" reason and a confidence. Nothing is posted yet. | #110, #108, #107, #112 | [ ] | |
| A5 | **Draft → Po → journal and balances.** On the draft press *Po*. Note the amount. Then open **Regjistrimet**, **Shpenzimet**, **Plani kontabël**. | Message "U regjistrua". A new posted entry exists with debit = credit and a hash. The amount is under the right category on Shpenzimet. The expense account and the payable/bank account in the chart changed by exactly that amount. Pressing *Po* twice does not post twice. | #113, #116, #108, #107 | [ ] | |
| A5b | Upload the blurry photo. | Either an "unreadable" message or a draft that needs your decision. Never a posted entry on its own. | #107 | [ ] | |
| A6 | **Typed expense.** Open **Shpenzimet → Shkruaj me dorë**. Fill: what you bought, supplier, amount (e.g. 120,00), VAT yes, date in October, "Para në dorë". Press *Regjistro*. | Success message. The expense shows under its category on Shpenzimet, and as a posted entry in Regjistrimet with VAT split (net + VAT = total, debit = credit). Cash balance drops by the amount. | #118, #116, #109 | [ ] | |
| A7 | **Sealed month.** Repeat A6 with a date in **September 2026** (sealed before test day). | A plain message that the month is closed. **Nothing is posted** (journal and balances unchanged). | #118, #116, "Before" checklist | [ ] | |
| A8 | In Regjistrimet try **Regjistrim i ri**: one line only, or debit ≠ credit. | *Posto* stays blocked and the reason says the difference must be 0,00. With a balanced entry in October it posts. | #117 | [ ] | |
| A9 | **Verifikimi i librave → Verifiko tani.** | Message that the chain is complete, "N of N" entries OK, N includes the entries you just posted. | #109 | [ ] | |
| A10 | Switch to **Dardania Logistics** (if the account has it) and look at the journal. | You see only Dardania's entries, not Arberia's. | #109 | [ ] | |
| A11 | Open `/journal` while signed out (new private window). | Redirected to `/kycu` or a clear "sign in" message. No data visible. | #76 | [ ] | |

---

## B. Accountant (Alberti: albert@kontix.com, Albatriti: albatrit@kontix.com)

Mode: Freelance (accountant). If the account opens another mode, use "Shiko si: Freelance".

| # | Step | Expected result | Needs | Done | Result / notes |
|---|---|---|---|---|---|
| B1 | Sign in at `/kycu`. | You land on **Klientët** with the demo clients (Arberia Tech, Dardania Logistics). Pages not built say so, none crashes. | #129 (or "Shiko si: Freelance" + #76) | [ ] | |
| B2 | Read the Klientët table. | Per client: next deadline, VAT status, unreconciled bank lines, new documents, month progress. Filters and search work. | #129 | [ ] | |
| B3 | Open **Arberia Tech** (client switcher). | Top bar shows "● Arberia Tech" and its NUI. Journal, chart, bank, VAT and month pages show this client. | #129 | [ ] | |
| B4 | Open **Regjistrimet** and read one entry. | Posted entries with accounts, debit, credit. Debit = credit on each. Same numbers as the owner view. | #109 | [ ] | |
| B5 | Open **Për miratim**. | Drafts from documents grouped as safe / needs your decision / ask the owner, each with a "Pse" reason. | #129, #108, #107 | [ ] | |
| B6 | Approve one safe draft (one at a time, then "approve all safe" if shown). | "U postuan N regjistrime" with a short Undo. The entries appear in the journal, posted, debit = credit. Balances change by exactly those amounts. | #129, #116, #108 | [ ] | |
| B7 | Open a draft that needs a decision and press *Refuzo* (reject). | The draft leaves the list. Nothing is posted. | #129, #108 | [ ] | |
| B8 | **New journal entry.** *Regjistrim i ri*: date in October, two balanced lines (e.g. 6020 debit / 4010 credit). | *Posto* is blocked until the difference is 0,00. After posting: read-only, with a hash and *Storno*. | #117 | [ ] | |
| B9 | **Typed expense seen by the accountant.** After a company admin (section A) typed an expense, find it in the journal. | It is listed as a posted entry with the right accounts, created by a person, not by AI. | #118, #109 | [ ] | |
| B10 | **Sealed month.** *Regjistrim i ri* with a date in sealed **September 2026** and press *Posto*. | Refused. The message says September is sealed and suggests the first open day. Nothing is posted. | #117, "Before" checklist | [ ] | |
| B11 | **Storno.** On a posted entry press *Storno*. | A new entry with debit and credit swapped, in an open month. The original stays unchanged, marked as reversed. | not built yet (no issue). Expect SKIP | [ ] | |
| B12 | **VAT and period.** Open **TVSH** and **Periudhat** for the client. | VAT steps and the month's checklist are shown with accounting terms. Buttons that need the database stay disabled with a reason, not an error. | #129 | [ ] | |
| B13 | Try to invite a user or open **Cilësimet**. | Not allowed for `accountant` (button hidden or refused with a message, never a crash). | #129 | [ ] | |
| B14 | **Verifikimi i librave → Verifiko tani.** | Chain complete, N of N. | #109 | [ ] | |
| B15 | **30-minute tour, short version.** Klientët → client → Për miratim → one draft → Regjistrimet → Banka → TVSH → Periudhat → Verifikimi. Count how long it takes. | Every page opens. Write the minutes and anything confusing in the notes. | #129 | [ ] | |

---

## C. Owner, view only (Edoniki: edonik@kontix.com, Learti: leart@kontix.com)

Mode: CEO. If the account opens another mode, use "Shiko si: CEO i klientit".

| # | Step | Expected result | Needs | Done | Result / notes |
|---|---|---|---|---|---|
| C1 | Sign in at `/kycu`. | You land on **Përmbledhja**. The menu has only: Përmbledhja, Faturat, Raportet, Dërgo dokumente, Verifikimi i librave. No Cilësime. | #76, #109 | [ ] | |
| C2 | Read **Përmbledhja**. | Real numbers for the company you belong to (match the demo data). Banner says if the current month is not yet checked by the accountant. | #109 | [ ] | |
| C3 | Look for any button that creates or posts (new entry, post, approve, storno, seal). | None is shown. | #109 | [ ] | |
| C4 | **Owner can't post.** Open `/journal/new` (and `/expenses/new` if it exists) by typing the address. | Page refuses or shows no form. If a form appears, try posting: it must be refused (permission error, no entry created). Check the journal afterwards: no new entry. | #117, #118, #116 | [ ] | |
| C5 | **Send a document.** *Dërgo dokumente*: upload the clear invoice photo. | File accepted, shows "Te kontabilisti". An accountant (B5) sees it. The owner cannot post it. | #110, #108 | [ ] | |
| C6 | Upload a file over 10 MB or a `.exe`. | Rejected with a clear message. | #110, #108 | [ ] | |
| C7 | **Verifikimi i librave → Verifiko tani.** | Allowed. Chain complete, N of N. | #109 | [ ] | |
| C8 | Try to read the other company (Dardania if you only belong to Arberia, or the reverse). | Only your company is visible. | #109, #106 | [ ] | |

---

## D. Platform admin (Genti)

| # | Step | Expected result | Needs | Done | Result / notes |
|---|---|---|---|---|---|
| D1 | Open **Përdoruesit**, **Kompanitë**, **Punët në sfond**. | Pages open (or say "not built yet"); no crash. They list users, companies and background jobs, **never** books, invoices or documents. | none open (placeholders) | [ ] | |
| D2 | **Punët në sfond**, after A4. | The `read_document` job shows done (or the error if it failed). | #107 (page not built; check the Render worker logs instead) | [ ] | |
| D3 | Try to read a company's journal as platform admin only (an account with no company role). | Refused or empty. | #106 | [ ] | |

---

## Results table (one row per person, post in issue #127)

| Person | Account | Steps run | Passed | Failed (issue links) | Skipped (not live) |
|---|---|---|---|---|---|
| Genti | gentian@kontix.com | | | | |
| Arianiti | arianit@kontix.com | | | | |
| Alberti | albert@kontix.com | | | | |
| Albatriti | albatrit@kontix.com | | | | |
| Edoniki | edonik@kontix.com | | | | |
| Learti | leart@kontix.com | | | | |

Every failure becomes an issue. Link it in the table.

## Bug report template

```
Title: [Step A5] Po posts twice when I double-click

Account / role: gentian@kontix.com, admin
Company: Arberia Tech
Browser / device: Chrome, laptop (or phone, 390 px)
Language / theme: sq, light
Time: 27 Nov 2026, 14:20

Steps:
1.
2.
3.

Expected:
Actual:

Screenshot or screen recording: (attach)
Console or network error, if any:
```

Do not put passwords, tokens or real customer data in a bug report.
