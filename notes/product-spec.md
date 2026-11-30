# Kontix: Product Specification

> **Last updated:** 2026-11-11 (version 2.1: the improvement plan of 8 Nov and Arianiti's analysis in #73. The owner does all of his accounting alone; the accountant is optional)
> The complete description of what we are building: every user, flow, menu and decision, what we left out and why, and the build plan.
> The prototype is live at https://vocadev.github.io/UMIB-Kontabiliteti-CashCode/ (`design/index.html`). It shows version 2: switch between Freelance, Biznesi im, CEO i klientit and Admin i platformës with the **Prototip** button (bottom right).

**How to read the status of a feature**

- **Tier:** 1 = must ship, 2 = what makes it stand out, 3 = if there is time. We finish tier 1 before tier 2.
- **Prototype:** Yes = you can click it today, Part = only partly shown, No = described here only.
- The real app at https://kontix.onrender.com has the app shell, the shared UI components and, with #76, the test sign-in. The database has its first tables. Everything else below still has to be built.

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
- **The owner may invite an accountant, but doesn't have to.** Lorent's requirement (8 Nov 2026): in own-business mode **the owner does all of his accounting by himself**, including the month close, VAT, salaries, depreciation and the year end. Nothing depends on an accountant. If the owner wants help, "Fto kontabilistin" adds this company to the accountant's Kontix account (freelance mode), and the accountant can check and seal months with him.

The law allows it: the director signs the financial statements of micro and small companies; only medium companies need a certified accountant's signature (Law 06/L-032, art. 8.2). Small and medium companies still attach an independent auditor's review report, or an audit opinion above €4 million of turnover (art. 8.1), so Kontix prepares the files for that auditor.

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
| Reopen a sealed month | Yes, logged. If an invited accountant sealed it and is still a member, he must approve; if he has left, the admin reopens with a reason | No | No |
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

### The owner's eight jobs (tier 1)

What an owner must be able to do alone, without an accountant (improvement plan 1.1). Each job is a short flow in plain words, and the AI does the accounting underneath.

| # | Job | The owner | Kontix |
|---|---|---|---|
| 1 | Daily sales from the cash register | Photographs the Z report | The AI reads the totals by VAT rate and by cash or card, and drafts one entry per day. A day can't be booked twice |
| 2 | Salaries (simple) | Types each person's gross pay | Works out the tax and pension contributions, posts the month's salary entry, and adds the payments to the deadlines. The rates come from ATK: to confirm |
| 3 | Big purchases: depreciation (simple, #81) | Answers "A do ta përdorni këtë për vite?" | Records the asset and spreads its cost over its useful life, straight-line, one entry a month. Useful lives: to confirm |
| 4 | "Kam gabuar" (I made a mistake) | Picks the entry and says what is wrong | The AI explains it, then posts a reversing entry and the correct one together. Nothing is ever edited |
| 5 | The harder VAT cases | Answers plain questions ("A erdhi kjo nga jashtë Kosovës?") | Reverse charge on services bought abroad, import VAT from the customs document, and the quarterly sales and purchase books for companies that aren't VAT-registered |
| 6 | Year end (#82) | Counts the stock and types its value | Closes the year (the result goes to retained earnings), opens the next one, and prepares **the five annual statements** of the law (art. 14.3): balance sheet, income statement, cash flow statement, statement of changes in equity, and notes, each with last year's figures. The books must be closed by the end of the business year (art. 20.1) |
| 7 | Deadlines | Nothing | A calendar of every filing the company must make, by VAT status, from `notes/kosovo-rules.md`. It includes 30 April for the annual statements |
| 8 | "Pse?" (why?) | Taps "Pse?" | Every AI decision shows its reason in plain words: the rule, the supplier's past entries, or how sure the AI was |

### What the AI did ("Çka bëri AI-ja")

A list on the owner's summary page: everything the AI prepared this week and you approved (with **Po**, or with **Mirato të sigurtat** for the safe group), each line with who approved it and when, **Pse?** and **Ndrysho**. The AI never posts. It makes the AI visible, and it is how an owner with nobody to check his work learns to trust it.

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
2. **The automatic checks run before sealing:** duplicate invoices, wrong VAT rates, missing NUIs, entries outside working hours, round amounts. Each problem links to the page that fixes it. These checks replace the review inside the app. The review or audit the law asks for (art. 8) stays.
3. **Vulos** unlocks only when every item is done. If it can't, the reason is written next to the button.
4. Months close in order. October can't be sealed while September is open.
5. Sealing requires a written reason, which is filled in from the VAT confirmation, and stores a **checkpoint hash** and a **month hash** for that month. The electronic signature on the closed books (art. 20.2) comes later.
6. **The VAT lock:** once the month's VAT is filed, no new line with VAT can be posted in it (`KX013`). Lines without VAT, like depreciation, can still be posted until the month is sealed.

After sealing, nothing can be posted into that month. Reopening is only for `admin`, needs a reason, and is logged. If an invited accountant sealed it and is still a member, he must approve.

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
| **Sidebar** | Pinned at 232 px, or a 52 px icon rail that opens on hover or keyboard focus. Pin button or `Ctrl \`. The choice is remembered |
| **Your name** | Bottom of the sidebar, with your initials. In freelance and own-business modes it opens Cilësimet (`/settings`) |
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

Related pages sit under their main item. In the pinned sidebar and phone drawer, the current page opens its submenu. A separate chevron toggles the submenu and opens it as a flyout in the icon rail.

- **Freelance, firm level (Zyra)**
  - Klientët (`/clients`)
  - Për miratim (`/approve`)
  - Dokumentet e reja (`/documents`)
- **Freelance, inside a client (Klienti i hapur)**
  - Puna e sotme (`/today`)
  - Regjistrimet (`/journal`)
    - Plani kontabël (`/chart-of-accounts`)
    - Historia e ndryshimeve (`/audit-trail`)
    - Verifikimi i librave (`/verification`)
  - Faturat (`/invoices`)
    - Partnerët (`/partners`)
  - Banka (heading that opens `/bank`)
    - Banka dhe arka (`/bank`)
    - Pajtimi bankar (`/reconciliation`)
  - TVSH dhe periudhat (heading that opens `/vat`)
    - TVSH dhe librat (`/vat`)
    - Periudhat (`/periods`)
  - Raportet (`/reports`)
  - Import dhe eksport (`/import-export`)
- **Own business (company name)**
  - Përmbledhja (`/business-summary`)
  - Dokumentet (`/business-documents`)
    - Arka ditore (raporti Z) (`/daily-till`)
  - Shitjet (`/sales`)
  - Shpenzimet (`/expenses`)
    - Pagat (`/salaries`)
    - Pajisjet (`/equipment`)
  - Banka (`/business-bank`)
  - Muaji (`/month`)
    - TVSH: raste të veçanta (`/vat-special-cases`)
    - Kam gabuar (`/mistakes`)
    - Afatet (`/deadlines`)
    - Viti (`/year-end`)
  - Raportet (`/business-reports`)
  - Ndihmë nga kontabilisti (Help from an accountant, `/accountant`)
- **Own business, accountant view (Pamja e kontabilistit)**
  - Regjistrimet (`/journal`)
    - Plani kontabël (`/chart-of-accounts`)
    - Verifikimi i librave (`/verification`)
- **CEO of a freelancer's client (company name)**
  - Përmbledhja (`/summary`)
  - Faturat (`/invoices`)
  - Raportet (`/reports`)
  - Dërgo dokumente (`/send-documents`)
  - Verifikimi i librave (`/verification`)
- **Platform admin (Platforma Kontix)**
  - Përdoruesit (`/users`)
  - Kompanitë (`/companies`)
  - Punët në sfond (`/background-jobs`)
  - Përdorimi i AI-së (`/ai-usage`)

The seven own-business pages under Dokumentet, Shpenzimet and Muaji currently use the shared placeholder route.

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
Trial balance, income statement, balance sheet, account card, general ledger with running balances, and the partner ledger. **Every report gets its PDF and Excel export when it is built** (decided 10 Nov 2026). Only posted entries count.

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
The home page. First **"Kërkon vëmendjen tuaj"**: the AI's short questions about documents and bank lines, each with **Po** and **Ndrysho**, and the next deadline in plain words ("Deri më 20 nëntor: TVSH-ja e tetorit"). Then **"Çka bëri AI-ja"**, what the AI prepared this week and you approved, with **Pse?** and **Ndrysho**, and the CEO dashboard (section 3).

**Dokumentet (documents).** Tier 1, Prototype: Yes.
A big **Fotografo** button for phones (a real file input that opens the camera), file upload, and every document with its status: being read, waiting for you, recorded. The Z report of the day is photographed here too.

**Shitjet (sales).** Tier 1, Prototype: Yes.
"Lësho faturë" (it needs a customer), the list of issued invoices, and **Kush më ka borxh** (who owes me), with a reminder button for overdue ones. Each customer opens **the partner page**: their invoices, payments and open balance on one page.

**Shpenzimet (expenses).** Tier 1, Prototype: Yes.
Every expense by category (Qiraja, Rryma, Furnitorët, Pagat, Tjera), and **Çka kam për të paguar** (what I owe), with due dates.

**Banka (bank).** Tier 1, Prototype: Yes.
Import the statement. The AI matches what it can, and the rest become questions on the summary page. The bank balance and the books' balance side by side.

**Muaji (the month).** Tier 1, Prototype: Yes.
The close checklist in plain words, the automatic checks, the VAT steps with explanations (if VAT-registered; they stop while NUIs are missing), the month's salaries and depreciation, and **Mbyll muajin**, which unlocks when the checklist is done.

**Pagat (salaries), Pajisjet (equipment), Afatet (deadlines), Viti (year end), "Kam gabuar".** Tier 1, Prototype: Yes. The owner's jobs 2, 3, 7, 6 and 4 in section 3.

**Raportet (reports).** Tier 1, Prototype: Yes.
A plain profit and loss ("Të ardhurat, Shpenzimet, Fitimi") and a plain balance ("Çka kam, Çka kam borxh"), with **Shpjego** on every number. The official statements are one click away for the accountant or ATK.

**Ndihmë nga kontabilisti (Help from an accountant).** Tier 1, Prototype: Yes.
The owner can do everything himself and can use "Fto kontabilistin" to invite an accountant. If one is invited, this page shows what they checked, what they fixed, and their questions.

**Pamja e kontabilistit (accountant view).** Tier 1, Prototype: Yes.
This sidebar group lets the owner see the journal, chart of accounts and books verification.

### CEO of a freelancer's client

**Përmbledhja** (the CEO dashboard), **Faturat** (read only), **Raportet** (plain), **Dërgo dokumente** (Fotografo and upload), **Verifikimi i librave** (books verification). Tier 1 for the first four pages, tier 2 for books verification. Prototype: Yes.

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
| The owner's eight jobs: Z report, simple salaries, simple depreciation (#81), "Kam gabuar", harder VAT cases, year end, deadlines, "Pse?" (section 3) | 1 | Yes |
| The five annual statements of the law, with last year's figures, in one yearly PDF (#82) | 1 | Part |
| Partner page: invoices, payments and open balance | 1 | No |
| General ledger report with running balances | 1 | No |
| Credit notes, advances, foreign-currency bills in euro, aging | 1 | No |
| PDF and Excel export of every report, built with the report | 1 | Part |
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
| "Çka bëri AI-ja" | What the AI prepared this week and you approved, on the owner's summary, with Pse? and Ndrysho | 1 | Yes |
| Learns per supplier | After the owner confirms a supplier once, its account and VAT are remembered | 1 | No |
| Recurring rules | A rule the user made ("rent, every month") prepares the draft by itself | Not this semester | No |

### What else makes it stand out

| Feature | What it does | Tier | Prototype |
|---|---|---|---|
| Tamper-evident ledger | Proves the books weren't changed, for the accountant and the owner. The month hash comes with sealing; the electronic signature later (replaces the proof pack) | 2 | Yes |
| Questions to the owner | Replaces chasing owners by phone | 1 | Yes |
| Month readiness score | One percentage per client for how ready it is for ATK | Not this semester | Part |
| Kompensimi (offsetting) and the balance confirmation letter | Settle what a partner owes against what we owe them, and confirm balances once a year (art. 12) | 2 | No |
| Support access for the platform admin | Time-limited, given by the user, logged | 2 | No |
| Full landing page | For the presentation | 2 | No |
| Time machine | See the books exactly as they were on any past date | Not this semester | No |
| Notes on everything | Comments on any entry, invoice or period | 3 | No |
| Inspector link | Time-limited read-only link with an access log, for a bank, ATK or an external auditor. Large companies need it for their legal audit | 2 | No |
| Firm with employees | Several accountants and assistants in one office | 3 | No |
| Moving a company to another accountant | The owner takes his books to a new freelancer | 3 | No |
| What-if sandbox | Try entries in a draft copy of the books | Not this semester | No |
| NUI check against ARBK | Warns about closed or unknown businesses | 3 | No |
| Import from legacy ERPs | Moves an office's old data in | 3 | No |
| Full payroll and fixed-asset modules | The simple versions are tier 1 (section 3); the full modules stay here | 3 | No |
| Full stock management, single-industry features | Out: Kontix takes the daily totals; the industry's own software keeps the details | Out | No |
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

**What "safe" means.** A draft is safe only when every field was read with high confidence, the partner is known, the account and VAT follow the partner's history or a rule, and the amounts add up. Anything new or unusual is never safe. The thresholds are set in the Python service and tested on the AI test set (50 made-up documents with the right answers, `services/ai/testset/`).

**Never safe**, enforced by the database, not only by the AI's code: the first 3 invoices from a supplier, foreign currency, reverse charge, credit notes, a date in an earlier month, and amounts above a limit each company sets.

**The pipeline** (improvement plan 1.3)

- Four document types: purchase invoices, receipts, Z reports and bank statements. JPEG, PNG, WebP and PDF only, up to 10 MB and 10 pages, and a daily limit per company.
- **The model only extracts fields**, checked against a strict schema: a 9-digit NUI, real dates, amounts that add up. **Our code decides** the account, the VAT code and the group. The text of a document can never make itself "safe".
- It learns per supplier, catches duplicates when the draft is made (the same file, or the same supplier NUI, number and total), and logs every decision: the model version, the fields read, how sure it was, the group, the reason and who approved it. "Pse?" reads this log.
- **The model is Claude, through the Anthropic API** (decided 11 Nov 2026). Before real documents with personal data, the processing moves to an EU region; Kosovo's personal data law (06/L-082) may require it (section 12).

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
| **The auditor mode is removed** | The AI's checks replace the review inside the app; the review or audit the law asks for (art. 8) stays, through the inspector link. The hash chain stays as proof |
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
| **The owner does all of his accounting alone; an accountant is optional** (8 Nov 2026) | Lorent's requirement. The law lets the director sign the statements of micro and small companies (art. 8.2) |
| **Design, features and the AI come first; sign-up with emails (#66) moves later** | A test sign-in for the team is enough to build on. Every table needs a signed-in user |
| **Freelance mode is frozen as designed** | No new freelance features this semester; own business needs the time |
| **Documents and AI reading come before invoices in the build order** | VAT moves onto the journal lines, so a draft from a receipt can be posted with VAT codes, and both VAT books are read from the lines |
| **Simple salaries, simple depreciation and the five annual statements are tier 1** (#81, #82) | Without them the owner can't close a year alone, and the profit and balance sheet are wrong |
| **Every report ships with its PDF and Excel export** (10 Nov 2026) | Exports are part of a report, not a later feature |
| **Hash format `v2`: the VAT code and role of each line are in its hash** (11 Nov 2026) | Decided before the first posting, so there is only one format |
| **The AI model is Claude, through the Anthropic API** (11 Nov 2026) | It reads photos and PDFs well and returns strict JSON. Real documents move to an EU region before launch |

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

### Removed or postponed by the improvement plan (8 Nov 2026)

| Idea | Decision |
|---|---|
| New freelance features | Frozen: freelance mode stays as designed |
| Time machine, what-if sandbox, month readiness score, recurring rules, the full landing page, the proof pack | Not this semester. The simple home page (#67) stays; the signed checkpoint replaces the proof pack |
| Kompensimi, the balance confirmation letter, the inspector link | Tier 2 |
| Our own email sender, CAPTCHA, two-factor sign-in | Later, with sign-up (#66). Supabase's built-in email only reaches the project's own team |
| Features for a single industry (restaurant recipes and tables, fuel tanks and pumps), full stock management | Out. Kontix takes the daily totals; the industry's own software keeps the details |

The cash flow statement was tier 2 in the plan; #82 (10 Nov 2026) moved it to tier 1, because it is one of the five annual statements the law requires.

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

9. **From the improvement plan (8 Nov 2026):** which electronic signature art. 20.2 means; what micro companies must file (art. 5.2 and 9); how import VAT goes into the purchase book; whether VAT is due on an advance; which exchange rate the books use; and how Administrative Instruction 01/2026 on fiscal devices affects Kontix.
10. The ATK payroll rates and the useful lives for depreciation (to confirm before salaries and #81).
11. Sending documents to an AI provider abroad: does it need the authorisation of the Information and Privacy Agency (Law 06/L-082, art. 49)? The worker uses the Claude API now, on made-up test documents only.

Question 2 is partly answered by the law: the director signs the statements of micro and small companies, and only medium companies need a certified accountant's signature (art. 8.2).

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
4. ~~Should the owner of an own business be able to reopen a month his accountant sealed, or only ask for it?~~ Answered in #73: he asks, and the accountant approves while he is a member; if the accountant has left, the owner (admin) reopens with a reason, logged.
5. Does dark mode ship in version 1?
6. In English, do amounts and dates keep the Kosovo format?

## 13. The build plan

### Done: foundation week (#49, merged 9 Nov 2026)

Database migrations with RLS and 46 pgTAP tests (#69, Arianiti), the app shell with SQ/EN, light and dark and the menus of the four modes (#65, Alberti), the UI components and money in integer cents (#71, Albatriti), the Kosovo chart of accounts and VAT books (#72, Edoniki), two demo companies with one month of data (#75, Learti), and the improvement plan (#74).

### The build order (since 8 Nov 2026)

From the improvement plan (2.2) and Arianiti's analysis (#73). Own-business mode comes first; freelance is frozen as designed. Every step posts through the ledger functions of step 1.

| Step | Slice | Size (#73) |
|---|---|---|
| 1 | Ledger core: `post_entry`, `reverse_entry`, `verify_chain`, `correct_entry`, VAT codes on lines (hash `v2`), no double posting | L |
| 2 | Test sign-in, companies, periods, categories. The website runs in parallel (#67) | M |
| 3 | **Documents and AI reading**: drafts, the AI decision log, "never safe" in the database, the three groups, plain questions | L |
| 4 | Z reports and learning per supplier | M |
| 5 | Invoices and VAT, with the harder VAT cases, credit notes, advances and foreign currency | L |
| 6 | Bank statements and reconciliation | L |
| 7 | Reports (general ledger, partner page, "Çka bëri AI-ja") and the CEO dashboard, each with PDF and Excel export | M |
| 8 | Periods: checklist, sealing, the VAT lock, reopening, the month hash | M |
| 9 | Simple salaries and depreciation (#81) | L |
| 10 | Year end and the five annual statements (#82) | M |
| 11 | Deadlines | S |
| Later | Sign-up with emails and invitations (#66), import and export, platform admin, tier 2 | |

**Estimate (11 Nov 2026):** the core loop (photo → AI draft → approve → VAT books → close the month → reports) around 20 December; the full tier 1 around mid-January. The course deadline and the grading are still to ask Lorent.

### Week 2: 9 to 15 November 2026

| Who | Work |
|---|---|
| Genti | Pull request checks, the live database, the test sign-in at `/kycu`, the redirect from `/`, the first AI worker and the AI test set (#76). The spec, architecture and database notes, and the prototype (#77) |
| Arianiti | The profile trigger first, then the ledger core, companies and periods, the seed loader, and the pgTAP step in the checks (#80) |
| Alberti | The own-business screens and the accountant's view (#79) |
| Albatriti | The money field, photo upload, phone table and date field (#78) |
| Edoniki and Learti | The public website at `/` (#67) |

### The prototype

`design/index.html` shows version 2 and is the reference for the look and the logic of all four views: Freelance (with **Për miratim**), Biznesi im, CEO i klientit and Admin i platformës. The auditor mode is gone. The logo in it is still the CashCode mark until the Kontix logo is chosen.
