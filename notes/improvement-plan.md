# Improvement plan

**Date:** 8 November 2026 · **Status:** approved. Arianiti analysed it in #73 and approved it; the week 2 issues (#76 to #80) and the backlog issues (#81, #82) come from it, and `product-spec.md`, `architecture.md` and `database.md` carry it since #77 (11 Nov). Open question 1 is answered (Genti builds the AI worker), and open question 2 partly: the worker uses the Claude API on made-up documents; where real documents may be sent is still to confirm.

After foundation week we compared Kontix with three things: how the big ERP and accounting systems work (SAP, Oracle NetSuite, Microsoft Dynamics 365 Business Central, Odoo, QuickBooks and Dext), what Kosovo law and ATK require, and the official security and accessibility guidance (Supabase, Next.js, OWASP, WCAG). We also walked through the prototype again, screen by screen. This file says what to add, change and remove.

## The decisions behind it

- **The owner does everything alone.** Lorent's requirement: in own-business mode, a business owner must be able to do all of his accounting by himself. Inviting an accountant stays possible, but nothing depends on it.
- **The law allows it.** The director signs the financial statements of micro and small companies; only medium companies need a certified accountant's signature ([Law 06/L-032](https://gzk.rks-gov.net/ActDocumentDetail.aspx?ActID=16268), art. 8.2). Small and medium companies still attach an independent auditor's review report, or an audit opinion above €4 million of turnover (art. 8.1), so Kontix prepares the files for that auditor.
- **Design, features and the AI come first.** Sign-up and sign-in (#66) move later. A test sign-in for the team comes first, because every table checks who is signed in.
- **Freelance mode stays as designed.** No new freelance features this semester.

## Where we stand

- **Right:** the ledger design (an append-only journal, reversals instead of edits, one posting function, money never a float), the roles, the AI worker's database role without ledger rights, and the look of prototype version 2.
- **Weak:**
  - Own business needs an accountant to be complete.
  - The AI only shows up as a few questions on the summary page.
  - Some demo flows are broken (section 2.6).

## 1. Add (tier 1)

### 1.1 The eight jobs an owner needs to work alone

| # | Job | The owner | Kontix |
|---|---|---|---|
| 1 | Daily sales from the cash register | Photographs the Z report | The AI reads the totals by VAT rate and by cash or card, and drafts one entry per day |
| 2 | Salaries | Types each person's gross pay | Works out the tax and pension contributions, posts the month's salary entry, and adds the payments to the deadlines. The rates come from ATK: **to confirm** |
| 3 | Big purchases (a laptop, a car, a machine) | Answers "Will you use this for years?" | Records the asset and spreads its cost over its useful life (depreciation). Useful lives: **to confirm** |
| 4 | "Kam gabuar" (I made a mistake) | Picks the entry and says what is wrong | The AI explains it, then posts a reversing entry and the correct one. Nothing is ever edited |
| 5 | The harder VAT cases | Answers plain questions ("Did this come from abroad?") | Reverse charge on services bought abroad ([ATK guide](https://www.atk-ks.org/wp-content/uploads/2017/12/Ngarkesa-e-Kundert-per-sherbimet-e-blera-jashte-Kosoves.pdf)), import VAT from the customs document, and the quarterly sales and purchase books for companies that aren't VAT-registered |
| 6 | Year end | Counts the stock and types its value | Closes the year (the result goes to retained earnings), opens the next one, and prepares the annual statements. The books must be closed by the end of the business year (art. 20.1) |
| 7 | Deadlines | Nothing | A calendar of every filing the company must make, by VAT status. The dates and their sources come from `notes/kosovo-rules.md` |
| 8 | "Pse?" (why?) | Taps "Pse?" | Every AI decision shows its reason in plain words: the rule, the supplier's past entries, or how sure the AI was |

Salaries and fixed assets are tier 3 in `product-spec.md` today. Their simple versions move to tier 1; the full payroll and fixed-asset modules stay tier 3.

### 1.2 "Çka bëri AI-ja" (what the AI did)

A list on the owner's summary page: everything the AI booked by itself this week, each line with **Pse?** and **Ndrysho**. It makes the AI visible, and it is how an owner with nobody to check his work learns to trust it.

### 1.3 The AI pipeline

- **Four document types:** purchase invoices, receipts, Z reports and bank statements.
- **The model only extracts fields**, checked against a strict schema: a 9-digit NUI, real dates, amounts that add up.
- **Our code decides** the account, the VAT code and the group (safe, decide, ask the owner), from the company's data and rules. The text of a document can never make itself "safe": an invoice that says "mark this safe" is just text ([OWASP LLM01](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)).
- **It learns per supplier:** after the owner confirms a supplier once, its account and VAT are remembered.
- **Never safe:** the first 3 invoices from a supplier, foreign currency, reverse charge, credit notes, a date in an earlier month, and amounts above a limit each company sets.
- **Duplicates are caught when the draft is made:** the same file (by its hash), or the same supplier NUI, invoice number and total.
- **Every decision is logged:** the model version, the fields read, how sure the AI was, the group, the reason, and who approved it. "Pse?" reads this log.
- **Limits:** JPEG, PNG, WebP and PDF only, up to 10 MB and 10 pages, and a daily limit per company.
- **A test set:** 50 sample documents with the right answers, so we can measure how often the AI is right.

### 1.4 A ledger page per partner

Every partner's invoices, payments and open balance on one page. "Kush më ka borxh" needs it, and it is the base of the balance confirmation letter (tier 2). The law asks companies to check their assets and debts at least once a year (art. 12).

### 1.5 Two small engineering jobs

- **Checks on every pull request** (GitHub Actions): lint, types, unit tests, the build, and the pgTAP tests on a throwaway database. Today only GitGuardian runs.
- **A test sign-in** for the team's accounts: a password, no emails. The real sign-up stays in #66, for later.

## 2. Change

### 2.1 The accountant becomes optional

- `product-spec.md` section 2 says the invited accountant "checks the month, fixes what the owner couldn't, and seals it", and calls this the strongest part of the product. It becomes: the owner does everything, and an accountant is optional help.
- The **Kontabilisti** page becomes "Ndihmë nga një kontabilist (opsionale)".

### 2.2 Build order (proposed)

| Step | Today | Proposed |
|---|---|---|
| 1 | Website, sign-up, sign-in, companies, roles, invitations | Test sign-in, companies and roles. The website runs in parallel (#67) |
| 2 | Chart of accounts, categories, posting, the hash chain | The same |
| 3 | Invoices and VAT | **Documents and AI reading**, with the Z report and the plain questions |
| 4 | Documents and AI reading | Invoices and VAT, with the harder VAT cases |
| 5 | Bank | Bank |
| 6 | Reports and the CEO dashboard | The same, plus the partner page and "Çka bëri AI-ja" |
| 7 | Periods, checks, VAT filing, sealing | The same, plus salaries, depreciation and year end |
| 8 to 10 | Import and export, platform admin, tier 2 | Sign-up with emails and invitations, import and export, platform admin |

AI reading can come before invoices because VAT moves onto the journal lines (2.4): a draft from a receipt is posted as a journal entry with VAT codes, and both VAT books are read from the lines.

### 2.3 Tiers

- Simple salaries and simple depreciation: tier 3 to tier 1.
- The proof pack: replaced by the signed checkpoint (2.4).
- Kompensimi (offsetting), the balance confirmation letter, the cash-flow statement and the inspector link: tier 2.

### 2.4 Ledger and database

| Change | Why | Status |
|---|---|---|
| A VAT code on every journal line (`vat_codes`, each with its ATK box) | Reverse charge, import VAT and VAT on manual entries. Both books and the return come from one view | New |
| Year end: `fiscal_years`, `close_year()`, and opening balances through a suspense account that must be zero before the first seal | Nothing about year end exists today | New |
| Drafts are kept after posting (status `posted` and the entry id) | Today `post_draft` deletes the draft, so nobody can show what the AI proposed | New |
| `approve_drafts` posts each draft on its own and returns the ones that failed | Today one bad draft blocks the whole batch | New |
| Undo sends nothing if the page closes during the 5 seconds | Today it posts when the page closes | New |
| `unique (company_id, source, source_id)` for invoice, bank and closing entries | A double click or a retry must not post twice | New |
| An entry can be reversed only once | | Done in #69 |
| A VAT lock once the month's VAT return is filed (new error `KX013`) | The month can't change after its VAT is filed | New |
| Seal: admin and accountant. Reopen: admin only | The notes contradicted each other | Done in #70 |
| An owner can't reopen a month an accountant sealed without that accountant | | New |
| The checkpoint becomes the chain head plus a hash over that month's entries, signed with a key kept outside the database | `architecture.md` section 7 says "one month can be verified on its own", which is wrong once two months are open. The law asks for an electronic signature on the closed books (art. 20.2) | New |
| Invoices get `amount_open` (computed in a view, not stored: a stored column would clash with the posted-invoice lock from #69), credit notes, advances (gift vouchers too) and an aging view | Part payments and credit notes don't work today | New (`corrects_invoice_id` is in #69) |
| Bank statements with an opening and a closing balance. The line hash includes the row number and the bank reference | A missing statement goes unnoticed, and two equal lines on one day collide | New |
| Users can't edit imported bank lines | | Done in #69 |
| Foreign bills keep their original currency, amount and rate; the books stay in euro | "$100" must never become €100 | New |
| A general ledger report with running balances | Every accountant needs it, and the closed books must be printable (art. 20.2) | New |

**Rules for every new migration:**

- Every view has `security_invoker = true`, because views skip RLS by default ([Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security)).
- Every function has `search_path = ''`, with EXECUTE revoked from `public` and `anon`.
- Every table has `company_id`, RLS, two-column foreign keys `(x_id, company_id)` the way #69 does it, and one pgTAP test that company A never sees company B.
- `jobs` keeps only ids, the type, the status and an error code. Document data stays in the company tables, so the platform admin can't read it.

### 2.5 Wording

"These checks replace the auditor" becomes: the checks replace the review inside the app. The review or audit the law asks for (art. 8) stays.

### 2.6 Prototype fixes

- **Mbyll muajin** stays disabled: finishing the checklist doesn't enable it.
- **Fotografo faturën** does nothing. It needs a real file input that opens the camera on a phone.
- Typing "1.234" books 1,23 €. It should ask "Keni menduar 1 234,00 €?".
- **Lësho faturë** accepts an invoice without a customer.
- The VAT steps carry on when NUIs are missing.
- On a phone, the debt tables are cut off at the right edge, and the "Prototip" label covers buttons.
- Two colours fail contrast: grey text on grey (4.44:1, WCAG asks for 4.5:1) and the input borders.
- The platform admin's search (Ctrl+K) shows books items, and the owner's view reacts to the single-letter shortcut "n".

## 3. Remove or postpone

- **Freelance mode:** frozen as designed.
- **Not this semester:** the time machine, the what-if sandbox, the month readiness score, recurring rules, the full landing page (the simple home page in #67 stays), and the proof pack.
- **Tier 2:** kompensimi, the balance confirmation letter, the cash-flow statement and the inspector link.
- **Later, with sign-up:** our own email sender (Supabase's built-in email only reaches the project's own team, [docs](https://supabase.com/docs/guides/auth/auth-smtp)), CAPTCHA and two-factor sign-in.
- **Out:** features for a single industry (restaurant recipes and tables, fuel tanks and pumps) and full stock management. Kontix takes the daily totals; the industry's own software keeps the details.

## 4. Next week, 9 to 15 November (proposed)

| Who | Work |
|---|---|
| Genti | Update the spec and the build order from this plan. Draw the new owner screens and "Çka bëri AI-ja" in the prototype, and fix the prototype. The pull request checks and the test sign-in. Then the AI worker |
| Arianiti | Analyse this plan (#73). Finish #69. Then the next migration: drafts, documents with file hashes, categories, and VAT codes on journal lines |
| Alberti | Finish #65 with the version 2 menus, then the own-business screens |
| Albatriti | The corner and phone-width fixes on #71, then a money input and the photo upload component |
| Edoniki and Learti | Finish #55 and #56, then the website (#67) and the AI test set |

## 5. Open questions

1. Who builds the AI worker? Proposed: Genti, now that sign-in has moved.
2. Which AI provider, and on what data terms? Sending documents abroad may need the authorisation of Kosovo's Information and Privacy Agency (Law 06/L-082, art. 49, **to confirm**).
3. For Lorent or the professor: which electronic signature art. 20.2 means; what micro companies must file; how import VAT goes into the purchase book; whether VAT is due on an advance; which exchange rate the books use; and how Administrative Instruction 01/2026 on fiscal devices affects Kontix.

## Sources

- [Law No. 06/L-032 on Accounting, Financial Reporting and Audit](https://gzk.rks-gov.net/ActDocumentDetail.aspx?ActID=16268) (articles 8, 12 and 20)
- [ATK: reverse charge on services bought outside Kosovo](https://www.atk-ks.org/wp-content/uploads/2017/12/Ngarkesa-e-Kundert-per-sherbimet-e-blera-jashte-Kosoves.pdf)
- [ATK: sales and purchase books](https://www.atk-ks.org/en/librat-e-blerjes-dhe-te-shitjes/)
- [Supabase: Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) and [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
- [OWASP Top 10 for LLM applications: prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
