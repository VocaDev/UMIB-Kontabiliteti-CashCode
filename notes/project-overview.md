# CashCode — Project Overview

> **Last updated:** 2026-10-15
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

**In progress**
- #3: everyone sets up the repo locally and writes an idea (#4–#9, one per person, in `ideas/`). **Deadline: Monday 19 Oct 2026, 18:00.**

**Not decided yet**
- The project idea
- Tech stack
- Module split (who builds what)
- Sprint length and dates
- Project deadline and grading criteria (to ask Lorent)

## Next steps

1. Collect the 6 ideas (each person writes theirs in `ideas/`, as their issue says), choose one, and write the chosen idea up in `notes/project-idea.md`
2. Ask the lecturer and Lorent what the system must do and how it's graded
3. Decide the tech stack
4. Split modules between people and plan the sprints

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
