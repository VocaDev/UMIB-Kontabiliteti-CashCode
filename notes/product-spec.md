# Kontix: Product Specification

> **Last updated:** 2026-10-31
> The complete description of what we are building: every feature, menu and decision, how it all works, and what we left out and why.
> The prototype is live at https://vocadev.github.io/UMIB-Kontabiliteti-CashCode/ (`design/index.html`).

**How to read the status of a feature**

- **Tier:** 1 = must ship, 2 = what makes it stand out, 3 = if there is time. We finish tier 1 before tier 2.
- **Prototype:** Yes = you can click it today, Part = only partly shown, No = described here only.
- **Important:** the prototype is a demo with sample data. The real app at https://kontix.onrender.com has only the project setup so far. Everything below still has to be built.

## Contents

1. [The product in short](#1-the-product-in-short)
2. [Users, modes and permissions](#2-users-modes-and-permissions)
3. [How everything works: the main flows](#3-how-everything-works-the-main-flows)
4. [The rules that are never broken](#4-the-rules-that-are-never-broken)
5. [Every menu and page](#5-every-menu-and-page)
6. [All features and their status](#6-all-features-and-their-status)
7. [AI: what it does and doesn't do](#7-ai-what-it-does-and-doesnt-do)
8. [Technical design](#8-technical-design)
9. [Design rules](#9-design-rules)
10. [Decisions and why we made them](#10-decisions-and-why-we-made-them)
11. [What we left out and why](#11-what-we-left-out-and-why)
12. [Open questions](#12-open-questions)
13. [Who builds what, and in what order](#13-who-builds-what-and-in-what-order)

## 1. The product in short

**Kontix** (working name, the team still confirms it) is a fast, clean accounting system for the **accountant or accounting office that keeps the books for many companies**. It also works in **single-company mode**, as the internal system of one business. "CashCode" is the name of the team.

**The problems it solves**

- Desktop ERPs in Kosovo are slow, cluttered and hard to learn.
- New cloud tools are built for the business owner, not for an accountant who switches between many companies a day.
- Clients send data in their own Excel formats, so the accountant retypes it.
- Errors like a duplicate invoice, a wrong VAT rate or a missing NUI are found late, sometimes after filing.
- Six months later, nobody remembers why an entry was booked that way.

**The four pillars**

1. **Fast:** screens open instantly, and everything can be done from the keyboard.
2. **Excellent UI/UX:** calm and clean. Someone who knows accounting is productive on day one.
3. **No AI slop:** AI does real work in the background and prepares drafts. It is never a chatbot and never posts by itself.
4. **Enterprise grade:** correct double-entry, immutable posted entries, audit log, roles.

## 2. Users, modes and permissions

The prototype's **Prototip** button (bottom right) switches between the four modes.

| Mode | Who | What they see |
|---|---|---|
| **Zyrë kontabiliteti** (accounting firm) | An accountant with many clients | The firm home with all clients, then one client's workspace |
| **Kontabilist i kompanisë** (company accountant) | The accountant inside one business | The workspace of that one company, no firm home |
| **Pronar** (owner) | The business owner | Summary, invoices, reports, sending documents, answering questions |
| **Audituesi** (auditor) | An external auditor | Read-only books, and the verification of the books |

**Two shells.** The accountant works on two levels: the **firm home** (all clients, no company open) and the **company workspace** (one client). The open company is always visible in the top bar, with its name, NUI and colour dot, so nobody posts to the wrong client.

**Permissions**

| Action | Firm admin | Accountant | Assistant | Owner | Auditor |
|---|---|---|---|---|---|
| View books and reports | Yes | Yes | Yes | Own company | Assigned company |
| Create drafts | Yes | Yes | Yes | No | No |
| Post entries and invoices | Yes | Yes | No | No | No |
| Reverse a posted entry (Storno) | Yes | Yes | No | No | No |
| File VAT steps | Yes | Yes | No | No | No |
| Seal a period | Yes | No | No | No | No |
| Reopen a sealed period | Yes, logged | No | No | No | No |
| Send documents, answer questions | No | No | No | Yes | No |
| Verify the books | Yes | Yes | No | No | Yes |
| Manage users | Yes | No | No | No | No |

In single-company mode, the company's accountant is the administrator and can seal periods. This still needs a team decision (see section 12).

## 3. How everything works: the main flows

### From a document to a posted entry

1. A document arrives: the owner photographs it, a client emails it, or someone uploads it.
2. It appears in **Dokumentet e reja**, on the tab **Duke u lexuar** (being read) and then **Për shqyrtim** (to review).
3. AI reads the supplier, date and amounts, and prepares a **draft** entry.
4. The accountant opens the document and the draft side by side, corrects it, and approves it.
5. The accountant presses **Posto**. The system checks that debit equals credit and that the date is in an open period.
6. The entry is written in one transaction, with its hash, and the balances update. From now on it can't be changed.

### Status of a journal entry

**Draft → Postuar → E pajtuar → E vulosur** (draft, posted, reconciled, sealed).

- A draft never affects any balance or report.
- A posted entry is read-only forever. A mistake is corrected with **Storno**, a new entry with debit and credit swapped, in an open period.

### The posting date guard

The date on an entry decides its period.

| Date typed | What happens | Post |
|---|---|---|
| Current open month | Nothing special | Allowed |
| Previous month, still open | A warning explains the effect on VAT | Allowed, with warning |
| A sealed month | The message names who sealed it, suggests reversing, and offers the first open day | Blocked |
| Wrong year | "Did you mean 20.10.2026?" | Blocked |
| Next month | A warning that it goes into the future period | Allowed, with warning |
| Further ahead, or not a real date | A clear message | Blocked |

### Bank reconciliation

1. The accountant imports a bank statement (Excel or CSV).
2. The system compares each line with the books and sorts it into three groups:
   - **Përputhje të sigurta** (safe matches): the amount and reference match, or a rule matches.
   - **Kërkojnë vendimin tuaj** (need your decision): there is a proposal, but something differs, for example a partial payment.
   - **Pa asnjë gjurmë në libra** (no trace in the books): only the client knows what it is.
3. **Prano të gjitha** accepts all safe matches at once, with undo. Other lines are accepted one by one.
4. Unknown lines go to the owner with **Pyet pronarin**.
5. The equation at the top must end at zero: **books + unreconciled = bank**.

Rule: a bank line reaches the books only through reconciliation. It is either reconciled or not in the ledger, never both.

### Questions to the owner

1. On an unknown bank line, the accountant clicks **Pyet pronarin**. The line shows "waiting for a reply".
2. The owner sees "Kontabilisti ka N pyetje për ju" at the top of their summary and answers there.
3. The answer appears on the bank line, and the accountant finishes it.
4. The firm's client panel lists what each client still owes as "Pret përgjigje nga klienti".

This replaces chasing owners by phone and Viber.

### VAT filing, in four steps

1. **Kontrollo librat:** fix the problems, such as invoices without a supplier NUI.
2. **Eksporto për EDI:** download the sales and purchase books.
3. **Dorëzo në EDI:** the accountant files on ATK's site. Kontix doesn't file for you.
4. **Paguaj dhe ruaj:** the EDI confirmation number is required, and it is saved.

The only primary button is always the next step, so nobody can mark VAT as filed before the books are clean.

### Month-end close

1. The close checklist shows sales, purchases, payroll, bank, VAT and the trial balance.
2. Each open item links to the page that fixes it.
3. **Vulos** unlocks only when every item is done. If it can't, the reason is written next to the button.
4. Months close in order. October can't be sealed while September is open.
5. Sealing requires a written reason, which is filled in from the VAT confirmation. It goes into the audit log.
6. Sealing stores a **checkpoint hash** for that month.

After sealing, nothing can be posted into that month. Reopening needs special permission and is logged.

### Proving the books weren't changed

1. Every posted entry stores a SHA-256 hash of its data plus the hash of the previous entry. This makes a chain, per company.
2. **Verifiko tani** recalculates the whole chain and compares it.
3. If even one cent in the past was changed, that entry and every entry after it are marked as broken.
4. Anyone can check the result with any SHA-256 tool, so an auditor doesn't have to trust us.

The prototype has a real SHA-256 chain with a demo checkbox that changes an amount.

## 4. The rules that are never broken

**Accounting**

1. Double-entry: every entry has at least 2 lines, and total debit equals total credit.
2. Money is never a float (`NUMERIC(18,2)` in the database, a decimal library in TypeScript).
3. Posted entries are immutable. Mistakes are fixed with a reversing entry.
4. Only the core ledger writes journal entries.
5. Every line uses a valid account. Nothing is posted into a sealed period.
6. VAT rates are configuration, with a start date, not constants.

**AI:** it prepares drafts, and an accountant approves them. See section 7.

**Architecture**

1. Accounting logic runs on the server. The browser never touches ledger tables.
2. Posting is one transaction: all of it succeeds or none of it does.
3. Every business table has a `company_id`, protected by Row Level Security.
4. Reports read precomputed balances, not millions of lines.
5. Slow work runs as background jobs.

## 5. Every menu and page

### Always visible

| Element | What it does |
|---|---|
| **Sidebar** | Pinned at 232 px, or a 52 px icon rail that opens on hover. Pin button or `Ctrl \`. The choice is remembered |
| **Your name** | Bottom of the sidebar, with your initials. For accountants it opens Cilësimet, which has no menu item, to keep the menu short |
| **Client switcher** | Shows the open client with its colour dot. `Ctrl Shift K` opens search and recent clients |
| **Search** | `Ctrl K` finds pages, clients, accounts and actions |
| **Period chip** | "Periudha tetor 2026 · shtatori pa mbyllur". Shows the open period, warns about an older open month, and opens a month grid with sealed months |
| **Theme** | Moon and sun icon. Light is the default, and the choice is remembered |
| **SQ/EN** | Language switch. Albanian is the default |
| **?** | Lists the keyboard shortcuts |

**Keyboard shortcuts**

| Where | Keys |
|---|---|
| Anywhere | `Ctrl K` search, `Ctrl Shift K` change client, `Ctrl \` menu, `?` shortcuts, `Ctrl Z` undo the last action |
| Go to | `G` then `H` home, `J` journal, `I` invoices, `B` bank reconciliation, `T` VAT, `R` reports |
| Lists | `J` / `K` move, `Enter` open, `X` select, `/` search |
| Journal entry | `N` new, `Enter` next field, `=` fill the difference, `Ctrl Shift D` copy from above, `F2` new line, `Ctrl Enter` post |

### Sidebar by mode

- **Firm:** Zyra (Klientët, Dokumentet e reja), then the open client (Puna e sotme, Regjistrimet, Faturat, Partnerët, Banka dhe arka, Pajtimi bankar, TVSH dhe librat, Raportet, Plani kontabël, Periudhat, Import dhe eksport, Historia e ndryshimeve, Verifikimi i librave).
- **Company accountant:** the same company pages, with no firm level.
- **Owner:** Përmbledhja, Faturat, Raportet, Dërgo dokumente.
- **Auditor:** Verifikimi i librave, Regjistrimet, Raportet, Historia e ndryshimeve.

### Firm level

**Klientët (firm home).** Tier 1, Prototype: Yes.
Answers "which client needs me today?".
- **Deadline bar:** a time line from 1 October to 16 November with a marker for each deadline, and a card for each with days left and progress. Clicking the VAT card filters the table.
- **Weekend rule:** a deadline on a weekend moves to the next working day, and the card says why.
- **Client table:** next deadline, VAT status, unreconciled lines, new documents, close progress, assignee. One row per client, sorted by the next deadline.
- **Filters:** all, due today, unreconciled, mine, by assignee, and search by name or NUI.
- **Bulk actions:** prepare VAT, assign, export books.
- **Client panel:** clicking a row shows the client's balances, open questions and close checklist, with a button to open that client.

**Dokumentet e reja (new documents).** Tier 1, Prototype: Yes.
The inbox of everything clients sent. Tabs: being read, to review, ready to post, posted today. In single-company mode, only that company's documents appear.

**Shqyrto dokumentin (review a document).** Tier 2, Prototype: Yes.
Three panes: the document with the fields AI read highlighted, the form, and the action to create the entry.

**Klient i ri (new client).** Tier 1, Prototype: Yes.
Four steps before the first entry: company data, chart of accounts, opening balances, inviting the owner. It can be left and continued later.

### Company workspace

**Puna e sotme (today's work).** Tier 1, Prototype: Yes.
A short task list with due dates and one action each, plus today's balances and recent entries.

**Regjistrimet (journal).** Tier 1, Prototype: Yes.
All entries, grouped by week, with status tabs, search and the person who created each one.

**Regjistrimi (journal entry).** Tier 1, Prototype: Yes.
- Header: date, period, document, description. The period follows the date.
- Lines: account (type a code or name), partner, description, VAT, debit, credit.
- Choosing 8% or 18% adds the VAT line automatically.
- Totals and the difference update live. Post stays blocked until the difference is 0,00, and the reason is written next to the button.
- **"Postohet në ● Furra Dardania · tetor 2026"** sits next to Post, the moment it matters most.
- **Historia** shows every change as "from A to B". **Dokumenti** shows the source document beside the entry.
- After posting: read-only, with Storno and Print.

**Faturat (invoices).** Tier 1, Prototype: Yes.
Sales and purchase tabs, with status filters and search. Overdue invoices are red. The owner sees them read-only.

**Fatura (invoice detail).** Tier 1, Prototype: Yes.
The invoice with a preview of the printed version. A posted invoice is frozen and can only be corrected with a correcting document.

**Partnerët (partners).** Tier 1, Prototype: Yes.
Customers and suppliers with NUI, city, open invoices and balance. Filters include those with a balance, overdue, and without NUI. Private persons are marked "Person fizik", not as an error.

**Banka dhe arka (bank and cash).** Tier 1, Prototype: Yes.
One card per account, with the balance in the books, the balance at the bank, and the lines left to reconcile, plus the movements.

**Pajtimi bankar (bank reconciliation).** Tier 1, Prototype: Yes.
See the flow in section 3. Actions per line: accept, accept partly, create the entry, find another, create a rule, ask the owner.

**TVSH dhe librat (VAT and books).** Tier 1, Prototype: Yes.
The 4-step filing, the key VAT figures, the sales book, the purchase book, and a summary for EDI with a copy button next to each value.

**Raportet (reports).** Tier 1, Prototype: Yes.
Tabs: trial balance, income statement, balance sheet, account card. PDF and Excel export. Only posted entries count.

**Kartela e llogarisë (account card).** Tier 1, Prototype: Yes.
All movements of one account with a running balance. "Shpjego këtë shumë" explains where the balance comes from.

**Plani kontabël (chart of accounts).** Tier 1, Prototype: Yes.
All accounts with code, name and type. A used account can only be deactivated, never deleted.

**Periudhat (periods).** Tier 1, Prototype: Yes.
The close checklist, and a table of all months with status, who sealed them, when, why, and the checkpoint hash.

**Import dhe eksport.** Tier 1, Prototype: Yes.
Upload a file, see the rows and errors before anything is saved, and download templates. Exports: VAT books, trial balance, financial statements, all entries. A history of recent imports shows the results and failures.

**Historia e ndryshimeve (audit trail).** Tier 1, Prototype: Yes.
Every action by every user, with time and object. It can't be deleted.

**Verifikimi i librave (books verification).** Tier 2, Prototype: Yes.
The hash chain check, the data behind each hash, signals to review, and the export of a proof pack.

**Cilësimet (settings).** Tier 1, Prototype: Yes.
Opened by clicking your name at the bottom of the sidebar, or with `Ctrl K`.
Tabs: users and roles, company, VAT rates, language and formats. A VAT rate change is a new row with a start date.

### Owner

**Përmbledhja (summary).** Tier 1, Prototype: Yes.
Questions from the accountant first. Then income, expenses, profit and cash, compared with the same days of last month, a chart that switches between the three, who owes the owner, and what the owner has to pay. Lists are shown as cards.

**Dërgo dokumente (send documents).** Tier 1, Prototype: Yes.
A big **Fotografo** button for phones, file upload, and a list of sent documents with their status.

## 6. All features and their status

### Core

| Feature | Tier | Prototype |
|---|---|---|
| Multi-company firm home, and single-company mode | 1 | Yes |
| Users, roles and permissions | 1 | Part |
| Client onboarding | 1 | Yes |
| Chart of accounts | 1 | Yes |
| Journal entries, posting, reversing | 1 | Yes |
| Posting date guard | 1 | Yes |
| Partners with NUI | 1 | Yes |
| Sales and purchase invoices with VAT | 1 | Yes |
| Invoice photo or PDF attached | 1 | Part |
| Bank and cash | 1 | Yes |
| Bank reconciliation with rule-based suggestions | 1 | Yes |
| Reports: trial balance, balance sheet, income statement, account card | 1 | Yes |
| VAT books and 4-step filing | 1 | Yes |
| Period sealing with a close checklist | 1 | Yes |
| Excel/CSV import, Excel/CSV/PDF export | 1 | Part |
| Audit trail | 1 | Yes |
| Owner summary | 1 | Yes |
| Deadline bar with the weekend rule | 1 | Yes |
| Client identity colours | 1 | Yes |
| Search, keyboard shortcuts | 1 | Yes |
| SQ/EN language switch | 1 | Part |
| Light and dark theme | 1 | Yes |

### What makes it stand out

| Feature | What it does | Tier | Prototype |
|---|---|---|---|
| Tamper-evident ledger | Proves the books weren't changed | 2 | Yes |
| Auditor mode | Read-only access for an auditor, with verification | 2 | Yes |
| Questions to the owner | Replaces chasing owners by phone | 2 | Yes |
| Explain this number | Plain-language breakdown of any figure | 2 | Part |
| Time machine | See the books exactly as they were on any past date | 2 | No |
| Notes on everything | Comments on any entry, invoice or period | 2 | No |
| Month readiness score | One percentage per client for how ready it is for ATK | 2 | Part |
| Import agent | Messy Excel or a photo becomes drafts | 2 | Part |
| Reconciliation agent | AI matches the hard bank lines | 2 | Part |
| Signals to review | Flags duplicates, odd hours, round amounts | 3 | Yes |
| Reconciliation rules | Create a rule from a bank line | 3 | Part |
| Month-close agent | Finds errors and proposes fixes | 3 | No |
| What-if sandbox | Try entries in a draft copy of the books | 3 | No |
| Inspector link | Time-limited read-only link with an access log | 3 | No |
| NUI check against ARBK | Warns about closed or unknown businesses | 3 | No |
| Learns from corrections | Corrections to AI drafts become rules | 3 | No |
| Report writer | One-page monthly summary for the owner | 3 | No |
| Import from legacy ERPs | Moves an office's old data in | 3 | No |
| Payroll (accounting side) | Salary entries and the summary for the 15th | 3 | No |
| Inventory (value side) | What the stock is worth | 3 | No |
| Fixed assets | Automatic monthly depreciation | 3 | No |
| PWA install | Install the web app on a phone or laptop | 3 | No |

## 7. AI: what it does and doesn't do

**What it does**

- **Reads documents:** supplier, date, amounts, VAT.
- **Import agent:** turns a messy Excel or a photo into drafts, and flags the rows it is unsure about.
- **Reconciliation agent:** matches bank lines that the rules can't, and puts them in an approval inbox.
- **Month-close agent:** finds duplicates, wrong VAT rates and missing NUIs, and proposes fixes.
- **Report writer:** writes a one-page summary for the owner, in Albanian.

**The rules**

1. AI never posts. A person approves every draft.
2. It isn't a chatbot.
3. Every proposal says why ("Shuma dhe numri i faturës përputhen").
4. AI must never propose an unbalanced draft. If it can't balance one, it says why.
5. Fields read by AI are marked, and the source is one click away.
6. Everything is logged and can be undone.
7. It runs in the Python service, which returns drafts and never writes to the ledger.

## 8. Technical design

| Part | Choice | Why |
|---|---|---|
| UI and server | Next.js + TypeScript | One language, fast UI, huge ecosystem |
| Database, auth, files | Supabase (PostgreSQL) | Transactions, constraints and exact decimals. We can move to any PostgreSQL host later |
| AI and import | Python (FastAPI), small service | Best tools for AI and messy files |
| Hosting | Render | Deploys from `main`, and accepts commits from the whole team on a private repo |
| App type | Web app, PWA later | Works on any laptop or phone |

**Main data**, to be finalised in `notes/database.md` (#52):

- Companies, users, memberships and roles
- Chart of accounts, accounting periods, VAT rates with start dates
- Journal entries and lines, with hash fields
- Balances per account per period
- Partners, invoices and invoice lines, documents
- Bank accounts, statement lines, reconciliation rules
- Questions to the owner
- Audit log

The system modules, the posting function and the API are decided in `notes/architecture.md` (#51).

**Scaling.** One well-indexed PostgreSQL server handles about 25 million journal lines a year. To grow: more app copies, read replicas, a hash chain per company, tables partitioned by year, and point-in-time backups. Details are in `notes/project-idea.md`.

## 9. Design rules

**Look**

- Calm and premium, with Mercury's product UI as the main reference.
- Logo colours: navy `#13254A`, and gold `#B8891C`. Navy is the primary colour. Gold is only for the brand, the active menu icon and sealed periods.
- IBM Plex Sans. Soft surfaces, rounded buttons, 8 px inputs and 12 px cards.
- Colour means something: red = problem, amber = soon, green = money in or matched.
- **Never:** coloured left-border stripes, gradients, glow, purple, cards inside cards, decorative icons.

**Accountant tables:** hairlines only, grouped rows, a totals row with the accountant's double underline, right-aligned amounts, smaller cents, and a blank or dash for empty cells.

**Owner:** lists as cards, because owners read summaries, not ledgers.

**Life on the screen, with real information:** partner avatars, file-type badges, progress bars, a greeting with the date.

**States:** every page has loading, empty, error and success states. A disabled button always says why.

**Undo first:** a confirmation dialog only for posting a batch, sealing or reversing, and it names exactly what will happen.

**Language:** Albanian is the default, in formal "ju". Formats: comma decimal, `dd.MM.yyyy`, 24-hour time.

## 10. Decisions and why we made them

| Decision | Why |
|---|---|
| Accountant first, with a single-company mode | The gap in the market is the accountant with many clients. One company is just a smaller case |
| Web app, not a desktop program | Works anywhere, no installation, one version for everyone |
| PostgreSQL through Supabase | Accounting needs transactions and exact numbers. No lock-in, because it is plain PostgreSQL |
| Python only as a small service | Best for AI and messy files, but a second language must stay small |
| Render instead of Vercel | Vercel's free plan doesn't accept teammates' commits on a private repo |
| A separate Supabase organisation | Teammates only get access to this project |
| Scope in three tiers | There is always a working system, and we can stop at any tier |
| Bank reconciliation in tier 1, the AI version in tier 2 | The books can't be closed without reconciliation. AI is the upgrade, not the base |
| AI only drafts | Accountants are legally responsible for the books. Trust comes first |
| Posted entries are immutable | The accounting standard, and the base for the hash chain and time machine |
| Hash chain per company | Proves immutability, and one firm's postings never wait for another's |
| Two shells, and an always visible client | Posting to the wrong client is the top complaint in our research |
| Date decides the period | The worst mistake is posting into a closed period, so the system stops it |
| VAT as a 4-step process | "Mark as filed" must not be clickable before the books are clean |
| Months sealed in order | A later month can't be final while an earlier one is open |
| Light theme by default | Reads better at small sizes. Dark is optional |
| Tables for accountants, cards for owners | Each user gets the view that fits how they work |
| KPI cards with borders | The TeamLead's choice for key figures, kept on the VAT page too |
| Kontix as the name, CashCode as the team | "Konto" is the word every accountant uses daily |
| One prototype | One reference for the whole team |
| Everything in English on GitHub, Albanian by default in the app | Professional repo, and the users speak Albanian |
| Work in pairs | Backend, frontend and data can move at the same time |

## 11. What we left out and why

### Rejected

| Idea | Why not |
|---|---|
| A chatbot | It doesn't do the work. Our AI prepares drafts inside the screens |
| Owner-first product | The market already has these. Our gap is the accountant |
| Invoice photos as the main product | Others in Kosovo already do this. It stays a feature |
| Period locks that only warn | The pattern accountants complain about most |
| Deleting posted entries | Breaks accounting rules and the hash chain |
| A desktop program | Harder to ship and update, and useless on a phone |
| Calling the database directly from the browser | Accounting logic must stay on the server |
| Vercel's free plan | See section 10 |
| Filing directly with ATK | ATK's EDI has no public API that we know of. Kontix prepares, and the accountant files |
| Row of identical KPI tiles on the firm home | Replaced by the deadline bar, which shows more |
| Shadows, blurred backdrops, uppercase labels | The template look we decided against |
| Floating action button | The keyboard and `Ctrl K` already cover it |

### Postponed: good ideas for after tier 1

| Idea | Why it waits |
|---|---|
| Client in the URL (`/c/{id}/…`), so each tab keeps its client | Foundation of the real app, not needed in the prototype |
| Debit and credit closing balance columns in the trial balance | Depends on the format the lecturer or ATK expects |
| Plain income statement for the owner | Needs a new view. The summary covers the basics |
| Import wizard with column mapping | A big multi-step screen |
| Saved views and filter chips | Needs a shared filter component |
| Aging columns (0–30, 31–60, over 60 days) | Tier 2 improvement to partners |
| Partner page and statement of account | Needs invoices and payments first |
| Duplicate detection in new documents | Needs real document data |
| Catching double imports and undoing an import | Needs real import data |
| Rule editor for reconciliation | Needs rules to exist first |
| Cash count by banknote | Not needed for the core |
| Chart of accounts templates per business type | Comes after one good chart exists |
| Questions on any object, with email or Viber alerts | Starts with bank lines |
| Weekly email to the owner | Many owners won't open the app, but this needs email first |
| Email address per client for documents | Needs inbound email |
| Full English translation of data | The real app uses translation files |
| Partial period lock (sales closed, purchases open) | A business rule to decide |
| Report of changes after reopening a period | Needs the reopen flow |
| Two-person approval to reopen a period | Needs the reopen flow |
| Per-client AI on/off | Needs AI settings |
| Search prefixes and Alt to show shortcuts | Small polish for later |
| Printed reports with a full header | Part of the PDF export work |
| Two-factor sign-in | Important, but after basic auth |

### Known limits of the prototype

- All clients show Furra Dardania's sample numbers.
- What you do in the prototype resets on reload, apart from the theme, language, density and menu pin.
- Actions don't appear in the audit trail.
- Some buttons only show a message.
- English covers the menu, titles, columns, statuses and dialogs. Row data stays in Albanian.
- "Hap pagat" has no page, because payroll is in tier 3.

## 12. Open questions

### For the lecturer and Lorent

1. Which modules are the minimum for the project to be complete?
2. How is it graded, and what is the final deadline?
3. Is our stack fine, or is a specific one required?
4. Which reports and VAT books must match the official ATK format exactly?
5. Which trial balance layout is expected: separate debit and credit balances, or signed balances?
6. Does a sale to a private person need a buyer NUI in the sales book?
7. What is the correct name and form of a correcting invoice, and which fields must an invoice have?
8. How does electronic fiscalization affect invoices?

### For 2–3 practising accountants

1. Thousands separator: a space (`1 234,56`) or a dot (`1.234,56`)? It stays a setting until then.
2. Words: "Vulos" or "Mbyll" for sealing, "pajtim" or "rakordim" for reconciliation?
3. Does an ATK deadline on a weekend or holiday move to the next working day?
4. Is a required EDI confirmation number realistic, or is it sometimes not available right away?
5. Which VAT rate applies to specific products, such as cakes for events?
6. Are client identity colours useful, or noise?

### For the team

1. Confirm the name Kontix.
2. "Klientët" means both the firm's companies and a company's customers. Do we rename one?
3. "Konto" or "Llogaria": one word everywhere, or one for the code and one for the object?
4. Are automatic VAT lines editable, or only through the VAT code?
5. Does dark mode ship in version 1?
6. Who may seal in single-company mode?
7. Should "Prano të gjitha" cover rule-based matches, or only exact matches?
8. Should posting into the previous open month need a second click?
9. Do we want the partial period lock?
10. Does the owner see questions in the app, or also by Viber or email?
11. In English, do amounts and dates keep the Kosovo format?

## 13. Who builds what, and in what order

**Foundation week, due Sunday 8 November 2026, 18:00 (#49)**

| Pair | Who | Task |
|---|---|---|
| Backend and database | Genti | Project setup (#50, done), architecture (#51) |
| | Arianiti | Database schema and first migrations (#52) |
| Frontend | Alberti | App shell and SQ/EN (#53) |
| | Albatriti | Shared UI components (#54) |
| Data | Edoniki | Chart of accounts and Kosovo rules sheet (#55) |
| | Learti | Demo companies and one month of data (#56) |

**Proposed order after that.** Each step is a working slice, from the database to the screen, with one owner:

1. Sign-in, companies and roles
2. Chart of accounts and journal posting, the core of everything
3. Partners
4. Invoices and VAT
5. Bank and reconciliation
6. Reports
7. Periods, sealing and VAT filing
8. Import and export
9. Owner summary and documents
10. Tier 2 features, starting with the hash chain and the auditor mode

The sprints and module owners are not decided yet.
