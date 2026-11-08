# The Project Idea

> **Status:** chosen on 2026-10-20. Built from the ideas in `ideas/` (Genti, Alberti, Arianiti, Albatriti).
> **Product name:** **Kontix**, proposed by the TeamLead on 2026-10-20; the team confirms it (see [Product name](#product-name)). "CashCode" is the team name.

> **Full detail:** `notes/product-spec.md` describes every feature, menu and decision.

## In one sentence

A web accounting system where **AI does most of the routine work**, so that **one freelance accountant can keep the books of many companies alone**, and **a business owner who is not an accountant can keep the books of his own business**.

> **Version 2 (2026-11-05), after the professor's feedback.** The professor liked the idea and gave it its direction: a website where the user chooses freelance or own business, and AI that minimises manual work so the books need as few people as possible, close to one. The full detail is in `notes/product-spec.md`.

## Who it is for

1. **The freelance accountant** (mode "Jam kontabilist"). One person who keeps the books for many client companies, without a team of assistants. The AI prepares the routine work for every client, and he approves it in bulk.
2. **The business owner who keeps his own books** (mode "E mbaj vetë biznesin tim"). Not an accountant. Any company size, VAT-registered or not. He photographs his invoices and answers short questions in plain words, and the AI does the accounting underneath.
3. **The CEO of a company** (both modes). A dashboard with income, expenses, profit, cash, who owes him and what he owes. He sends documents and answers questions there, so the freelancer doesn't report by hand.
4. **The platform admin** (us). Users, companies and the system's health, and changes on a user's account when needed, without access to anyone's books or other confidential data.

The two modes meet: an owner can invite an accountant to check his month, and a freelancer invites his clients' CEOs.

## The problem

- The desktop ERPs most offices in Kosovo use today are slow, cluttered and hard to learn, and need an accountant for every step.
- Most of an accountant's time goes into retyping documents and matching bank lines.
- Small business owners pay an accountant for routine work, or keep no proper books at all.
- Errors (duplicate invoices, wrong VAT rate, missing NUI) are found late, sometimes after filing.
- Owners only see their numbers when the accountant sends them a report.

## Pillars

1. **AI does the routine work.** It reads documents, picks the account and VAT, matches the bank and checks the month. A person only approves, and **AI never posts on its own**.
2. **Excellent UI/UX.** An accountant is productive on day one, and an owner never sees a debit or a credit unless he wants to.
3. **No AI slop.** AI works inside the screens. It is never a chatbot and always says why.
4. **Enterprise grade.** Correct double-entry, immutable posted entries, a tamper-evident hash chain, an audit log, roles.

## Scope in three tiers

We build tier by tier, so there is always a working system. The full list with the prototype status is in `notes/product-spec.md`, section 6.

### Tier 1: must ship (the core)

- Website with the mode choice, sign-up, sign-in and invitations
- Freelance mode (many clients) and own-business mode (plain screens over the same books)
- CEO dashboard in both modes
- Roles `admin`, `accountant`, `owner`; platform admin
- Chart of accounts with plain-language categories, journal, general ledger (posted entries are immutable, audit log)
- Customers and suppliers (with NUI)
- Sales and purchase invoices with VAT (rates as configuration), and companies that are not VAT-registered
- **AI document reading:** a photo or PDF becomes a balanced draft, sorted into safe, need your decision, ask the owner; bulk approval for the freelancer, one plain question per draft for the owner
- Bank and cash, and bank reconciliation with rule-based matching
- Reports: trial balance, balance sheet, income statement, account card, plain P&L
- VAT books and the 4-step filing; month close with the automatic checks and sealing
- Import/Export: Excel and CSV in; Excel, CSV and PDF out
- UI in Albanian (default) and English

### Tier 2: what makes it stand out

- **Tamper-evident ledger** *(Albatriti's idea)*: every posted entry stores a hash that includes the previous entry's hash, and anyone can verify it.
- **AI bank matching** for the lines the rules can't match.
- **Learns from corrections:** a corrected draft becomes a rule.
- **Import agent:** a messy Excel becomes drafts, with unsure rows flagged.
- **Explain this number** and the **monthly summary for the owner**, in Albanian.
- **Recurring rules:** a rule the user made prepares a known monthly expense by itself.
- **Month readiness score** across all clients.
- **Inspector link:** read-only, time-limited access for a bank, ATK or an external auditor, with an access log. Large companies need it for their legal audit.
- Full landing page, and support access for the platform admin.

### Tier 3: if there is time

- Time machine, notes on everything
- A firm with employees, and moving a company to another accountant
- What-if sandbox *(Genti's and Albatriti's ideas)*
- NUI check against the business registry (ARBK), if ARBK allows it
- Import from legacy desktop ERPs
- Payroll (accounting side), inventory (value side), fixed assets with depreciation

**Removed in version 2:** the auditor mode (the accountant plus the AI's checks replace it) and the "company accountant" mode (replaced by own business).

## Accounting rules (never broken)

The same as in `AGENTS.md`: double-entry (debit = credit), money is never a float, posted entries are immutable (fix with reversing entries), only the core ledger writes journal entries, every line uses a valid account, VAT rates are configuration.

## Tech stack

**Decided on 2026-10-20.**

| Part | Choice | Why |
|---|---|---|
| UI and server | **Next.js + TypeScript** | One language for screens and server logic; fast UI; huge ecosystem |
| Database, auth, files | **Supabase (PostgreSQL)** | Transactions, constraints and exact decimals are what accounting needs. Odoo runs on PostgreSQL too. Supabase is plain PostgreSQL, so we can move to any PostgreSQL host later without rewriting code |
| AI and import | **Python (FastAPI)**, small service | Best tools for AI and messy Excel/CSV. It only returns drafts and never writes to the ledger |
| App type | Web app, installable as a PWA | Works on any laptop or phone |
| Hosting | **Render** | Deploys from `main` automatically, and works with commits from every team member on a private repo |

### Architecture rules

1. **Accounting logic lives on the server.** The browser never reads or writes ledger tables directly.
2. **Posting is one transaction.** Check debit = credit, write the lines, update the hash chain and the balances: all or nothing.
3. **Multi-tenant from day one.** Every business table has a `company_id`, protected by PostgreSQL Row Level Security. Adding this later is very painful, so it is in the first sprint.
4. **Precomputed balances.** A balance per account per period, updated on posting. Reports read these instead of summing every line. Sealed periods never change, so their totals can be cached forever (this also makes the time machine cheap).
5. **Background jobs** for imports, AI drafts, PDF exports and bank matching.
6. **Money is never a float** (`NUMERIC(18,2)` in the database, integer cents in TypeScript).

### How it scales (10,000 users, thousands of companies)

Accountants mostly read; they don't write thousands of rows per second. As an estimate, 5,000 companies with about 5,000 journal lines a year each is 25 million lines a year, which one well-indexed PostgreSQL server handles comfortably. To grow further:

- The Next.js server is stateless, so we run more copies behind a load balancer.
- Connection pooling, then read replicas so heavy reports don't slow down posting.
- The hash chain is per company, so one firm's postings never wait for another's.
- If needed, big tables (journal lines) are partitioned by year.
- Backups with point-in-time restore.
- If we outgrow Supabase, the same PostgreSQL database moves to a bigger managed server. The code doesn't change.

## Product name

**Kontix** (proposed by the TeamLead on 2026-10-20; the team confirms it).

- **Konto** is the accounting word for "account" (*konto 4400*, *plani kontabël*, *kontabiliteti*). Every accountant in Kosovo uses it daily, and it means the same in German and Italian.
- **-ix** is the ending of modern software brands. It turns a plain word into a product name.
- Together: *the modern system for your accounts*. A trusted accounting word with a modern tech finish.

Why it works: two syllables, easy to say in Albanian, English and German, sounds like a real ERP, and doesn't clash with the systems accountants in Kosovo already use. The earlier candidates (Vula, Pasqyra, Libri) are dropped.

> **Pitch line:** *Kontix: from "konto", the heart of every set of books. The AI does the routine work, so one person is enough.*

## Open questions for the lecturer and the assistant

1. Which modules are the minimum for the project to be complete?
2. Which reports and VAT books must match the official ATK format exactly?
3. Is our tech stack fine, or is a specific one required?
4. How is the project graded, and what is the final deadline?
5. The rules for a company that keeps its own books, by size: VAT registration and a simplified tax for small businesses, and whether a medium or large company needs a certified accountant to sign its financial statements.
