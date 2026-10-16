# Project Idea: CashCode, the ERP for accountants who manage many companies

**Author:** Genti

## In one sentence

A fast, clean, enterprise-grade accounting system for the **freelance accountant or accounting office that keeps the books for many companies**, which also works in **single-company mode** as the internal system of one business.

## Who it is for

1. **The freelance accountant / accounting office** (main user). One person or a small office with 5 to 30 client companies. They post invoices, reconcile banks, close months, file VAT and payroll at ATK, and answer the owners' questions.
2. **A single business** with its own in-house accountant. Same system, with only one company. Switching mode is a setting, not a different product.
3. **The business owner** (secondary). Read-only: sees reports and a short monthly summary in Albanian.

## The problem

- The desktop ERPs most offices use in Kosovo today are **slow, cluttered and hard to learn**. People stay on them only because they are used to them and moving their data looks impossible.
- The newer cloud tools are built **for the business owner** (POS, simple invoicing), not for an accountant who switches between 12 companies every day.
- Clients send data in their own Excel formats, so the accountant **retypes everything by hand**.
- Month-end is stressful: errors (duplicate invoices, wrong VAT rate, missing NUI) are found late, sometimes after filing.
- Nobody remembers six months later **why** an entry was booked that way.

## Pillars

1. **Fast.** Every screen opens instantly. Keyboard first: Ctrl+K for any action, Enter / E / X to approve, edit or reject.
2. **Excellent UI/UX.** Clean, calm, no clutter. Someone who knows accounting should be productive on day one without training.
3. **No AI slop.** AI does real work in the background and prepares drafts. It is never a chatbot and **never posts on its own**: an accountant always approves.
4. **Enterprise grade.** Correct double-entry accounting, posted entries are immutable, full audit log, roles and permissions.

## The system

### Core (the accounting engine)

- Companies, users and roles (one accountant with many companies, or single-company mode)
- Chart of accounts, journal, general ledger (locked after posting, full audit log)
- Customers and suppliers
- Sales and purchase invoices with VAT (18% / 8%, rates as configuration)
- Bank and cash
- Payroll (accounting side: entries, withholding and pension summaries)
- Inventory (value side)
- Fixed assets with depreciation
- Reports: trial balance, balance sheet, income statement, ledger cards, sales and purchase VAT books
- Accounting periods that can be locked after filing
- **Import/Export (a must):** Excel and CSV in; Excel, CSV and PDF out

### AI agents (they prepare drafts, a human approves)

- **Import agent:** a messy Excel/CSV from a client becomes draft invoices or entries; rows it is unsure about are flagged.
- **Reconciliation agent:** bank statement lines are matched to invoices.
- **Month-close agent:** finds errors (duplicates, wrong VAT rate, missing NUI) and proposes fixing entries.
- **Report writer:** a one-page monthly summary for the business owner, in Albanian.

### Unique features (what no Kosovo tool offers today)

1. **Time machine.** Pick any past date and see the books exactly as they were then ("the trial balance as it looked when we filed in March"). Possible because posted entries never change.
2. **Explain this number.** Click any figure in any report and get a plain-language breakdown: "€4,320 = 12 invoices, the largest from X on 3 May, 18% above last month."
3. **What-if sandbox.** Try adjustments in a draft layer and see live how the balance sheet and VAT would change, before posting anything.
4. **NUI check against the business registry.** When a supplier is added, check that the business exists and is active in ARBK. (We still need to confirm ARBK allows this.)
5. **Learns from corrections.** When the accountant corrects an AI draft ("this supplier always goes to account 6xx"), the system saves it as a rule and gets it right next time.
6. **Inspector link.** A read-only, time-limited link for an auditor or ATK inspector, showing only the period they need, with a log of every document opened.
7. **Notes on everything.** Comments on any entry, invoice or period, so the reason behind a booking is never lost.
8. **Month readiness score.** One screen across all companies: "Company A: 92% ready for ATK, 2 invoices missing NUI, 1 duplicate."
9. **Import from legacy ERPs.** Bring the data from an old desktop ERP's export into CashCode in an afternoon. This removes the biggest reason people stay on old software.

## A day with CashCode

*Arta is a freelance accountant with 12 client companies.*

- **08:30, the "Today" screen.** Readiness score for each company, upcoming deadlines (withholding and pension on the 15th, VAT on the 20th), and an **AI inbox**: overnight, the reconciliation agent matched yesterday's bank lines and is waiting for approval.
- **08:45, clearing the AI inbox.** She approves matches with the keyboard. When she corrects one, the system learns the rule. Twenty matches take three minutes.
- **09:15, purchase invoices.** Ctrl+K, "new purchase invoice". She types the supplier's NUI and the registry check warns her if the business is closed. The account is pre-filled from learned rules, VAT is calculated, and she posts without touching the mouse.
- **10:30, a messy Excel from a client.** She drops the file in. The import agent creates 140 draft invoices and flags 3 rows it is not sure about. She fixes the 3 and approves the rest.
- **11:00, something looks odd.** One payment is much larger than usual for that supplier. She adds a note: "confirmed with the client by phone".
- **13:00, the owner calls: "How are we doing?"** She clicks "Explain this number" on profit: "Profit fell 12% vs last month, mainly from higher rent and one large purchase." She sends him the report writer's one-page PDF.
- **15:00, a what-if.** "What happens to VAT if this €5,000 invoice is booked in October instead of November?" She tries it in the sandbox, then posts it or discards it.
- **Month-end.** By the 15th, payroll entries are posted and the withholding summary is exported for EDI. Before the 20th, the month-close agent finds a duplicate invoice and a wrong VAT rate. She approves the fixes, exports the VAT books, files at ATK and **locks the period**.
- **Year-end and audits.** The auditor asks how the books looked at filing time: time machine. The tax inspector visits: inspector link.

## Suggested stack (my proposal, open to discussion)

| Part | Suggestion | Why |
|---|---|---|
| Frontend | Next.js + React + TypeScript, shadcn/ui | Fast, modern UI; one language with the backend |
| Backend | Next.js server (TypeScript) | Simple to deploy; ledger rules also enforced in the database |
| Database, auth, files | Supabase (PostgreSQL) | Real SQL with constraints for double-entry; auth and file storage included; free tier |
| AI and import service | Python (FastAPI) | Best tools for AI and for reading messy Excel/CSV (pandas). It only returns drafts and never writes posted entries |
| App type | Web app, installable as a PWA | Works on any laptop or phone, nothing to install |

This is a suggestion, not a decision. If most of the team knows another stack better (for example C# / .NET or PHP / Laravel), we can change the backend and keep the same idea. The Python service fits next to any of them.

## Why this idea

- **Real users:** every business in Kosovo needs an accountant, and many accountants work for many companies at once.
- **A clear gap:** the old tools are slow, and the new ones are built for owners, not accountants.
- **Easy to split between 6 people:** core ledger, sales, purchases, bank and cash, reports and access, AI and import. Every module posts through the core ledger.
- **Easy to demo:** the time machine, "Explain this number" and the AI inbox show the difference in two minutes.
- **Scope we can control:** the core engine is the must-have. Unique features and agents are added one by one, so we always have a working system.

## Open questions for the lecturer and the assistant

1. Which modules are the minimum for the project to be complete?
2. Do they prefer a system for one company, or for an accountant with many companies?
3. Which reports and VAT books must match the official ATK format exactly?
4. Is there a required tech stack, or is it our choice?
5. How will the project be graded, and what is the final deadline?
