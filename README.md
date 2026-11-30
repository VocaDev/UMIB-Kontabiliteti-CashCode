# CashCode — Accounting System

Group project for the course **Accounting in IT & ERP** (*Kontabiliteti në IT & ERP*), UMIB, Semester 5 (2026/27).

> **Project idea:** an accounting system where AI does the routine work, so one freelance accountant can keep the books of many companies, and a business owner who isn't an accountant can keep his own. See [`notes/project-idea.md`](notes/project-idea.md). **Product name:** Kontix (proposed, the team confirms). **Tech stack:** Next.js + TypeScript, Supabase (PostgreSQL), and a small Python (FastAPI) service, see [`notes/project-idea.md`](notes/project-idea.md#tech-stack). See [`notes/project-overview.md`](notes/project-overview.md) for where we stand.
>
> **Live app:** https://kontix.onrender.com (the free server sleeps, so the first visit can take a minute)
>
> **Everything we are building:** [`notes/product-spec.md`](notes/product-spec.md) explains every feature, menu and decision, and what we left out and why.
>
> **How it is built:** [`notes/architecture.md`](notes/architecture.md) (modules, posting, roles, diagrams) and [`notes/database.md`](notes/database.md) (the tables and the ER diagram).
>
> **Current work:** week 2 (9 to 15 November), after the [improvement plan](notes/improvement-plan.md): [#76](https://github.com/VocaDev/UMIB-Kontabiliteti-CashCode/issues/76) to [#80](https://github.com/VocaDev/UMIB-Kontabiliteti-CashCode/issues/80) and the website, [#67](https://github.com/VocaDev/UMIB-Kontabiliteti-CashCode/issues/67). **Prototype:** https://vocadev.github.io/UMIB-Kontabiliteti-CashCode/ It combines the best of all proposals and is the one reference for the look and logic of the app. It updates by itself a minute after every change to `design/` lands on `main`. The research behind it is in [`design/ux-research.md`](design/ux-research.md).
>

## Team

| Role | Name | GitHub |
|---|---|---|
| TeamLead | Gentian Voca | @VocaDev |
| Member | Alberti | @41berti |
| Member | Edoniki | @ed0n1k |
| Member | Albatriti | @Albatriti |
| Member | Arianiti | @Arianitxhafa |
| Member | Learti | @Le4rt |
| Course assistant | Lorent Sinani | @lorentsinani |

## Board

[GitHub Project](https://github.com/users/VocaDev/projects/3). Sprints are not decided yet. Every task has a deadline, written at the top of the issue and in the board's "Deadline" field.

Columns: **Backlog → Todo → In Progress → In Review → Done**

## Rules

1. **No pushes to `main`.** Every change goes in through a Pull Request (PR).
2. **The TeamLead reviews and merges every PR.**
3. **No work without an issue.** One issue = one branch = one PR, with `Closes #12` in the PR description.
4. **Branch names:** `feat/12-sales-invoice`, `fix/31-vat-rounding` (lowercase, no special characters).
5. **Commit messages:** `feat(sales): add VAT to invoice (#12)`.
6. **Everything on GitHub is in English:** code, commits, issues, PRs and docs.
7. **Don't touch someone else's module** without talking to them first.
8. **`.env` files and secrets never go into the repo.**
9. **AI is allowed, but you are the author.** You must understand every line, because Lorent can ask about any of it. Your agent must follow [AGENTS.md](AGENTS.md). If it doesn't read it by itself (e.g. Claude Code), tell it: "read AGENTS.md".
10. **Decisions are written in issues** or in `notes/`, not only in the group chat.

## Workflow

```bash
git checkout main
git pull
git checkout -b feat/12-sales-invoice
# work and commit
git push -u origin feat/12-sales-invoice
```

Then open the PR on GitHub with `Closes #<issue>` in the description. The card moves to "In Review" by itself, and to "Done" when the PR is merged.
