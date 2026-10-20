# UI/UX proposal: Genti (#28)

Live: https://vocadev.github.io/UMIB-Kontabiliteti-CashCode/proposals/genti/

## How this proposal was made

- **Expert audit of the current prototype:** axe accessibility tests, contrast measurements, every page at 1440/1280/1024/390 px in light and dark, keyboard tests, and a heuristic review per page.
- **Component specs from the best design systems:** Shopify Polaris, IBM Carbon, GitHub Primer, Microsoft Fluent 2, Atlassian, SAP Fiori, shadcn/ui, Tremor, Tailwind Catalyst, Linear. The specs come from their docs and source code.
- **Visual references:**
  - real products: Odoo, Xero, Business Central, Mercury, Pennylane, Spendesk, TaxJar, fred;
  - 20 curated Dribbble shots, with typical "AI slop" shots rejected on purpose.
- **Second opinions** from ChatGPT (on the clients page) and Gemini (on the journal entry). Their generic advice was dropped: Inter font, blue focus rings, purple AI dots.
- **Research from the first round:** `design/ux-research.md`.

## The biggest change: one source of truth for the numbers

In the first prototype the numbers didn't agree. The trial balance didn't add up, and the bank balance was different on every page. An accountant would notice in seconds.

Here every figure for Furra Dardania comes from **one set of opening balances plus 17 October journal entries**. The trial balance, balance sheet, income statement, ledger card, bank, partners, today's work and the owner's summary are all calculated from them, so they always agree:

- **Trial balance:** Debit = Credit in every column.
- **Balance sheet:** Assets = Liabilities + Equity.
- **Bank:** books + unreconciled lines = bank statement.

Drafts never touch balances. The real system must work the same way.

## What changed, page by page

**Everywhere**
- **Sidebar:**
  - **Pinned:** fixed at 232 px.
  - **Unpinned:** collapses to a 52 px icon rail and opens on hover.
  - **Toggle:** the pin icon or Ctrl+\.
  - **Below 1180 px:** collapses to the rail automatically.
  - **Phones:** opens from the ☰ button.
- **Top bar:**
  - **Client switcher:** a popover with search and recent clients (Ctrl+Shift+K).
  - **Period picker:** a month grid that shows sealed months.
  - **Owner mode:** shows a "Vetëm shikim" (read-only) label.
- **Colour means something:** red = problem, amber = soon, green = money in or matched. Normal states are grey. Gold only for the logo, the active page and sealed periods.
- **Light theme:**
  - grey text darkened to `#62656C` (4.5:1);
  - input borders darkened to 3:1;
  - a darker gold focus ring.
- **Numbers and dates:**
  - **Amounts:** tabular, right-aligned, € once in the column header, negatives with a real minus sign, empty cells shown as "–".
  - **Document numbers:** always the full form (RK-2026-0187).
  - **Dates:** dd.MM.yyyy.
  - **Time:** 24-hour (the old one showed "PM").
- **Tables:**
  - sticky headers;
  - sortable columns with an arrow;
  - row count and pagination;
  - keyboard rows (J/K to move, Enter to open, X to select);
  - a "⋯" menu per row;
  - a totals row that stays visible;
  - density setting (36 px standard, 32 px compact) in Settings.
- **Tabs that really switch content**, built as proper accessible tabs.
- **States:**
  - **Loading:** skeleton rows ("Duke u lexuar" tab).
  - **Empty:** partners "Pa NUI" (missing tax number).
  - **Errors:** a failed import with a reason.
  - **Onboarding:** a "Klient i ri" (new client) checklist.
- **Dialogs:** focus moves inside, Tab is trapped, Esc closes and returns focus. The undo toast stays 10 s and pauses on hover.
- **Prototype mode switcher:** moved into a small dashed "Prototip" button so it doesn't look like part of the product.
- **Albanian copy:** formal "ju", ATK terms ("Furnizimet me 18%", "Vlera pa TVSH"), "TVSH-ja e shtatorit", "Tema e errët", "Dokumentet e reja".

**Klientët (firm home)**
- The header says what matters: "18 klientë, 3 kërkojnë veprim sot" (18 clients, 3 need action today).
- **Deadline strip, ranked by urgency:**
  - today: 3 clients with VAT not filed (click to filter);
  - next: month close on 31.10;
  - done this month: 51 of 54.
  - Pension contributions are part of the 15th, not a separate date.
- **Side panel shows the client you clicked** (before it always showed Furra Dardania). Enter opens it, Esc closes it.
- Bulk bar on selection, search that filters, sorting by name, deadline or unreconciled lines.

**Dokumentet e reja (new documents)**
- **Counts agree everywhere:** 1 + 7 + 2 + 9, with 10 waiting in the menu.
- **New "Shqyrto" (review) page, 3 panes:** the PDF on the left with the fields that were read highlighted, the form on the right, then "Krijo regjistrimin" (create entry).
- A missing NUI on a sale to a private person is no longer flagged.

**Regjistrimi (journal entry)**
- **Status stepper:** Draft → Postuar → E pajtuar → E vulosur (draft → posted → reconciled → sealed).
- **Real account picker:** type a code or a name, arrows to move, Enter to pick.
- **Automatic VAT:** choose 8% or 18% on a line and the VAT line is added automatically.
- **Invalid amounts are marked red** instead of silently becoming 0.
- **Why "Posto" is disabled is written next to the button**, not hidden in a tooltip.
- **Keyboard:**
  - Enter moves on, and skips Credit when Debit is filled;
  - on the last cell, Enter adds a new row;
  - F2 = new row;
  - Ctrl+Shift+D = copy the value from the row above;
  - = fills the difference;
  - Ctrl+Enter = post.
- **Fields read by AI** have a dashed underline. The "Dokumenti" (document) panel shows the PDF with those fields highlighted. "Historia" (history) shows changes as "from A to B".
- **After posting,** the entry becomes read-only, with "Storno" (reverse) and "Printo" (print) instead of edit.

**Faturat (invoices)**
- Sales and purchases tabs, sorted by date.
- Overdue in red, normal states grey.
- **The invoice preview** has all fields a Kosovo invoice needs, and unused VAT rates are hidden.

**Banka dhe pajtimi (bank and reconciliation)**
- **The bank card shows books vs bank**, with the number of unreconciled lines.
- **Reconciliation equation:** Books + Unreconciled = Bank, plus "Mbeten N lëvizje" (N lines left).
- **Each line shows how it was matched:** Sugjerim / Rregull / Propozim (suggestion / rule / proposal).
- **Enter only acts on the focused line.** In the old prototype, Enter on any button accepted a line by accident.
- Accepting updates the meter and the menu badge, with Undo.
- Partial payment and bank fees are shown as real cases.

**TVSH dhe librat (VAT and books)**
- The warning is about the **purchase** book: 2 invoices without the supplier's NUI, linked to the exact rows.
- "Shëno si të dorëzuar" (mark as filed) stops being the primary button while warnings are open.
- New "Përmbledhja për EDI" tab (summary for EDI).

**Raportet (reports)**
- The trial balance has separate Debit/Credit columns for opening, movements and closing.
- The income statement compares with the same days of September.
- The balance sheet is balanced.
- The ledger card balance matches the bank page, with "Shpjego këtë shumë" (explain this amount).

**Periudhat (periods)**
- Periods are sealed in order.
- **September can't be sealed** while VAT isn't filed: the dialog lists the blocking item.
- A reason is required.

**Owner**
- Revenue, expenses, profit and cash, compared like for like with the same days of September.
- The chart has values and an axis.
- "Kush ju detyrohet" (who owes you) and "Çfarë duhet të paguani" (what you need to pay) come from the books.
- **No create or import buttons for the owner.** "Dërgo dokumente" (send documents) has a "Fotografo" (take photo) button for phones.

## Still open, to decide as a team

- **Thousands separator:** a space (`18 420,35`, the CLDR standard for sq-XK) or a dot (`18.420,35`, common on local invoices)? Ask 2–3 accountants.
- **Wording:** "Vulos" (seal) vs "Mbyll" (close) for locking a period, and "pajtim" vs "rakordim" (reconciliation). Same: ask accountants.
- **Automatic VAT lines:** should they be editable, or only through the VAT code?
- **Dark mode:** do we keep it for version 1, or ship light only first?

## Sources

**Design systems:**
- [Carbon data table](https://carbondesignsystem.com/components/data-table/usage/)
- [Primer DataTable](https://primer.style/product/components/data-table)
- [Primer Timeline](https://primer.style/product/components/timeline)
- [Polaris](https://polaris.shopify.com/)
- [Atlassian empty state](https://atlassian.design/components/empty-state)
- [Fluent 2](https://fluent2.microsoft.design/)
- [shadcn sidebar](https://ui.shadcn.com/docs/components/sidebar)
- [Tremor](https://tremor.so/)
- [Catalyst demo](https://catalyst-demo.tailwindui.com/)
- [Linear filters](https://linear.app/docs/filters)

**Gallery shots (Dribbble):**
- [Barkdesign bank rec](https://dribbble.com/shots/25299936)
- [Pennylane](https://dribbble.com/shots/21756239)
- [fred statements](https://dribbble.com/shots/6508524)
- [TaxJar](https://dribbble.com/shots/6842032)
- [Spendesk](https://dribbble.com/shots/17363082)
- [Audit trail](https://dribbble.com/shots/23535162)

**Research:** NN/g on [data tables](https://www.nngroup.com/articles/data-tables/), [confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/) and [dark mode](https://www.nngroup.com/articles/dark-mode/), plus `design/ux-research.md`.

## Premium restyle (20 Oct 2026)

The theme stays (logo colours, IBM Plex Sans, navy primary, gold only for the brand and sealed periods). What changed is how it feels, using Mercury's product UI as the reference for a calm, premium finance tool:

- **No coloured left-border stripes anywhere.** Notices are soft tinted surfaces; the active menu item is a soft white shape; selected rows are a soft fill.
- **Shapes:** rounded buttons (one navy primary, the rest soft grey), 8 px inputs and filters, 12 px cards and panels, no outer box around tables.
- **Key figures** sit in bordered 12 px cards (the urgent one is tinted red); big numbers with smaller cents (`2 316,⁴⁰ €`); final totals get the accountant's double underline.
- **Partners get an avatar** (tinted circle with initials) wherever a client, supplier or buyer is listed. Accounts don't.
- **Accountant tables:** hairlines only, taller rows, the journal grouped by week.
- **Owner (CEO) view:** lists are shown as cards (name, date and status on two lines, the amount on the right).
- **Charts** use the navy brand colour instead of black and grey.

Light and dark both work; no JavaScript errors; fits a 390 px phone.

## Edge cases and life (20 Oct 2026)

An automated audit of every page (1440, 1180, 1024 and 390 px, light and dark) checked for clipped text, rows with abnormal height, stacked badges and horizontal scrolling. Fixed:

- The "AI" tag no longer drops under "Draft" (it was picking up the AI-suggestion box style).
- Tabs scroll sideways on phones instead of widening the page.
- Long notes wrap inside their cell instead of pushing the last column off screen.
- Owner reports show real tables again (cards are only for the owner's summary and invoices).
- Numeric column headers wrap to two lines so the table fits.

To make the screens feel less empty, with real information rather than decoration:

- A greeting with the date on the start pages ("E martë, 20 tetor · Mirëmëngjes, Genti").
- People (who is responsible, who posted) get a solid navy avatar; AI and bank matching get their own marks.
- Files show a PDF / JPG / XLSX badge.
- "2 nga 5 hapa" gets a five-step bar; "51 nga 54" key figures get a progress bar.
