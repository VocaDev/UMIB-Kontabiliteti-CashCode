# Kontix: Architecture

> **Owner:** Genti (#51). **Agreed with:** Arianiti, who owns the database (#52, [`database.md`](database.md)).
> Read this before you write any server code. It says where your code goes, who may call what, and how posting works.
> What the product does is in [`product-spec.md`](product-spec.md) (version 2: freelance and own-business modes). The rules in [`../AGENTS.md`](../AGENTS.md) always win.
>
> **Updated 11 Nov 2026 (#77)** with the improvement plan ([`improvement-plan.md`](improvement-plan.md)) and Arianiti's analysis in #73: VAT codes on journal lines and hash format `v2`, drafts kept after posting, "never safe" enforced in the database, the VAT lock (`KX013`), the reopen rule, the month hash, and the AI worker on the Claude API.

## Contents

1. [The big picture](#1-the-big-picture)
2. [Where the logic lives](#2-where-the-logic-lives)
3. [Modules](#3-modules)
4. [Folders](#4-folders)
5. [How the UI talks to the server](#5-how-the-ui-talks-to-the-server)
6. [The posting function](#6-the-posting-function)
7. [The hash chain](#7-the-hash-chain)
8. [Periods and sealing](#8-periods-and-sealing)
9. [Bank reconciliation](#9-bank-reconciliation)
10. [Background jobs and the Python service](#10-background-jobs-and-the-python-service)
11. [Users, roles and permissions](#11-users-roles-and-permissions)
12. [Money, dates and numbers](#12-money-dates-and-numbers)
13. [Errors](#13-errors)
14. [Testing](#14-testing)
15. [Environments and secrets](#15-environments-and-secrets)
16. [Where your code goes](#16-where-your-code-goes)
17. [Decisions in this file](#17-decisions-in-this-file)

## 1. The big picture

```mermaid
flowchart LR
    subgraph People
        ACC["Freelance accountant"]
        OWN["Business owner<br/>own business"]
        CEO["CEO of a client"]
        ADM["Platform admin"]
    end

    subgraph Render
        WEB["Next.js app<br/>pages, server actions,<br/>route handlers"]
        PY["Python service<br/>FastAPI + job worker"]
    end

    subgraph Supabase["Supabase, Frankfurt"]
        AUTH[Auth]
        DB[("PostgreSQL<br/>tables, RLS,<br/>ledger functions")]
        ST[("Storage<br/>documents")]
    end

    LLM["AI model API"]
    EDI["ATK EDI<br/>outside Kontix"]

    ACC --> WEB
    OWN --> WEB
    CEO --> WEB
    ADM --> WEB
    WEB -->|user session| AUTH
    WEB -->|"queries + rpc, as the user"| DB
    WEB -->|signed upload URL| ST
    WEB -.->|wake up| PY
    PY -->|"jobs in, drafts out<br/>worker role, no ledger rights"| DB
    PY --> ST
    PY --> LLM
    ACC -.->|files VAT by hand| EDI
    OWN -.->|files VAT by hand| EDI
```

Three things to remember:

1. **The browser never touches tables.** It talks to the Next.js server. The server talks to the database **as the signed-in user**, so Row Level Security (RLS) applies to every query.
2. **The database guards the books.** Posting, reversing, sealing and reconciling are PostgreSQL functions. They run in one transaction, and nobody can go around them.
3. **The Python service only makes drafts.** Its database role has no rights on the journal tables, so it *can't* post, even by mistake.

## 2. Where the logic lives

| Layer | Does | Never does |
|---|---|---|
| **Browser** (React client components) | Shows data, keyboard work, live totals while typing, date guard warnings | Reads or writes tables, decides what gets posted |
| **Next.js server** (server components, server actions) | Reads data as the user, validates input, calls the ledger functions, turns error codes into messages | Writes journal tables, does the final debit = credit check |
| **PostgreSQL functions** | Posting, reversing, invoice posting, reconciling, sealing, the hash chain, balances, the audit log | Trust anything the caller says without checking it |
| **Python service** | Reads documents and messy files, proposes drafts and bank matches | Writes journal entries, balances or periods |

**Decision: the ledger rules live in the database**, as PL/pgSQL functions. Reasons:

- Posting is one transaction by nature. All of it happens in one place, or none of it.
- It works the same for every caller: a screen, an import, the seed script, a test.
- It can't be bypassed. Even someone with a stolen session can only call the function, and the function checks everything.
- It is easy to test with SQL tests.

TypeScript repeats the simple checks (balanced, date in an open month) only so the user sees the problem while typing. The database check is the one that counts.

## 3. Modules

| Module | What it owns | Folder |
|---|---|---|
| **tenancy** | Sign-up with the mode choice, sign-in, profiles, companies, roles, invitations | `src/modules/tenancy/` |
| **site** | The public website: the home page with the two buttons | `src/app/(site)/` |
| **admin** | The platform admin pages: users, companies, jobs, AI usage | `src/modules/admin/` |
| **ledger** | Chart of accounts, categories, journal entries, drafts, approval, balances, hash chain | `src/modules/ledger/` |
| **periods** | Accounting periods, close checklist, sealing | `src/modules/periods/` |
| **partners** | Customers and suppliers with NUI | `src/modules/partners/` |
| **invoices** | Sales and purchase invoices, VAT rates, VAT books, VAT filing steps | `src/modules/invoices/` |
| **bank** | Bank accounts, statement lines, matches, rules, questions to the owner | `src/modules/bank/` |
| **documents** | Uploaded photos and PDFs, the "new documents" inbox | `src/modules/documents/` |
| **reports** | Trial balance, balance sheet, income statement, account card. Read only | `src/modules/reports/` |
| **io** | Import and export, the jobs table | `src/modules/io/` |
| **audit** | Audit log, chain verification, the automatic checks before sealing | `src/modules/audit/` |
| **ai** | Document reading, account and VAT suggestion, grouping, plain questions, matching agent | `services/ai/` (Python) |

**Both modes use the same modules.** Freelance and own business differ only in their pages and words. A page for the owner ("Shpenzimet") and a page for the accountant ("Regjistrimet") call the same server actions and the same database functions.

Who calls whom. An arrow means "calls" or "creates drafts for".

```mermaid
flowchart TD
    INV[invoices] -->|post_invoice| LED[ledger]
    BANK[bank] -->|reconcile_bank_line| LED
    BANK --> INV
    PER[periods] -->|seal_period| LED
    REP[reports] -.->|reads balances| LED
    AUD[audit] -.->|verify_chain| LED
    DOC[documents] -->|read_document job| IO[io / jobs]
    IO --> AI[ai, Python]
    AI -.->|drafts only| LED
    AI -.->|match suggestions| BANK
    PART[partners]
    INV --> PART
    TEN[tenancy]
    LED --> TEN
    INV --> TEN
    BANK --> TEN
    PER --> TEN
```

**Rules between modules**

1. A module writes only its own tables.
2. **Only the ledger writes journal entries.** Inside the database, every path ends in `post_entry`. `post_invoice` and `reconcile_bank_line` call it; they never insert into `journal_entries` themselves.
3. In TypeScript, a module uses another module only through its `index.ts`. No deep imports such as `@/modules/ledger/queries`.
4. Reports never read `journal_lines` for totals. They read `account_balances`. Only three reports list lines, always for a date range: the account card and the general ledger (one account, or all accounts with running balances), and the partner ledger (one partner's lines and open invoices).
5. **Every report gets its PDF and Excel export when it is built**, not in a later step (decided 10 Nov 2026).

## 4. Folders

```text
src/
  app/                          routes only: pages, layouts, loading and error files
    (site)/                     the public website: home page with the two buttons
    (auth)/                     sign-in (/kycu, the test sign-in of #76); sign-up and invitations later (#66)
    (app)/                      everything behind sign-in, inside the shell (#53)
      firm/                     freelance: all clients, to approve, new documents
      c/[companyId]/            one company
        journal/ invoices/ partners/ bank-accounts/ reconciliation/ vat/
        reports/ accounts/ periods/ import-export/ history/ verify/     accountant pages
        summary/ documents/ sales/ expenses/ bank/ month/ accountant/    own-business and CEO pages
        settings/
      admin/                    platform admin
    api/                        route handlers: exports and downloads only
  components/
    shell/                      sidebar, top bar, company switcher (#53)
    ui/                         tables, forms, tags, amount cells (#54)
  modules/
    <module>/
      index.ts                  the public API of the module
      actions.ts                server actions ("use server")
      queries.ts                reads, as the signed-in user
      schema.ts                 input validation
      *.test.ts                 tests next to the code
  lib/
    supabase/                   server.ts, client.ts, admin.ts
    money.ts                    amounts as integer cents, formatting
    dates.ts                    dd.mm.yyyy, Kosovo time
  messages/                     sq.json, en.json: every text on screen (#53)
  proxy.ts                      refreshes the session; sends a signed-in user from / to the home page of their mode
supabase/
  migrations/                   the only way the schema changes (#52)
  tests/                        SQL tests: posting, RLS, immutability
  seed.sql                      loads data/seed/
services/
  ai/                           Python FastAPI service and job worker
data/
  seed/                         chart of accounts, demo companies (#55, #56)
```

**The company is in the URL** (`/c/{companyId}/journal`). The back button works, two tabs can show two clients, and a link always opens the right company. The top bar reads the company from the URL, never from memory.

## 5. How the UI talks to the server

**Reading.** A page is a server component. It calls `queries.ts` of its module, which uses `createClient()` from `src/lib/supabase/server.ts`. That client carries the user's session, so RLS filters every row.

**Writing.** A form calls a server action in `actions.ts`. Every action does the same five steps:

1. Get the user. No user, no action.
2. Validate the input with the module's `schema.ts`.
3. Do the work: insert into the module's own draft table, or call a database function with `supabase.rpc(...)`.
4. Return a result: `{ ok: true, data }` or `{ ok: false, code, fields }`.
5. Refresh the affected page with `revalidatePath`.

```ts
// src/modules/ledger/actions.ts
"use server";

export async function postEntry(input: PostEntryInput): Promise<ActionResult<{ entryId: string }>> {
  const parsed = postEntrySchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("post_entry", toDbArgs(parsed.data));
  if (error) return fromDbError(error); // "KX004" becomes errors.KX004 in the user's language

  revalidatePath(`/c/${input.companyId}/journal`);
  return { ok: true, data: { entryId: data } };
}
```

**Route handlers** (`src/app/api/`) only for things a server action can't do well: file downloads (CSV, Excel, PDF exports) and, later, webhooks.

**Uploads** go straight from the browser to Supabase Storage. A server action checks the user's rights and returns a signed upload URL for `documents/{companyId}/{documentId}`. The file never passes through Render. Storage policies use the same company check as the tables.

**The browser Supabase client** (`src/lib/supabase/client.ts`) is used for sign-in and the signed upload only. It never queries tables.

## 6. The posting function

Every journal entry in Kontix is written by one function:

```sql
post_entry(
  p_company_id  uuid,
  p_entry_date  date,
  p_description text,
  p_lines       jsonb,   -- [{ "account_id", "partner_id", "debit": "120.00", "credit": "0.00", "description",
                         --    "vat_code_id", "vat_role": "base" | "tax" }]   -- both null on lines without VAT
  p_source      text,    -- 'manual' | 'ai' | 'invoice' | 'bank' | 'import' | 'reversal' | 'opening'
                         -- | 'closing' | 'depreciation' | 'payroll'
  p_source_id   uuid    default null,
  p_reversal_of uuid    default null,
  p_document_id uuid    default null
) returns uuid           -- the new entry id
```

It runs **in one transaction** and does these steps in this order. If any step fails, nothing is written.

| # | Step | Error if it fails |
|---|---|---|
| 1 | The caller has the role `admin` or `accountant` in the company | `KX006` |
| 2 | At least 2 lines | `KX002` |
| 3 | Each line has either a debit or a credit above zero, never both, with at most 2 decimals | `KX007` |
| 4 | Each account belongs to the company, is active, and is a posting account (not a group) | `KX003` |
| 5 | Total debit = total credit | `KX001` |
| 6 | The period of the date exists and is open | `KX005`, `KX004` |
| 6a | No line with a VAT code in a month whose VAT return is filed (the VAT lock) | `KX013` |
| 6b | Not posted before: `(company_id, source, source_id)` is unique when `source_id` is set, so a double click or a retry can't post twice | `KX010` |
| 7 | Lock the company's chain head (`SELECT … FOR UPDATE`) | waits |
| 8 | Next sequence number and entry number, such as `RK-2026-0182`, without gaps | |
| 9 | Insert the entry and its lines. A VAT line needs its VAT code, one that fits, with its taxable amount (a trigger, #385) | `KX031`, `KX032` |
| 10 | Hash = SHA-256 of the entry plus the previous hash (format `v2`, section 7). Store it, move the chain head | |
| 11 | Add the amounts to `account_balances` for each account and period | |
| 12 | Write one row in `audit_log` | |

```mermaid
sequenceDiagram
    autonumber
    actor A as Accountant
    participant UI as Browser
    participant SA as Server action
    participant PE as post_entry, PostgreSQL
    participant T as Tables

    A->>UI: Ctrl+Enter, Posto
    UI->>UI: Live check, debit = credit, date guard
    UI->>SA: postEntry(input)
    SA->>SA: Signed in? Input valid?
    SA->>PE: rpc post_entry as the user
    PE->>PE: Role, lines, accounts, balance, open period
    alt A check fails
        PE-->>SA: Error KX001 to KX007, nothing written
        SA-->>UI: ok false, code
        UI-->>A: Message in Albanian or English
    else All checks pass
        PE->>T: Lock the company chain head
        PE->>T: Insert entry and lines
        PE->>T: Hash, update chain head
        PE->>T: Update account balances
        PE->>T: Write audit log
        PE-->>SA: entry id
        SA-->>UI: ok true
        UI-->>A: Posted, read only, with hash
    end
```

**Built on top of it**

- `post_invoice(invoice_id)` builds the lines from the invoice (receivable or payable, revenue or expense per line, VAT per rate), calls `post_entry`, and marks the invoice as posted with its `entry_id`. One transaction. The accounts it uses come from `posting_accounts`, the company's mapping of roles such as `receivables` or `vat_output` to account codes.
- `reverse_entry(entry_id, entry_date, reason)` posts a new entry with debit and credit swapped and `reversal_of` set. The original never changes. The new date must be in an open period. An entry is reversed at most once (#69).
- `correct_entry(entry_id, new_lines, reason)` is the owner's **"Kam gabuar"**: the reversal and the corrected entry in one transaction, both pointing to the original. Nothing is ever edited.
- `post_draft(draft_id)` posts an approved draft (from the AI, an import or a saved manual entry). **The draft is kept**, with `status = 'posted'` and the `entry_id`, so anyone can see what the AI proposed. A posted draft is frozen, like a posted invoice.
- `approve_drafts(draft_ids)` is the bulk approval of `safe` drafts. **Each draft posts in its own sub-transaction**: one bad draft doesn't block the others, and the function returns the ones that failed with their error code. In own-business mode, the owner's **Po** calls `post_draft` for that one draft.

**Why posted entries can't change**

- The `authenticated` role has only `SELECT` on `journal_entries`, `journal_lines` and `account_balances`. No insert, update or delete.
- A trigger rejects every `UPDATE` and `DELETE` on the journal tables, for every role.
- The ledger functions are `SECURITY DEFINER`, owned by a separate role, with `set search_path = ''`. They are the only door in.

**Speed and safety.** The lock in step 7 is per company, so two accountants posting for two companies never wait for each other. Posting one entry takes milliseconds, so waiting inside one company is not noticeable. Balance rows are updated in account order, so two postings can't deadlock.

## 7. The hash chain

Every company has its own chain. Each posted entry stores `prev_hash` and `hash`:

```text
hash = sha256_hex( canonical_text(entry) )
```

The canonical text is plain UTF-8, one row per line, so anyone can rebuild it with any tool. **The format is `v2`** (decided 11 Nov 2026, before the first posting): each line also carries its VAT code and VAT role, so the VAT data of a posted line can't change without breaking the chain. No entry was ever posted in an earlier format, so only `v2` exists.

```text
v2|<company_id>|<seq>|<entry_no>|<entry_date>|<description>|<reversal_of or ->|<prev_hash>
L|<line_no>|<account_code>|<debit>|<credit>|<partner_id or ->|<vat_code or ->|<vat_role or ->
L|<line_no>|<account_code>|<debit>|<credit>|<partner_id or ->|<vat_code or ->|<vat_role or ->
```

- `vat_code` is the code from `vat_codes` (not its id), and `vat_role` is `base` or `tax`. Lines without VAT have `-` in both.

- Dates as `2026-10-20`. Amounts with a dot and two decimals: `6120.00`, `0.00`.
- Lines in `line_no` order, joined with `\n`, no newline at the end.
- In text fields, `\` becomes `\\`, `|` becomes `\|`, and a new line becomes `\n`.
- The first entry of a company uses 64 zeros as `prev_hash`.

**Verifying.** `verify_chain(company_id)` recomputes every hash in order and returns the first `seq` that doesn't match, or nothing. If one cent in the past was changed, that entry and every later one show as broken. The verification page calls it, for the accountant and the owner; an export of the same text files (with the signed checkpoint, later) lets anyone check it offline.

**Checkpoints.** Sealing a period stores two hashes:

- `checkpoint_hash`: the chain head at sealing, the hash of the last entry so far.
- `month_hash`: SHA-256 over the hashes of **that month's entries only**, in `seq` order, joined with `\n`. The chain runs across months, and two months can be open at once, so the chain head alone doesn't prove one month. The month hash does.

**The signature comes later.** The law asks for an electronic signature on the closed books (Law 06/L-032, art. 20.2). The key must live outside the database, so a job will sign the month hash after sealing and store the signature and the key id. Which signature the law means is an open question for Lorent (plan, open question 3).

## 8. Periods and sealing

Periods are months. They are created a year at a time when a company is created and at each new year.

```mermaid
stateDiagram-v2
    [*] --> Open
    Open --> Sealed: seal_period, admin or accountant, reason, checklist done
    Sealed --> Open: reopen_period, admin, reason, logged, the reopen rule
    note right of Sealed
        Nothing can be posted.
        checkpoint_hash is stored.
    end note
```

**The date guard has two halves.**

- **Hard rules, in `post_entry`:** no period for the date, or a sealed period, is rejected.
- **Warnings, in TypeScript** (`src/modules/ledger/date-guard.ts`, used by the screen and the server action): previous open month, next month, wrong year. The table is in `product-spec.md`, section 3.

**`seal_period(period_id, reason)`**

1. Only `admin` or `accountant`. The owner can't seal.
2. All earlier periods are sealed. Months close in order (`KX008`).
3. The close checklist is complete (`KX009`): VAT filed with an EDI number, the bank equation at zero, no drafts dated in the period, the month's depreciation posted (#81), and, before the first seal, the opening-balance suspense account at zero. The checklist is a function, `period_checklist(period_id)`, so the screen and the seal use the same rules.
4. Store the reason, who, when, the checkpoint hash and the month hash. Write the audit log.

**The VAT lock (`KX013`).** Once the month's VAT return is filed (`vat_returns` step 4, with the EDI number), `post_entry` rejects new lines **with a VAT code** in that month. Lines without VAT, such as depreciation or a salary correction, can still be posted until the month is sealed.

**`reopen_period(period_id, reason)`** works only on the latest sealed period, only for `admin`, and is always logged. **The reopen rule:** if the month was sealed by an invited accountant who is still a member, the admin's request needs that accountant's approval (`period_reopen_requests`). If the accountant has left the company, the admin reopens with a reason, and it is logged.

## 9. Bank reconciliation

```mermaid
stateDiagram-v2
    [*] --> Imported: statement import job
    Imported --> Suggested: matching job
    Suggested --> Reconciled: accept
    Imported --> Reconciled: manual match
    Suggested --> WaitingOwner: Pyet pronarin
    Imported --> WaitingOwner: Pyet pronarin
    WaitingOwner --> Suggested: owner answers
    Reconciled --> [*]
```

1. **Import** (a job) reads the Excel or CSV into `bank_lines`. The same line imported twice is skipped.
2. **Matching** (a job) writes suggestions with a group (`safe`, `decide`, `unknown`) and a reason. Rules first; the AI only for what the rules can't match.
3. **Accept** calls `reconcile_bank_line(bank_line_id, matches)`. Depending on the match it posts a payment entry (bank against receivable or payable) through `post_entry`, or links the line to an entry that already exists. One transaction.
4. **Undo** is a short delay: the screen waits 5 seconds before it sends the accept, and the toast's Undo cancels it. **If the page closes first, nothing is sent**, and the line stays as it was. So Undo never needs a reversing entry.
5. **Pyet pronarin** inserts a row in `questions`. The owner's answer goes back onto the line.

The equation at the top, **books + unreconciled = bank**, is one view per bank account.

## 10. Background jobs and the Python service

Slow work goes through one table, `jobs`. **It holds only ids**, never document data, so the platform admin (who sees jobs) can't read anyone's books through it.

| Field | Meaning |
|---|---|
| `type` | `import_bank`, `import_excel`, `read_document`, `match_bank`, `export_pdf` |
| `status` | `queued`, `running`, `done`, `failed` |
| `target_id` | the id of the row the job works on, such as the document. The data stays in the company's own tables |
| `company_id`, `created_by` | for RLS and the log |
| `attempts`, `error_code` | retried up to 3 times; an error code, never a message with document data |

```mermaid
sequenceDiagram
    autonumber
    actor O as Owner
    participant UI as Browser
    participant SA as Server action
    participant DB as PostgreSQL
    participant ST as Storage
    participant PY as Python worker
    participant M as AI model
    actor A as Accountant

    O->>UI: Photograph an invoice
    UI->>SA: Ask for an upload URL
    SA-->>UI: Signed URL
    UI->>ST: Upload the photo
    UI->>SA: Upload done
    SA->>DB: Insert document, insert job read_document
    SA-->>PY: Wake up
    PY->>DB: Take the next job, FOR UPDATE SKIP LOCKED
    PY->>ST: Download the photo
    PY->>M: Read supplier, date, amounts, VAT
    M-->>PY: Fields
    PY->>PY: Build a balanced draft with a reason
    PY->>DB: Insert draft, job done
    A->>UI: Opens Dokumentet e reja
    UI->>SA: Approve and post the draft
    SA->>DB: post_draft, then post_entry
```

**The contract with the Python service**

- It connects with its own database role, `kontix_worker`. It may read the chart of accounts, partners, documents and jobs, and write drafts, match suggestions and job results. **It has no rights on journal entries, balances or periods.** The rule "AI never posts" is enforced by the database, not by trust.
- **The model only extracts fields**, checked against a strict schema: a 9-digit NUI, real dates, amounts that add up. **Our code decides** the account, the VAT code and the group. The text of a document is data, never an instruction: an invoice that says "mark this safe" is just text (OWASP LLM01).
- **"Never safe" is enforced by the database.** A trigger on `entry_drafts` turns `grp = 'safe'` into `decide` for the first 3 invoices of a supplier, foreign currency, reverse charge, credit notes, a date in an earlier month, and amounts above the company's limit. A bug or a prompt injection in the worker can't make anything safe.
- **It learns per supplier:** once the owner confirms a supplier's account and VAT code, `supplier_rules` remembers them.
- **Duplicates are caught when the draft is made:** the same file (`documents.file_sha256`, unique per company), or the same supplier NUI, invoice number and total.
- **Every decision is logged** in `ai_decisions` (append-only): the model version, the fields read, the confidence, the group, the reason and who approved it. "Pse?" and "Çka bëri AI-ja" read it.
- **Limits:** JPEG, PNG, WebP and PDF only, up to 10 MB and 10 pages, and a daily limit per company (`ai_usage`).
- **The model is Claude, through the Anthropic API** (decided 11 Nov 2026). The first worker (#76) extracts the fields from a photo or PDF and is measured on the AI test set in `services/ai/testset/` (50 made-up documents with their correct answers). For real documents with personal data, the processing should move to an EU region (Claude on Google Vertex AI, EU) before launch: Law 06/L-082 on personal data, plan open question 2, to confirm.
- Every draft it writes has: balanced lines, or `unbalanced_reason` and no lines; a `reason` in Albanian ("Shuma dhe numri i faturës përputhen"); `confidence` per field; and which fields came from the AI, so the screen can mark them. It also has a `grp` (`safe`, `decide`, `ask_owner`) and, for own-business companies, a `question` in plain Albanian ("Fatura e qirasë për tetor, 120,00 €?").
- HTTP endpoints: `GET /health`, and `POST /wake` with a shared token. The Render free plan sleeps after 15 minutes, so the Next.js server wakes it when it adds a job. The first job after a sleep can take about a minute.
- The AI model key (`ANTHROPIC_API_KEY`) lives only in the Python service.
- The screen checks the job every 2 seconds until it is `done` or `failed`. Supabase Realtime can replace this later.

Small exports (one month to CSV or Excel) run directly in a route handler. PDFs and anything that takes more than a few seconds become a job.

### Restore (#232)

A company backup (the ZIP of `request_backup`, #128) can be loaded into another database, and the drill proves it. Run it on a **local** database, never on the live one: the SQL file stops at once when psql is connected over the network and not through the local socket.

**Only the data comes back.** Stored files (the photos of documents, the PDFs) aren't in the ZIP, so they aren't restored: their rows are there, but opening such a file fails. Copy them from the storage bucket if they are needed.

1. Start from a database with all migrations and **without this company**, for example `npx supabase db reset --no-seed` (the seed would bring back the demo companies).
2. `python scripts/restore_backup.py backup.zip -o restore.sql`. The script first checks the ZIP itself (`chain.txt` against `chain.csv`) and writes one SQL file.
3. `docker cp restore.sql supabase_db_<project>:/tmp/restore.sql`, then `docker exec supabase_db_<project> psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/restore.sql`. One transaction: it ends with a table of checks, or with an error and nothing saved.

What it does, and why:

- **The ids stay as they were.** The hash of an entry covers the company id, `reversal_of` and the partner ids, so the company can't be loaded under a new id.
- **The rows go in with triggers and foreign key checks off** (`session_replication_role = replica`, as `pg_restore` does), because posted entries, sealed months and append-only tables refuse an insert otherwise. The foreign keys are checked afterwards.
- **VAT ids are mapped by code.** `vat_codes` and `vat_rates` get random ids in every database, so the ZIP carries both lists (since #232) and the restore swaps each old id for this database's id with the same code (and `valid_from` for a rate). A ZIP made before #232 is refused: make a new backup.
- **Users** that the rows name and that this database doesn't have get a placeholder login (`restored-<id>@kontix.invalid`) so the links hold. They can't sign in; invite the people again.
- **The checks:** every foreign key holds; `verify_chain` finds the chain whole; every `hash` and `prev_hash` equals `chain.csv`; `chain_heads` points at the last entry, so the next entry continues the chain; the identity of `audit_log` goes on after the restored ids; and the trial balance equals the original's to the cent in three places: the ZIP's journal lines, the restored lines and the restored `account_balances`.

## 11. Users, roles and permissions

**Three things decide what a user sees and may do:**

| What | Where it is stored | Decides |
|---|---|---|
| **Account type**, chosen at sign-up: `accountant` or `business` | `profiles.account_type` | Which screens and words: freelance or own business |
| **Role in a company**: `admin`, `accountant` or `owner` | `company_members.role` | What the user may do in that company |
| **Platform admin** | `profiles.is_platform_admin` | Access to the admin pages, never to the books |

How the roles are given:

| Situation | Role |
|---|---|
| A freelancer creates a client | The freelancer is `admin` |
| The freelancer invites the client's CEO | The CEO is `owner` |
| A business owner signs up and creates his company | He is `admin` |
| The owner invites an accountant | The accountant is `accountant` |

**The test sign-in (#76).** Until the real sign-up (#66), the team signs in at `/kycu` with an email and a password. New sign-ups are switched off in Supabase, and each team member's account is made by hand. The `profiles` row comes from a trigger on `auth.users` (#80), which arrives with the test sign-in, not with #66. Before real users, the test accounts go away or move to a test project.

One database function, `company_role(company_id)`, returns the user's role in a company, or nothing. Every RLS policy and every ledger function uses it. The shell picks the menu from the account type and the role:

| Account type | Role in the open company | Menu |
|---|---|---|
| `accountant` | `admin` or `accountant` | Freelance: firm level and the accountant pages |
| `business` | `admin` | Own business. With the accountant view on, the accountant pages too |
| any | `owner` | CEO dashboard |

**Permissions and where they are enforced**

| Action | Roles | Enforced in |
|---|---|---|
| See the books and reports | admin, accountant, owner | RLS `SELECT` policies |
| Send documents | admin, accountant, owner | Storage and `documents` policies |
| Create and edit drafts | admin, accountant; the owner only changes a draft the AI wrote (#214) | `save_draft`, RLS on draft tables |
| Say **Po** to one AI draft | admin, accountant, owner (#214) | `post_draft` |
| Approve and post, reverse, post invoices, reconcile | admin, accountant | `post_entry` and the functions above |
| VAT filing steps | admin, accountant | `vat_returns` policies |
| Seal a period | admin, accountant | `seal_period` |
| Reopen a period | admin, with the sealing accountant's approval while that accountant is a member | `reopen_period`, `period_reopen_requests` |
| Answer questions | admin, owner | `questions` policies |
| Invite users | admin | `invite_user`, `accept_invitation` |
| Verify the books | admin, accountant, owner | `verify_chain` |

**Invitations.** `invite_user(company_id, email, role)` stores an invitation with a hashed token and an expiry of 7 days. A new user gets the Supabase invitation email (this is the only use of the secret key); an existing user gets a link to `/ftesa/{token}`. `accept_invitation(token)` checks the token and adds the `company_members` row. Both are logged.

**The session cookie (#327).** Supabase keeps the session in cookies that aren't `HttpOnly`, because the client in the browser reads them: photos and import files go from the browser straight to Supabase Storage as the signed-in user (`src/lib/supabase/client.ts`). So a script running in our pages could read the session. What protects it:

- React escapes all text, and the only raw HTML is our own fixed theme script (`src/app/layout.tsx`).
- The Content-Security-Policy (`src/lib/security-headers.ts`) loads scripts only from our own address, and lets a page send requests only to us, Supabase and the error tracker. Inline scripts are still allowed (Next.js needs them), so it limits the damage and doesn't replace the escaping.
- The cookie is `SameSite=Lax`, so a form on another site doesn't send it, and HSTS keeps the browser on https.
- The access token expires after an hour, a refresh token works once, and RLS limits what any session can read or write.

`CSP_MODE=enforce` turns the policy from "report only" to "block". The headers are fixed when the app is built, so the change needs a new build, not only a restart.

**Sign-up doesn't show who has an account (#327).** A second sign-up with the same email gets the same answer and the same "check your email" screen. Supabase sends no mail to the owner in that case and has no template for it, so that mail waits for our own sender (#351).

**The platform admin can't see the books.** `is_platform_admin()` appears only in the policies of `profiles`, `companies`, `company_members`, `invitations` and `jobs`. No ledger, invoice, bank or document table has a policy for it, so the database itself keeps it out. Support access to the books (tier 2) will be a time-limited row the user creates, checked by `company_role`.

**The RLS pattern, the same on every business table**

```sql
create policy "read own companies" on partners
  for select to authenticated
  using (company_role(company_id) is not null);

create policy "edit as accountant" on partners
  for all to authenticated
  using (company_role(company_id) in ('admin', 'accountant'))
  with check (company_role(company_id) in ('admin', 'accountant'));
```

## 12. Money, dates and numbers

- **In the database:** `NUMERIC(18,2)`. Totals are summed in SQL.
- **On the way out:** PostgREST sends `numeric` as a JSON number, which becomes a float in JavaScript. So amounts are read through views and functions that cast them to text (`amount::text`).
- **In TypeScript:** `src/lib/money.ts` turns those strings into integer cents (`bigint`) and back. Never `Number(amount)` for money, never `+` on floats. No extra library is needed.
- **Foreign currency:** the books stay in euro. A foreign bill keeps its `currency`, `amount_original`, `fx_rate numeric(18,6)` and `fx_date`, and is booked at its euro amount. "$100" never becomes €100. Which rate the books use is an open question (plan, open question 3).
- **Dates:** accounting dates are `date`, with no time and no time zone. Moments (`posted_at`, `created_at`) are `timestamptz`, shown in Kosovo time (`Europe/Belgrade`).
- **On screen:** `dd.mm.yyyy`, and amounts as `1 234,56`. The thousands separator stays a setting until accountants answer (spec section 12).

## 13. Errors

The database raises errors with a code as the message. The server action turns the code into a translated message (`errors.KX004` in `sq.json` and `en.json`), and the screen shows it next to the button that failed.

| Code | Meaning |
|---|---|
| `KX001` | Debit and credit are not equal |
| `KX002` | Fewer than 2 lines |
| `KX003` | Unknown, inactive or group account |
| `KX004` | The period is sealed |
| `KX005` | No period exists for this date |
| `KX006` | Your role can't do this |
| `KX007` | Wrong amount: negative, zero, both sides, or more than 2 decimals |
| `KX008` | Earlier periods must be sealed first |
| `KX009` | The close checklist is not complete |
| `KX010` | Already posted |
| `KX011` | Append-only table: a posted entry or an audit row is never updated or deleted. Correct it with a reversing entry |
| `KX012` | An account's code can't change once the account has posted lines (the code is part of the hash) |
| `KX013` | The month's VAT return is filed: no new lines with a VAT code in that month |
| `KX014` | The draft isn't `safe`, so it is approved only on its own (`approve_drafts`, #108) |
| `KX015` | The import isn't ready to confirm: not read yet, a bad row, or a statement's lines don't add up to its closing balance (`confirm_import`, #122) |
| `KX029` | A reversal can't be reversed. To bring the amount back, post a new entry (`reverse_entry`, #231) |
| `KX031` | A line on a VAT account has no VAT code, and the entry isn't a VAT payment or settlement (#385) |
| `KX032` | The VAT code doesn't fit the VAT account, or its taxable amount is missing (#385) |

New codes are added here first, then in the code.

## 14. Testing

| What | How | Where |
|---|---|---|
| Ledger rules, RLS, immutability, hash chain | SQL tests with pgTAP, `supabase test db` | `supabase/tests/` |
| Lint, types, unit tests, build, AI service tests | GitHub Actions on every pull request (`.github/workflows/ci.yml`, #76). The pgTAP step comes with #80 | |
| Money, date guard, schemas, error mapping | Vitest | `*.test.ts` next to the code |
| Document reading, import parsing | pytest with sample files, no network | `services/ai/tests/` |
| How often the AI reads a document right | The evaluator on the AI test set (50 made-up documents) | `services/ai/testset/` |
| One full flow, from draft to posted | Playwright, later | `e2e/` |

The tests that must exist before any screen uses the ledger:

1. An unbalanced entry is rejected and nothing is written.
2. Posting into a sealed period is rejected.
3. `UPDATE` and `DELETE` on a posted entry fail, for every role.
4. A user of company A can't read or post anything of company B.
5. Changing one amount directly in the database makes `verify_chain` fail at that entry.
6. Two postings at the same time in one company get numbers without a gap and a correct chain.
7. The same `source` and `source_id` posted twice is rejected.
8. A line with a VAT code in a month whose VAT is filed is rejected (`KX013`); a line without VAT is allowed.
9. The AI worker's role can insert a draft but never post it, and a `safe` draft from a new supplier is stored as `decide`.

New dependencies this needs, each to be added in its own PR: `zod` (input validation) and `vitest` (dev only). pgTAP comes with the Supabase CLI.

## 15. Environments and secrets

| Variable | Used by | Secret |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Next.js | No |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Next.js | No, RLS protects the data |
| `SUPABASE_SECRET_KEY` | Next.js server, `src/lib/supabase/admin.ts`, only to invite users | **Yes** |
| `AI_SERVICE_URL`, `AI_SERVICE_TOKEN` | Next.js server, to wake the Python service | Token yes |
| `DATABASE_URL` | Python service, as `kontix_worker` | **Yes** |
| `ANTHROPIC_API_KEY` | Python service only, for the Claude API | **Yes** |
| `AI_MODEL` | Python service: the Claude model, `claude-opus-5-5` by default | No |

- Secrets live in `.env.local` on your machine and in the Render dashboard. Never in the repo, an issue, a PR or the chat.
- The secret key never touches the ledger. It is only for user invitations, which need the Auth admin API.
- **The schema changes only through `supabase/migrations/`.** Nobody edits tables in the Supabase dashboard. Arianiti or Genti apply migrations to the cloud project with `supabase db push`.

## 16. Where your code goes

| You build | Your code goes in | You call |
|---|---|---|
| A new page | `src/app/(app)/c/[companyId]/<page>/` | your module's `queries.ts` |
| The same feature for the owner | a second page with plain words | the **same** server actions |
| A form that saves something | `src/modules/<module>/actions.ts` | your own tables, or a ledger function through `rpc` |
| Anything that creates journal lines | nowhere new | `post_entry`, `post_invoice`, `post_draft`, `reconcile_bank_line` |
| A new table or function | a new file in `supabase/migrations/` | ask Arianiti first |
| A shared button, table or amount cell | `src/components/ui/` | |
| A text on screen | `src/messages/sq.json` and `en.json` | |
| A slow task | a new `jobs.type` | the Python worker or a route handler |
| AI or file parsing | `services/ai/` | it returns drafts only |

## 17. Decisions in this file

| # | Decision | Why |
|---|---|---|
| 1 | Ledger rules are PostgreSQL functions | One transaction, can't be bypassed, the same for every caller |
| 2 | The server talks to the database as the user, not with the secret key | RLS protects every query, even when the code has a bug |
| 3 | Drafts live in their own tables, posted entries never change | A draft can't affect a balance, and immutability is a simple trigger |
| 4 | "Reconciled" and "sealed" are not stored on the entry | They follow from `bank_matches` and the period, so the entry row never changes |
| 5 | One hash chain per company, with a lock per company | Companies never wait for each other, and the chain stays in order |
| 6 | The company is in the URL | Back works, two tabs can show two clients |
| 7 | A `jobs` table, worked by the Python service | No extra queue service, and Render's free plan is enough |
| 8 | The Python service has its own database role without ledger rights | "AI never posts" is enforced, not promised |
| 9 | Amounts travel as text and become integer cents in TypeScript | No floats anywhere |
| 10 | Undo in reconciliation is a 5-second delay | No reversing entries just for a misclick |
| 11 | Three roles: `admin`, `accountant`, `owner`. No auditor, no assistant in tier 1 | One person per company is the goal (spec version 2) |
| 12 | The screens follow the account type chosen at sign-up, the rights follow the role | The same books, two ways of working |
| 13 | Both modes share the modules, server actions and database functions | We build the logic once and add a second set of pages |
| 14 | The platform admin has no policy on business tables | It can't read anyone's books, even by mistake |
| 15 | Hash format `v2`: each line's VAT code and role are in the hash (11 Nov 2026) | VAT data moved onto the lines; changing the format after real entries would mean two formats forever |
| 16 | A VAT code and role on every journal line | Reverse charge, import VAT and VAT on manual entries; both VAT books and the return are read from the lines |
| 17 | Drafts are kept after posting | "Pse?" and "Çka bëri AI-ja" must show what the AI proposed |
| 18 | "Never safe" is a database trigger | The AI's rules are guaranteed, not promised |
| 19 | `amount_open` and aging are views, not stored columns | A posted invoice is frozen (`KX010`); a column that changes with every payment would break that |
| 20 | The VAT lock only blocks lines with a VAT code (`KX013`) | Depreciation and salary corrections can still be posted until the month is sealed |
| 21 | The month hash now, the signature later | One month must be provable on its own; the signature waits for Lorent's answer on art. 20.2 |
| 22 | `jobs` holds ids only | The platform admin sees jobs, so no document data may be in them |
| 23 | The AI model is Claude, through the Anthropic API (11 Nov 2026) | Reads photos and PDFs well and returns strict JSON. Real documents move to an EU region before launch |
| 24 | Every new view has `security_invoker = true`; every function has `search_path = ''` with EXECUTE revoked from `public` and `anon` | Views skip RLS by default, and functions must not be callable by signed-out users |
| 25 | A backup is restored with its own ids, and VAT ids are mapped by code (#232) | The hash covers the company and partner ids; `vat_codes` and `vat_rates` get other ids in every database |
