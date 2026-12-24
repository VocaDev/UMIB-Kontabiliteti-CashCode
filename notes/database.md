# Kontix: Database

> **Owner:** Arianiti (#52). Started from Genti's first sketch, written together with [`architecture.md`](architecture.md). It follows version 2 of [`product-spec.md`](product-spec.md): freelance and own-business modes, roles `admin`, `accountant` and `owner`.
>
> **Status (6 Nov 2026):** the first four migrations are in [`../supabase/migrations/`](../supabase/migrations/). They build the tables #52 asks for: users and companies, the chart of accounts and periods, the journal with its hash chain, balances, partners, invoices, bank lines and the audit log. The tables still to build are at the end, in [Next](#next-tables-still-to-build), with Genti's sketch kept as it was.
>
> **Status (11 Nov 2026):** the four migrations are applied to the cloud project `kontix` (Frankfurt). The changes agreed in #73 are in [Agreed in #73: what the next migrations add](#agreed-in-73-what-the-next-migrations-add). Where they differ from the sketch at the end, #73 wins.
>
> **Status (14 Nov 2026):** migration 5 (`20261114130000_profile_trigger.sql`, #80) gives every user a `profiles` row. Migration 6 (`20261114140000_ledger_core.sql`, #80) builds the ledger core: VAT codes on journal lines, `ledger_post_entry` and the user's door `post_entry`, `reverse_entry`, `correct_entry`, `verify_chain`, and entry numbers that restart each year. Migration 7 (`20261114150000_companies_periods.sql`, #80) adds `create_company`, the templates, `categories` and `posting_accounts`.
>
> **Status (18 Nov 2026):** step 3 of #73 is built in #108: migrations 8 to 10 add `documents`, `jobs`, `ai_usage`, the Storage bucket, `entry_drafts`, `entry_draft_lines`, `ai_decisions`, the "never safe" trigger, `save_draft`, `post_draft`, `reject_draft` and `approve_drafts` (section 6).
>
> **Status (26 Nov 2026):** #155 part 1: `20261126120000_post_invoice.sql` adds `post_invoice`, the yearly sales invoice numbers and the VAT code of an invoice line (section 7). Part 2: `20261126130000_record_payment.sql` adds `record_payment`, `invoice_payments` and the view `invoice_open_amounts`.
> **Status (26 Nov 2026):** #122: `20261126140000_import_tables.sql` adds `import_batches`, `import_rows`, `bank_statements`, `bank_lines.statement_id` and `row_no`, the private bucket `imports`, `confirm_import` and `add_bank_line` (section 8).
> **Status (26 Nov 2026):** #125: `20261126150000_vat_books.sql` adds the views `vat_sales_book` and `vat_purchase_book`, the VAT books of a VAT-registered company in ATK's column order (section 9).
>
> **Status (26 Nov 2026):** #125 part 3: `20261126160000_export_pdf.sql` adds the job type `export_pdf`, the private bucket `exports`, `request_export_pdf` and `export_pdf_data` (section 10).
>
> **Status (26 Nov 2026):** #128: `20261126170000_company_backup.sql` adds the job type `export_backup`, the private bucket `backups`, `request_backup` and `backup_data` (section 11).
>
> **Status (15 Dec 2026):** #356: `20261217110000_supplier_rules.sql` adds `supplier_rules`: what a person confirmed for a supplier, saved by a trigger when a draft is posted (section 6).
>
> **Status (15 Dec 2026):** #355: `20261217130000_bank_line_questions.sql` adds `bank_line_questions`, `ask_about_line` and `answer_line`: the accountant asks the client about a bank line, and the client answers (section 13).

## How to change and test the schema

- **The schema changes only through a new file in `supabase/migrations/`.** Nobody edits tables in the Supabase dashboard. A migration that is on `main` is never edited; a fix is a new migration.
- **Tests** are pgTAP files in [`../supabase/tests/database/`](../supabase/tests/database/):
  - `rls.test.sql`: a user of one company can't read or change anything of another company, and nobody marks an invoice posted by hand (30 tests).
  - `immutability.test.sql`: posted entries, posted invoices and the audit log never change, and the rules below hold for every table (18 tests).
  - `profiles.test.sql`: every new user gets a profile with safe defaults, and the user's metadata can never make him platform admin (12 tests).
  - `ledger.test.sql`: `post_entry` and every error it raises, the hash format v2 rebuilt by hand, amounts such as `NaN`, `Infinity` and `1e20` rejected, no double posting, a user can't post a fake reversal or an invoice entry, Storno, "Kam gabuar" that nothing can block, entry numbers that restart each year, `verify_chain` finding one changed cent, and that nothing writes the journal except the ledger functions, for any role (63 tests). Two postings at the very same moment can't be tested with one connection; the lock on the chain head (`SELECT … FOR UPDATE`) is what keeps their numbers without gaps.
  - `companies.test.sql`: `create_company` makes a working company (the caller as admin, 12 open months, the 46 accounts of the chart, the categories, the posting accounts, the chain head) that can post at once; who may change categories and posting accounts; company B sees nothing of A's (42 tests).
  - `documents.test.sql`: the private bucket and its limits, `add_document` (type and size from the stored object, the same file twice rejected, a missing file rejected), the Storage policies per company, what the worker may change in jobs and documents, and the daily AI limit (31 tests).
  - `drafts.test.sql`: every "never safe" case, run as the real `kontix_worker` role; what the worker may not do; the decision log is append-only and a posted draft frozen; company B sees none of A's drafts, lines or decisions (31 tests).
  - `draft_functions.test.sql`: `save_draft`, `post_draft` (kept, frozen, a second post is `KX010`, also through the ledger's unique index), `reject_draft`, `approve_drafts` (one bad draft doesn't block the others), the roles, and that the worker can't call any of them (36 tests).
  - `record_draft.test.sql`: a form's entry saved and posted in one call; refused in a sealed, a declared or a missing month it leaves no draft, so the month's checklist stays at zero; the same id again is `KX010` and posts nothing; the roles, another company's draft id, an AI draft (20 tests).
  - `failed_documents_and_answers.test.sql`: a failed document retried, and the same file sent again; an entry and an unpaid bill typed with the document attached; the accountant's question on a draft, the owner's answer to it and to the AI's own; what a rejected draft does to a waiting question; the roles and another company (46 tests).
  - `owner_drafts.test.sql`: the owner says "Po" to an AI bill and changes one before it, the admin pays it and 4010 of that supplier is 0; the owner can't post or change a manual or opening draft, write a new one, post without a draft, reverse or pay (`KX006`), and neither can another company's owner; a changed "safe" draft goes to `decide`, so `approve_drafts` refuses it (`KX014`) (39 tests).
  - `invoices.test.sql`: `post_invoice` recomputes the lines (VAT per rate, rounded per line), numbers sales `SH-2026-0001`, `0002`… with no gap after a refused post and from `0001` again in a new year, posts receivable / revenue / VAT (or payable / expense / VAT) with the partner on every line, refuses a second post (`KX010`), freezes the invoice, and refuses other companies, the owner, an invoice without lines or a line without an account; a company that isn't VAT-registered can't post a VAT rate (`KX007`); a draft sale can't take or be renamed into the `SH-` series (37 tests). Two posts at the very same moment can't be tested with one connection; the invoice row lock and the counter row keep their numbers without gaps.
  - `payments.test.sql`: `record_payment` in part (50.00, then 68.00 of 118.00, open 0.00) and for a supplier, with the right lines and the partner on both; the same request twice (`KX010`), more than is open, a fully paid or a draft invoice, zero, negative, `NaN`, three decimals, no request id, an unknown method or a date before the invoice (`KX007`), a sealed month (`KX004`); a Storno of a payment opens the bill again so it can be paid once more, and a Storno of the invoice refuses payments (`KX007`) and drops it from the open amounts; other companies and the owner refused; company B sees none of A's open amounts; payments are append-only (36 tests).
  - `imports.test.sql`: a person starts and cancels an import (not the owner, not another company); the import job, as the real `kontix_worker` role, writes rows only while reading and can't confirm or mark a batch confirmed; `confirm_import` moves a statement's lines and its balances, posts nothing, and refuses a second confirm or the same file (`KX010`), lines that don't add up, a bad row or an unread batch (`KX015`); a chart import adds new codes and never renames one; `add_bank_line` and its refusals; the `imports` bucket per company (43 tests).
  - `vat_books.test.sql`: the columns of both books in ATK's order; each VAT code in its column, K1, K2, 30 and 67; a Storno as a negative row; the reverse charge in both books; an invoice's number; the books' VAT matches the VAT due of the Muaji screen for every company and month, the seed's demo month included; company B sees nothing of A's (37 tests).
  - `export_pdf.test.sql`: who may ask for a PDF (a member, the owner too; not another company's month, not a draft invoice, not by hand), the same request twice is one job, `export_pdf_data` only for a running export job and only for the worker (the reports' opening, movement and names; the invoice, its partner and lines), the worker still has no rights on balances or invoice lines, and the `exports` bucket per company (31 tests).
  - `company_backup.test.sql`: only the admin asks for a backup (not the accountant, the owner, another company or nobody), the same request twice is one job; `backup_data` only for a running backup job and only for the worker; it holds every table with a `company_id` and no row of another company; sha256 of each entry's canonical text is the hash `verify_chain` checks; only admins read the `backups` bucket (29 tests).
  - `supplier_rules.test.sql`: an approved bill saves the supplier's account, category and VAT code, once per supplier; a corrected draft replaces them only when it is approved; a rejected draft, a failed post, a payment, an advance, a customer and a draft without a partner save nothing; a split bill keeps its largest account; company B reads none of A's rules; the worker reads them and can't write; a remembered supplier's first 3 bills are still never safe (25 tests).
  - `reopen_period.test.sql`: the owner, the accountant, another company and nobody signed in are refused; no reason, an open month and a month before a sealed one are refused; the admin reopens his own seal alone, the accountant who sealed approves first, and one who left isn't asked; both seals stay in the audit log; the chain is valid after the reopen, the new entry and the second seal; the VAT lock stays; a month of a closed year is refused (50 tests).
  - `bank_line_questions.test.sql`: the owner, another company and nobody signed in can't ask, the accountant and another company can't answer; an empty or too long text, a second question while one waits and a matched line are refused; neither the question nor the answer changes a balance or the bank's equation; a line that waits still counts as open and can still be matched; an audit row for each (36 tests).
- **Run them** with `npx supabase@2.121.0 test db` (needs Docker), or without Docker: paste a test file into the SQL Editor of a **test project** and replace its last two lines (`select * from finish(); rollback;`) with `do $$ begin raise exception 'TAP RESULT: % failed', num_failed(); end $$;`. The answer `TAP RESULT: 0 failed` means every test passed, and the error rolls everything back.
- The tests pass on an empty database and on one with the demo data of `seed.sql`, because their fixtures touch only their own companies.
- **Tested on 6 Nov 2026** on an empty Supabase project (PostgreSQL 17.11): the four migrations ran, and both test files reported 0 failed. Breaking a protection on purpose (RLS off, the append-only trigger dropped, a too-wide policy) made the tests fail, so they really check what they say.
- **Tested on 14 Nov 2026** on the same test project: migration 5 ran, and `profiles.test.sql` and `rls.test.sql` reported 0 failed. The trigger was also tried with unusual sign-up data (no email, metadata that is `null`, an array or a string, a number as the name, a 5 000-character name): it never fails, so it can never block Supabase from creating a user. Migrations 6 and 7 ran there too, and `ledger.test.sql`, `companies.test.sql` and `immutability.test.sql` reported 0 failed.

## Rules for every table

- Every business table has `company_id uuid not null`, an index on it, and RLS turned on. Reference data shared by all companies (`vat_rates`, `vat_codes` and the three templates of migration 7) has no `company_id` and is read-only.
- **Rights are explicit.** New tables are private in our project, and each migration also revokes everything from `anon` and `authenticated` before it grants exactly what is needed, so the result is the same whatever the project's default is.
- **Companies never mix.** A row that points to another row of a company uses a two-column foreign key, `(x_id, company_id) references x (id, company_id)`. A journal line can't use an account, entry or partner of another company, even by mistake.
- Money is `numeric(18,2)`. A unit price is `numeric(18,4)`, because it is a price and not an amount (fuel costs 1,389 €/l). Quantities are `numeric(18,3)`, rates `numeric(5,2)`. No column is a float.
- Ids are `uuid` (`gen_random_uuid()`), moments `timestamptz`, accounting dates `date`. Names are English, `snake_case`, plural tables.
- **Append-only tables:** `journal_entries`, `journal_lines` and `audit_log`. A trigger rejects `UPDATE`, `DELETE` and `TRUNCATE` for every role, including the ledger functions and the service role (`KX011`).
- `account_balances` and `chain_heads` change on every posting, so the trigger is not on them. They are protected by rights instead: only `ledger_owner` writes them.
- A posted invoice and its lines never change (`KX010`). The code of an account that has posted lines never changes, because it is part of every entry's hash (`KX012`).

### New error codes

| Code | Meaning |
|---|---|
| `KX011` | The row is append-only: a posted entry, a journal line or an audit log row can't be updated or deleted |
| `KX012` | The account code can't change after the account has posted lines |
| `KX014` | `approve_drafts`: the draft isn't `safe`, so it is approved only on its own with `post_draft` (#108) |
| `KX015` | `confirm_import`: the import isn't ready to confirm. It hasn't been read, has a bad row, or a statement's lines don't add up to its closing balance (#122) |
| `KX018` | `accept_invitation`: the link isn't valid. The invitation is unknown, expired, already used or revoked (#227) |
| `KX019` | `invite_user`: the company already has 20 open invitations (#227) |
| `KX022` | `send_month_report`: the month isn't closed yet. Only a sealed month's report goes to the client's CEO (#298) |
| `KX024` | `close_year`: the year isn't ready to close. `year_close_check` lists why: VAT, depreciation or payroll of an open month, December's close checklist, a missing month, or account 3400 (#229) |
| `KX025` | `reopen_period`: the month is in a closed year, so it can't be reopened (#352) |
| `KX026` | `seal_period`: December is sealed only by `close_year`, with the closing entry in it (#229) |
| `KX027` | `dispose_asset`: an earlier open month has no depreciation posted for this asset. Post it first (#233) |
| `KX028` | `dispose_asset`: a month after the date has depreciation posted for this asset. Reverse it first, or use a later date (#233) |
| `KX029` | `reverse_entry`, `correct_entry`: the entry is itself a reversal. Reversing it would bring the original back while every "was it reversed?" check still says yes (#231) |
| `KX030` | `reverse_entry`, `correct_entry`: the entry is a year's closing entry. Reversing it would move the year's result into the next year and leave the closed year with no way back (#229) |
| `KX031` | A line on a VAT account (`vat_input`, `vat_output`) without a VAT code, in a VAT-registered company. Only a VAT payment or settlement, opening balances, a Storno and the closing entry may have one (#385) |
| `KX032` | The VAT code doesn't fit the VAT account, or its taxable amount is missing in the entry (#385) |

`KX010` (already posted) from `architecture.md` is used for posted invoices. **To do (Genti):** add `KX011` and `KX012` to `architecture.md`, section 13.

## Database roles

| Role | Rights |
|---|---|
| `anon` (signed out) | Nothing on any table |
| `authenticated` (every signed-in user) | Reads through RLS. Writes only what the table allows (accounts, partners, invoices, bank accounts, his own profile). **Never** writes the journal, balances, periods or the audit log |
| `ledger_owner` | No login. Owns the ledger functions (`SECURITY DEFINER`, migration 6). The only role that writes the journal, balances, chain heads and the audit log. Its policies are `using (true)`, because the functions check the caller's role themselves. It has `CREATE` on `public` only so that functions can be handed over to it |
| `kontix_worker` | No login yet: the password is set in the dashboard when the Python service starts, never in the repo. Reads accounts, categories, the templates, partners and bank accounts, imports bank lines, writes audit rows as `ai`. Since #108: reads documents, jobs, drafts, the posting accounts, `companies (id, nui, vat_registered, safe_limit)` (`nui` since #214) and `profiles (id, account_type)`; inserts AI drafts, their lines and the decisions; moves jobs, marks documents `waiting` or `rejected`, counts `ai_usage`. Since #356: reads `supplier_rules`. **No rights on the journal, balances, periods or invoices, and no EXECUTE on the draft functions** |
| `service_role` | Supabase's own key, used only to invite users. Supabase gives it every right on new tables, so migration 6 takes away its rights on the journal, balances, chain heads, entry counters and audit log: it can't write them, and the trigger would stop a change anyway. It also loses EXECUTE on the internal ledger functions. Migration 7 does the same on its five new tables |

## 1. Users and companies (migration 1, `20261106130000_tenancy.sql`)

```mermaid
erDiagram
    AUTH_USERS ||--o| PROFILES : "has"
    COMPANIES ||--o{ COMPANY_MEMBERS : has
    AUTH_USERS ||--o{ COMPANY_MEMBERS : "is"

    PROFILES {
        uuid id PK "same as auth.users.id"
        text full_name
        text account_type "accountant or business, chosen at sign-up"
        boolean accountant_view "own business: show the accountant pages"
        boolean is_platform_admin "never set by the user"
        text locale "sq or en"
        timestamptz created_at
    }
    COMPANIES {
        uuid id PK
        text name
        text nui "indexed for search, not unique"
        text business_kind
        boolean vat_registered
        text vat_number "only if VAT-registered"
        text tax_regime "real, small (section 19)"
        text legal_form "company, individual"
        text color "identity colour, #RRGGBB"
        uuid created_by FK
        timestamptz created_at
    }
    COMPANY_MEMBERS {
        uuid company_id PK, FK
        uuid user_id PK, FK
        text role "admin, accountant, owner"
        timestamptz created_at
    }
```

- **`company_role(company_id)`** returns the user's role in a company, or null. Every policy uses it. **`is_platform_admin()`** appears only in the policies of `profiles`, `companies`, `company_members` and platform rows of `audit_log`. Both are `SECURITY DEFINER`, so they don't go through RLS again.
- The profile is created by a trigger on `auth.users` (`on_auth_user_created`, migration 5). **It comes with the test sign-in (#76, built in #80), not with sign-up (#66)**, because every table checks who is signed in. With email confirmation on (later, #66), the user has no session yet when he signs up, so the trigger is the only place that can create the row. A user edits his own name, account type, accountant view and language. He can never set `is_platform_admin`: the column isn't in his rights.
- **Defaults.** The test accounts are made by hand in the dashboard, with no metadata. Their name is the part of the email before the @, the account type is `business` (own business, the main mode of version 2), and the language is `sq`. The real sign-up (#66) passes `full_name`, `account_type` and `locale` in the user's metadata, and the trigger takes them only when they are allowed values. It never reads `is_platform_admin` from the metadata, because the user writes it himself. Accounts made before migration 5 got their profile when it ran.
- `companies.nui` is **not unique** across the platform. If it were, whoever typed a real company's NUI first would block everyone else from adding that company. It has a normal index for search.
- Members read their companies and see who else is a member. Only the company `admin` changes the company settings. Creating a company goes through `create_company` (migration 7), and adding members through `invite_user` and `accept_invitation` (next issue), so there is no insert right on these tables.
- The platform admin reads profiles, companies and memberships, never the books.

## 2. The ledger (migration 2, `20261106130100_ledger.sql`)

```mermaid
erDiagram
    COMPANIES ||--o{ ACCOUNTS : has
    ACCOUNTS ||--o{ ACCOUNTS : "groups"
    COMPANIES ||--o{ PERIODS : has
    COMPANIES ||--|| CHAIN_HEADS : has
    COMPANIES ||--o{ ENTRY_COUNTERS : "numbers per year"
    COMPANIES ||--o{ JOURNAL_ENTRIES : has
    PERIODS ||--o{ JOURNAL_ENTRIES : contains
    JOURNAL_ENTRIES ||--|{ JOURNAL_LINES : "has 2 or more"
    JOURNAL_ENTRIES |o--o| JOURNAL_ENTRIES : reverses
    ACCOUNTS ||--o{ JOURNAL_LINES : "posted to"
    ACCOUNTS ||--o{ ACCOUNT_BALANCES : has
    PERIODS ||--o{ ACCOUNT_BALANCES : per

    ACCOUNTS {
        uuid id PK
        uuid company_id FK
        text code UK "unique per company, frozen after posting"
        text name_sq
        text name_en
        text type "asset, liability, equity, revenue, expense"
        uuid parent_id FK "same company"
        boolean is_postable "false for group accounts"
        boolean is_active
    }
    PERIODS {
        uuid id PK
        uuid company_id FK
        int year
        int month "1 to 12, unique per company"
        text status "open, sealed"
        uuid sealed_by FK
        timestamptz sealed_at "required when sealed"
        text seal_reason "required when sealed"
        text checkpoint_hash
    }
    CHAIN_HEADS {
        uuid company_id PK, FK
        bigint last_seq
        text last_hash "64 zeros before the first entry"
    }
    ENTRY_COUNTERS {
        uuid company_id PK, FK
        int year PK
        bigint last_no "the last entry number of that year (migration 6)"
    }
    JOURNAL_ENTRIES {
        uuid id PK
        uuid company_id FK
        uuid period_id FK "same company"
        bigint seq UK "per company, no gaps"
        text entry_no UK "per company, RK-2026-0182, restarts each year"
        date entry_date
        text description
        text source "manual, invoice, bank, import, ai, reversal, opening, closing, depreciation, payroll"
        uuid source_id "unique per company and source when set"
        uuid reversal_of FK "reversed at most once"
        uuid document_id "foreign key with the documents table"
        text prev_hash "64 hex characters"
        text hash "64 hex characters"
        uuid posted_by FK
        timestamptz posted_at
    }
    JOURNAL_LINES {
        uuid id PK
        uuid entry_id FK "same company"
        uuid company_id FK
        int line_no "unique per entry"
        uuid account_id FK "same company"
        uuid partner_id FK "same company"
        numeric debit "18,2, or credit, never both"
        numeric credit "18,2"
        text description
        uuid vat_code_id FK "null if no VAT"
        text vat_role "base or tax, null if no VAT; both or neither"
    }
    ACCOUNT_BALANCES {
        uuid company_id PK, FK
        uuid account_id PK, FK
        uuid period_id PK, FK
        numeric debit
        numeric credit
    }
```

- **Members read** accounts, periods, entries, lines and balances. The admin and the accountant add and edit accounts; unused accounts are deactivated, not deleted. Nobody but `ledger_owner` writes the rest.
- `chain_heads` isn't readable by users. `post_entry` locks the company's row there, so postings of one company take turns and get numbers without gaps, while companies never wait for each other.
- A line has a debit **or** a credit above zero, never both and never neither. Debit = credit for the whole entry, the 2-line minimum and the open period are checked by `post_entry` (migration 6), because they need all lines at once.
- `reversal_of` is set exactly when `source = 'reversal'`, and an entry is reversed at most once.
- **Entry numbers restart each year** (decided by Genti in the review of #99): `RK-<year of the entry date>-<number in that year>`, at least 4 digits, so `RK-2027-0001` is the first entry of 2027. The number in the year comes from `entry_counters` (one row per company and year, written only by `ledger_owner`), moved under the same chain-head lock, so it has no gaps. `seq` keeps running per company across years for the hash chain. A late entry dated in an earlier year takes the next number of that year.
- **No double posting.** `(company_id, source, source_id)` is unique when `source_id` is set. `ledger_post_entry` checks it first and answers `KX010`; the unique index stops two postings at the same moment.
- **Two doors.** `ledger_post_entry` is internal: it trusts `source`, `source_id` and `reversal_of`, so only `ledger_owner` may call it, never a user or `service_role`. Users post through `post_entry`, which takes only `manual` and `opening` and never a `reversal_of` (`KX006`). Otherwise a user could mark an entry as reversed, or an invoice as posted, and block the real one for good. `reverse_entry`, `correct_entry` and later `post_invoice`, `post_draft` and the month's automatic entries call `ledger_post_entry`.
- **Amounts are checked as text** before they become numbers: at most 16 digits, a dot and at most 2 decimals. `NaN`, `Infinity`, `1e20` and negative amounts are `KX007`. PostgreSQL counts `NaN` as above zero and equal to itself, so without this a `NaN` entry would pass as balanced and spoil the balances for good.
- **VAT on the lines.** `vat_code_id` points to `vat_codes`, and `vat_role` says whether the line is the taxable amount (`base`) or the VAT (`tax`). Both are part of the hash (format `v2`), so the VAT data of a posted line can't change without breaking the chain.
- **`vat_codes`** is reference data like `vat_rates`: 15 codes, each with its kind (output, input, reverse charge, import, exempt) and its column in the ATK sales book (LSH) or purchase book (LB), from `notes/kosovo-rules.md`. The boxes are to confirm with an accountant.
- **Storno and "Kam gabuar".** `reverse_entry` posts the same lines with debit and credit swapped, described as "Stornim i RK-…: reason". `correct_entry` posts that reversal and the corrected entry in one transaction, on the original's date; the reversal points to the original through `reversal_of`, and the corrected entry points to that reversal through `source_id`. The reversal's id is made inside the function, so nobody can take it in advance with a manual entry and block the correction. A sealed original month means the correction is rejected with `KX004`, and the user reverses into an open month instead.
- `posted_by` points to `auth.users`, so a user with posted entries can't be deleted, only blocked. The books keep who approved what.

## 3. VAT, partners, invoices and bank (migration 3, `20261106130200_partners_invoices_bank.sql`)

```mermaid
erDiagram
    COMPANIES ||--o{ PARTNERS : has
    COMPANIES ||--o{ INVOICES : has
    PARTNERS ||--o{ INVOICES : "billed on"
    INVOICES ||--|{ INVOICE_LINES : has
    VAT_RATES ||--o{ INVOICE_LINES : "applied to"
    INVOICES |o--o| JOURNAL_ENTRIES : "posted as"
    COMPANIES ||--o{ BANK_ACCOUNTS : has
    ACCOUNTS ||--o| BANK_ACCOUNTS : "ledger account of"
    BANK_ACCOUNTS ||--o{ BANK_LINES : has
    BANK_LINES ||--o{ BANK_LINE_QUESTIONS : "asked about"

    VAT_RATES {
        uuid id PK
        text code "standard, reduced, zero, exempt"
        numeric rate "5,2"
        text label_sq
        text label_en
        date valid_from
        date valid_to
    }
    PARTNERS {
        uuid id PK
        uuid company_id FK
        text name
        text nui "unique per company"
        text vat_number
        text kind "customer, supplier, both"
        text address
        text email
    }
    INVOICES {
        uuid id PK
        uuid company_id FK
        text kind "sales, purchase"
        uuid partner_id FK "same company"
        text number "sales: unique per company, purchase: per supplier"
        date issue_date
        date due_date
        text status "draft, posted"
        numeric net_total
        numeric vat_total
        numeric gross_total "= net + vat"
        uuid entry_id FK "set exactly when posted"
        uuid document_id "foreign key with the documents table"
        uuid corrects_invoice_id FK "credit note, open question"
        uuid created_by FK
    }
    INVOICE_LINES {
        uuid id PK
        uuid invoice_id FK
        uuid company_id FK
        int line_no
        text description
        numeric quantity "18,3"
        numeric unit_price "18,4"
        uuid vat_rate_id FK "null if not VAT-registered"
        uuid account_id FK "revenue or expense"
        numeric net
        numeric vat
    }
    BANK_ACCOUNTS {
        uuid id PK
        uuid company_id FK
        uuid account_id FK "unique per company"
        text bank_name
        text iban
    }
    BANK_LINES {
        uuid id PK
        uuid company_id FK
        uuid bank_account_id FK
        uuid job_id "foreign key with the jobs table"
        date booking_date
        numeric amount "plus in, minus out, never 0"
        text reference
        text counterparty
        text line_hash UK "per bank account"
        text status "imported, suggested, waiting_owner, reconciled"
    }
    BANK_LINE_QUESTIONS {
        uuid id PK
        uuid company_id FK
        uuid bank_line_id FK
        text question "at most 500 characters"
        uuid asked_by
        timestamptz asked_at
        text answer "null while it waits"
        uuid answered_by
        timestamptz answered_at
    }
```

- **VAT rates are data.** Four rows since 1 September 2015 (law 05/L-037): standard 18%, reduced 8%, zero 0% (with input VAT credit) and exempt (no credit). A rate change is a new row with its own `valid_from`, never an edit. Everyone signed in reads them; nobody changes them from the app.
- Members read partners, invoices, invoice lines and bank accounts; the admin and the accountant edit them. A posted invoice and its lines are frozen (`KX010`).
- **On invoices, users type only some columns:** company, kind, partner, number, dates, document and the corrected invoice. `status`, `entry_id` and the three totals are set only by the ledger functions, so nobody can mark an invoice posted by hand and skip `post_invoice`.
- **Bank lines are facts from the statement.** Users only read them. The import job (`kontix_worker`) adds them with status `imported`; `reconcile_bank_line`, `ask_about_line` and `answer_line` (`ledger_owner`) change the status. Since #122 there are two more doors, both for an admin or accountant: `confirm_import` moves a read statement's lines in, and `add_bank_line` adds one line typed by hand, without a statement (section 8). Both write status `imported` and post nothing. A bank line reaches the books only through reconciliation.
- `line_hash` skips a statement line imported twice. The import must build it from something that tells two equal lines apart, such as the running balance after the line, not only date, amount and text: two 2,00 € coffees on the same day are two lines.

## 4. Audit log (migration 4, `20261106130300_audit_log.sql`)

```mermaid
erDiagram
    COMPANIES ||--o{ AUDIT_LOG : records

    AUDIT_LOG {
        bigint id PK
        uuid company_id FK "null for platform events, such as a sign-in"
        uuid user_id "no foreign key: the log outlives a deleted user"
        text actor "user, ai, system"
        text action "post, approve, reverse, seal, reopen, reconcile, invite, login"
        text entity
        uuid entity_id
        jsonb data
        timestamptz at
    }
```

- Append-only (`KX011`). Members read their companies' log; the platform admin reads only platform events, never a company's log.
- The ledger functions write it. The AI writes its own rows, only as `actor = 'ai'`. Users never write it directly.

## 5. Companies, categories and posting accounts (migration 7, `20261114150000_companies_periods.sql`)

```mermaid
erDiagram
    ACCOUNT_TEMPLATES ||--o{ CATEGORY_TEMPLATES : "posts to"
    ACCOUNT_TEMPLATES ||--o{ POSTING_ACCOUNT_TEMPLATES : "used as"
    COMPANIES ||--o{ CATEGORIES : has
    ACCOUNTS ||--o{ CATEGORIES : "used by"
    VAT_CODES ||--o{ CATEGORIES : "usual VAT"
    COMPANIES ||--o{ POSTING_ACCOUNTS : maps
    ACCOUNTS ||--o{ POSTING_ACCOUNTS : "used as"

    ACCOUNT_TEMPLATES {
        text code PK
        text name_sq
        text name_en
        text type "asset, liability, equity, revenue, expense"
    }
    CATEGORY_TEMPLATES {
        uuid id PK
        text direction "in or out"
        text label_sq
        text label_en
        text account_code FK
        text default_vat_code FK "null: no VAT"
    }
    POSTING_ACCOUNT_TEMPLATES {
        text purpose PK
        text account_code FK
    }
    CATEGORIES {
        uuid id PK
        uuid company_id FK
        text direction "in or out"
        text label_sq "Qiraja, Rryma, Shitje ..."
        text label_en
        uuid account_id FK
        uuid default_vat_code_id FK
        boolean is_active
        timestamptz created_at
    }
    POSTING_ACCOUNTS {
        uuid company_id PK, FK
        text purpose PK
        uuid account_id FK
    }
```

- **`create_company(name, nui, business_kind, vat_registered, vat_number, year)`** makes a working company in one transaction: the company, the caller as `admin`, the chain head, the 12 open months of the year (the current year if none is given), the chart of accounts, the categories and the posting accounts, copied from the templates, and one `create_company` row in the audit log. It writes nothing in the journal; the opening balances are an `opening` entry posted later. Without a signed-in user it raises `KX006`.
- It is owned by the migration owner, not by `ledger_owner`, because it writes `companies`, `company_members` and `accounts`, where `ledger_owner` has no rights.
- **The templates are in the migration**, not in `seed.sql`, because `seed.sql` never reaches the cloud project and `create_company` needs them there. `account_templates` is the 46 accounts of `data/seed/chart-of-accounts.csv` (#72, and 1291 since #233). The 17 categories and their usual VAT code are a first proposal, to confirm with an accountant: electricity and water at 8%, bank charges without VAT, equipment and vehicles as investment purchases.
- **One template for every kind of business**, for now. `business_kind` is stored on the company, so templates per kind can come later without changing `create_company`'s callers.
- **Posting accounts** say which account each kind of posting uses: `receivables` 2410, `payables` 4010, `vat_output` 4720, `vat_input` 4710, `bank` 2610, `cash` 2650, `retained_earnings` 3400, `current_year_result` 3500. `post_invoice`, the bank and year end read them. Only the admin changes them, and only to an account of the same company.
- **Categories:** members read them, the admin and the accountant add and edit them, nobody deletes them (an unused one is switched off with `is_active`). The AI worker reads them to make drafts. A category has a usual **VAT code** (`vat_codes`), not a VAT rate as in the sketch: the code also says the ATK box, and it is what a journal line carries.

## 6. Documents, drafts and the AI log (migrations 8 to 10, #108)

Migration 8 `20261118100000_documents_jobs.sql`, migration 9 `20261118100100_drafts_decisions.sql`, migration 10 `20261118100200_draft_functions.sql`. The contracts of #116 (PR #142), #107 (PR #143) and #113 are matched; the choices are listed in the PRs of #108.

| Table | Columns | Who writes |
|---|---|---|
| `documents` | `storage_path` (`documents/{company_id}/{id}`), `file_name`, `file_sha256` (unique per company), `mime_type` (JPEG, PNG, WebP, PDF), `size_bytes` (up to 10 MB), `pages` (up to 10), `kind`, `status` (`reading`, `waiting`, `done`, `rejected`), `uploaded_by` | `add_document`; the worker sets `waiting`/`rejected`; `post_draft` sets `done` |
| `jobs` | `type` (`read_document`), `status` (`queued`, `running`, `done`, `failed`), `target_id`, `error_code` (a code, `^[a-z0-9_]{1,64}$`), `attempts`, `created_by`, `updated_at` (moved by a trigger) | `add_document` queues; the worker moves it |
| `ai_usage` | `company_id`, `day`, `count`, unique per company and day | the worker |
| `entry_drafts` | `source` (`manual`, `opening`, `ai`, `import`), `status` (`draft`, `posted`, `rejected`), `entry_date`, `description`, `document_id`, `partner_id`, `category_id`, `grp` (AI only), `reason`, `question`, `unbalanced_reason`, `ai_fields`, `changed`, `entry_id`, `posted_by`, `posted_at` | the worker inserts AI drafts; people only through the functions |
| `entry_draft_lines` | `line_no`, `account_id`, `partner_id`, `debit`, `credit`, `description`, `vat_code_id`, `vat_role`, `confidence` | the same |
| `ai_decisions` | `draft_id`, `model_version`, `fields`, `confidence` (jsonb), `grp`, `reason`, `approved_by`, `approved_at` | the worker inserts; `post_draft` appends the approval row |
| `supplier_rules` (#356) | `partner_id`, `account_id`, `category_id`, `vat_code_id`, `confirmed_by`, `confirmed_at`; one row per company and partner (the primary key) | only the trigger `entry_drafts_remember_supplier`; members and the worker read |

- `companies.safe_limit numeric(18,2)`, default 1000.00 (to confirm), set by the admin.
- **Storage:** the private bucket `documents` takes only the four types, at most 10 MB. Members of a company read and upload objects named `{company_id}/{document_id}`; nobody changes or deletes a stored file.
- **`add_document(company_id, document_id, file_name, file_sha256)`** is upload step 2: it reads the type and the size from the stored object, never from the browser, and writes the document and its `read_document` job in one transaction. Any member may upload. Errors: `KX006`, `P0002` (the file isn't in Storage), `23505` (the same file is already there), `23514` (a type or size the table doesn't take). The same file as a document the AI couldn't read is not a duplicate (#389): that document is read again, and its id comes back instead of `document_id`.
- **A failed document (`20261221110100_failed_documents_and_answers.sql`, #389)** has `status = 'rejected'` and a last `read_document` job that is `failed`; one rejected with "Jo" has a job that is `done`. **`retry_document(document_id)`** ("Provo përsëri", any member) puts the job back in the queue as a new one and the document in `reading`, with an audit row. `KX006` not a member, `KX010` the document didn't fail or is recorded meanwhile. "Shkruaje vetë" posts an entry or an unpaid bill with the `document_id`; both mark the document `done` (`post_draft`, and for a bill the trigger `journal_entries_invoice_document`).
- **A draft is kept after posting** with `status = 'posted'` and `entry_id`. A posted or rejected draft and its lines are frozen (`KX010`).
- **`ai_decisions` is append-only** (`KX011`). An approval is a new row with `approved_by` and `approved_at`, never an edit of the AI's row.
- **"Never safe" is a trigger.** `safe` becomes `decide` for an unknown supplier or one with fewer than 3 posted drafts and purchase invoices, a currency other than EUR (or none), a reverse-charge or import VAT code on a line, a credit note (a negative total or VAT summary), a date in an earlier month, or a total above `safe_limit` (or one that can't be read). The lines are inserted after the draft, so their trigger checks again, and a decision never says `safe` for a draft that isn't.
- **It learns per supplier (`supplier_rules`, #356).** When a draft from the AI or a person becomes `posted`, the trigger `entry_drafts_remember_supplier` saves what was posted, in the same transaction; `post_draft` doesn't know about it. The supplier is the partner on a line, else the draft's. The account is the one with the largest sum among the cost lines (debits on an expense account or on one a purchase category uses, without the VAT lines), with the VAT code of its largest line, and the draft's category when it belongs to that account. The next approval replaces the row, so a correction wins. The worker proposes the same account and VAT code for the supplier's next document; the document's own VAT rate wins, and then the draft isn't `safe`. "Never safe" doesn't read this table.

## 7. Posting invoices (`20261126120000_post_invoice.sql`, #155)

- **`post_invoice(invoice_id)`**, one transaction, returns the entry id:
  1. locks the invoice; an unknown invoice or one of another company is `KX006`, like the owner role; a posted one is `KX010`;
  2. recomputes every line: net = quantity × unit price, rounded to cents half up; VAT = net × the rate of the same `vat_rates` code valid on the issue date, rounded the same way. The saved amounts are ignored. No lines is `KX002`, a line without an account `KX003`, a net of 0 or less, a rate not valid on the date, or any VAT rate on an invoice of a company that isn't VAT-registered `KX007`;
  3. a sales invoice takes the next number of its issue year, `SH-<year>-<number>`, at least 4 digits, from `invoice_counters` (one row per company and year, written only by `ledger_owner`). A purchase keeps the supplier's number;
  4. posts through `ledger_post_entry` with `source = 'invoice'` and `source_id` = the invoice id: the receivable (sale) or payable (purchase) for the gross, one line per account and VAT code for the net (`vat_role = 'base'`), one line per VAT code for the VAT (`'tax'`), and the partner on every line. The accounts come from `posting_accounts`;
  5. writes the number, the totals, `status = 'posted'` and `entry_id`. The trigger of #52 then freezes the invoice and its lines.
- A refused post (a sealed month, for example) rolls everything back, the counter too, so no number is lost.
- **VAT codes of invoice lines** (`invoice_vat_code`, internal), to confirm with an accountant: a sale at `standard` / `reduced` / `zero` / `exempt` is `out_18` / `out_8` / `out_exempt_credit` / `out_exempt`; a purchase is `in_18` / `in_8`, and `in_vat_free` for zero and exempt. A line without a VAT rate (a company that isn't VAT-registered) has no VAT and no VAT code.
- `ledger_owner` may now update `net` and `vat` of invoice lines, only for this; it still can't change a posted invoice. It reads `companies.id` and `vat_registered`, nothing else of the company.
- **A draft sale can't carry an `SH-` number** (check `invoices_draft_sale_number_check`): the series belongs to `post_invoice`, and a draft that took the next number would make that post fail with `23505` and, since the counter rolls back, every later sale of the company. A purchase keeps any supplier number.

**Payments** (`20261126130000_record_payment.sql`, #155 part 2):

- **`record_payment(invoice_id, amount, paid_on, method, request_id)`** returns the entry id. `method` is `bank` or `cash` (the `posting_accounts` of those names). A sale: bank or cash up, receivable down; a purchase: payable down, bank or cash out; the partner on both lines. It posts through `ledger_post_entry` with the new source `payment` and `source_id` = `request_id`.
- It locks the invoice, so two payments of one invoice take turns. Partial payments are fine; more than is open is `KX007`, so a fully paid invoice or a draft (nothing open) can't be paid. The same `request_id` twice is `KX010`; an amount that isn't above 0, has more than 2 decimals, is `NaN` or too large, a missing request id, an unknown method or a `paid_on` before the issue date is `KX007`; the period of `paid_on` gives `KX004` / `KX005`.
- **Storno:** a payment whose entry was reversed no longer counts as paid (in `record_payment` and in `invoice_open_amounts`), so the invoice is open again. An invoice whose entry was reversed is cancelled: it has nothing open, takes no payment (`KX007`), and `invoice_open_amounts` no longer lists it. Other companies and the owner role get `KX006`.
- **`invoice_payments`**: one row per payment (`invoice_id`, `entry_id`, `amount`, `paid_on`, `method`, `request_id` unique per company, `created_by`), append-only (`KX011`). Members read it; only `ledger_owner` writes it.
- **`invoice_open_amounts`** (`security_invoker`): `invoice_id`, `company_id`, `kind`, `partner_id`, `number`, `issue_date`, `due_date`, `gross_total`, `amount_paid`, `amount_open`, for posted invoices only. **`amount_open` is computed, never stored**: a posted invoice is frozen.

## 8. Imports and bank statements (`20261126140000_import_tables.sql`, #122)

| Table | Columns | Who writes |
|---|---|---|
| `import_batches` | `kind` (`bank_statement`, `chart_of_accounts`), `bank_account_id` (a statement only), `file_name`, `file_sha256`, `status` (`uploading`, `reading`, `ready`, `failed`, `confirmed`, `cancelled`), `failure_code`, `summary` (the parser's: balances, dates, line count), `created_by` | admin and accountant start it and may cancel it; the import job fills `status`, `failure_code`, `summary`, `file_sha256`; `confirm_import` confirms |
| `import_rows` | `batch_id`, `row_no` (the CSV line; 0 is the whole file), `fields` (jsonb, as #138's `to_import_rows()`), `error_code` (null for a good row) | the import job, only while the batch is `reading` |
| `bank_statements` | `bank_account_id`, `batch_id`, `opening_balance`, `closing_balance`, `from_date`, `to_date`, `file_sha256` (unique per company) | `confirm_import` |

- `bank_lines` gets `statement_id` and `row_no` (unique per statement), from #73 row 6.
- **`confirm_import(batch_id)`** returns how many rows it added. Only a `ready` batch with no bad row is confirmed. A statement must have its opening and closing balance, and opening + lines = closing; its lines go into `bank_lines` with status `imported`, and a line already imported (same `line_hash` on the same bank account) is skipped. A chart adds the new codes; an existing code is skipped, never renamed. **Nothing is posted**: a bank line reaches the books only through reconciliation. Errors: `KX006` (not admin or accountant), `KX010` (confirmed before, or the same statement file), `KX015`.
- **`add_bank_line(bank_account_id, date, amount, text)`**: a bank line typed by hand, without a statement, status `imported`. `KX006` for another company or the owner role; `KX007` for an amount that is 0, `NaN`, too large or has more than 2 decimals.
- **Storage:** the private bucket `imports` takes CSV (`text/csv`, `application/vnd.ms-excel`, `text/plain`), at most 10 MB. The object name is `{company_id}/{batch_id}`; members read, admin and accountant upload, nobody changes or deletes a stored file.
- The import job's queue (`jobs.type` for imports) comes with #123.

## 9. VAT books (`20261126150000_vat_books.sql`, #125)

Two views, both `security_invoker`, so a reader sees only the companies RLS lets them read. They are read, never written, and computed from the posted journal lines, so a hand-typed expense and an invoice both count.

| View | One row per | Columns |
|---|---|---|
| `vat_sales_book` | posted entry with a line whose VAT code is in the sales book (`atk_box` `LSH …`) | `company_id`, `entry_id`, `entry_date`, `year`, `month`, `quarter`, `document_no`, `partner_name`, `partner_nui`, `partner_vat_number`, then ATK's order: `c9`, `c10a`, `c10b`, `c10c`, `c10`, `c11`, `c12`, `c16`, `c20`, `c24`, `c28`, `k1`, `c14`, `c18`, `c22`, `c26`, `k2`, `c30` |
| `vat_purchase_book` | posted entry with a line in the purchase book (`LB …`) | the same first ten, then `c31`, `c32`, `c33`, `c34`, `c35`, `c39`, `c43`, `c47`, `c53`, `c57`, `c61`, `c65`, `k1`, `c37`, `c41`, `c45`, `c49`, `c51`, `c55`, `c59`, `c63`, `k2`, `c67` |

- A column is the sum of the base lines of the VAT codes whose `atk_box` names it. `c10` = `c10a` + `c10b` + `c10c`. A column no code names yet (`c16`, `c32`, …) is 0.
- `k1` and `k2` are the VAT posted on the tax lines of the 18% and 8% codes, not the base × rate, so the books match the journal and the VAT due on the Muaji screen to the cent. `c30` and `c67` are `k1` + `k2`.
- Sales count credit − debit, purchases debit − credit, so a Storno is a negative row in the month it is posted.
- A reverse charge (`rc_services_abroad`, `LSH 28, LB 65`) is in both books: its base in `c28` and `c65`, the tax line on the output VAT account in the sales book and the one on the input VAT account in the purchase book.
- `document_no` is the invoice number for an invoice's entry, else the entry number. The partner is the first line's partner. The seed's demo entries are posted with source `import`, so they show their entry number.
- Two helper views, `vat_book_lines` (one row per VAT line and box) and `vat_book_documents`, are `security_invoker` too.
- **A reversed purchase without a supplier NUI (`20261221100200_vat_reversed_purchases.sql`, #387).** Neither the entry nor its Storno is in the book when both are in one month. With the Storno in a later month the same holds for a purchase that names no supplier at all and whose month wasn't declared before the Storno: its VAT was never deducted, so there is nothing to take back. Every other Storno is a negative row in its own month. The ledger keeps every entry; only `vat_book_lines` leaves these out.
- **VAT without a code (`20261221100100_vat_code_required.sql`, #385).** The trigger `journal_lines_vat_code` checks each entry as it is written (`KX031`, `KX032`), whichever function posts it. A payment or settlement passes without a code when it has only VAT accounts (4720 debit, 4710 credit) and money accounts (group 26 or a bank account). `vat_return_preview` lists the entries posted before this rule as `missing_vat_code`; they block `file_vat_return` (`KX009`) and make the return required in `period_checklist`, until they are reversed.
- **The credit of earlier months (`20261221100000_vat_credit.sql`, #384).** `vat_returns.credit_before` is box 68 of ATK's form. Box 72, to pay, is `greatest(vat_due - credit_before, 0)`; box 71, the credit left, is `greatest(credit_before - vat_due, 0)`. `vat_due` stays the month's own result. Only filed returns give credit. While a month with VAT after the last filed return isn't declared, `credit_before` is 0 and `credit_waits_for` names that month. The preview, the filing and every screen use these amounts. A refund claimed from ATK (box 70) isn't recorded in Kontix yet.
- An empty month has no rows; the export writes ATK's `0` row. The books of a company that isn't VAT-registered (other columns, quarterly) are not built yet.

## 10. PDF exports (`20261126160000_export_pdf.sql`, #125)

- `jobs.type` gets `export_pdf`, and `jobs.export_kind` says what: `reports` (`target_id` is the month, `periods.id`) or `invoice` (`target_id` is a posted invoice). An `export_pdf` job always has a kind, and no other job has one.
- **`request_export_pdf(company_id, kind, target_id)`** returns the job id. Any member may ask (the owner reads the reports). The month or the posted invoice must be the company's (`KX006`); an unknown kind is `22023`. The same export still queued or running is returned instead of a second job. It writes an audit row (`export_pdf`).
- **`export_pdf_data(job_id)`** is for `kontix_worker` only, and only for a running `export_pdf` job (else `KX006`). It returns jsonb: for `reports`, the company, the month and every account with a balance or a movement (opening = all earlier months, debit and credit of the month, from `account_balances`, as Raportet reads them, and `closed`, the part of them that the closing entry posted, section 14); for `invoice`, the company, the invoice, its partner and its lines with the VAT rate. Amounts are text. The worker gets no rights on the books themselves. For `reports` the worker adds the time of its read, and the PDF says it ("Shifrat janë të datës …", #390).
- **The VAT books as PDF (`20261217140000_vat_books_pdf.sql`, #353).** Two more kinds, `vat_sales` and `vat_purchases`, with the period as their target, for VAT-registered companies only (else `KX006`). `vat_book_pdf_data(job_id)` is for `kontix_worker` only, and only for a running job of these kinds. It returns the company, the month and the rows of `vat_sales_book` or `vat_purchase_book`, as text, in the order of the CSV and Excel files.
- **The annual pack (`20261221120000_annual_pack.sql`, #238).** One more kind, `annual_pack`, with the year's December as its target: the five annual statements with last year beside this year. Any member may ask. `annual_pack_pdf_data(job_id)` is for `kontix_worker` only, and only for a running job of this kind (else `KX006`). It returns the company, the year, the day the year was closed (null for an open year) and the rows of the five `year_*` functions as text, so the PDF and the screen "Pasqyrat zyrtare" read the same figures. The figures are read by the internal `annual_pack_figures`, which runs as `ledger_owner`; `year_statement_check` lets that role through, and still refuses everyone who isn't a member.
- **The pack of a closed year is stored once.** `jobs.is_final` marks a pack asked for after the close. `request_export_pdf` returns that same job for every later request, so every download is the same file, and the unique index `jobs_annual_pack_once` allows one per company and year. A failed one doesn't count, so it can be asked for again. A pack of an open year is a draft and is made new each time.
- **Storage:** the private bucket `exports` takes PDFs only, at most 10 MB. The worker saves the file at `{company_id}/{job_id}` with its Storage key; members of the company read it (the app makes a signed link). Nobody else uploads, changes or deletes a file.

## 11. Company backup (`20261126170000_company_backup.sql`, #128)

- `jobs.type` gets `export_backup`; `target_id` is the company.
- **`request_backup(company_id)`** returns the job id. Only the company's **admin** may ask (`KX006` for anyone else): a backup holds every table, the audit log included. A backup still queued or running is returned instead of a second job. It writes an audit row (`export_backup`).
- **`backup_data(job_id)`** is for `kontix_worker` only, and only for a running `export_backup` job (else `KX006`). It returns jsonb: `tables` (the company's row, and every row of every public table with a `company_id` column, found in the catalog, so a table added later is in the backup without a change) and `chain` (per entry in `seq` order: `seq`, `entry_no`, `prev_hash`, `hash` and the canonical text v2, built as `verify_chain` builds it). sha256 of the text is the hash, so the chain can be checked without Kontix.
- **Storage:** the private bucket `backups` takes ZIPs only, at most 50 MB. The worker saves `{company_id}/{job_id}` with its Storage key; only the company's admins read it.

## Firm workload and document requests (`20261209110000_firm_workload_requests.sql`, #228)

- **`document_requests`**: what the accountant asks a client for ("the November bank statement"). `kind` is `invoice`, `receipt`, `bank_statement` or `other`; an optional `note` (at most 500 characters), `month` (its 1st day) and `due_date`; `status` is `open`, `fulfilled` or `cancelled`. A fulfilled request has its `document_id` and `fulfilled_at`; the composite key keeps the document in the same company. RLS is on: members read their company's requests, and only the functions below write them, each with an audit row. Since #389 a request can name a waiting draft (`draft_id`) and be answered in words (`answer`, at most 500 characters), so a fulfilled one has a document or an answer.
- **Questions about a draft (#389).** **`ask_about_draft(draft_id, question)`**: the accountant or the admin; one question waits per draft. **`answer_request(request_id, answer)`**: the owner or the admin answers any open request in words. **`answer_draft(draft_id, answer)`**: answers the draft's waiting question, else the AI's own (`grp = 'ask_owner'`), once; that one is kept as a request with no `asked_by`. Nothing is posted. When a draft is posted or rejected, its waiting question is cancelled. `KX006` another role or company, `KX007` an empty or too long text, `KX010` nothing waits, or a question waits already.
- **`request_document(company_id, kind, note, month, due_date)`**: the accountant or the admin asks. Returns the id. `KX006` for anyone else; `22023` for an unknown kind or a bad note.
- **`fulfil_request(request_id, document_id)`**: the owner or the admin attaches a document uploaded to the same company. **`cancel_request(request_id)`** and **`remind_request(request_id)`**: the accountant or the admin (the reminder stores the time; no mail is sent yet). `KX006` for another role or company, `KX010` for a request that isn't open.
- **`firm_workload()`**: one row per company where the user is accountant or admin (a company the user only owns is not a client): drafts waiting, bank lines not reconciled, documents not posted, open requests, earlier months still open, and the next VAT date with the days left (negative when late; none for a company that isn't VAT-registered). The VAT date is the 20th after the earliest ended month with no filed return, or after the current month when all are filed. **Both month figures start at the company's first real month**: the month of its first posted entry that isn't an opening balance, or the month it was added if that is earlier or there is no entry, because `create_company` opens every month of the year.

## 12. Limits per user per hour (`20261216100000_rate_limits.sql`, #231)

- **What is limited:** the actions that cost money or time. Each of them queues a job with `created_by` set to the user, so one trigger, `jobs_rate_limit`, before insert on `jobs`, covers them all.

  | Action | Job type | Per user per hour |
  |---|---|---|
  | Document upload (`add_document`) | `read_document` | 100 |
  | PDF export (`request_export_pdf`) | `export_pdf` | 60 |
  | Backup (`request_backup`) | `export_backup` | 5 |
  | Import start (`queue_import`) | `import_bank`, `import_excel` (counted together) | 20 |

- **The numbers are in one place:** `rate_limit(action)`. The app may call it to show the limit in a message. `rate_limit_action(job_type)` maps a job type to its action; a job type with no action has no limit.
- **How it counts:** the user's jobs of the same action created in the last hour, in every company, whatever their status. So a finished or failed job still counts. An advisory lock per user and action makes two calls of one user wait for each other. Other users don't wait.
- **Who is not limited:** a job inserted with no signed-in user (the worker, a seed, a migration). A call that returns a job already waiting (the same export or backup, an import started twice) inserts nothing, so it doesn't count.
- **Over the limit:** **`KX023`**, "too many of this action in the last hour, try again later". The whole call is rolled back, so no document, job or audit row is left. A refused import stays `uploading`, to start later.
- **Index:** `jobs (created_by, created_at)`.
- **Invitations, document requests and sent reports** (`20261218110000_more_limits.sql`): they queue no limited job, so a trigger on each table, `rows_rate_limit`, counts the user's own rows of the last hour. Same error, same lock, same list of numbers.

  | Action | Table | Per user per hour |
  |---|---|---|
  | Invitation (`invite_user`) | `invitations` | 30 |
  | Document request (`request_document`) | `document_requests` | 60 |
  | Sent month report (`send_month_report`) | `client_month_reports` | 30 |

  A revoked invitation and a cancelled request still count. A sent report also counts as a PDF export.

## 13. Reopening a sealed month (`20261217100000_reopen_period.sql`, #352)

- **`reopen_period(period_id, reason)`**: the company's admin only. It returns `status` = `reopened` or `requested`. If the person who sealed the month is still the company's `accountant`, the month stays sealed and a waiting request is stored. If an admin sealed it, or that accountant has left, the month opens now, and a request that was still waiting becomes `dropped`.
- **`approve_period_reopen(request_id)`**: only the accountant who sealed the month. It approves the request and opens the month in one transaction. There is no "refuse": a request nobody approves changes nothing.
- **Errors:** `KX006` another role or company (or another accountant than the one who sealed); `KX016` no reason; `KX007` a reason above 500 characters; `KX022` the month isn't sealed; `KX008` a later month is sealed, only the last sealed month opens; `KX025` the month is in a closed year; `KX010` a request already waits, or was answered.
- **`period_reopen_requests`**: `period_id`, `reason`, `requested_by`, `requested_at`, `status` (`waiting`, `approved`, `dropped`), `answered_by`, `answered_at`. At most one waiting request per month. Members read it; only the two functions write it.
- **The earlier seal stays in the audit log**: the `seal` row has who, when, the reason, the checkpoint hash and the month hash, and the `reopen` row repeats them under `data.seal`, next to who reopened the month and why. `periods` holds only the seal in force, so its seal columns are empty while the month is open, and `seal_period` writes the new ones.
- **What doesn't change:** the posted entries and the hash chain, the filed VAT return (a line with VAT is still `KX013`), and a month report already sent to the client (one per month, `KX010`).
- **A closed year** is one with a `closing` entry dated in it, or with a `close_year` row in the audit log (a year with nothing to close has no entry).
- `ledger_owner` may now read `company_id`, `user_id` and `role` of `company_members`, to know whether the person who sealed the month is still the accountant.

## 13. Questions about a bank line (`20261217130000_bank_line_questions.sql`, #355)

- **`bank_line_questions`**: one row per question, with who asked and answered and when. A table and not columns on `bank_lines`, because a line is a fact from the statement and can get a second question after the first answer; nothing is overwritten. At most one question per line waits (a partial unique index). Members read their company's rows; only the two functions write. `bank_lines` gets the unique key `(id, company_id)`, so a question and its line are always of the same company.
- **`ask_about_line(bank_line_id, question)`**: the accountant or the admin. The line goes to `waiting_owner`. Returns the question's id. Asking again while a question waits is refused; after the answer it is allowed.
- **`answer_line(bank_line_id, answer)`**: the owner or the admin. The answer is saved and the line goes back to `imported`. **Nothing is posted and no balance changes**: the accountant matches the line himself.
- **Errors:** `KX006` another role or company; `KX007` an empty text or one above 500 characters; `KX010` a matched line, a line that waits already (asking), or one that doesn't wait (answering).
- **A line that waits is open.** Everything that reads `bank_lines.status` tests it against `reconciled` only: `reconcile_bank_line`, `suggest_bank_matches`, `bank_reconciliation`, `period_checklist`, `firm_workload`. The accountant may match it without the answer; its question then stays unanswered in the history and leaves the client's list.
- Both write an audit row on the line with the question's id, not its text.

### What a bank line is suggested with (`20261221130000_bank_bills.sql`, #237)

- **The text of a line** is its reference, its counterparty and its description from the import row. A document number counts only as a whole word: `K-77` isn't found in `K-777`.
- **The exact amount and the number** are enough whatever the days since the invoice was due (reason `amount_reference`, group `decide`). Without the number, the date still has to be within 3 days. `safe` still needs the amount, the date and the number or the NUI.
- **Kind `bill`**: a bill approved from a document has no invoice row, only its entry on the payables account. Its amount is the bill less the rent tax held back from it (`rent_tax_held`, #330). It is suggested while its supplier is still owed at least that much without an invoice (`supplier_unbilled_balances`). `reconcile_bank_line` takes that entry as `p_entry_id` and posts the payment, with the same lock and limit as `pay_supplier_balance`. No new code: `KX006`, `KX007`, `KX010`.

## 14. Closing the year (`20261218120000_close_year.sql`, #229)

- **`close_year(company_id, year)`**, the admin only, in one transaction: one closing entry on 31 December (every revenue and expense account to zero, the result to 3400), the seal of December with that entry in its month hash, one row in `fiscal_years`, and the next year's twelve months. A second close is refused (`KX010`).
- **`fiscal_years`**: append-only, one row per closed year, with the result and the closing balances of the balance sheet accounts. **No opening entry is posted in the next year**: the balances in `account_balances` already carry over, so an entry would count them twice.
- **The closing entry isn't December's activity.** It is in `account_balances`, so the trial balance and the balance sheet show it, but every income figure (the income statement and its Excel and PDF, the CEO's trend, the annual statements) subtracts the lines of the entry with source `closing`.
- **The closing entry is never reversed** (`KX030`): `reverse_entry` and `correct_entry` refuse it, and the journal shows no Storno button on it. Reversed in January, it would move the year's result into the next year and leave the closed year with no way back.
- **December**: `seal_period` refuses it (`KX026`), because a sealed month takes no closing entry. The seal itself is `seal_month`, which only the ledger functions call. A December sealed before this rule is reopened first (`reopen_period`).
- **The month's close checklist asks for two more things**: the payroll of a month with an employee and the depreciation of a month with an asset are posted. A run whose entry was reversed counts as not posted.
- **`year_close_check(company_id, year)`** returns `ready`, `blockers` and `warnings`. Missing VAT, payroll or depreciation blocks only in an open month. In a month that is already sealed (an asset registered late) it is a warning, because the month takes no entry any more.
- **On screen (#238)**: Viti shows the blockers as a list with a link to each fix, and "Mbylle vitin" for the admin when nothing is left. An open December offers the same button in place of "Vulos muajin".

## 15. Selling or scrapping an asset (`20261218130000_asset_disposal.sql`, #233)

- **`dispose_asset(asset_id, date, proceeds, account_id)`**, admin and accountant, once per asset: one entry through `ledger_post_entry` (source `depreciation`) that takes the cost and the accumulated depreciation off the books and books the gain to 7090 or the loss to 6840. `proceeds` is without VAT, and 0 for a scrapped asset. The money goes to 2430 "Të arkëtueshme të tjera" unless the caller names another receivable, bank or cash account. No VAT line is posted.
- **The accumulated depreciation** is the posted months, plus the schedule for the months the opening balances carry. Earlier open months must be posted first (`KX027`), later ones must not be (`KX028`). The month of the sale counts only if it was posted before the sale. A month that was sealed before the asset was registered isn't in the books, so it doesn't count either. `depreciation_preview` returns the same number as `book_value`, next to `left`, which is the plan.
- **`asset_disposals`**: append-only. A reversed disposal doesn't count, so Storno brings the asset back, as with a depreciation run. While a disposal counts, only the asset's name changes.
- **After the disposal** the asset is off `depreciation_preview` from the next month, and the close checklist doesn't wait for it.
- **1291 "Amortizimi i akumuluar i automjeteve"** is new in the chart, also for the companies that exist, so vehicles don't share 1290 with the equipment.

## 16. What is owed and owing (`20261221140000_open_balances.sql`, #219)

- **`open_partner_balances(company_id)`**: per account and partner (null: no partner on the line) what is owed today on the customer and supplier accounts (the posting accounts, 2420, 2430 and 4020), how much of it came with the opening balances, and how much its open invoices cover. Invoker rights: RLS decides. The cards on Përmbledhja and the lists of Shitjet and Shpenzimet read it, and their totals are the balances of the accounts.
- **`collect_customer_balance(company_id, partner_id, amount, paid_on, method, request_id)`**: the customer side of `pay_supplier_balance`. It collects what a customer owes beyond the open sales invoices (a debt from before Kontix); with no partner, the balance that has no customer. Debit bank or cash, credit receivables.
- **`pay_payroll_balance(company_id, kind, amount, paid_on, method, request_id)`**: `wages` (4110), `wage_tax` (4210) or `pension` (4310), the accounts `post_payroll` credits. Debit that account, credit bank or cash.
- Both post one entry through `ledger_post_entry` (source `payment`, the request id as `source_id`), never more than is owed, and take turns on a lock. No new codes: `KX006` another role or company; `KX007` a bad input or more than is owed; `KX003` a missing account; `KX010` the same request again; `KX004` / `KX005` a sealed or missing month.

## 17. The tax held back from rent (`20261223130000_rent_tax.sql`, #392)

Whoever pays rent holds back 9% of the rent without VAT for ATK (form WR), by the 15th of the next month, unless the landlord's income is exempt: Law 06/L-105, article 31.3, and Law 05/L-028, article 39.4.

- **`tax_rates`**: rates with the date they are valid from, like `vat_rates`. `rent_withheld` is 9%.
- **4220 "Tatimi i mbajtur në burim nga qiraja"** is new in the chart, also for the companies that exist. `pay_payroll_balance` pays it with the kind `rent_tax`.
- **`rent_tax_rows(company_id, from, to)`**: each rent (a posted entry that debits 6020) with its state: `withheld`, `exempt` or `open`, when nobody has answered. Invoker rights: RLS decides.
- **`post_rent_tax(entry_id, decision)`**: `withheld` posts the tax with the date of the rent. While the landlord is still owed the rent: debit payables, credit 4220, and a bill's open amount goes down by the tax (`invoice_payments`, method `rent_tax`). When the landlord got the whole amount: debit 6020, credit 4220, on the grossed-up rent. `exempt` only records the answer. The expense form writes the tax in the rent's own entry, which counts as withheld too.
- **`rent_tax_decisions`**: append-only. A reversed tax entry doesn't count, so the rent is asked again.
- Errors: `KX033` (new) a Storno of a rent whose tax still stands in its own entry; `KX006`, `KX007`, `KX010`, `KX003`, `KX004` and `KX005` as elsewhere.

## 18. The cost of the goods sold (`20261223140000_stock_count.sql`, #392)

Goods for resale go to 2100. Kontix keeps no stock cards, so the business counts what is left at the end of the month, at the purchase price without VAT (periodic inventory), and the difference is the cost of what was sold: debit 6030, credit 2100, on the last day of the month (source `stock`).

- **`stock_month(period_id)`**: the goods there were to sell, the product sales, the count that stands and what the books hold now. Invoker rights.
- **`post_stock_count(period_id, counted)`**: posts the cost. A count equal to the books posts nothing and can be done again.
- **`stock_counts`**: append-only. A reversed count doesn't count, so the month can be counted again after a Storno.
- Errors: `KX007` more than the books have (a purchase is missing) or a bad amount; `KX010` counted already; `KX034` (new) a later month is counted; `KX004`, `KX003` and `KX006` as elsewhere.
- Nothing blocks the seal or the close of the year: Muaji and Viti warn while goods were sold and not counted.

## 19. The quarter of a small business (`20261223150000_small_business.sql`, #392)

A small business pays tax every quarter on the income it **received**, not on its profit: form QS for a company (up to 30 000 € a year, Law 06/L-105) and IS for an individual business (up to 50 000 €, Law 05/L-028). 3% of trade, transport and farming, 9% of services, professions and crafts, at least 37,50 €; nothing without income, but the form is still filed. An individual business also pays the owner's pension: a third of the tax, at least 30% of the minimum wage. A business without VAT also files its sales and purchase books by quarter. All by the 15th after the quarter.

- **`companies.legal_form`** (`company`, `individual`) and **`companies.tax_regime`** (`real`, `small`), changed in Cilësimet. `real` sees nothing of the quarterly tax.
- **`small_business_rates`**: the rates, limits and minimums with their dates. The minimum wage comes from `payroll_rates`.
- **`received_income(company_id, from, to)`**: the income received, by source: `products` (7010), `services` (7020), `other`, `debts` (collected with no invoice behind them). An invoice counts when it is paid, in its own proportions. Invoker rights.
- **`small_tax(legal_form, on, trade, services, rent)`**: the tax and the pension. `src/modules/quarter/calc.ts` computes the same for the screen; both are tested with ATK's examples.
- **`declare_quarter(company_id, year, quarter, activities)`**: computes again, posts and keeps the return in **`quarter_returns`** (append-only). A company debits 6900 "Shpenzimi i tatimit në fitim"; an individual business debits 3600 "Tërheqjet e pronarit", because the tax and the pension are the owner's. Both credit 4410, which `pay_payroll_balance` pays with the kind `income_tax`. 3600 and 6900 are new in the chart, also for the companies that exist.
- **`standing_quarter_returns(company_id)`**: the returns that count. A Storno of the entry opens the quarter again.
- **`small_sales_book`**, **`small_purchase_book`**: the quarterly books of a business without VAT. Kontix can't tell a sale abroad or an import there, so all amounts are in the domestic columns.
- Errors: `KX007` a quarter that isn't over, a company that isn't small or an income without an answer; `KX010` declared already; `KX003` and `KX006` as elsewhere.

## Functions

**Built in #52**

| Function | Does |
|---|---|
| `company_role(company_id)` | The user's role in a company, or null. Used by every policy |
| `is_platform_admin()` | True for the Kontix team |
| `reject_change()` | Trigger: rejects changes to append-only tables (`KX011`) |
| `guard_account_code()` | Trigger: freezes the code of an account with posted lines (`KX012`) |
| `reject_posted_invoice_change()` | Trigger: freezes a posted invoice and its lines (`KX010`) |

**Built in #80**

| Function | Does | Who may call it |
|---|---|---|
| `handle_new_user()` | Trigger on `auth.users`: calls `create_profile` for every new user | nobody, it is a trigger |
| `create_profile(user_id, email, metadata)` | Makes the user's `profiles` row with the defaults above. The trigger and migration 5 use it | nobody |
| `ledger_post_entry(...)` | Posts one entry: the 12 steps of `architecture.md` section 6. The VAT lock (`KX013`, step 6a) comes with `vat_returns` | nobody: the ledger functions call it |
| `post_entry(...)` | The user's door: `manual` or `opening` entries only, no `reversal_of`, then `ledger_post_entry` | admin, accountant |
| `reverse_entry(entry_id, date, reason)` | Posts the reversing entry | admin, accountant |
| `correct_entry(entry_id, new_lines, reason)` | "Kam gabuar": the reversal and the corrected entry in one transaction | admin, accountant |
| `verify_chain(company_id)` | Rebuilds every hash in order, returns the first broken `seq`, or null | admin, accountant, owner |
| `ledger_canonical_text`, `ledger_hash`, `ledger_escape`, `current_user_id` | Internal: the canonical text v2 and its SHA-256, shared by `ledger_post_entry` and `verify_chain`, and the signed-in user's id for `ledger_owner` | nobody |
| `create_company(name, nui, business_kind, vat_registered, vat_number, year)` | Creates the company, its 12 periods, chart of accounts, categories and posting accounts from the templates, and makes the caller `admin` (section 5) | any signed-in user |

**Built in #108**

| Function | Does | Who may call it |
|---|---|---|
| `add_document(company_id, document_id, file_name, file_sha256)` | Upload step 2: the document and its job, from the stored object (section 6) | admin, accountant, owner |
| `save_draft(draft jsonb)` | Writes a new `manual` or `opening` draft, or replaces a draft's fields and lines while it is a draft. A changed AI draft keeps `source = 'ai'`, gets `changed = true`, and a `safe` one becomes `decide` (#214). Returns the draft id | admin, accountant; owner only to change an AI draft (#214) |
| `record_draft(draft_id, draft jsonb)` | `save_draft` and `post_draft` of a form's entry in one transaction (#388): a refused entry leaves no draft. The form makes the id, so a retry after a lost answer is `KX010`, never a second entry. Returns the entry id | admin, accountant |
| `post_draft(draft_id)` | Posts the saved lines through `ledger_post_entry` with `source_id` = the draft id, keeps and freezes the draft, appends the approval to `ai_decisions`, marks the document `done`. Returns the entry id | admin, accountant; owner only for an AI draft (#214) |
| `reject_draft(draft_id)` | `draft` becomes `rejected`, the document too; one audit row | admin, accountant |
| `approve_drafts(draft_ids)` | Bulk approval of `safe` drafts, each in its own sub-transaction. Returns only the failed ones: `(draft_id, code)` | admin, accountant |

**Built in #155**

| Function | Does | Who may call it |
|---|---|---|
| `post_invoice(invoice_id)` | Recomputes, numbers and posts a draft invoice, and freezes it (section 7). Returns the entry id | admin, accountant |
| `invoice_vat_code(kind, rate_code)` | Internal: the VAT code of an invoice line | nobody |
| `collect_customer_balance(...)`, `pay_payroll_balance(...)` | Collect a debt with no invoice; pay wages, wage tax or pension (section 16). Return the entry id | admin, accountant |
| `record_payment(invoice_id, amount, paid_on, method, request_id)` | A collection or a payment against a posted invoice, in part or in full (section 7). Returns the entry id | admin, accountant |

**Built in #122**

| Function | Does | Who may call it |
|---|---|---|
| `confirm_import(batch_id)` | Moves the good rows of a read batch into `bank_lines` or `accounts` (section 8) | admin, accountant |
| `add_bank_line(bank_account_id, date, amount, text)` | A bank line typed by hand | admin, accountant |

`confirm_import` and `add_bank_line` are owned by the migration owner, like `add_document`. The ledger functions are owned by `ledger_owner`, `SECURITY DEFINER`, with `set search_path = ''`. `post_draft`, `reject_draft`, `approve_drafts`, `post_invoice` and `record_payment` are ledger functions too. `save_draft` and `add_document` are owned by the migration owner, like `create_company`. `create_company` is `SECURITY DEFINER` with `set search_path = ''` too, but owned by the migration owner (section 5).

**Next issues** (owned by `ledger_owner`, `SECURITY DEFINER`, `set search_path = ''`):

| Function | Does | Who may call it |
|---|---|---|
| `invite_user(company_id, email, role)` | Stores an invitation for `owner` or `accountant` | admin |
| `accept_invitation(token)` | Adds the membership | the invited user |
| `post_draft(draft_id)` | Posts one approved draft and **keeps it** (`status = 'posted'`, `entry_id`). The owner's **Po** in own-business mode | admin, accountant; owner for an AI draft |
| `approve_drafts(draft_ids)` | Bulk approval of `safe` drafts. Each draft posts in its own sub-transaction; the failed ones come back with their error code | admin, accountant |
| `reconcile_bank_line(line_id, matches)` | Matches a bank line, posts the payment if needed | admin, accountant |
| `ask_about_line(bank_line_id, question)` | Asks the client about an open bank line (section 13, built in #355) | admin, accountant |
| `answer_line(bank_line_id, answer)` | Saves the client's answer; the line is open again (section 13, built in #355) | admin, owner |
| `period_checklist(period_id)` | The close checklist and the automatic checks | everyone in the company |
| `seal_period(period_id, reason)` | Seals a month, stores the checkpoint hash and the month hash | admin, accountant (spec section 2) |
| `reopen_period(period_id, reason)` | Reopens the latest sealed month. If an invited accountant sealed it and is still a member, he must approve (`period_reopen_requests`); if he has left, the admin reopens with a reason | admin |
| `dispose_asset(asset_id, date, proceeds, account_id)` | Sells or scraps an asset, once (section 15, built in #233) | admin, accountant |
| `post_depreciation(period_id)`, `post_payroll(period_id)` | The month's depreciation (#81) and salaries, through `ledger_post_entry`, once per month | admin, accountant |
| `year_close_check(company_id, year)` | What still blocks the year's close, and the gaps of sealed months as warnings | everyone in the company |
| `close_year(company_id, year)` | With January to November sealed and December ready: posts the closing entry, seals December, opens the next year's months (#82, #229) | admin |

## Answers to the open points of the sketch

1. **Draft lines: a table**, `entry_draft_lines`, not `jsonb`. RLS, the same-company foreign keys and the debit-or-credit check work the same as on `journal_lines`. Built with the drafts, next issue.
2. **`account_balances` per month is enough.** The opening balance at any date is the sum of the earlier months. A new company's opening balances are posted as one `opening` entry in its first month, so there is no separate yearly row.
3. **Indexes built:** `(company_id, entry_date)` on entries; `(company_id, account_id)` on lines (lines have no period, the account card joins entries by date); `(company_id, period_id)` on balances; `(company_id, status)` on invoices and bank lines; `(user_id)` on memberships. The draft and job indexes come with those tables.
4. **Partitioning** journal lines by year stays for later.
5. **`tax_regime`** was free text until #392; now it is `real` or `small` (section 19).

## Differences from the first sketch

- `journal_entries.source` includes `ai`, so the journal shows that an entry came from an approved AI draft.
- `invoice_lines.unit_price` is `numeric(18,4)` and `quantity` is `numeric(18,3)`. Amounts stay `numeric(18,2)`.
- `vat_rates` got `label_sq` and `label_en`, and its four rows are in the migration.
- `audit_log.user_id` has no foreign key, and `company_id` may be null for platform events.
- `partners.default_category_id` and `invoice_lines.category_id` come with the first feature that uses them (the `categories` table is in migration 7), and the foreign keys of `document_id` and `job_id` with `documents` and `jobs`.
- Two-column foreign keys everywhere, so rows of two companies can't be linked.

## Answered by Genti (PR #69)

1. **Who seals a period:** the admin and the accountant seal a month; only the admin reopens it. Genti aligns `product-spec.md` and `architecture.md`.
2. `KX011` and `KX012` go into `architecture.md` section 13 (Genti).
3. `companies.nui` is not unique across the platform; it has a search index. The demo data uses made-up NUIs.
4. Invoices: users write only the columns they may type; `status`, `entry_id` and the totals are for the ledger functions. Tested in `rls.test.sql`.
5. The profile trigger on `auth.users` comes with sign-up in #66. **Changed 11 Nov 2026 (#73, #77):** it comes first in #80, with the test sign-in.

## Agreed in #73: what the next migrations add

Arianiti's analysis of the improvement plan (#73), approved by Genti. The build order and the sizes are in #73; #80 builds steps 1 and 2 this week. Every new migration follows four rules:

- Every view has `security_invoker = true`, because views skip RLS by default.
- Every function has `search_path = ''`, with EXECUTE revoked from `public` and `anon`. The next migration also revokes it from the three trigger functions of #69.
- Every table has `company_id`, RLS, two-column foreign keys `(x_id, company_id)`, and one pgTAP test that company A never sees company B.
- `jobs` keeps only ids, the type, the status and an error code.

| # | What | Tables and columns | Notes |
|---|---|---|---|
| 1 | VAT codes on journal lines (#80) | `vat_codes` (reference data like `vat_rates`: `code`, `kind` = output, input, reverse charge, import, exempt, out of scope, the rate, the ATK box, labels); `journal_lines.vat_code_id` and `vat_role` (`base` or `tax`) | Both nullable. Part of the line's hash, format `v2` (`architecture.md` section 7) |
| 1 | No double posting (#80) | Partial unique index on `journal_entries (company_id, source, source_id)` where `source_id` is not null | A retry or a double click is rejected |
| 1 | New sources (#80) | `closing`, `depreciation`, `payroll` in the `source` check | |
| 2 | Companies and periods (#80) | `create_company`, `category_templates`, `categories`, `posting_accounts`; the profile trigger | |
| 3 | Drafts and documents | `documents` (`storage_path`, `file_sha256` unique per company, `mime_type`, `size_bytes` up to 10 MB, `pages` up to 10, `kind` = invoice, receipt, z_report, bank_statement, `status`, `uploaded_by`); `entry_drafts` gets `status` (`draft`, `posted`, `rejected`) and `entry_id`; `ai_decisions` (append-only: `draft_id`, `model_version`, `fields` jsonb, `confidence`, `grp`, `reason`, `approved_by`, `approved_at`); `jobs` with ids only (`target_id`, `error_code`); `ai_usage` (company, day, count); `companies.safe_limit` | **"Never safe" is a trigger on `entry_drafts`**: `safe` becomes `decide` for the first 3 invoices of a supplier, foreign currency, reverse charge, credit notes, an earlier month, or above `safe_limit`. Storage policies use the same company check |
| 4 | Z reports and learning per supplier | `z_reports` (company, date, register, totals by VAT rate and by cash or card, `draft_id`; unique per company, register and day); `supplier_rules` (partner, account, VAT code, `confirmed_by`) | `supplier_rules` is built in #356 without `confirmed_count`: one approval is enough, and "never safe" counts the posted bills itself |
| 5 | Invoices and VAT | Views `invoice_open_amounts` (**`amount_open` is computed, never stored**: a posted invoice is frozen), `invoice_aging`, `vat_sales_book`, `vat_purchase_book` (quarterly for companies that aren't VAT-registered); credit notes through `corrects_invoice_id`; advances; `currency` (default `EUR`), `amount_original`, `fx_rate numeric(18,6)`, `fx_date` | `post_invoice` writes VAT codes on the lines |
| 6 | Bank statements | `bank_statements` (`opening_balance`, `closing_balance`, `file_sha256`; opening + lines = closing); `bank_lines.statement_id` and `row_no`; `line_hash` from the statement, the row number and the bank reference | Replaces the running-balance idea in section 3 |
| 7 | Reports | Views `general_ledger`, `partner_ledger`, `ai_activity` | `post_invoice` and `reconcile_bank_line` always fill `partner_id` |
| 8 | Periods | `vat_returns`, `period_checklist`, `seal_period`, `reopen_period`, `period_reopen_requests`; `periods.month_hash` | The VAT lock `KX013` blocks only lines with a VAT code. The signature of the month hash comes later |
| 9 | Salaries and depreciation | `payroll_rates` (data with `valid_from`), `employees`, `payroll_runs`, `payroll_lines`; `fixed_assets` | Simple versions, tier 1 (#81). Rates and useful lives to confirm |
| 10 | Year end | `fiscal_years`, `close_year`, an opening-balance suspense account that must be zero before the first seal | The five annual statements (#82) read the posted entries |
| 11 | Deadlines | `deadline_rules` (what, the rule, for which VAT status, the source) | The weekend rule, to confirm |

New error code: `KX013`, a line with a VAT code in a month whose VAT return is filed (`architecture.md` section 13).

## Next: tables still to build

From Genti's sketch, for the next issue (where it differs from the table above, the table above wins: drafts are kept after posting, and `jobs` has no `input` or `result` with document data): `practices`, `invitations`, `entry_drafts`, `entry_draft_lines`, `documents`, `vat_returns`, `bank_matches`, `match_suggestions`, `bank_rules`, `questions` and `jobs`. `categories`, `category_templates` and `posting_accounts` are built (section 5). The sketch below is unchanged.

```mermaid
erDiagram
    PROFILES ||--o| PRACTICES : "runs, if freelancer"
    COMPANIES ||--o{ INVITATIONS : sends
    COMPANIES ||--o{ CATEGORIES : has
    ACCOUNTS ||--o{ CATEGORIES : "used by"
    COMPANIES ||--o{ POSTING_ACCOUNTS : maps
    ACCOUNTS ||--o{ POSTING_ACCOUNTS : "used as"
    COMPANIES ||--o{ ENTRY_DRAFTS : has
    ENTRY_DRAFTS ||--o{ ENTRY_DRAFT_LINES : has

    PRACTICES {
        uuid id PK
        uuid owner_id FK "the freelancer"
        text name "shown on reports and invitations"
        text nui
    }
    INVITATIONS {
        uuid id PK
        uuid company_id FK
        text email
        text role "owner or accountant"
        text token_hash UK
        uuid invited_by FK
        timestamptz expires_at "7 days"
        timestamptz accepted_at
    }
    CATEGORIES {
        uuid id PK
        uuid company_id FK
        text direction "in or out"
        text label_sq "Qiraja, Rryma, Shitje ..."
        text label_en
        uuid account_id FK
        uuid default_vat_rate_id FK
        boolean is_active
    }
    POSTING_ACCOUNTS {
        uuid company_id PK, FK
        text purpose PK "receivables, payables, vat_output, vat_input, bank"
        uuid account_id FK
    }
    ENTRY_DRAFTS {
        uuid id PK
        uuid company_id FK
        text source "manual, ai, import"
        date entry_date
        text description
        uuid document_id FK
        uuid partner_id FK
        uuid category_id FK
        text grp "safe, decide, ask_owner"
        text reason "why the AI proposes it"
        text question "own business: the plain question"
        text unbalanced_reason
        jsonb ai_fields "which fields came from the AI, with confidence"
        uuid created_by FK
        timestamptz created_at
    }
    ENTRY_DRAFT_LINES {
        uuid id PK
        uuid draft_id FK
        uuid company_id FK
        int line_no
        uuid account_id FK
        uuid partner_id FK
        numeric debit
        numeric credit
        numeric confidence
    }
```

**Why there is no `firm_id` on companies.** In tier 1 a freelancer works alone, so his clients are simply the companies where he is `admin` or `accountant`. `practices` only holds his practice's name and NUI for reports and invitations. A firm with employees (tier 3) adds a `practice_members` table later, without changing these.

```mermaid
erDiagram
    COMPANIES ||--o{ DOCUMENTS : has
    DOCUMENTS |o--o{ INVOICES : "scan of"
    DOCUMENTS |o--o{ ENTRY_DRAFTS : "read into"
    COMPANIES ||--o{ VAT_RETURNS : files
    PERIODS ||--o| VAT_RETURNS : for
    BANK_LINES ||--o{ BANK_MATCHES : "matched by"
    BANK_LINES ||--o{ MATCH_SUGGESTIONS : "suggested for"
    INVOICES |o--o{ BANK_MATCHES : "paid by"
    JOURNAL_ENTRIES |o--o{ BANK_MATCHES : "linked to"
    COMPANIES ||--o{ BANK_RULES : has
    BANK_LINES |o--o{ QUESTIONS : "asked about"
    ENTRY_DRAFTS |o--o{ QUESTIONS : "asked about"
    COMPANIES ||--o{ JOBS : runs

    DOCUMENTS {
        uuid id PK
        uuid company_id FK
        text storage_path "documents/company/id"
        text mime_type
        text status "reading, waiting, done, rejected"
        uuid uploaded_by FK
        timestamptz uploaded_at
    }
    VAT_RETURNS {
        uuid id PK
        uuid company_id FK
        uuid period_id FK
        int step "1 to 4"
        text edi_ref "required at step 4"
        uuid filed_by FK
        timestamptz filed_at
    }
    BANK_MATCHES {
        uuid id PK
        uuid company_id FK
        uuid bank_line_id FK
        uuid invoice_id FK
        uuid entry_id FK
        numeric amount
        uuid accepted_by FK
        timestamptz accepted_at
    }
    MATCH_SUGGESTIONS {
        uuid id PK
        uuid company_id FK
        uuid bank_line_id FK
        text grp "safe, decide, ask_owner"
        uuid invoice_id FK
        uuid entry_id FK
        uuid rule_id FK
        uuid category_id FK
        text reason
        text question "own business: the plain question"
        text source "rule, ai"
    }
    BANK_RULES {
        uuid id PK
        uuid company_id FK
        text match_text
        uuid category_id FK
        uuid account_id FK
        uuid partner_id FK
    }
    QUESTIONS {
        uuid id PK
        uuid company_id FK
        uuid bank_line_id FK
        uuid draft_id FK
        uuid asked_by FK "null if the AI asked"
        text question
        text answer
        uuid answered_by FK
        timestamptz answered_at
    }
    JOBS {
        uuid id PK
        uuid company_id FK
        text type
        text status "queued, running, done, failed"
        jsonb input
        jsonb result
        text error
        int attempts
        uuid created_by FK
        timestamptz created_at
    }
```

## Templates (seed data, #55 and #56)

- `category_templates`: the plain-language categories, each with the account code it posts to and the usual VAT code. `create_company` copies them into `categories`.
- `account_templates`: the chart of accounts, copied into `accounts` the same way. Both are in migration 7, one template for every kind of business for now (section 5).
- Demo data: one freelancer with three clients, and one own business.
- **`supabase/seed.sql`** (#80) loads the demo data of `data/seed/` (#75) into a **local** database only (`supabase db start` or `db reset`; it never reaches the cloud project). It is generated by `data/seed/build_seed_sql.py`: change a CSV, run the script, commit both. It makes the demo user `demo@kontix.test` (no password), creates the two companies with `create_company`, adds the partners, and posts the 8 entries of October 2026 through `ledger_post_entry` (the seed runs as the database owner, and users can't post the source `import`), with source `import`, the partner on the customer and supplier lines, and the VAT code worked out from the 4720 or 4710 line. It stops on any bad row (an unbalanced entry, an unknown account, a VAT rate without a code, the lines of one entry on two dates), and nothing stays half loaded. Invoices and bank lines wait for `post_invoice` and the bank import.
