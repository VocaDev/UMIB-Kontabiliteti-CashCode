# Kontix: Database

> **Owner:** Arianiti (#52). This is a **first sketch** by Genti, written together with [`architecture.md`](architecture.md) so both files start from the same tables. It follows version 2 of [`product-spec.md`](product-spec.md): freelance and own-business modes, roles `admin`, `accountant` and `owner`, no auditor. Arianiti finalises the tables, writes the migrations in `supabase/migrations/`, and updates this file to match them.

## Rules for every table

- Every business table has `company_id uuid not null`, an index on it, and RLS turned on with the policy pattern in `architecture.md` section 11.
- Reference data shared by all companies (`vat_rates`, `category_templates`) has no `company_id` and is read-only for users.
- Money is `numeric(18,2)`. Rates are `numeric(5,2)`. Confidence is `numeric(3,2)`, from 0 to 1.
- Ids are `uuid` (`gen_random_uuid()`). Moments are `timestamptz`, accounting dates are `date`.
- Table and column names are English, `snake_case`, plural table names.
- The journal tables (`journal_entries`, `journal_lines`, `account_balances`, `chain_heads`) are written only by the ledger functions.
- Both modes use the same tables. Nothing in the database is "for the owner" or "for the accountant" except the account type on the profile.

## 1. Users, companies and the ledger

```mermaid
erDiagram
    PROFILES ||--o| PRACTICES : "runs, if freelancer"
    PROFILES ||--o{ COMPANY_MEMBERS : "is"
    COMPANIES ||--o{ COMPANY_MEMBERS : has
    COMPANIES ||--o{ INVITATIONS : sends
    COMPANIES ||--o{ ACCOUNTS : has
    ACCOUNTS ||--o{ ACCOUNTS : "groups"
    COMPANIES ||--o{ CATEGORIES : has
    ACCOUNTS ||--o{ CATEGORIES : "used by"
    COMPANIES ||--o{ POSTING_ACCOUNTS : maps
    ACCOUNTS ||--o{ POSTING_ACCOUNTS : "used as"
    COMPANIES ||--o{ PERIODS : has
    COMPANIES ||--|| CHAIN_HEADS : has
    COMPANIES ||--o{ JOURNAL_ENTRIES : has
    PERIODS ||--o{ JOURNAL_ENTRIES : contains
    JOURNAL_ENTRIES ||--|{ JOURNAL_LINES : "has 2 or more"
    JOURNAL_ENTRIES |o--o| JOURNAL_ENTRIES : reverses
    ACCOUNTS ||--o{ JOURNAL_LINES : "posted to"
    ACCOUNTS ||--o{ ACCOUNT_BALANCES : has
    PERIODS ||--o{ ACCOUNT_BALANCES : per
    COMPANIES ||--o{ ENTRY_DRAFTS : has
    ENTRY_DRAFTS ||--o{ ENTRY_DRAFT_LINES : has

    PROFILES {
        uuid id PK "same as auth.users.id"
        text full_name
        text account_type "accountant or business, chosen at sign-up"
        boolean accountant_view "own business: show the accountant pages"
        boolean is_platform_admin
        text locale "sq or en"
        timestamptz created_at
    }
    PRACTICES {
        uuid id PK
        uuid owner_id FK "the freelancer"
        text name "shown on reports and invitations"
        text nui
    }
    COMPANIES {
        uuid id PK
        text name
        text nui UK
        text business_kind "shop, restaurant, services, ..."
        boolean vat_registered
        text vat_number
        text tax_regime "open question, see spec section 12"
        text color "identity colour"
        uuid created_by FK
        timestamptz created_at
    }
    COMPANY_MEMBERS {
        uuid company_id PK, FK
        uuid user_id PK, FK
        text role "admin, accountant, owner"
        timestamptz created_at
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
    ACCOUNTS {
        uuid id PK
        uuid company_id FK
        text code UK "unique per company"
        text name_sq
        text name_en
        text type "asset, liability, equity, revenue, expense"
        uuid parent_id FK
        boolean is_postable "false for group accounts"
        boolean is_active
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
    PERIODS {
        uuid id PK
        uuid company_id FK
        int year
        int month
        text status "open, sealed"
        uuid sealed_by FK
        timestamptz sealed_at
        text seal_reason
        text checkpoint_hash
    }
    CHAIN_HEADS {
        uuid company_id PK, FK
        bigint last_seq
        text last_hash
    }
    JOURNAL_ENTRIES {
        uuid id PK
        uuid company_id FK
        uuid period_id FK
        bigint seq UK "per company, no gaps"
        text entry_no UK "RK-2026-0182"
        date entry_date
        text description
        text source "manual, invoice, bank, import, ai, reversal, opening"
        uuid source_id
        uuid reversal_of FK
        uuid document_id FK
        text prev_hash
        text hash
        uuid posted_by FK "the person who approved"
        timestamptz posted_at
    }
    JOURNAL_LINES {
        uuid id PK
        uuid entry_id FK
        uuid company_id FK
        int line_no
        uuid account_id FK
        uuid partner_id FK
        numeric debit
        numeric credit
        text description
    }
    ACCOUNT_BALANCES {
        uuid company_id PK, FK
        uuid account_id PK, FK
        uuid period_id PK, FK
        numeric debit
        numeric credit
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

## 2. Partners, invoices, VAT and documents

```mermaid
erDiagram
    COMPANIES ||--o{ PARTNERS : has
    COMPANIES ||--o{ INVOICES : has
    PARTNERS ||--o{ INVOICES : "billed on"
    INVOICES ||--|{ INVOICE_LINES : has
    VAT_RATES ||--o{ INVOICE_LINES : "applied to"
    CATEGORIES ||--o{ INVOICE_LINES : "groups"
    INVOICES |o--o| JOURNAL_ENTRIES : "posted as"
    COMPANIES ||--o{ DOCUMENTS : has
    DOCUMENTS |o--o{ INVOICES : "scan of"
    DOCUMENTS |o--o{ ENTRY_DRAFTS : "read into"
    COMPANIES ||--o{ VAT_RETURNS : files
    PERIODS ||--o| VAT_RETURNS : for

    PARTNERS {
        uuid id PK
        uuid company_id FK
        text name
        text nui
        text vat_number
        text kind "customer, supplier, both"
        uuid default_category_id FK "learned from history"
        text address
        text email
    }
    INVOICES {
        uuid id PK
        uuid company_id FK
        text kind "sales, purchase"
        uuid partner_id FK
        text number
        date issue_date
        date due_date
        text status "draft, posted"
        numeric net_total
        numeric vat_total
        numeric gross_total
        uuid entry_id FK "set when posted"
        uuid document_id FK
        uuid corrects_invoice_id FK "credit note, open question"
    }
    INVOICE_LINES {
        uuid id PK
        uuid invoice_id FK
        uuid company_id FK
        int line_no
        text description
        numeric quantity
        numeric unit_price
        uuid vat_rate_id FK "null if not VAT-registered"
        uuid category_id FK
        uuid account_id FK "revenue or expense"
        numeric net
        numeric vat
    }
    VAT_RATES {
        uuid id PK
        text code "standard, reduced, zero, exempt"
        numeric rate
        date valid_from
        date valid_to
    }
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
```

## 3. Bank, questions, jobs and the audit log

```mermaid
erDiagram
    COMPANIES ||--o{ BANK_ACCOUNTS : has
    ACCOUNTS ||--o| BANK_ACCOUNTS : "ledger account of"
    BANK_ACCOUNTS ||--o{ BANK_LINES : has
    BANK_LINES ||--o{ BANK_MATCHES : "matched by"
    BANK_LINES ||--o{ MATCH_SUGGESTIONS : "suggested for"
    INVOICES |o--o{ BANK_MATCHES : "paid by"
    JOURNAL_ENTRIES |o--o{ BANK_MATCHES : "linked to"
    COMPANIES ||--o{ BANK_RULES : has
    BANK_LINES |o--o{ QUESTIONS : "asked about"
    ENTRY_DRAFTS |o--o{ QUESTIONS : "asked about"
    COMPANIES ||--o{ JOBS : runs
    COMPANIES ||--o{ AUDIT_LOG : records

    BANK_ACCOUNTS {
        uuid id PK
        uuid company_id FK
        uuid account_id FK
        text bank_name
        text iban
    }
    BANK_LINES {
        uuid id PK
        uuid company_id FK
        uuid bank_account_id FK
        uuid job_id FK "the import"
        date booking_date
        numeric amount "plus in, minus out"
        text reference
        text counterparty
        text line_hash UK "skips the same line imported twice"
        text status "imported, suggested, waiting_owner, reconciled"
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
    AUDIT_LOG {
        bigint id PK
        uuid company_id FK
        uuid user_id FK "null if the AI or the system acted"
        text actor "user, ai, system"
        text action "post, approve, reverse, seal, reopen, reconcile, invite, login"
        text entity
        uuid entity_id
        jsonb data
        timestamptz at
    }
```

## 4. Functions

| Function | Does | Who may call it |
|---|---|---|
| `company_role(company_id)` | The user's role in a company, or null | used by every policy |
| `is_platform_admin()` | True for the platform admin | used only by the policies of profiles, companies, members, invitations and jobs |
| `create_company(...)` | Creates the company, its periods, chart of accounts and categories from a template, and makes the caller `admin` | any signed-in user |
| `invite_user(company_id, email, role)` | Stores an invitation for `owner` or `accountant` | admin |
| `accept_invitation(token)` | Adds the membership | the invited user |
| `post_entry(...)` | Posts one entry, see `architecture.md` section 6 | admin, accountant |
| `post_draft(draft_id)` | Posts one approved draft and deletes it. The owner's **Po** in own-business mode | admin, accountant |
| `approve_drafts(draft_ids)` | Bulk approval of `safe` drafts, in one transaction | admin, accountant |
| `post_invoice(invoice_id)` | Builds the lines and posts the invoice | admin, accountant |
| `reverse_entry(entry_id, date, reason)` | Posts the reversing entry | admin, accountant |
| `reconcile_bank_line(line_id, matches)` | Matches a bank line, posts the payment if needed | admin, accountant |
| `answer_question(question_id, answer)` | Saves the answer on the line or draft | admin, owner |
| `period_checklist(period_id)` | The close checklist and the automatic checks | everyone in the company |
| `seal_period(period_id, reason)` | Seals a month, stores the checkpoint hash | admin, accountant |
| `reopen_period(period_id, reason)` | Reopens the latest sealed month, tells an invited accountant | admin |
| `verify_chain(company_id)` | Recomputes the hash chain, returns the first broken entry | admin, accountant, owner |

## 5. Database roles

| Role | Rights |
|---|---|
| `authenticated` (every signed-in user) | `SELECT` through RLS. Writes only to draft-like tables through RLS. Ledger only through the functions |
| `ledger_owner` | Owns the ledger functions (`SECURITY DEFINER`) and is the only role that writes the journal tables |
| `kontix_worker` | The Python service. Reads accounts, categories, partners, documents, jobs. Writes drafts, match suggestions, questions and job results. No rights on journal tables, balances or periods |
| `anon` | Nothing |

## 6. Templates (seed data, #55 and #56)

- `category_templates`: the plain-language categories per business kind, each with the account code it posts to and the usual VAT rate. `create_company` copies them into `categories`.
- The chart of accounts template per business kind, copied into `accounts` the same way.
- Demo data: one freelancer with three clients, and one own business.

## 7. Open points for Arianiti

1. Are `entry_drafts` lines a table (as above) or a `jsonb` column? A table makes RLS and validation simpler.
2. Is `account_balances` per month enough, or do reports also need a yearly opening balance row?
3. Indexes: `(company_id, entry_date)` on entries, `(company_id, account_id, period_id)` on lines, `(company_id, grp)` on drafts, `(company_id, status)` on bank lines and jobs.
4. Partitioning journal lines by year is for later, not tier 1.
5. `tax_regime` stays a free text until the professor answers spec section 12, question 2.
