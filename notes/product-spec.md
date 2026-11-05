# Kontix: Product Specification

> **Last updated:** 2026-11-05 (version 2, after the professor's feedback)
> The complete description of what we are building: every user, flow, menu and decision, what we left out and why, and the build plan.
> The prototype is live at https://vocadev.github.io/UMIB-Kontabiliteti-CashCode/ (`design/index.html`). It shows version 2: switch between Freelance, Biznesi im, CEO i klientit and Admin i platformës with the **Prototip** button (bottom right).

**How to read the status of a feature**

- **Tier:** 1 = must ship, 2 = what makes it stand out, 3 = if there is time. We finish tier 1 before tier 2.
- **Prototype:** Yes = you can click it today, Part = only partly shown, No = described here only.
- The real app at https://kontix.onrender.com has the project setup and the app shell so far. Everything below still has to be built.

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
13. [The build plan](#13-the-build-plan)

## 1. The product in short

**Kontix** (working name, the team still confirms it) is a web accounting system where **AI does most of the routine work, so the books need as few people as possible, ideally one.** "CashCode" is the name of the team.

The professor's direction (5 November 2026): a website where the user chooses how they work, and AI that minimises manual work, so that:

1. **One freelance accountant can keep the books of many companies alone**, without a team of assistants.
2. **A business owner who is not an accountant can keep the books of their own business**, without hiring anyone.

Both run on the same engine: real double-entry books, the same database, the same rules. Only the screens and the language differ.

**The problems it solves**

- Desktop ERPs in Kosovo are slow, cluttered and hard to learn, and they need an accountant for every step.
- Most of an accountant's time goes into retyping documents and matching bank lines, not into accounting.
- Small business owners pay an accountant for routine work, or keep no proper books at all.
- Errors like a duplicate invoice, a wrong VAT rate or a missing NUI are found late, sometimes after filing.
- Owners only see their numbers when the accountant sends them a report.

**The four pillars**

1. **AI does the routine work.** It reads documents, picks the account and VAT, matches the bank and checks the month. A person only approves.
2. **Excellent UI/UX.** Calm and clean. An accountant is productive on day one, and an owner never sees a debit or a credit unless they want to.
3. **No AI slop.** AI works inside the screens. It is never a chatbot, always says why, and never posts by itself.
4. **Enterprise grade.** Correct double-entry, immutable posted entries, a tamper-evident hash chain, an audit log, roles.

## 2. Users, modes and permissions

### The two working modes, chosen at sign-up

On the website, a new user picks one of two buttons. The choice decides their screens. It can be changed later in the settings.

| | **Freelance** ("Jam kontabilist") | **Own business** ("E mbaj vetë biznesin tim") |
|---|---|---|
| Who | A professional accountant | A business owner, not an accountant. Any size, VAT-registered or not |
| Companies | Many clients | One company |
| Language on screen | Accounting: accounts, entries, debit and credit | Plain words: money in, money out, who owes me, what I owe |
| What the AI does | Prepares the routine work for every client. He approves in bulk | Does the accounting. The owner answers short questions |
| Home page | All clients and their deadlines | The business summary (the CEO dashboard) |
| The books underneath | Real double-entry | The same real double-entry. **Pamja e kontabilistit** (accountant view) shows it |

### The other views

| View | Who | What they do |
|---|---|---|
| **CEO dashboard** ("Përmbledhja") | The owner of a company. In freelance mode, the freelancer's client. In own-business mode, the user himself | Sees income, expenses, profit, cash, who owes him and what he owes. Sends documents and answers questions. Read only for the books |
| **Platform admin** | Us, the Kontix team | Manages users and companies and watches the system. **Can't see anyone's books** |

**The auditor mode is removed.** The whole point is that one person plus the AI does both the accounting and the checking. The hash chain, "Verifiko tani" and the automatic checks stay, and they are available to the accountant and the owner themselves. If someone outside ever has to look (a bank, ATK, an external auditor), the tier 2 **inspector link** gives them time-limited, read-only access without an account. Large companies need it, because the law requires them to have an external audit.

### How the two modes meet

- **The freelancer invites the CEO.** From a client's page: "Fto pronarin". The CEO gets the dashboard of his own company, sends documents and answers questions. The freelancer no longer sends reports by hand.
- **The owner invites an accountant.** In own-business mode: "Fto kontabilistin". The accountant's Kontix account (freelance mode) now lists this company. He checks the month, fixes what the owner couldn't, and seals it. The owner keeps working as before.

This is the strongest part of the product: one owner doing his own books with a freelancer checking them once a month replaces an accountant doing everything by hand.

### Roles in a company

Every user has one role per company:

| Role | Who gets it |
|---|---|
| `admin` | The freelancer, for each client he creates. The owner, for his own business |
| `accountant` | An accountant invited into an own business |
| `owner` | A CEO invited by the freelancer |

The **style of the screens** (accounting or plain words) comes from the user's choice at sign-up, not from the role. A firm with employees and assistants is tier 3.

### Permissions

| Action | `admin` | `accountant` | `owner` |
|---|---|---|---|
| See the books and reports | Yes | Yes | Dashboard and reports |
| Send documents | Yes | Yes | Yes |
| Create and edit drafts | Yes | Yes | No |
| Approve and post (also invoices and bank matches) | Yes | Yes | No |
| Reverse a posted entry (Storno) | Yes | Yes | No |
| VAT filing steps | Yes | Yes | No |
| Seal a month | Yes | Yes | No |
| Reopen a sealed month | Yes, logged. An invited accountant is told | No | No |
| Answer questions | Yes | No | Yes |
| Invite users | Yes | No | No |
| Verify the books | Yes | Yes | Yes |
| Company settings | Yes | No | No |

## 3. How everything works: the main flows

### Signing up

1. The website (`/`) explains Kontix in one screen and shows two buttons: **"Jam kontabilist"** and **"E mbaj vetë biznesin tim"**.
2. Sign-up asks for name, email and password.
3. **Freelance:** the practice name (shown on reports and invitations), then **Klient i ri** for the first client.
4. **Own business:** the company in four short questions: name and NUI, the kind of business, "Are you VAT-registered?", and the opening balance of the bank account. The chart of accounts and the plain-language categories are filled in from a template for that kind of business.

### From a document to a posted entry

This is the flow the AI saves the most time on.

1. A document arrives: the owner photographs it, someone uploads a PDF, or a file is imported.
2. The AI reads the supplier, NUI, date, number, amounts and VAT, and prepares a balanced **draft**, with the account and the VAT rate picked from the partner's history and the company's categories.
3. The draft is sorted into one of three groups, like the bank lines:
   - **Të sigurta** (safe): every field is read with high confidence, the partner is known and the amounts add up.
   - **Kërkojnë vendimin tuaj** (need your decision): something is uncertain, for example a new supplier or a total that doesn't match the lines.
   - **Pyet pronarin** (ask the owner): only the owner knows, for example what a purchase was for.
4. **Freelance:** the drafts of all clients land in **Për miratim**. He reviews the uncertain ones, then approves all the safe ones of a client, or of all clients, with one click. Undo is available for 5 seconds.
5. **Own business:** each draft becomes one short question on the summary page: "Fatura e qirasë për tetor, 120,00 € nga Prona SH.P.K.?" with **Po** (yes) and **Ndrysho** (change). The owner never sees accounts unless he opens the accountant view.
6. Approving calls the posting function: debit = credit, the date is in an open month, the hash is written and the balances update. From now on it can't be changed.

### Status of a journal entry

**Draft → Postuar → E pajtuar → E vulosur** (draft, posted, reconciled, sealed).

- A draft never affects any balance or report.
- A posted entry is read-only forever. A mistake is corrected with **Storno**, a new entry with debit and credit swapped, in an open month.

### The posting date guard

The date on an entry decides its month.

| Date typed | What happens | Post |
|---|---|---|
| Current open month | Nothing special | Allowed |
| Previous month, still open | A warning explains the effect on VAT | Allowed, with warning |
| A sealed month | The message names who sealed it, suggests reversing, and offers the first open day | Blocked |
| Wrong year | "Did you mean 20.10.2026?" | Blocked |
| Next month | A warning that it goes into the future period | Allowed, with warning |
| Further ahead, or not a real date | A clear message | Blocked |

In own-business mode the messages are in plain words: "Tetori është mbyllur. Kjo shpenzim do të regjistrohet në nëntor."

### Sales invoices

1. **Freelance:** the invoice form with lines, VAT per line and the printed preview.
2. **Own business:** "Lësho faturë" (issue an invoice): customer, what was sold, quantity, price. VAT is added by itself if the company is VAT-registered. The PDF can be downloaded or sent.
3. Posting the invoice writes the entry: receivable, revenue, VAT.

### Bank reconciliation

1. The bank statement is imported (Excel or CSV).
2. Each line is compared with the books, by rules first and by the AI for what the rules can't match, and sorted into the same three groups: safe, need your decision, ask the owner.
3. **Prano të gjitha** accepts all safe matches at once, with undo. The others are accepted one by one.
4. The equation at the top must end at zero: **books + unreconciled = bank**.
5. **Own business:** the same lines appear as questions: "450,00 € dalje më 12.10, për çfarë ishte?" with suggested answers ("Qiraja", "Rryma", "Furnitor: ...", "Tjetër").

Rule: a bank line reaches the books only through reconciliation. It is either reconciled or not in the ledger, never both.

### Questions to the owner

1. The accountant, or the AI, asks about a bank line or a document. The line shows "waiting for a reply".
2. The CEO sees "Kontabilisti ka N pyetje për ju" at the top of his dashboard and answers there.
3. The answer appears on the line, and the accountant finishes it.
4. The freelancer's client list shows what each client still owes as "Pret përgjigje nga klienti".

This replaces chasing owners by phone and Viber.

### The CEO dashboard

- Income, expenses, profit and cash, compared with the same days of last month, with a chart that switches between them.
- Who owes him and what he owes, with due dates.
- Open questions at the top.
- **Sealed months are final:** "Kontrolluar nga kontabilisti ✓".
- **The current month is live, with a note:** "Ende pa u kontrolluar, shifrat mund të ndryshojnë". The owner always sees something, and the accountant is never blamed for numbers he hasn't checked yet.

### VAT filing, in four steps (VAT-registered companies only)

1. **Kontrollo librat:** fix the problems, such as invoices without a supplier NUI.
2. **Eksporto për EDI:** download the sales and purchase books.
3. **Dorëzo në EDI:** the user files on ATK's site. Kontix doesn't file for you.
4. **Paguaj dhe ruaj:** the EDI confirmation number is required, and it is saved.

The only primary button is always the next step. In own-business mode, each step has a one-line explanation of what it means.

### Month-end close

1. The close checklist shows sales, purchases, bank, VAT and the trial balance. In own-business mode it is plain: "Të gjitha faturat janë regjistruar", "Banka përputhet", "TVSH-ja është dorëzuar".
2. **The automatic checks run before sealing:** duplicate invoices, wrong VAT rates, missing NUIs, entries outside working hours, round amounts. Each problem links to the page that fixes it. These checks replace the auditor.
3. **Vulos** unlocks only when every item is done. If it can't, the reason is written next to the button.
4. Months close in order. October can't be sealed while September is open.
5. Sealing requires a written reason, which is filled in from the VAT confirmation, and stores a **checkpoint hash** for that month.

After sealing, nothing can be posted into that month. Reopening is only for `admin`, needs a reason, and is logged.

### Proving the books weren't changed

1. Every posted entry stores a SHA-256 hash of its data plus the hash of the previous entry. This makes a chain, per company.
2. **Verifiko tani** recalculates the whole chain and compares it. The accountant and the owner can both run it.
3. If even one cent in the past was changed, that entry and every entry after it are marked as broken.
4. Anyone can check the result with any SHA-256 tool, so nobody has to trust us.

### Platform admin

1. Lists of users and companies, with sign-up date, mode and last activity.
2. Change things on a user's account when needed: block or unblock, resend an invitation. Which other changes the admin may make is decided later.
3. Background jobs: queued, running, failed, with the error.
4. AI usage per company: documents read, cost.
5. **No access to anyone's books or other confidential data.** Support with the books (tier 2) needs time-limited permission from the user, and it is logged.

## 4. The rules that are never broken

**Accounting**

1. Double-entry: every entry has at least 2 lines, and total debit equals total credit.
2. Money is never a float (`NUMERIC(18,2)` in the database, integer cents in TypeScript).
3. Posted entries are immutable. Mistakes are fixed with a reversing entry.
4. Only the core ledger writes journal entries.
5. Every line uses a valid account. Nothing is posted into a sealed month.
6. VAT rates are configuration, with a start date, not constants.

**AI**

1. AI never posts. A person approves every draft, either one by one or a group of safe ones at once.
2. In own-business mode, the owner's "Po" is the approval.
3. It isn't a chatbot. Every proposal says why.

**Architecture**

1. Accounting logic runs on the server. The browser never touches ledger tables.
2. Posting is one transaction: all of it succeeds or none of it does.
3. Every business table has a `company_id`, protected by Row Level Security.
4. Reports read precomputed balances, not millions of lines.
5. Slow work runs as background jobs.

## 5. Every menu and page

### The website (public)

| Page | What it does | Tier |
|---|---|---|
| **Ballina** (`/`) | One screen: what Kontix is, the two buttons | 1 simple, 2 full landing page |
| **Regjistrohu** | Sign-up with the mode choice | 1 |
| **Kyçu** | Sign in, forgotten password | 1 |
| **Ftesa** | Accepting an invitation from a freelancer or an owner | 1 |

### Always visible in the app

| Element | What it does |
|---|---|
| **Sidebar** | Pinned at 232 px, or a 52 px icon rail that opens on hover. Pin button or `Ctrl \`. The choice is remembered |
| **Your name** | Bottom of the sidebar, with your initials. It opens Cilësimet, which has no menu item |
| **Client switcher** | Freelance only. Shows the open client with its colour dot. `Ctrl Shift K` opens search and recent clients |
| **Search** | `Ctrl K` finds pages, clients, partners, accounts and actions |
| **Period chip** | "Periudha tetor 2026 · shtatori pa mbyllur". Warns about an older open month and opens a month grid |
| **Theme** | Moon and sun icon. Light is the default |
| **SQ/EN** | Language switch. Albanian is the default |
| **?** | Lists the keyboard shortcuts |

**Keyboard shortcuts** (mostly for the freelancer)

| Where | Keys |
|---|---|
| Anywhere | `Ctrl K` search, `Ctrl Shift K` change client, `Ctrl \` menu, `?` shortcuts, `Ctrl Z` undo the last action |
| Go to | `G` then `H` home, `A` to approve, `J` journal, `I` invoices, `B` bank reconciliation, `T` VAT, `R` reports |
| Lists | `J` / `K` move, `Enter` open, `X` select, `/` search |
| Journal entry | `N` new, `Enter` next field, `=` fill the difference, `Ctrl Shift D` copy from above, `F2` new line, `Ctrl Enter` post |

### Sidebar by view

- **Freelance, firm level:** Klientët, Për miratim, Dokumentet e reja.
- **Freelance, inside a client:** Puna e sotme, Regjistrimet, Faturat, Partnerët, Banka dhe arka, Pajtimi bankar, TVSH dhe librat, Raportet, Plani kontabël, Periudhat, Import dhe eksport, Historia e ndryshimeve, Verifikimi i librave.
- **Own business:** Përmbledhja, Dokumentet, Shitjet, Shpenzimet, Banka, Muaji, Raportet, Kontabilisti. With **Pamja e kontabilistit** on, the accountant pages are added below.
- **CEO of a freelancer's client:** Përmbledhja, Faturat, Raportet, Dërgo dokumente.
- **Platform admin:** Përdoruesit, Kompanitë, Punët në sfond, Përdorimi i AI-së.

### Freelance: firm level

**Klientët (firm home).** Tier 1, Prototype: Yes.
Answers "which client needs me today?".
- **Deadline bar:** a time line with a marker for each ATK deadline, and a card for each with days left and progress. A deadline on a weekend moves to the next working day, and the card says why.
- **Client table:** next deadline, VAT status, drafts to approve, unreconciled lines, open questions, close progress. One row per client, sorted by the next deadline.
- **Filters:** all, due today, with drafts to approve, unreconciled, waiting for the client, and search by name or NUI.
- **Client panel:** clicking a row shows the client's balances, open questions and close checklist, with a button to open that client.

**Për miratim (to approve).** Tier 1, Prototype: Yes.
**The page that makes one person enough for many companies.** Everything the AI prepared, from documents, bank lines and imports, for all clients:
- Grouped by client, then by safe, need your decision, ask the owner.
- **Mirato të sigurtat** approves all safe items of a client, or of every client, with one click and undo.
- Opening an item shows the document and the draft side by side, with the AI's fields marked and the reason written out.

**Dokumentet e reja (new documents).** Tier 1, Prototype: Yes.
Everything clients sent, with tabs: being read, ready, posted, rejected.

**Shqyrto dokumentin (review a document).** Tier 1, Prototype: Yes.
Three panes: the document with the fields the AI read highlighted, the draft entry, and the actions.

**Klient i ri (new client).** Tier 1, Prototype: Yes.
Four steps: company data (with "VAT-registered?"), chart of accounts from a template, opening balances, inviting the owner. It can be left and continued later.

### Freelance: inside a client

**Puna e sotme (today's work).** Tier 1, Prototype: Yes.
A short task list with due dates and one action each, plus today's balances and recent entries.

**Regjistrimet (journal).** Tier 1, Prototype: Yes.
All entries, grouped by week, with status tabs, search, and who or what created each one (a person, an invoice, the bank, the AI).

**Regjistrimi (journal entry).** Tier 1, Prototype: Yes.
- Header: date, period, document, description. The period follows the date.
- Lines: account (type a code or name), partner, description, VAT, debit, credit.
- Choosing 8% or 18% adds the VAT line automatically.
- Totals and the difference update live. Post stays blocked until the difference is 0,00, and the reason is written next to the button.
- **"Postohet në ● Furra Dardania · tetor 2026"** sits next to Post.
- After posting: read-only, with the hash, Storno and Print.

**Faturat, Fatura (invoices).** Tier 1, Prototype: Yes.
Sales and purchase tabs, status filters, search. Overdue invoices are red. A posted invoice is frozen and can only be corrected with a correcting document.

**Partnerët (partners).** Tier 1, Prototype: Yes.
Customers and suppliers with NUI, city, open invoices and balance. Private persons are marked "Person fizik", not as an error.

**Banka dhe arka (bank and cash).** Tier 1, Prototype: Yes.
One card per account, with the balance in the books, the balance at the bank, and the lines left to reconcile.

**Pajtimi bankar (bank reconciliation).** Tier 1, Prototype: Yes.
See section 3. Actions per line: accept, accept partly, create the entry, find another, create a rule, ask the owner.

**TVSH dhe librat (VAT and books).** Tier 1, Prototype: Yes.
The 4-step filing, the key VAT figures, the sales book, the purchase book, and a summary for EDI with a copy button next to each value. Hidden for companies that aren't VAT-registered.

**Raportet (reports).** Tier 1, Prototype: Yes.
Trial balance, income statement, balance sheet, account card. PDF and Excel export. Only posted entries count.

**Plani kontabël (chart of accounts).** Tier 1, Prototype: Yes.
All accounts with code, name and type. A used account can only be deactivated, never deleted.

**Periudhat (periods).** Tier 1, Prototype: Yes.
The close checklist with the automatic checks, and a table of all months with status, who sealed them, when, why, and the checkpoint hash.

**Import dhe eksport.** Tier 1, Prototype: Yes.
Upload a file, see the rows and errors before anything is saved, download templates. Exports: VAT books, trial balance, financial statements, all entries.

**Historia e ndryshimeve (audit trail).** Tier 1, Prototype: Yes.
Every action by every user and by the AI, with time and object. It can't be deleted.

**Verifikimi i librave (books verification).** Tier 2, Prototype: Yes.
The hash chain check and the data behind each hash. Also open to the owner.

**Cilësimet (settings).** Tier 1, Prototype: Yes.
Opened from your name. Tabs: users and invitations, company (with VAT registration), VAT rates, categories, language and formats, mode.

### Own business

**Përmbledhja (summary).** Tier 1, Prototype: Yes.
The home page. First **"Kërkon vëmendjen tuaj"**: the AI's short questions about documents and bank lines, each with **Po** and **Ndrysho**, and the next deadline in plain words ("Deri më 20 nëntor: TVSH-ja e tetorit"). Then the CEO dashboard (section 3).

**Dokumentet (documents).** Tier 1, Prototype: Yes.
A big **Fotografo** button for phones, file upload, and every document with its status: being read, waiting for you, recorded.

**Shitjet (sales).** Tier 1, Prototype: Yes.
"Lësho faturë", the list of issued invoices, and **Kush më ka borxh** (who owes me), with a reminder button for overdue ones.

**Shpenzimet (expenses).** Tier 1, Prototype: Yes.
Every expense by category (Qiraja, Rryma, Furnitorët, Pagat, Tjera), and **Çka kam për të paguar** (what I owe), with due dates.

**Banka (bank).** Tier 1, Prototype: Yes.
Import the statement. The AI matches what it can, and the rest become questions on the summary page. The bank balance and the books' balance side by side.

**Muaji (the month).** Tier 1, Prototype: Yes.
The close checklist in plain words, the automatic checks, the VAT steps with explanations (if VAT-registered), and **Mbyll muajin**.

**Raportet (reports).** Tier 1, Prototype: Yes.
A plain profit and loss ("Të ardhurat, Shpenzimet, Fitimi") and a plain balance ("Çka kam, Çka kam borxh"), with **Shpjego** on every number. The official statements are one click away for the accountant or ATK.

**Kontabilisti (your accountant).** Tier 1, Prototype: Yes.
"Fto kontabilistin", and if one is invited: what they checked, what they fixed, and their questions.

**Pamja e kontabilistit (accountant view).** Tier 1, Prototype: Part (always shown as a menu group).
A switch in the settings. It adds the accountant pages (journal, chart of accounts, account card) for someone who wants to see or learn the real books.

### CEO of a freelancer's client

**Përmbledhja** (the CEO dashboard), **Faturat** (read only), **Raportet** (plain), **Dërgo dokumente** (Fotografo and upload). Tier 1, Prototype: Yes.

### Platform admin

**Përdoruesit, Kompanitë, Punët në sfond, Përdorimi i AI-së.** Tier 1 for users, companies and jobs. Tier 2 for AI usage and support access. Prototype: Yes.

## 6. All features and their status

### Core

| Feature | Tier | Prototype |
|---|---|---|
| Website with the mode choice, sign-up, sign-in, invitations | 1 | No |
| Freelance mode: many clients, firm home, client switcher | 1 | Yes |
| Own-business mode: plain screens over the same books | 1 | Yes |
| CEO dashboard (in both modes) | 1 | Yes |
| Roles and permissions (`admin`, `accountant`, `owner`) | 1 | Part |
| Inviting the owner, inviting the accountant | 1 | Part |
| Client onboarding, and own-business onboarding from a template | 1 | Part |
| Chart of accounts, plus plain-language categories | 1 | Part |
| Journal entries, posting, reversing | 1 | Yes |
| Posting date guard | 1 | Yes |
| Partners with NUI | 1 | Yes |
| Sales and purchase invoices with VAT, and non-VAT companies | 1 | Yes |
| Bank and cash | 1 | Yes |
| Bank reconciliation with rule-based matching | 1 | Yes |
| Reports: trial balance, balance sheet, income statement, account card, plain P&L | 1 | Yes |
| VAT books and 4-step filing | 1 | Yes |
| Month close with checklist and sealing | 1 | Yes |
| Excel/CSV import, Excel/CSV/PDF export | 1 | Part |
| Audit trail | 1 | Yes |
| Deadline bar with the weekend rule | 1 | Yes |
| Platform admin: users, companies, jobs | 1 | Yes |
| Search, keyboard shortcuts | 1 | Yes |
| SQ/EN, light and dark theme | 1 | Yes |

### AI: the core of version 2

| Feature | What it does | Tier | Prototype |
|---|---|---|---|
| Document reading | A photo or PDF becomes a balanced draft with the account and VAT picked | 1 | Part |
| Three groups for every draft | Safe, need your decision, ask the owner | 1 | Yes |
| Bulk approval | Approve all safe items of a client, or of all clients | 1 | Yes |
| Plain-language questions | In own-business mode, each draft is one yes or change question | 1 | Yes |
| Automatic checks before sealing | Duplicates, wrong VAT, missing NUI, odd hours, round amounts | 1 | Yes |
| AI bank matching | Matches the lines the rules can't | 2 | Part |
| Learns from corrections | A corrected draft becomes a rule for next time | 2 | No |
| Import agent | A messy Excel becomes drafts, with unsure rows flagged | 2 | Part |
| Explain this number | Plain-language breakdown of any figure | 2 | Part |
| Monthly summary for the owner | One page in Albanian, written from the books | 2 | No |
| Recurring rules | A rule the user made ("rent, every month") prepares the draft by itself | 2 | No |

### What else makes it stand out

| Feature | What it does | Tier | Prototype |
|---|---|---|---|
| Tamper-evident ledger | Proves the books weren't changed, for the accountant and the owner | 2 | Yes |
| Questions to the owner | Replaces chasing owners by phone | 1 | Yes |
| Month readiness score | One percentage per client for how ready it is for ATK | 2 | Part |
| Support access for the platform admin | Time-limited, given by the user, logged | 2 | No |
| Full landing page | For the presentation | 2 | No |
| Time machine | See the books exactly as they were on any past date | 3 | No |
| Notes on everything | Comments on any entry, invoice or period | 3 | No |
| Inspector link | Time-limited read-only link with an access log, for a bank, ATK or an external auditor. Large companies need it for their legal audit | 2 | No |
| Firm with employees | Several accountants and assistants in one office | 3 | No |
| Moving a company to another accountant | The owner takes his books to a new freelancer | 3 | No |
| What-if sandbox | Try entries in a draft copy of the books | 3 | No |
| NUI check against ARBK | Warns about closed or unknown businesses | 3 | No |
| Import from legacy ERPs | Moves an office's old data in | 3 | No |
| Payroll, inventory, fixed assets | The accounting side of each | 3 | No |
| PWA install | Install the web app on a phone or laptop | 3 | No |

## 7. AI: what it does and doesn't do

**What it does**

| Job | Mode | Tier |
|---|---|---|
| Reads documents: supplier, NUI, date, number, amounts, VAT | Both | 1 |
| Picks the account, the category and the VAT rate, from the partner's history and the company's categories | Both | 1 |
| Sorts every draft into safe, need your decision, ask the owner | Both | 1 |
| Turns each draft into one plain question for the owner | Own business | 1 |
| Runs the checks before sealing and explains each problem | Both | 1 |
| Matches the bank lines the rules can't | Both | 2 |
| Learns from corrections | Both | 2 |
| Turns a messy Excel into drafts | Both | 2 |
| Explains any number, and writes the monthly summary | Both | 2 |

**What "safe" means.** A draft is safe only when every field was read with high confidence, the partner is known, the account and VAT follow the partner's history or a rule, and the amounts add up. Anything new or unusual is never safe. The thresholds are set in the Python service and tested on a set of sample documents (section 13).

**The rules**

1. AI never posts. A person approves every draft, one by one or a group of safe ones.
2. It isn't a chatbot.
3. Every proposal says why ("Shuma dhe numri i faturës përputhen", "E njëjta kategori si 6 faturat e fundit nga ky furnitor").
4. It never proposes an unbalanced draft. If it can't balance one, it says why.
5. Fields read by the AI are marked, and the source is one click away.
6. Everything is logged and can be undone.
7. It runs in the Python service, whose database role can't write to the ledger.

## 8. Technical design

| Part | Choice | Why |
|---|---|---|
| Website, UI and server | Next.js + TypeScript | One app for the public site and the product, one language |
| Database, auth, files | Supabase (PostgreSQL) | Transactions, constraints and exact decimals. We can move to any PostgreSQL host later |
| AI and import | Python (FastAPI), small service | Best tools for AI and messy files |
| Hosting | Render | Deploys from `main`, and accepts commits from the whole team on a private repo |
| App type | Web app, PWA later | Works on any laptop or phone. Owners will mostly use a phone |

The architecture is in `notes/architecture.md`, and the tables in `notes/database.md`.

**Scaling.** One well-indexed PostgreSQL server handles about 25 million journal lines a year. To grow: more app copies, read replicas, a hash chain per company, tables partitioned by year, and point-in-time backups. Details are in `notes/project-idea.md`.

## 9. Design rules

**Look**

- Calm and premium, with Mercury's product UI as the main reference.
- Logo colours: navy `#13254A`, and gold `#B8891C`. Navy is the primary colour. Gold is only for the brand, the active menu icon and sealed periods.
- IBM Plex Sans. Soft surfaces, rounded buttons, 8 px inputs and 12 px cards.
- Colour means something: red = problem, amber = soon, green = money in or matched.
- **Never:** coloured left-border stripes, gradients, glow, purple, cards inside cards, decorative icons.

**Freelance screens:** tables with hairlines only, grouped rows, a totals row with the accountant's double underline, right-aligned amounts, smaller cents, and a blank or dash for empty cells. Keyboard first.

**Own business and CEO screens:** cards and short lists, big touch targets, plain words, and no accounting terms unless the accountant view is on. They are designed for a phone first.

**Life on the screen, with real information:** partner avatars, file-type badges, progress bars, a greeting with the date.

**States:** every page has loading, empty, error and success states. A disabled button always says why.

**Undo first:** a confirmation dialog only for posting a batch, sealing or reversing, and it names exactly what will happen.

**Language:** Albanian is the default, in formal "ju". Formats: comma decimal, `dd.MM.yyyy`, 24-hour time.

## 10. Decisions and why we made them

| Decision | Why |
|---|---|
| **Two working modes, chosen at sign-up: freelance and own business** | The professor's direction: one person runs many companies, or a non-accountant runs his own |
| **AI moves into tier 1** | Minimising manual work is the product now, not an extra |
| **The auditor mode is removed** | The accountant plus the AI's checks replace the auditor. The hash chain stays as proof |
| **The "company accountant" mode is replaced by own business** | An accountant with one company uses freelance mode with one client |
| **The CEO dashboard exists in both modes** | The freelancer doesn't report by hand, and the owner always sees his numbers |
| **The current month is live on the dashboard, marked as not checked** | The owner sees something, and the accountant isn't blamed for unchecked numbers |
| **Three roles: `admin`, `accountant`, `owner`** | Enough for one person per company. A firm with employees is tier 3 |
| **The style of the screens comes from the sign-up choice, not the role** | The same books, two languages |
| **The platform admin can't see the books** | Client data belongs to the client. Support access is given by the user and logged |
| **Own business is for every company: small and large, VAT-registered or not** | The TeamLead's decision. The menus and the month checklist adapt to the company's VAT registration and size |
| **The inspector link moves to tier 2** | Large companies must have an external audit, so the auditor needs read-only access without the removed auditor role |
| **Same app for the website and the product** | One deploy, one login, no second project |
| Web app, not a desktop program | Works anywhere, no installation, one version for everyone |
| PostgreSQL through Supabase | Accounting needs transactions and exact numbers. No lock-in |
| Python only as a small service | Best for AI and messy files, but a second language must stay small |
| Render instead of Vercel | Vercel's free plan doesn't accept teammates' commits on a private repo |
| Scope in three tiers | There is always a working system, and we can stop at any tier |
| AI only drafts | The person is legally responsible for the books. Trust comes first |
| Posted entries are immutable | The accounting standard, and the base for the hash chain |
| Hash chain per company | Proves immutability, and one company's postings never wait for another's |
| The open client is always visible | Posting to the wrong client is the top complaint in our research |
| Date decides the period | The worst mistake is posting into a closed month, so the system stops it |
| VAT as a 4-step process | "Mark as filed" must not be clickable before the books are clean |
| Months sealed in order | A later month can't be final while an earlier one is open |
| Light theme by default | Reads better at small sizes. Dark is optional |
| Tables for accountants, cards for owners | Each user gets the view that fits how they work |
| Kontix as the name, CashCode as the team | "Konto" is the word every accountant uses daily |
| Everything in English on GitHub, Albanian by default in the app | Professional repo, and the users speak Albanian |
| Work in pairs | Backend, frontend and data can move at the same time |

## 11. What we left out and why

### Removed in version 2

| Idea | Why |
|---|---|
| Auditor mode and the `auditor` role | The accountant and the AI's checks replace it. External access is the tier 2 inspector link |
| "Company accountant" mode | Replaced by own business. An accountant with one company uses freelance mode |
| `assistant` role in tier 1 | One person per company is the goal. It comes back with the tier 3 firm with employees |

### Rejected

| Idea | Why not |
|---|---|
| A chatbot | It doesn't do the work. Our AI prepares drafts inside the screens |
| AI that posts by itself | The person is responsible for the books. Bulk approval gives the same speed |
| Invoice photos as the whole product | Others in Kosovo already do this. It is one part of the flow |
| Period locks that only warn | The pattern accountants complain about most |
| Deleting posted entries | Breaks accounting rules and the hash chain |
| A desktop program | Harder to ship and update, and useless on a phone |
| Calling the database directly from the browser | Accounting logic must stay on the server |
| Filing directly with ATK | ATK's EDI has no public API that we know of. Kontix prepares, and the user files |
| Platform admin reading clients' books | Privacy. Support access must be given by the user |
| Shadows, blurred backdrops, uppercase labels, floating buttons | The template look we decided against |

### Postponed: good ideas for after tier 1

| Idea | Why it waits |
|---|---|
| Debit and credit closing balance columns in the trial balance | Depends on the format the lecturer or ATK expects |
| Import wizard with column mapping | A big multi-step screen |
| Saved views and filter chips | Needs a shared filter component |
| Aging columns (0–30, 31–60, over 60 days) | An improvement to partners |
| Partner statement of account | Needs invoices and payments first |
| Catching double imports and undoing an import | Needs real import data |
| Rule editor for reconciliation | Needs rules to exist first |
| Chart of accounts templates for more business types | Comes after the first templates work |
| Questions on any object, with email or Viber alerts | Starts with bank lines and documents |
| Weekly email to the owner | Needs email first |
| Email address per client for documents | Needs inbound email |
| Partial period lock (sales closed, purchases open) | A business rule to decide |
| Two-person approval to reopen a period | One person per company is the goal |
| Per-client AI on/off | Needs AI settings |
| Two-factor sign-in | Important, but after basic auth |

## 12. Open questions

### For the professor and Lorent

1. Which modules are the minimum for the project to be complete, and how is it graded? What is the final deadline?
2. **The rules for a company that keeps its own books, by size:** which small businesses are not VAT-registered or pay a simplified tax on turnover, and does a medium or large company legally need a certified accountant to sign its financial statements? Own business is for every size, so this decides what the mode shows and when it should tell the owner to invite an accountant.
3. Which reports and VAT books must match the official ATK format exactly?
4. Which trial balance layout is expected: separate debit and credit balances, or signed balances?
5. Does a sale to a private person need a buyer NUI in the sales book?
6. What is the correct name and form of a correcting invoice, and which fields must an invoice have?
7. How does electronic fiscalization affect invoices?
8. Is full UML documentation expected (use case, activity, class, deployment), or are the ER, sequence and state diagrams in `notes/architecture.md` enough?

### For 2–3 practising accountants and 2–3 small business owners

1. Accountants: would you approve a group of safe AI drafts at once, or do you want to see each one?
2. Owners: would you answer one question per invoice on your phone? How many a week is too many?
3. Thousands separator: a space (`1 234,56`) or a dot (`1.234,56`)?
4. Words: "Vulos" or "Mbyll" for sealing, "pajtim" or "rakordim" for reconciliation?
5. Does an ATK deadline on a weekend or holiday move to the next working day?
6. Is a required EDI confirmation number realistic?

### For the team

1. Confirm the name Kontix.
2. "Klientët" means both the freelancer's companies and a company's customers. Do we rename one?
3. Recurring rules (tier 2): may a rule the user made prepare and post a known monthly expense, or does it only prepare the draft?
4. Should the owner of an own business be able to reopen a month his accountant sealed, or only ask for it?
5. Does dark mode ship in version 1?
6. In English, do amounts and dates keep the Kosovo format?

## 13. The build plan

### Now: foundation week, due Sunday 8 November 2026, 18:00 (#49)

| Pair | Who | Task | What version 2 changes |
|---|---|---|---|
| Backend and database | Genti | Setup (#50, done), architecture (#51) | Updated for version 2 |
| | Arianiti | Database schema and migrations (#52) | Roles are `admin`, `accountant`, `owner`. New: account type on the profile, invitations, categories, VAT registration on the company. See `notes/database.md` |
| Frontend | Alberti | App shell and SQ/EN (#53) | The menus follow section 5. "Company accountant" becomes own business. A follow-up issue after the merge |
| | Albatriti | Shared UI components (#54) | Add the card components for the owner screens |
| Data | Edoniki | Chart of accounts and Kosovo rules sheet (#55) | Add the plain-language categories and which account each one uses |
| | Learti | Demo companies and one month of data (#56) | One freelancer with three clients, and one own business |

### After that: the build order

Each step is a working slice, from the database to the screen. Every slice ships the freelance screen first and the own-business screen right after, on the same server functions.

| Step | Slice | Both modes get |
|---|---|---|
| 1 | Website, sign-up with the mode choice, sign-in, companies, roles, invitations | The two onboarding flows |
| 2 | Chart of accounts, categories, journal posting, the hash chain | The core of everything |
| 3 | Partners, sales and purchase invoices, VAT | "Lësho faturë" for the owner |
| 4 | **Documents and AI reading: drafts, three groups, Për miratim, bulk approval, plain questions** | The heart of version 2 |
| 5 | Bank import, rule matching, reconciliation, questions to the owner | Bank questions for the owner |
| 6 | Reports and the CEO dashboard | Plain P&L and balance |
| 7 | Periods, automatic checks, VAT filing, sealing | "Muaji" for the owner |
| 8 | Import and export | |
| 9 | Platform admin | |
| 10 | Tier 2, starting with AI bank matching, learning from corrections and the monthly summary | |

### Who does what after foundation week

| Pair | Work |
|---|---|
| Genti and Arianiti | Database functions, server actions, roles and invitations, the Python AI service. Genti starts with sign-up, sign-in and sign-out (#66) |
| Alberti and Albatriti | Alberti: the freelance screens. Albatriti: the own-business and CEO screens. Both use the same components |
| Edoniki and Learti | First the public website (#67), after their foundation tasks. Then the AI test set: 50 sample invoices (photos and PDFs) with the correct answers, so we can measure how often the AI is right. Demo data, categories, and testing every slice |

### The prototype

`design/index.html` shows version 2 and is the reference for the look and the logic of all four views: Freelance (with **Për miratim**), Biznesi im, CEO i klientit and Admin i platformës. The auditor mode is gone. The logo in it is still the CashCode mark until the Kontix logo is chosen.
