# CashCode — Project Overview

> **Last updated:** 2026-11-05
> This is the project's memory. Humans and AI agents read it before starting work, and update it when something changes.

## What this is

Group project for the course **Accounting in IT & ERP** (*Kontabiliteti në IT & ERP*) at UMIB, Semester 5 (2026/27). The exercises assistant is Lorent Sinani.

## End goal

Build an accounting system that an accountant would **actually use day to day**, not just something that passes the course. The lecturer is an experienced accountant, and the system should hold up to his standards.

Non-negotiables so far:

- **Correct accounting:** double-entry (debit = credit), posted entries are immutable, money is never a float.
- **Kosovo-specific:** VAT 18% / 8%, sales and purchase VAT books, ATK deadlines.
- **Fast and clean:** the opposite of slow, cluttered legacy ERPs.
- **Import/Export is a must:** Excel and CSV import, plus Excel, CSV and PDF export.
- **AI that does real work, not a chatbot.** AI agents prepare drafts (entries, matches, checks) and an accountant approves them. AI never posts on its own.
- **As few people as possible, close to one** (the professor's direction, 5 Nov 2026): one freelance accountant runs many companies, and an owner who isn't an accountant runs his own. Both choose their mode on the website.

## Team

| Role | Name | GitHub |
|---|---|---|
| TeamLead | Genti | @VocaDev |
| Member | Alberti | @41berti |
| Member | Edoniki | @ed0n1k |
| Member | Albatriti | @Albatriti |
| Member | Arianiti | @Arianitxhafa |
| Member | Learti | @Le4rt |
| Assistant | Lorent Sinani | @lorentsinani |

## Where we stand

**Done**
- Private repo created, `main` protected (PRs only, TeamLead approves)
- Team rules in `README.md`, agent rules in `AGENTS.md`, secrets ignored via `.gitignore`
- GitHub Project board: Backlog → Todo → In Progress → In Review → Done
- Ideas collected in `ideas/` (Genti, Alberti, Arianiti, Albatriti) and the chosen idea written up in `notes/project-idea.md`
- Tech stack decided: Next.js + TypeScript, Supabase (PostgreSQL), small Python (FastAPI) service (see `notes/project-idea.md`)
- `notes/product-spec.md`: the complete description of the product, version 2 since 5 Nov 2026
- The professor reviewed the idea on 5 Nov 2026, liked it, and gave the direction for version 2
- #50: project setup done. The app is live at https://kontix.onrender.com
- #27: UI/UX review closed on 29 Oct 2026. Proposals merged for Genti, Alberti, Arianiti and Albatriti in `design/proposals/{name}/`

**In progress**
- #3: idea tasks are done. All six idea cards (#4–#9) were closed on 20 Oct 2026.
- Product name: **Kontix** proposed on 20 Oct, waiting for the team to confirm
- #49: foundation week, due Sunday 8 Nov, 18:00. Everyone has their own issue (#50–#56):
  - **Backend and database:** Genti (#51 architecture) and Arianiti (#52 database schema)
  - **Frontend:** Alberti (#53 app shell and SQ/EN) and Albatriti (#54 shared UI components). Both can start now
  - **Data:** Edoniki (#55 chart of accounts and Kosovo rules sheet) and Learti (#56 demo data)

**Not decided yet**
- Product name (Kontix proposed, team confirms)
- Module split after foundation week (who owns which module)
- Sprint length and dates
- Project deadline and grading criteria (to ask Lorent)

## Next steps

1. Finish foundation week (#49), due Sunday 8 Nov, 18:00, with the version 2 changes in `notes/product-spec.md` section 13
2. Ask the professor the tax rules for small businesses that keep their own books (spec section 12)
3. Confirm the product name (Kontix)
4. Start the build order in spec section 13, with the pairs proposed there

## Decision log

Append new decisions at the bottom. Never delete old ones.

- **2026-10-13:** Repo created. `main` is locked, and only the TeamLead approves PRs.
- **2026-10-15:** Everything on GitHub (issues, PRs, board) is written in English.
- **2026-10-15:** Each member has their own idea sub-issue under #3.
- **2026-10-15:** `notes/` is the project's memory for humans and AI agents.
- **2026-10-15:** Personal ideas go in `ideas/`; only the chosen idea goes in `notes/`. PR descriptions are in English.
- **2026-10-15:** Everything in the repo is in English (README, docs, code, issues, PRs).
- **2026-10-15:** The app UI has a language switch: Albanian (default) and English.
- **2026-10-15:** Board automation: a PR with `Closes #N` moves the card to In Review; merging moves it to Done.
- **2026-10-16:** Every task gets a deadline (issue body + board "Deadline" field). Idea tasks #3–#9 are due Monday 19 Oct, 18:00.
- **2026-10-20:** Idea chosen: an accounting system for accountants who manage many companies (also single-company mode), built from the ideas of Genti, Alberti, Arianiti and Albatriti. Scope in three tiers, see `notes/project-idea.md`. "CashCode" stays the team name; the product name is decided by team vote.
- **2026-10-20:** Idea tasks #3–#9 closed as done (Edoniki and Learti presented their ideas together).
- **2026-10-20:** Product name **Kontix** proposed by the TeamLead (*konto* + *-ix*); earlier candidates dropped. The team confirms it.
- **2026-10-20:** UI prototype added in `design/` (all tier 1 pages, three user modes) with the UX research behind it. It is published to GitHub Pages on every change to `design/` on `main`. Theme still in development.
- **2026-10-20:** UI/UX review of the prototype (#27): every member proposes changes in their own copy under `design/proposals/{name}/` with a `notes.md`, one focus area each (#28–#33), due 26 Oct, 18:00. The TeamLead merges the best ideas into `design/index.html`.
- **2026-10-20:** Change to #27: no focus areas this week. Everyone reviews every page and feature of the whole prototype and gives improvement ideas for every detail. The work is not split yet.
- **2026-10-20:** #27 deadline moved to Sunday 25 Oct, 16:00. The review is a week-long task: research other systems and think through every detail. Members move their own card to In Progress when they start (the board does not do it automatically).
- **2026-10-20:** Tech stack decided: Next.js + TypeScript, Supabase (PostgreSQL), and a small Python (FastAPI) service for AI and import. Architecture rules (server-side accounting logic, one-transaction posting, `company_id` + Row Level Security from day one, precomputed balances, background jobs) are in `notes/project-idea.md` and `AGENTS.md`.
- **2026-10-29:** UI/UX review (#27) closed. The proposals of Genti, Alberti, Arianiti and Albatriti are merged into `design/proposals/`. Genti and Arianiti design the backend and database architecture.
- **2026-10-31:** We work in pairs: Genti and Arianiti on backend and database, Alberti and Albatriti on frontend, Edoniki and Learti on data (#49).
- **2026-10-31:** No merged prototype. We build the real app directly: the look comes from `design/proposals/genti/`, the logic from the other proposals. `design/index.html` stays as it is.
- **2026-10-31:** The app is hosted on Render, and the database is a separate Supabase project in Frankfurt. Render deploys `main` automatically.
- **2026-10-31:** Change to the decision above: `design/index.html` is now the one prototype. It combines the proposals of Genti, Alberti, Arianiti and Albatriti, plus two ideas from Edoniki, and it is the one reference for the frontend. The review copies stay in `design/proposals/`.
- **2026-10-31:** `notes/product-spec.md` added as the complete description of the product. New features from the proposals were placed into the tiers there.
- **2026-11-02:** Architecture written in `notes/architecture.md` (#51), with a first sketch of the tables in `notes/database.md` for Arianiti (#52). The ledger rules live in PostgreSQL functions (`post_entry` is the only way into the journal), the server talks to the database as the signed-in user, the company is in the URL, slow work goes through a `jobs` table worked by the Python service, and that service has a database role without ledger rights.
- **2026-11-05:** The professor reviewed the idea and liked it. Version 2 of the product, following his direction: a website where the user picks **freelance** (one accountant, many companies) or **own business** (an owner who isn't an accountant runs his own books), and AI that minimises manual work so the books need as few people as possible. AI document reading, the three groups (safe, need your decision, ask the owner), bulk approval and plain questions move into tier 1. The CEO dashboard stays in both modes, and the current month is shown live but marked as not yet checked. The platform admin stays and can't see the books. **Removed:** the auditor mode and role (the accountant and the AI's checks replace it, and the tier 3 inspector link covers outside access) and the "company accountant" mode (replaced by own business). Roles are now `admin`, `accountant` and `owner`. Updated: `product-spec.md`, `project-idea.md`, `architecture.md`, `database.md`.
- **2026-11-05:** Two answers from the TeamLead. **Own business is for every company:** small and large, VAT-registered or not; the menus adapt. Large companies must have an external audit by law, so the **inspector link moves from tier 3 to tier 2**. **The admin is the platform admin:** users, companies and changes on a user's account when needed, never the books or other confidential data. Which account changes the admin may make is decided later.
- **2026-11-05:** After foundation week, Genti, Arianiti, Alberti and Albatriti build the system. Edoniki and Learti build the public website (#67) once #55 and #56 are done. Genti starts step 1 with sign-up, sign-in and sign-out (#66). Both are due Sunday 15 Nov, 18:00.
- **2026-11-08:** Improvement plan in `notes/improvement-plan.md`, after research on ERP systems, Kosovo law and the official security guidance. Lorent's requirement: in own-business mode the owner does all of his accounting by himself, and an accountant is optional. Design, features and the AI come first. Sign-up and sign-in (#66) move later, with a test sign-in for the team now. Freelance mode stays as designed. The plan is a proposal until Arianiti's analysis (#73).
