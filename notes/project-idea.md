# The Project Idea

> **Status:** chosen on 2026-10-20. Built from the ideas in `ideas/` (Genti, Alberti, Arianiti, Albatriti).
> **Product name:** **Kontix**, proposed by the TeamLead on 2026-10-20; the team confirms it (see [Product name](#product-name)). "CashCode" is the team name.

## In one sentence

A fast, clean, enterprise-grade accounting system for the **accountant or accounting office that keeps the books for many companies**, which also works in **single-company mode** as the internal system of one business.

## Who it is for

1. **The accountant / accounting office** (main user). Keeps the books for 5 to 30 client companies: posts invoices, reconciles banks, closes months, files VAT and payroll at ATK, answers the owners' questions.
2. **A single business** with its own accountant. Same system with one company. Single-company mode is a setting, not a different product.
3. **The business owner** (read-only). Sees a simple dashboard and the reports for their own company.

## The problem

- The desktop ERPs most offices in Kosovo use today are slow, cluttered and hard to learn.
- The newer cloud tools are built for the business owner, not for an accountant who switches between many companies every day.
- Clients send data in their own Excel formats, so the accountant retypes it by hand.
- Errors (duplicate invoices, wrong VAT rate, missing NUI) are found late, sometimes after filing.
- Six months later, nobody remembers why an entry was booked that way.

## Pillars

1. **Fast.** Screens open instantly. Keyboard first (Ctrl+K for any action).
2. **Excellent UI/UX.** Clean and calm. Someone who knows accounting is productive on day one.
3. **No AI slop.** AI prepares drafts in the background. It is never a chatbot and **never posts on its own**: an accountant always approves.
4. **Enterprise grade.** Correct double-entry, immutable posted entries, audit log, roles.

## Scope in three tiers

We build tier by tier, so there is always a working system.

### Tier 1: must ship (the core)

- Companies, users and roles (accountant, owner read-only; multi-company and single-company mode)
- Chart of accounts, journal, general ledger (posted entries are immutable, audit log)
- Customers and suppliers (with NUI)
- Sales and purchase invoices with VAT (18% / 8%, rates as configuration), with a photo or PDF of the invoice attached *(from Alberti's idea)*
- Bank and cash
- **Bank reconciliation:** import a bank statement (Excel/CSV) and match each line to an invoice, with simple rule-based suggestions (same amount, invoice number in the description)
- Reports: trial balance, balance sheet, income statement, ledger cards, sales and purchase VAT books
- Accounting periods that can be locked after filing
- Import/Export: Excel and CSV in; Excel, CSV and PDF out
- Owner dashboard: income, expenses, profit and cash for the month *(from Alberti's idea)*
- UI in Albanian (default) and English

### Tier 2: what makes it stand out

- **Time machine.** Pick any past date and see the books exactly as they were then.
- **Explain this number.** Click any figure in a report and get a plain-language breakdown of where it comes from.
- **Tamper-evident ledger** *(Albatriti's idea)*. Every posted entry stores a hash that includes the previous entry's hash. Changing anything in the past breaks the chain, and the system shows it.
- **Notes on everything.** Comments on any entry, invoice or period.
- **Month readiness score.** One screen across all companies: "Company A: 92% ready for ATK, 2 invoices missing NUI."
- **Import agent.** A messy Excel/CSV or an invoice photo becomes draft invoices or entries; rows it is unsure about are flagged.
- **Reconciliation agent.** AI matches the hard bank lines (partial payments, one payment for several invoices) and puts them in an approval inbox.

### Tier 3: if there is time

- Month-close agent (finds errors and proposes fixing entries)
- What-if sandbox / branching ledger *(Genti's and Albatriti's ideas)*: try entries in a draft copy of the books and see the effect before posting
- Inspector link: read-only, time-limited access for an auditor or ATK inspector, with an access log
- NUI check against the business registry (ARBK), if ARBK allows it
- Learns from corrections: the accountant's corrections to AI drafts become rules
- Report writer: a one-page monthly summary for the owner, in Albanian
- Import from legacy desktop ERPs
- Payroll (accounting side), inventory (value side), fixed assets with depreciation

## Accounting rules (never broken)

The same as in `AGENTS.md`: double-entry (debit = credit), money is never a float, posted entries are immutable (fix with reversing entries), only the core ledger writes journal entries, every line uses a valid account, VAT rates are configuration.

## Tech stack

**Not decided yet.** The proposal on the table (from `ideas/Idea-Per-Projekt-Genti.md`) is Next.js + TypeScript, Supabase (PostgreSQL) and a small Python (FastAPI) service for AI and import. The team decides before coding starts.

## Product name

**Kontix** (proposed by the TeamLead on 2026-10-20; the team confirms it).

- **Konto** is the accounting word for "account" (*konto 4400*, *plani kontabël*, *kontabiliteti*). Every accountant in Kosovo uses it daily, and it means the same in German and Italian.
- **-ix** is the ending of modern software brands. It turns a plain word into a product name.
- Together: *the modern system for your accounts*. A trusted accounting word with a modern tech finish.

Why it works: two syllables, easy to say in Albanian, English and German, sounds like a real ERP, and doesn't clash with the systems accountants in Kosovo already use. The earlier candidates (Vula, Pasqyra, Libri) are dropped.

> **Pitch line:** *Kontix: from "konto", the heart of every set of books, built as a modern system for accountants who manage many companies.*

## Open questions for the lecturer and the assistant

1. Which modules are the minimum for the project to be complete?
2. Which reports and VAT books must match the official ATK format exactly?
3. Is there a required tech stack?
4. How is the project graded, and what is the final deadline?
