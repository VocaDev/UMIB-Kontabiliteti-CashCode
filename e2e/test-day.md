# Kontix test day script

## Playwright on an isolated database (#244)

The [testing umbrella update](https://github.com/VocaDev/UMIB-Kontabiliteti-CashCode/issues/188#issuecomment-7435563825)
sets the testing week to 14–20 December 2026, ending at 20:00 Kosovo time. The older live
checklists below record their original test days.

Use Node 22, Docker's local Linux engine, and Supabase CLI 2.121.0 on PATH
(or set `SUPABASE_CLI` to the full path to the executable). From the repository root:

```sh
npm ci
npx playwright install chromium
npm run e2e
```

Playwright creates a temporary Supabase project, starts Docker services, checks the API and
database are on loopback, runs the migrations and seed with `db reset --local`, and builds
and starts the app against them. It stops the temporary project after the run. The app uses
port 3300, the API uses 55321, and the local mailbox uses 55324. Keep these ports free.
Run from a disposable checkout without hosted environment files. Never pass `--linked`
or a database URL to the test setup.

Put scenarios S1–S8 from #188 under `e2e/flows/`, importing `test` and `expect`
from `../fixtures`. Use `kontix.signIn("companyAdmin")`, `"accountant"`, `"owner"`,
or `"platformAdmin"` for the isolated fixture accounts. The first three belong to the seeded
Arberia company with their respective roles. Use `kontix.signUp("Test User")` for real
signup and email confirmation and `kontix.createCompany({ name, nui, vatRegistered })`
if the scenario needs a new company. Use a different NUI in each scenario, and assert ledger
effects through the actual screens. Use a separate locally configured document worker for S5.

On failure, find screenshots and `trace.zip` under `.next/e2e-results` or in the CI
artifact. Open a trace with `npx playwright show-trace <path-to-trace.zip>`. Keep traces
inside the team because they can contain disposable test-session data.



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
| E. Fresh sign-up | Genti | `admin` of the companies the new account creates |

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

## E. Fresh sign-up (Genti)

Issue #154, part 5: one brand-new business owner, from sign-up to *Verifiko tani*, on https://kontix.onrender.com. Run it on **Saturday 28 November 2026**; *today* below means that day. Type amounts with a comma for cents (`5000,00`); the app shows them as `5 000,00`. Not the demo accounts: a new account, so none of this touches Arberia Tech or Dardania Logistics.

### Before E

- [ ] Live on Render: #161 (company setup), #160 (next year's months), #158 (Storno), #159 (opening balances), #163 (themed company dropdown; the switcher itself came with #151). Migration `20261124120000_next_year_periods` pushed to live (`--dry-run` first); without it E33 fails with "Nuk ka periudhë kontabël për këtë datë."
- [ ] Note which of #157 (PR #144), #156 and #155 (PR #153) are live. Their steps say so in **Needs**; SKIP the rest. E22 and E23 also need #144 switched from its mocks to the real `savePlainDraft` / `postDraft`; until then they cannot pass.
- [ ] A fresh email you control that has never signed up (e.g. a `+` alias of your own inbox). Don't write it in this file or the issue. The built-in mailer sends about **2 emails per hour**: sign up once, don't press *Dërgoje përsëri* again and again, and don't make new sign-ups to "retry". If you see "Shumë përpjekje. Provoni përsëri pas disa minutash.", wait an hour.
- [ ] One browser with no Kontix session (sign out of the demo account, or a private window). Open the email link **in the same browser**. The Render app can take ~1 minute to wake up.

Test data (made up): company A **E2E Test SH.P.K.**, NUI `811000001`, *Shërbime*, VAT *Po*. Company B **E2E Dy SH.P.K.**, NUI `811000002`, *Tregti*, VAT *Jo*. Customer **E2E Klient SH.P.K.** (`811000003`), supplier **E2E Furnitor SH.P.K.** (`811000004`).

| # | Step | Expected result | Needs | Done | Result / notes |
|---|---|---|---|---|---|
| E1 | Open `/regjistrohu?mode=business` (the website's business button). | "Krijoni llogarinë". *Lloji i llogarisë* already shows **E mbaj vetë biznesin tim** with *Ndrysho*. Fields: Emri dhe mbiemri, Email-i, Fjalëkalimi ("Të paktën 8 shenja."). | #66 (live) | [ ] | |
| E2 | Checks that send no email: name empty, email `abc@`, a 7-character password, press *Krijo llogarinë*. | "Shkruani emrin.", "Ky nuk duket si adresë email-i." and "Fjalëkalimi duhet të ketë të paktën 8 shenja." No "Kontrolloni email-in" screen. | #66 (live) | [ ] | |
| E3 | Fill your name, the fresh email and a password of 8+ characters (password manager only). Press *Krijo llogarinë* **once**. | "Kontrolloni email-in": "Dërguam një lidhje te …". One email arrives (check Spam). | #66 (live) | [ ] | |
| E4 | Before opening the email: `/kycu`, sign in with the new email and password. | "Email-i nuk është konfirmuar ende. Hapni lidhjen që ju dërguam." You stay on `/kycu`. | #66 (live) | [ ] | |
| E5 | Open the link in the email. | You land on `/kompania-e-re`: "Krijoni kompaninë tuaj", "Katër pyetje të shkurtra…". If the link opened in another browser: `/kycu` with "Lidhja nuk funksionoi ose ka skaduar. Nëse e keni konfirmuar email-in, kyçuni."; sign in and you land on `/kompania-e-re` too. | #66, #161 | [ ] | |
| E6 | No dead end: type `/business-summary` in the address bar. | "Llogaria juaj ende nuk është anëtare e ndonjë kompanie." with the link **Krijoni kompaninë**, which opens `/kompania-e-re`. | #161 | [ ] | |
| E7 | Press *Krijo kompaninë* with the form empty. Then NUI `81100000` (8 digits), then `81100000A`. | "Shkruani emrin e biznesit.", "Shkruani NUI-në e biznesit.", "Zgjidhni llojin e biznesit.", "Zgjidhni po ose jo."; both NUIs: "NUI ka 9 shifra, pa shkronja." Nothing is created. | #161 | [ ] | |
| E8 | Company A: Emri i biznesit `E2E Test SH.P.K.`, NUI `811 000 001` (spaces are dropped), Lloji i biznesit *Shërbime*, "A jeni të regjistruar për TVSH?" *Po*. Press *Krijo kompaninë*. | You land on **Përmbledhja**. Top bar: E2E Test SH.P.K., "NUI 811000001", Periudha **nëntor 2026** (the warning "· janar 2026 pa mbyllur" is expected: all of 2026 is open). Tiles 0,00; "Nuk ka lëvizje në libra deri në fund të kësaj periudhe. Vendos gjendjen fillestare". | #161, #109 | [ ] | |
| E9 | **Plani kontabël** (under *Pamja e kontabilistit*). | "45 llogari nga plani kontabël i Kosovës. Saldot më 30.11.2026." Groups Aktivet, Detyrimet, Kapitali, Të ardhurat, Shpenzimet, e.g. 2610 Banka, ProCredit; 2650 Arka; 3010 Kapitali aksionar; 4710 TVSH e zbritshme; 4720 TVSH e pagueshme. Every balance "–". | #161, #109 | [ ] | |
| E10 | Open the **Periudha** picker; switch *Viti kontabël* between 2026 and 2027. | All 12 months of 2026 **and** 2027 exist and are "e hapur". | #160, #161 | [ ] | |
| E11 | **Muaji**. | *Lista e mbylljes* starts with the link **Vendos gjendjen fillestare**. "TVSH-ja për nëntor 2026": "Sipas librave nuk ka TVSH neto për pagesë." | #159, #109 | [ ] | |
| E12 | **Opening balances, with a deliberate mistake.** Click *Vendos gjendjen fillestare* (`/opening-balances`). Para në bankë `5000,00`, Para në arkë (kesh) `50,00` (should be 500), leave the two optional fields empty. Don't submit yet. | "Gjendja fillestare". "Data e regjistrimit: 01.01.2026, dita e parë e muajit të parë të hapur." The box *Kapitali (llogaria 3010)* shows 5 050,00 once you leave each amount field (Tab or Enter). | #159 | [ ] | |
| E13 | Open `/opening-balances` in a **second tab** and leave it. In the first tab press *Regjistro gjendjen fillestare*. | Read-only: "Gjendja fillestare është regjistruar (RK-2026-0001, 01.01.2026)…" with 2610 Banka, ProCredit, Debi 5 000,00; 2650 Arka, Debi 50,00; 3010 Kapitali aksionar, Kredi 5 050,00. Debit = credit. | #159 | [ ] | |
| E14 | **Once only.** In the second tab (still the form) type Para në bankë `100,00`, Tab out of the field (the button stays disabled until then), then submit. | "Gjendja fillestare është regjistruar tashmë. Për ta ndryshuar, bëje Storno te Ditari." No second entry (see E15). | #159 | [ ] | |
| E15 | **Regjistrimet**. | Periudha shows **janar 2026**, the month of the newest entry (if you clicked a month in E10, pick janar 2026). "Regjistrime të postuara: 1." RK-2026-0001, 01.01.2026, *Postuar*, "Gjendja fillestare", the three lines of E13, Gjithsej 5 050,00 / 5 050,00, and a *Storno* button. | #109, #159 | [ ] | |
| E16 | **Storno, refused cases.** Open Regjistrimet in a second tab too. In tab 1 press *Storno* on RK-2026-0001. *Stornoje* with Arsyeja empty. Then Arsyeja `Arka 500,00, jo 50,00`, date `31.12.2025`, *Stornoje*. | "Stornoni regjistrimin RK-2026-0001"; date preset to today. Empty reason: the browser asks for Arsyeja. 31.12.2025: "Nuk ka periudhë kontabël për këtë datë." Nothing posted. | #158 | [ ] | |
| E17 | **Storno.** Same dialog, date `01.01.2026` (the opening's own day, so no month shows only one half), *Stornoje*. | "Regjistrime të postuara: 2." RK-2026-0001 shows **Stornuar** and "Stornuar nga RK-2026-0002", no Storno button, lines unchanged. RK-2026-0002, 01.01.2026, "Stornim i RK-2026-0001: Arka 500,00, jo 50,00": 2610 Kredi 5 000,00; 2650 Kredi 50,00; 3010 Debi 5 050,00; no Storno button. | #158 | [ ] | |
| E18 | **Second Storno refused.** In tab 2 (not refreshed) press *Storno* on RK-2026-0001, date `01.01.2026`, reason `test`, *Stornoje*. | "Ky regjistrim është stornuar tashmë." After a refresh still 2 entries. | #158 | [ ] | |
| E19 | **Opening again, right.** `/opening-balances`: Para në bankë `5000,00`, Para në arkë `500,00`, *Regjistro gjendjen fillestare*. | The form is back (the first one was reversed); Kapitali 5 500,00. Then read-only: RK-2026-0003, 01.01.2026: 2610 Debi 5 000,00; 2650 Debi 500,00; 3010 Kredi 5 500,00. | #159, #158 | [ ] | |
| E20 | Periudha → **nëntor 2026**. **Përmbledhja** and **Raportet**. | Përmbledhja: Të ardhurat, Shpenzimet, Fitimi 0,00; Para në bankë dhe arkë 5 500,00 "Sipas librave, më 30.11.2026"; no opening link. Raportet: "Fitimi në nëntor 2026" all 0,00. "Çka kam dhe çka kam borxh, më 30.11.2026": Çka kam 5 500,00 (*Shpjego*: 2610 5 000,00, 2650 500,00), Çka kam borxh 0,00, Çka mbetet për ju 5 500,00 (kapitali 5 500,00, fitimi 0,00). | #109, #159 | [ ] | |
| E21 | **Banka**, **Plani kontabël**, **Muaji** (nëntor 2026). | Banka: *Në libra* 5 000,00. Plani kontabël: 2610 5 000,00 D, 2650 500,00 D, 3010 5 500,00 K, all others "–" (D = K). Muaji: the opening link is gone. | #109, #159 | [ ] | |
| E22 | **Typed expense, 18%, cash.** Shpenzimet → *Shkruaj me dorë*: *Materiale zyre*, `118,00` (VAT included), TVSH 18%, today, *Para në dorë*, *Regjistro*. | "U regjistrua". New entry: 6600 Materialet e zyrës D 100,00; 4710 TVSH e zbritshme D 18,00; 2650 Arka K 118,00. It shows on Shpenzimet. | #157 (PR #144) | [ ] | |
| E23 | **Cash sale, 18%.** Banka → *Para në dorë* → *Hynë para*: *Shërbime*, `236,00`, 18%, today, *Regjistro*. | 2650 Arka D 236,00; 7020 Të ardhura nga shërbimet K 200,00; 4720 TVSH e pagueshme K 36,00. It shows on Shitjet. | #157 | [ ] | |
| E24 | **Customer and supplier.** Add E2E Klient SH.P.K. (customer) and E2E Furnitor SH.P.K. (supplier) with their NUIs. | Both listed with NUI. No journal entry. | #156 | [ ] | |
| E25 | **Unpaid bill, 8%, then paid.** Expense form: *Rryma*, `54,00`, TVSH 8%, supplier E2E Furnitor, *Ende s'e kam paguar*. Then pay the open bill (button label TBD, #155): 54,00 from the bank, today. | Bill: 6200 Energjia elektrike D 50,00; 4710 D 4,00; 4010 Furnitorët vendorë K 54,00, open. Payment: 4010 D 54,00 / 2610 K 54,00; the bill is closed. | #157, #156, #155 | [ ] | |
| E26 | **Numbered sales invoice.** Shitjet → *Lësho faturë*: customer E2E Klient, one line 1 000,00 net at 18%, due date in December. Issue it; press issue twice. | A real number (the first sales invoice of 2026). Total 1 000,00 + 180,00 = 1 180,00, computed by the server. Entry: 2410 Klientët vendorë D 1 180,00 (with the customer); revenue (70xx) K 1 000,00; 4720 K 180,00. Posted once. Listed as open. | #156, #155 (PR #153) | [ ] | |
| E27 | **Payments.** Collect 500,00 by bank (button label TBD, #155; #156 calls it *Arkëto*); then collect the rest; then try 1,00 more. | 2610 D 500,00 / 2410 K 500,00: partly paid, open 680,00. Then 680,00: paid, open 0,00. The 1,00 is refused, nothing posted. | #156, #155 | [ ] | |
| E28 | **VAT due**, nëntor 2026: Muaji and Përmbledhja. | Muaji: "194,00 € për t'u paguar. Afati: 20.12.2026, në EDI të ATK-së." (output (36,00 + 180,00) minus input (18,00 + 4,00) = 216,00 − 22,00 = 194,00). Përmbledhja: "Deri më 20.12.2026: TVSH-ja për nëntor 2026, 194,00 €." | #157, #155 | [ ] | |
| E29 | **Reports after E22–E27**, nëntor 2026. | Fitimi: Të ardhurat 1 200,00, Shpenzimet 150,00, Fitimi 1 050,00. Balance: Çka kam 6 766,00 (2610 6 126,00; 2650 618,00; 4710 22,00), Çka kam borxh 216,00 (4720), Çka mbetet për ju 6 550,00 (kapitali 5 500,00 + fitimi 1 050,00). Përmbledhja: Para në bankë dhe arkë 6 744,00. Skipped some steps? Start from E20 and add the lines of the steps you ran. | the steps above | [ ] | |
| E30 | **Verifikimi i librave → Verifiko tani.** | "Baza e të dhënave verifikoi zinxhirin e hash-eve të regjistrimeve." *Regjistrime në zinxhir*: 3, plus one per posting from E22–E27 (10 if all ran). Starts "1. RK-2026-0001 · 01.01.2026"; each "Hash-i i mëparshëm" is the hash of the line above. | #109 | [ ] | |
| E31 | **Second company.** Type `/kompania-e-re` (no menu link yet). Company B: `E2E Dy SH.P.K.`, NUI `811000002`, *Tregti*, VAT *Jo*. | You land on Përmbledhja of **E2E Dy SH.P.K.** The company name in the top bar opens "Kompanitë tuaja (2)" with both companies. | #161, #163 | [ ] | |
| E32 | **Separation.** In B: Regjistrimet, Plani kontabël, Raportet, Muaji. | No entries ("Asnjë regjistrim në këtë muaj."), every balance "–", all report figures 0,00. Muaji has no VAT section (B is not VAT-registered). Nothing of A shows. | #109, #161 | [ ] | |
| E33 | **Posting in 2027.** In B: `/opening-balances`, Para në bankë `1000,00`, submit. Regjistrimet, Periudha **janar 2026**: *Storno* it with date `04.01.2027`, reason `Test 2027`. Then Periudha → 2027 → janar. | Opening: RK-2026-0001 (B has its own numbers), 2610 D 1 000,00 / 3010 K 1 000,00. The Storno posts **RK-2027-0001** on 04.01.2027: 2610 K 1 000,00 / 3010 D 1 000,00. No "Nuk ka periudhë kontabël…". | #160, #158, #159 | [ ] | |
| E34 | **Switch back.** Top bar → E2E Test SH.P.K.; Periudha → nëntor 2026. *Verifiko tani* in both companies. | A shows the E20 (or E29) numbers again; B's 1 000,00 is nowhere in A. A: chain valid, same count as E30. B: 2 entries, valid. | #163, #109 | [ ] | |
| E35 | *Çkyçu*, then sign in at `/kycu`. | Back on `/kycu`. After sign-in: Përmbledhja (not `/kompania-e-re`); the top bar still lists both companies. | #66, #161 | [ ] | |

### Results for #154

Every failure gets an issue (bug report template below). Then post this on #154:

```
Section E (fresh sign-up) on https://kontix.onrender.com, 28 Nov 2026
Live: #161 #160 #158 #159 #163 | #157: yes/no | #156: yes/no | #155: yes/no
Passed: E1–E…
Failed: E… (#issue), …
Skipped (not live): E…
Company A on 30.11.2026: assets … / owe … / net … ; VAT due … ; chain valid, … entries
Company B: 2 entries, chain valid; posting on 04.01.2027 worked: yes/no
```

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

## Freelance test data (#299)

With the local Supabase stack running, run `node --env-file=.env.local data/seed/freelance.mjs`. The shared password is `FREELANCE_SEED_PASSWORD` in `.env.local`.

Before the first run:
- Put the local stack's secret key (from `npx supabase status`) in `.env.local` as `SUPABASE_SECRET_KEY`. Use the local key only, never the live one.
- Stop the local document worker (`services/ai`) while the seed runs; otherwise it may read the seeded documents first and the seed stops with "Expected queued job".

The seed checks the data it made. After you approve the draft (A8), post an entry (A10) or seal November (A12), a second run stops at its check without changing anything: reset the database (`npx supabase db reset --local`) and run it again for a fresh start.

| Account | Company and role |
|---|---|
| `kontabilisti@kontix.test` | Admin of Furra Arbëria and Studio Lumi |
| `ceo-a@kontix.test` | Owner of Furra Arbëria |
| `ceo-b@kontix.test` | Owner of Studio Lumi |
| `pa-kompani@kontix.test` | No companies |

Both clients start with October 2026 sealed and November open. Each has two November documents, one with a waiting draft and one unread.

| Acceptance step (#301) | Who signs in |
|---|---|
| A1–A5 · Sign-up, clients, CEO invitations (#234) | Fresh accounts. Use the seed accounts for the steps below. |
| A6 · Switch clients | Kontabilisti |
| A7–A9 · Documents, drafts and requests | Kontabilisti. CEO A for the CEO side of A9. |
| A10 · Entry and invoice | Kontabilisti |
| A11 · Bank | Kontabilisti |
| A12–A13 · VAT, seal and month report | Kontabilisti. CEO A reads the report. |
| A14 · CEO view | CEO A |
| A15 · Klientët and Puna e sotme | Kontabilisti |
| A16 · Company isolation | CEO A, CEO B and Pa-kompani |
| A17 · Historia | Kontabilisti |
| A18 · Verifiko and accounting checks | Each account on its own companies. Pa-kompani has no companies to check. |
