# UI/UX review: Albatriti (#31)

My copy is `index.html` in this folder. I reviewed every page in all three modes (accounting firm, company accountant, owner) and both themes. I read the prototype's code, checked colour contrast numerically against the targets in `design/ux-research.md`, summed the figures on the reports pages, and compared the reconciliation and period-lock flows with Xero and QuickBooks.

## If I could change only one thing

**Make the hash chain visible and verifiable by an outside person.** The audit page says the chain is complete, but nobody can check it. I added a fourth view mode, **"Audituesi"** (external auditor, read-only), with a page **"Verifikimi i librave"**:

- **"Verifiko tani"** walks through 1 284 posted entries with a progress bar and ends with "Zinxhiri i plotë".
- Each entry's hash is a real **SHA-256** of its data plus the previous entry's hash, computed in the browser. Clicking a row shows the exact data that was hashed, the previous hash and the resulting hash. Any SHA-256 tool gives the same result, so the auditor does not have to trust us.
- A demo checkbox changes one amount (RK-2026-0182, 6 120,00 → 6 210,00). Verifying again recomputes the chain, finds the mismatch itself, marks that entry "Hash-i nuk përputhet" and every later entry "Zinxhiri i prishur", and says how many entries can no longer be trusted.
- **Sealing a period stores a checkpoint hash.** The lock dialog explains it, the confirmation shows it, and sealed periods list theirs, so an auditor can verify one period on its own.
- **"Sinjale për shqyrtim"** lists possible duplicate invoices, entries posted outside working hours and suspiciously round amounts, with the line "signals do not prove an error, they show where to look".
- **"Eksporto paketën e provave"** is a button only; the export itself is not built.
- "Verifikimi i librave" is also in the firm and company menus, and linked from the audit history page.

Why this matters: it turns the rule "posted entries are immutable" from a promise into something that can be proven, and it gives the auditor a reason to trust the numbers without trusting us. It is also the feature the accounting products I compared do not offer.

## What else I changed and why

| # | Change | Why |
|---|---|---|
| 1 | **Period lock needs a reason.** The button stays disabled and dashed until a reason is typed. | `ux-research.md` says a lock needs a reason and cannot be clicked through. The label said "required" but nothing enforced it. QuickBooks' "warn but allow" is the pattern accountants complain about. |
| 2 | **Contrast.** Borders of fields and buttons are now 3.3:1 (light) and 3.7:1 (dark), grey text is darker, disabled buttons no longer rely on opacity. | Borders were 1.74:1 and 2.01:1, below the 3:1 target. Grey text on selected rows was 4.26:1, below 4.5:1. |
| 3 | **Menu works on phones.** Below 820 px the menu opens from the ☰ button. | The sidebar disappeared and the button only showed when the sidebar was unpinned, so nobody could navigate. |
| 4 | **Journal entry is editable.** Account and partner are searchable fields (type a code or a name), lines can be added (button or `F2`; `Enter` in the last cell adds one) and deleted (minimum 2), date, document and description are inputs, `=` fills the difference on any row. | The grid was static text. This is the screen an accountant uses most. |
| 5 | **Posting rules are visible.** The reason Post is blocked is written next to the totals ("mungon 15,00 € në kredi"), and an account that is not in the chart gets a red border and blocks Post. | The reason was only in a `title`, which touch and keyboard users never see. |
| 6 | **Reconciliation:** Undo in the toast, a live "44 nga 58" meter, and `Enter` on a focused button no longer accepts two lines. | Undo by default. The global shortcut and the button click both fired. |
| 7 | **The numbers agree.** The trial balance balances (debit = credit = 49 107,75), zero cells are blank, the balance column is labelled "debit +, credit −", accounts 1210 and 4710 were added, and the ledger card for 2610 ends at 18 420,35 with an "other movements" row. | The visible rows summed to 49 107,75 credit against 46 522,60 stated, while the footer said "balanced". The ledger card ended at 13 019,30 while the bank screen, reports and client panel showed 18 420,35 for the same account. Running balances now match the bank statement row by row. |
| 8 | **Two shells.** The firm home shows only the firm menu. A client shows "Klienti: X" and "← Të gjithë klientët". | The old menu showed an opened client while on the client list. |
| 9 | **The client side panel shows the selected client's figures**, and "Open client" opens that client. | It always showed one client's balances. |
| 10 | **Read-only really is read-only.** Owner and auditor lose the action buttons; the company accountant no longer sees other clients' documents. | Owner pages still had "New invoice" and "Post invoice". |
| 11 | **Tabs filter.** On journal, invoices and bank, the tabs filter rows. | Tabs changed colour but not the table. |
| 12 | **States.** Empty ("Asnjë rresht në këtë pamje"), loading (skeleton rows, skipped when the system asks for reduced motion) and error (a non-photo or oversized file in the owner upload gives the reason and "Provo përsëri"). | `ux-research.md` asks for designed empty, loading and error states. |
| 13 | **Dialogs.** Focus moves inside, `Tab` stays inside, `Esc` closes and focus returns to the button that opened it. | Keyboard users could tab behind the dialog. |
| 14 | **Density and theme.** Rows are 32 px compact by default with a toggle; theme and density are saved; the theme follows the system setting on the first visit. | Decision 6 asked for 32 px and a per-user option. |
| 15 | **Owner on a phone.** Large "Fotografo faturën" camera button on the upload page. | Drag and drop does not fit a phone. |
| 16 | **Firm deadline band and statuses.** Past deadlines are dimmed and today's comes first; "paid" uses a ring and "unpaid" a filled dot. | Finished items took the best place, and the two statuses looked almost identical. |
| 17 | **Copy.** Formal "ju" and standard Albanian ("Çfarë", "Shtypni", "Hiqni"). Shortcut hints in the tooltips of "New entry" and "Post". | The text mixed informal and formal forms and used a dialect word. |

## What would slow an accountant down (still open)

- Table headers are not sticky, and rows are not keyboard-navigable (no `J`/`K`) outside reconciliation.
- Document numbers are links only on the first row of the journal and invoice lists.
- "Saved views" does nothing.
- Totals rows are not sticky in long tables.
- Automatic VAT lines are not created when a VAT rate is chosen on a line.
- Dark mode was checked for contrast but not designed screen by screen.

## Ideas I did not build

1. **Debit and credit closing balance columns** in the trial balance, instead of one signed column.
2. **Bulk accept in reconciliation.** Xero users keep asking for a bulk "OK" and a keyboard shortcut. Proposal: select rows with Space, `Enter` accepts all selected, one undo.
3. **Lock periods in order, with a second approver.** October should not be lockable while September is open, and reopening should need a reason plus a second person, both logged.
4. **Hash and previous hash on every posted entry page**, and a downloadable proof pack that an auditor can verify offline with a script.
5. **A real client switcher with a colour dot and the client in the URL** (`#/c/{id}/…`), so Back works and two tabs can show two clients.
6. **The gold accent carries five meanings** (focus, AI, seal, current row, active menu). Reserve it for AI and seals.
7. **Mobile tables as card rows**, and an owner home built around one question: "What do I owe, and who owes me?"
8. **A partial payment should not be accepted with one click**; ask which invoice gets the remainder.
9. **Thousands separator as a setting** until 2-3 accountants are asked which they prefer.

## Known limits of this copy

- Other clients' figures in the side panel are placeholder data, and "Open client" still shows the same company's workspace pages.
- The proof-pack export and several other buttons are inert, as in the original prototype.
- The hash chain demo uses four sample entries; the "1 284" count and the position of the tampered entry are illustrative.

## Sources

Xero Ideas forum, "Reconciliation - Bulk OK" thread; Intuit help, "Close your books" in QuickBooks Online; `design/ux-research.md`.
