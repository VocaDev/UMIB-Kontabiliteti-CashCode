# Kontix: UX research and design principles

> Research pass on 2026-10-20: how serious ERP and accounting software is designed (SAP Fiori, Oracle Redwood, Microsoft Dynamics, Salesforce, IBM Carbon, Xero, QuickBooks Online Accountant, Odoo, NetSuite, Pennylane, DATEV, Dext, Stripe, Linear), what accountants love and hate (surveys, G2/Capterra, forums), and research from Nielsen Norman Group.
> This file is the **why**. The look (colours, type, tokens) lives in `DESIGN.md`.

## What accountants hate (so we never do it)

- **Slow screens and too many clicks.** The top complaint about QuickBooks Online.
- **Redesigns that break accounting conventions** (QuickBooks moved the current year to the right). Layouts stay stable.
- **Posting to the wrong client.** On Xero's ideas forum, "open several companies at once" has 114 votes, and Xero refused it.
- **Retyping data from Excel.** 94% of finance teams use Excel at month-end close.
- **Period locks you can click through** ("warn but allow") and deleting posted entries.
- **Status shown by colour only**, and buttons greyed out with no reason.
- **Ids instead of names** ("4010" alone), and SAP-style transaction codes.
- **A confirmation dialog on everything.** People learn to click through without reading.

## What they love (so we do it better)

- **Xero's bank reconciliation:** bank line on the left, suggested match on the right, one OK per row.
- **Keyboard entry:** DATEV sells printed shortcut sheets, and people install extensions just to add a command palette to Xero.
- **A firm view across all clients** (Xero HQ, Pennylane): "which client needs me today".
- **A clean, calm interface.** Pennylane's best-rated criterion (4.7/5 on Capterra).

## The 12 decisions Kontix follows

1. **Two shells.** The **firm home** (all clients, no company open) and the **company workspace** (one client). The company being worked on is **always visible** in the top bar (name, NUI, colour dot) and is in the URL (`/c/{id}/…`), so each browser tab stays on its own client.
2. **Six page templates, no one-offs:** List, Worklist, Object page, Overview, Analytical list (chart + table), Wizard.
3. **Draft → Posted → Reversed.** A posted entry is read-only forever. To fix it you reverse it (stornim), you don't delete it. A period lock needs a reason, goes into the audit log, and can't be clicked through.
4. **Live Debit/Credit difference.** Post stays blocked until the difference is 0,00, and the button explains why.
5. **Numbers:** tabular figures, right-aligned, always 2 decimals, separate Debit and Credit columns, a sticky totals row, empty cells left blank (not 0,00).
6. **Density:** compact 32 px rows by default, with a comfortable 40 px option per user.
7. **Keyboard-first:** `Ctrl K` palette (searches Albanian and English), `?` shortcut list, `G`+letter navigation, `Enter` moves to the next field in entry grids, shortcuts shown in tooltips.
8. **Reconciliation as a worklist:** bank line on the left, proposal on the right, a "Mbetet" (remaining) meter, `Enter` accepts, `J/K` moves.
9. **AI only drafts:** an outlined "AI draft" badge plus a "Pse?" (why) line, accepted by a person, everything undoable and logged. No glow, sparkles or chat bubbles.
10. **Saved views and filter chips** on every list. The period is the main filter and defaults to the open period.
11. **Undo by default.** A confirmation only for posting a batch, locking a period or reversing, and it names exactly what will happen ("Mbyll shtatorin 2026 për Furra Dardania?").
12. **The firm home is a table, not cards.** One row per client, sorted by the next ATK deadline: payroll on the 15th, VAT and books on the 20th, annual returns on 31 March. Charts belong on the business owner's dashboard.

## Kosovo specifics

- VAT 18% / 8% / exempt. The return **and payment** are due by the **20th** of the following month via ATK EDI, with the sales and purchase books attached. Payroll taxes and pension are due by the **15th**. Annual returns are due by **31 March**.
- **NUI** = the business number from ARBK, which is also the fiscal number. Invoices need the NUI of both parties.
- Formats: comma decimal, date `dd.MM.yyyy`, months in lowercase (*tetor*).
  - ❓ Thousands separator, space (`1 234,56`) or dot (`1.234,56`): **ask 2–3 accountants.** Make it a setting until then.
- Copy: formal **"ju"**, sentence case, and test every label in Albanian first, because Albanian labels run longer than English ones.

## Light and dark

- **Light is the default.** NN/g found light mode reads better at small sizes, and dark mode doesn't reduce fatigue.
- **Dark is offered as an option**, designed properly, not inverted.
- Text must reach 4.5:1 contrast and borders 3:1, including grey text.

## Anti-AI-slop rules

No gradients or glow, no row of identical KPI cards, no cards inside cards, no Inter-for-everything, no purple. One primary button per screen. Empty, loading and error states are designed. The copy is written for accountants, not marketing.

## Sources (main)

[SAP Fiori floorplans](https://www.sap.com/design-system/fiori-design-web/v1-148/page-types/floorplans/when-to-use-which-floorplan) · [Fiori draft handling](https://www.sap.com/design-system/fiori-design-web/v1-142/foundations/best-practices/global-patterns/object-handling/draft-handling) · [Carbon data table](https://carbondesignsystem.com/components/data-table/usage/) · [Odoo reconciliation](https://www.odoo.com/documentation/18.0/applications/finance/accounting/bank/reconciliation.html) · [Odoo shortcuts](https://www.odoo.com/documentation/18.0/applications/essentials/keyboard_shortcuts.html) · [Xero HQ](https://www.xero.com/xero-hq/) · [Xero multi-org idea](https://productideas.xero.com/forums/939198-for-small-businesses/suggestions/44960374-navigation-ability-to-open-multiple-xero-organis) · [Stripe filters](https://docs.stripe.com/stripe-apps/patterns/filter-controls) · [Linear navigation](https://linear.app/enablement/guides/navigating-linear) · [NN/g data tables](https://www.nngroup.com/articles/data-tables/) · [NN/g confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/) · [NN/g dark mode](https://www.nngroup.com/articles/dark-mode/) · [NN/g UI accelerators](https://www.nngroup.com/articles/ui-accelerators/) · [Grant Thornton: Kosovo VAT](https://www.grantthornton.global/en/insights/indirect-tax-guide/indirect-tax---Kosovo/) · [PwC: Kosovo tax admin](https://taxsummaries.pwc.com/kosovo/corporate/tax-administration) · [Intuit 2025 tech survey](https://quickbooks.intuit.com/r/news/intuit-quickbooks-tech-survey/)
