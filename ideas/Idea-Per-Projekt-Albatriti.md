# Project Ideas – Albatriti
 
Three ideas for CashCode. Each one keeps real accounting at its core (double-entry, immutable posted entries, VAT as configuration) and adds one feature that makes it stand out.
 
---
 
## Idea 1: Snap & Book
 
**Tagline:** Take a photo of the invoice, and the books keep themselves.
 
### Target users
Owners of small businesses (cafés, shops, barbers) and freelancers who today hand a bag of invoices to an accountant at the end of the month.
 
### Problem it solves
Owners do not know what debit and credit are, and they should not have to. Bookkeeping is delayed, error-prone and often outsourced, so they rarely know their real profit or VAT position.
 
### How it works
1. The user uploads a photo of a purchase, expense or sales invoice.
2. The system reads it (OCR/AI) and extracts supplier, date, amount and VAT.
3. It proposes a journal entry in plain language, for example: "You bought coffee for 120 EUR from Supplier X, including 20 EUR VAT. Record it as a raw materials expense?"
4. The user confirms or edits. Only then does the core ledger post the entry.
### Main modules
1. Core ledger: chart of accounts, journal, double-entry, VAT rates as configuration.
2. Invoice upload and data extraction.
3. Entry suggestion with a simple explanation and user confirmation.
4. Simple reports: profit this month, VAT to pay.
5. Queue of invoices waiting for review.
### Why this idea
It is understood in one sentence by anyone, needs no accounting knowledge from the user, and has a clear live demo. AI only suggests; the human confirms and only the ledger writes, so accounting rules stay under our control.
 
### Risks
- Invoice formats and photo quality vary, so every extracted field must be editable.
- AI API cost, kept low by limited use in the demo.
- API keys stay in `.env`, never in the repository.
---
 
## Idea 2: Tamper-Evident Ledger
 
**Tagline:** Books that can prove nobody touched them.
 
### Target users
Businesses that need to be trusted by auditors, banks, investors or tax authorities, and the auditors themselves.
 
### Problem it solves
"Posted entries are immutable" is normally only a rule. Anyone with database access could change an old amount and nobody would know. Trust between a business and an auditor depends on promises.
 
### How it works
- Every journal entry stores a cryptographic hash (for example SHA-256) that also includes the hash of the previous entry, forming a chain.
- Changing even one cent in the past breaks the chain, and the system detects it immediately.
- An auditor gets a read-only link where they can verify the books themselves.
- An anomaly detector flags duplicate invoices, suspicious round numbers, entries outside working hours and unusual digit distributions (Benford's law).
### Main modules
1. Core ledger with double-entry.
2. Hash chain over entries with automatic verification.
3. Read-only auditor portal with verification proof.
4. Anomaly detection with simple statistical rules.
5. "Books health" report showing the verification result.
### Why this idea
Immutability is proven mathematically, not just promised. The demo is striking: change an amount directly in the database and the system catches it live.
 
### Risks
The cryptography is simple (one hash function). The real effort is in the design and the demo.
 
---
 
## Idea 3: Branching Ledger ("Git for accounting")
 
**Tagline:** Test the future with real numbers, without touching the real books.
 
### Target users
Business owners and managers who must make decisions such as buying equipment, hiring someone or changing prices.
 
### Problem it solves
Accounting only describes the past. Owners cannot see how a decision would change profit, VAT and cash before they make it.
 
### How it works
- The owner creates a branch of the books, for example `what-if/buy-van`.
- Hypothetical entries are recorded in the branch only.
- The system shows how the balance sheet, income statement and cash position would change, and a diff against reality.
- If the owner proceeds, the branch is merged and its entries are posted for real through the ledger's posting function. Otherwise the branch is discarded.
### Main modules
1. Core ledger (chart of accounts, journal, double-entry).
2. Branches: a logical copy of the books at a point in time.
3. Branch comparison: balance sheet and income statement diff.
4. Controlled merge into the real ledger.
5. Ready-made scenarios: hire an employee, VAT rate change, biggest customer does not pay.
### Why this idea
Posted entries are already append-only, which is exactly the foundation a branching system needs. It also matches our team's daily workflow (branches, PRs, merge).
 
### Risks
Merging is hard when reality has changed since the branch was created. For the MVP, allow a merge only when the branch starts from the latest state.
 
---
 
## Can they be combined?
Yes. The core ledger is the same in all three. A realistic plan is a strong core ledger plus Snap & Book as the main feature, with the Tamper-Evident Ledger as an extra layer (each recorded invoice enters the hash chain).
 
## Which accounting rules all three respect
- Double-entry: every entry has at least 2 lines and total debit equals total credit.
- Money is never stored as a float.
- Posted entries are immutable; mistakes are fixed with reversing entries.
- Only the core ledger writes journal entries.
- VAT rates are configuration, not hard-coded.
