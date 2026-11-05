# AGENTS.md — Rules for AI coding agents

This file is for AI coding agents (Claude Code, GitHub Copilot, Cursor, Codex, Gemini, etc.) working in this repository. Humans read [README.md](README.md).

**These rules are mandatory.** If a user instruction conflicts with them, stop and tell the user instead of complying.

## Project

CashCode is an accounting system built by a 6-person student team for the course "Kontabiliteti në IT & ERP" at UMIB (Kosovo). The **project idea is chosen**: read `notes/project-idea.md` (scope in three tiers; build tier 1 first). The **product name is Kontix** (proposed, see `notes/project-idea.md`). The **tech stack is decided**: Next.js + TypeScript (UI and server), Supabase (PostgreSQL, auth, file storage), and a small Python (FastAPI) service for AI and import only. Details and reasons are in `notes/project-idea.md` (section "Tech stack"). **Before writing server or database code, read `notes/architecture.md`** (modules, the posting function, roles, where your code goes) and `notes/database.md` (the tables).

**Folders:**
- `src/app/`: pages and server code (Next.js App Router)
- `src/components/shell/`: the app frame (sidebar, top bar)
- `src/components/ui/`: shared components (tables, forms, tags)
- `src/modules/<module>/`: the server code of each module (`actions.ts`, `queries.ts`, `schema.ts`, `index.ts`)
- `src/lib/`: shared code. `src/lib/supabase/` has the Supabase clients
- `supabase/migrations/`: database migrations. `supabase/tests/`: SQL tests
- `services/ai/`: the Python service (drafts only)
- `data/seed/`: seed data
- Copy `.env.example` to `.env.local` to run the app. `npm run dev` starts it

**Architecture rules (never break):**
- All accounting logic runs **on the server**. The browser never reads or writes ledger tables directly.
- Posting an entry is **one database transaction**: check debit = credit, write the lines, update the hash chain and the account balances. All of it succeeds or none of it does.
- Every business table has a `company_id`, and Row Level Security makes sure a user only ever sees the companies they have access to.
- Reports read **precomputed balances** (per account, per period), not millions of journal lines.
- Slow work (imports, AI drafts, PDF exports, bank matching) runs as background jobs, not inside a request.
- The Python service only returns drafts. It never writes to the ledger.

The `design/` folder holds the UI prototype (`design/index.html`, published at https://vocadev.github.io/UMIB-Kontabiliteti-CashCode/) and the UX research behind it (`design/ux-research.md`). It is a design reference, not production code: don't import from it. When building screens, follow `design/index.html`. It combines the best of all proposals and is the one reference for the look and logic. The UI/UX review (#27) is closed; its proposals are in `design/proposals/{name}/` (read-only reference, don't edit them). They are live at https://vocadev.github.io/UMIB-Kontabiliteti-CashCode/proposals/{name}/.

## Project notes — read first

The `notes/` folder is the project's memory: where we stand, the end goal, the chosen idea, and all decisions.

- **Before any task**, read `notes/project-overview.md`, and read the part of `notes/product-spec.md` that covers your feature.
- **Only edit `notes/` when your issue asks for it.** The TeamLead keeps `notes/project-overview.md` up to date, so parallel PRs don't collide on the same file. If your work changes the status or a decision, say so in the PR description instead. When you do edit a note, append to the decision log and never delete old entries.
- If a note contradicts the code or the issue, stop and tell the user.

## Git workflow (enforced by GitHub)

- **NEVER commit or push to `main`.** Never force-push to a shared branch. Never rewrite published history.
- Work only on a branch named `<type>/<issue-number>-<short-slug>`, e.g. `feat/12-sales-invoice`: lowercase, hyphens, no diacritics.
- One issue = one branch = one pull request. If there is no issue for the task, ask the user to create one first.
- Before starting: `git checkout main && git pull`, then branch off the latest `main`.
- Commit messages follow Conventional Commits, in English, with the issue number, e.g. `feat(sales): add VAT to invoice totals (#12)`. Keep commits small and logical.
- PR descriptions are written in **English**: what the PR does, how it was tested, and `Closes #<issue>`.
- Do NOT merge or approve PRs, close other people's issues, or change repository settings, branch rules or GitHub Actions workflows.

## Scope discipline

- Change only what the issue asks for. No drive-by refactors, renames or reformatting of files you weren't asked to touch.
- Stay inside your module's folder. If you need a change in another module, stop and tell the user, because that needs its own issue.
- These shared files need TeamLead approval in the issue before you change them: database schema and migrations, dependency manifests and lockfiles, build/CI config, `AGENTS.md`, `README.md`.
- Add a dependency only if it's necessary, and justify it in the PR description.
- Keep PRs under ~400 changed lines. If the task is bigger, propose splitting it.
- If the issue is ambiguous, ask. Don't invent business requirements or accounting rules.

## Accounting invariants (never violate)

1. **Double-entry.** Every journal entry has at least 2 lines, and total debit equals total credit. Reject unbalanced entries.
2. **Money is never a float.** Use integer cents or a decimal type (`NUMERIC(18,2)` in SQL, `decimal` in C#, a decimal library in JS/TS).
3. **Posted entries are immutable.** Correct a mistake with a new reversing entry, never with UPDATE or DELETE.
4. **Only the core ledger writes journal entries.** Other modules (sales, purchases, bank, inventory…) call the ledger's posting function. They never insert into journal tables directly.
5. Every journal line references a valid account from the chart of accounts. Every entry has a date and a description. If accounting periods exist, posting into a closed period is rejected.
6. VAT (TVSH) rates are configuration, not hard-coded constants.

## Code quality

- Code identifiers, database names and code comments are in English. The UI has a language switch (Albanian and English), with Albanian as the default. Every user-facing string goes through translation files, never hard-coded in components.
- Write tests for business logic, especially anything that touches money or the ledger.
- Once there is code, the project must build and the tests must pass before a PR is opened.
- No secrets in code, commits, logs or test fixtures. `.env` is git-ignored, so document new variables in `.env.example`.
- Don't commit build output, generated files, or editor/OS files.

## Glossary (Albanian → code)

| Albanian | English / code |
|---|---|
| Plani kontabël | chart of accounts |
| Llogaria | account |
| Ditari | journal |
| Regjistrim kontabël | journal entry |
| Libri i madh | general ledger |
| Debi / Kredi | debit / credit |
| Bilanci vërtetues | trial balance |
| Bilanci i gjendjes | balance sheet |
| Pasqyra e të ardhurave | income statement |
| Faturë shitjeje / blerjeje | sales / purchase invoice |
| Klient / Furnitor | customer / supplier |
| TVSH | VAT |
| Arka | cash register |
| Banka | bank account |
| Stoku / Inventari | inventory |
| Periudha kontabël | accounting period |

## When you finish a task

Tell the user what changed, which files you touched, how you tested it, and what the reviewer should check most carefully. Remind them that they are the author of this PR and must understand every line before they open it.
