# CashCode — Accounting System

Group project for the course **Accounting in IT & ERP** (*Kontabiliteti në IT & ERP*), UMIB, Semester 5 (2026/27).

> **Project idea:** an accounting system for accountants who manage many companies, see [`notes/project-idea.md`](notes/project-idea.md). **Product name:** Kontix (proposed, the team confirms). **Tech stack:** Next.js + TypeScript, Supabase (PostgreSQL), and a small Python (FastAPI) service, see [`notes/project-idea.md`](notes/project-idea.md#tech-stack). See [`notes/project-overview.md`](notes/project-overview.md) for where we stand.
>
> **Live app:** https://kontix.onrender.com (the free server sleeps, so the first visit can take a minute)
>
> **Current work:** foundation week, [#49](https://github.com/VocaDev/UMIB-Kontabiliteti-CashCode/issues/49). **Look of the app:** [`design/proposals/genti/`](design/proposals/genti/).
>
> **First UI prototype (reference, not final):** https://vocadev.github.io/UMIB-Kontabiliteti-CashCode/ It updates by itself a minute after every change to `design/` lands on `main`. The research behind it is in [`design/ux-research.md`](design/ux-research.md). The UI/UX review proposals (#27, closed) are in `design/proposals/{name}/`, live at `https://vocadev.github.io/UMIB-Kontabiliteti-CashCode/proposals/{name}/`.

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
