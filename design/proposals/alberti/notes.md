# UI/UX review of the Kontix prototype (Alberti, #29)

> Work in progress. The review tables are written page by page. The summary, the list of built changes and the research section are added at the end.

Reviewed file: `design/index.html` as of commit `efee22c` (copied unchanged to `design/proposals/alberti/index.html` in the first commit of this branch).
Reviewed in all three modes (accounting firm, company accountant, owner), both themes, and at phone width (375 px).

How the checks were done:

- **Code reading:** the whole file, section by section.
- **Contrast:** every colour token, measured with the WCAG 2.x formula (small Node script, not committed).
- **Arithmetic:** the sample data was added up row by row and across pages, the way an accountant would.
- **Number format:** the Albanian locale data shipped with Node 24 (ICU / CLDR) via `Intl.NumberFormat('sq')`.
- **Research:** official help pages and documentation of Xero, QuickBooks Online, Odoo, Pennylane and SAP Business One, plus PwC's Kosovo tax summary. Anything not confirmed is marked *unverified*.

Effort: **S** = under an hour, **M** = a few hours, **L** = a day or more or needs a backend.
Priority: **High** = wrong, misleading or blocks a user; **Med** = clearly better; **Low** = polish.

## 0. Whole app (shell, top bar, sidebar, modes, themes, phone)

### Proposed money format

**`1 234,56 €`**: a no-break space between thousands, a comma for decimals, always two decimals, and the euro sign after the amount, separated by a no-break space. Negative amounts use the minus sign `−1 234,56 €` (U+2212, as the prototype already does).

Why this one:

1. **It is the Albanian locale standard.** `new Intl.NumberFormat('sq',{style:'currency',currency:'EUR',useGrouping:'always'}).format(1234.56)` returns `1 234,56 €` with no-break spaces (checked in Node 24). Browsers, Excel and LibreOffice set to Albanian produce the same thing, so exported files and the screen match.
2. **No clash with dates.** Kontix writes dates as `20.10.2026`. A dot as the thousands separator (`1.234,56`) would put two different meanings of `.` side by side in every table row.
3. **Always group thousands**, even for 4-digit amounts. CLDR's Albanian default skips the separator for 4-digit numbers (`1234,56`), which breaks the vertical alignment of a column that also has `12 345,67`.
4. **One rule for where the € goes.** In a table, the currency is stated once, in the column header ("Shuma (€)"), or in the report subtitle when every column is money (trial balance, ledger card). The cells hold bare numbers. Everywhere else (key figures, totals boxes, sentences, toasts) the amount carries ` €`. Today the same invoice row shows `850,00 | 68,00 | 918,00 €`.

`design/ux-research.md` leaves "space or dot?" open and suggests asking 2–3 accountants. This proposal is the default until they answer, and it should stay a setting under *Cilësimet → Gjuha dhe formatet*.

| # | Area | Problem | Why it matters | Proposal | Effort | Priority | Status |
|---|---|---|---|---|---|---|---|
| G1 | Phone | At ≤ 820 px the sidebar is hidden (`.side{display:none}`) and the menu button only shows when the sidebar is *unpinned*. With the default (pinned), a phone user has no navigation at all, only the search box. | The owner is the user most likely to be on a phone (sending a photo of an invoice). | At ≤ 820 px always show the menu button and open the sidebar as an off-canvas drawer, reusing the existing "peek" behaviour. | S | High | Not built |
| G2 | Phone | At 375 px the top bar (company button + search + 3 tools), the page header actions, the task list (`1fr 110px 170px`), the reconciliation rows (`1fr 1fr 150px`), the entry footer and the prototype mode bar (~520 px wide) do not fit. The page scrolls sideways and the mode bar is cut off, so "Pronar" cannot be tapped. | Horizontal scrolling on a phone makes every page feel broken. | Add a ≤ 820 px layer: 16 px gutters, the NUI hidden in the company button, the search text shortened, wrapping header actions, stacked task and reconciliation rows, a wrapping mode bar. | S | High | Not built |
| G3 | Money format | Three formats live side by side: `1 840,00 €` (with €), `850,00` (without €, invoice list) and `−221,48 €`. The `eur()` helper exists but is never used. Amounts use a normal space, so `18 420,35 €` can break across two lines in a sentence. | Accountants read columns, not cells. Inconsistent units make them stop and check. | Use the format above. Add `white-space:nowrap` to `.n` and use a no-break space in `fmt()`. | M | High | Not built |
| G4 | Numbers | Tabular figures are applied per `<span class="n">`, so dates, NUI numbers and counts in tables use proportional digits and wobble from row to row. | `design/ux-research.md` decision 5: tabular figures everywhere in data. | Set `font-variant-numeric: tabular-nums` on every `td` and on key-figure strips. | S | Med | Not built |
| G5 | Accessibility | The gold focus ring (`#B8891C`) is **2.93:1 on the sidebar and 2.69:1 on the selected menu item** in the light theme (3.17:1 on white). WCAG 2.2 asks for 3:1 for focus indicators. In dark it is 4.8–6.2:1, which is fine. | Keyboard users lose their place exactly where they navigate most, in the menu. | A `--focus` token: `#8A6512` (darker gold, 4.5–5.3:1) in light, the current gold in dark. | S | High | Not built |
| G6 | Accessibility | `--ink-3` grey text is 4.26:1 on the selected background `--sel` (selected client row, tab counts), below AA's 4.5:1 for small text. | Secondary text (NUI, counts) gets hard to read on exactly the row the user picked. | Darken `--ink-3` in light to `#62656D` (4.95:1 on `--sel`, 5.83:1 on white). | S | Med | Not built |
| G7 | Accessibility | Field borders (`--rule-2` `#C2C4CA`) are 1.74:1 on white and 2.0:1 in dark. `design/ux-research.md` itself says "borders 3:1", and WCAG 1.4.11 asks 3:1 for the edge of an input. | Inputs and selects can't be told apart from plain text, especially on poor laptop screens. | A `--field-line` token (light `#878A91` 3.5:1, dark `#74777E` 4.2:1), used only for inputs, selects and text areas. Table rules stay light. | S | Med | Not built |
| G8 | Language | The `SQ` button only shows a toast. There is no translation mechanism, and every string is hard-coded Albanian. | The team decided on a working SQ/EN switch (decision log, 2026-10-15), and new UI text needs both languages. | A small dictionary with the Albanian text as the key (gettext style), applied in the shared helpers (page titles, tabs, table headers, statuses, menu, dialogs). The switch then works for the whole shell. Row data stays Albanian until the full translation. | M | High | Not built |
| G9 | Theme | The theme button says "E errët" in light and "E çelët" in dark, so it names the *other* theme without saying so. The choice isn't remembered after a reload (the sidebar pin is). | People can't tell whether the label is the current state or the action. | Keep the short label, add a title and `aria-label` ("Kalo në temën e errët"), and remember the choice like the pin. | S | Med | Not built |
| G10 | Multi-tab work | The browser tab title is always "Kontix · prototip në zhvillim". | Research decision 1: each browser tab stays on its own client. With 5 tabs open, every tab has the same title. | Title per page and client, e.g. "Regjistrimet · Furra Dardania · Kontix". | S | Med | Not built |
| G11 | Dark theme | The dialog backdrop is `rgba(0,0,0,.28)` in both themes. On a near-black page it barely dims anything, and the dialog shadow is invisible. | The dialog doesn't stand out from the page behind it. | A stronger backdrop in dark (`.55`). | S | Low | Not built |
| G12 | Dialogs | Opening a dialog doesn't move focus into it (only the palette does), and closing doesn't return focus. The shortcuts dialog has no close button. | Keyboard and screen-reader users are left "behind" the overlay. | Focus the first field on open, return focus to the trigger on close, and add a close button to the shortcuts dialog. A full focus trap is listed under ideas. | S | Med | Not built |
| G13 | Keyboard | Clickable table rows (client list) and reconciliation rows can't be reached with Tab. | Keyboard-first is a pillar, and the drawer is the only way to see a client's status. | `tabindex="0"` on client rows, and Enter or Space opens the drawer. | S | Med | Not built |
| G14 | Context switch | The company button (with a ▾) opens the general palette, which lists only one client. In single-company and owner mode the ▾ suggests a switch that doesn't exist. | A firm accountant inside Furra Dardania can't jump to Market Fusha without going back to the client list. | In firm mode, list every client in the palette. Hide the ▾ when there is only one company. | S | Med | Not built |
| G15 | Naming | "Klientët" means two different things: the firm's client companies (firm home) and the company's own customers (Partnerët → Klientët, "Klientët ju detyrohen"). | A firm accountant sees both on the same day. | Team decision, see open questions (e.g. "Kompanitë" for the firm's clients, or "Blerësit" for customers, which invoices already use). | S | Med | Not built (needs team decision) |
| G16 | Naming | The glossary in `AGENTS.md` says *Bilanci vërtetues* for trial balance. The prototype says *Bilanci provues* (Reports, Import/Export). | One term per concept, and the glossary is the team's standard. | Use *Bilanci vërtetues*. | S | Med | Not built |
| G17 | Naming | "Konto" (Plani kontabël, Konto e re, 134 konto) and "Llogaria" (entry grid column, Kartela e llogarisë) are both used for *account*. | Both are correct Albanian. Mixing them in one screen flow is not. | See open questions. A suggestion: "Konto" for the number and code, "Llogaria" for the object. | S | Low | Not built (needs team decision) |
| G18 | Sample data | Several figures contradict each other across pages (details on the Reports, Ledger card and Partners pages below). | The lecturer is an accountant and will add the columns up. A demo that doesn't balance hurts trust in the design. | Fix the contradictions that break accounting rules. List the rest. | S | High | Not built |
| G19 | States | No empty, loading or error states are designed (only "Asnjë rezultat" in the palette). | `design/ux-research.md`: "Empty, loading and error states are designed." | At least: no filter results, reconciliation done, nothing to review. | S | Med | Not built |

Good, keep as is:

- Status always has a text label next to the coloured dot. It is never colour only.
- One primary button per screen.
- The company being worked on is always in the top bar, with its NUI.
- The calm grey palette with gold used only as an accent.

## 1. Firm home: Klientët (firm mode)

| # | Area | Problem | Why it matters | Proposal | Effort | Priority | Status |
|---|---|---|---|---|---|---|---|
| F1 | Search | "Filtro sipas emrit ose NUI" looks like an input but is a `<span>`. | With 18–30 clients, finding one by name or NUI is the most common action on this page. | A real input that filters rows by name or NUI as you type, with an empty state ("Asnjë klient nuk përputhet me …"). | S | High | Not built |
| F2 | Deadlines | The deadline strip shows "10 tetor: Kontributet pensionale" and "15 tetor: Tatimi në paga". PwC's Kosovo tax summary says payroll records **with pension contributions** are filed and paid by the **15th** of the following month, and `design/ux-research.md` says the same. | A wrong ATK or Trusti date in an accounting tool is a credibility killer. | One item "15 tetor: Tatimi në paga dhe kontributet". Use the freed slot for the next deadline after the month close ("15 nëntor: pagat e tetorit"). | S | High | Not built |
| F3 | Columns | The column "Mbyllja e tetorit" shows "Shtatori i vulosur" for two clients, so one column mixes two months. | You have to read the cell to know which month it talks about. | Show October's progress ("0 nga 5") and put the September seal as a second line. | S | Low | Not built |
| F4 | Drawer | The drawer shows the same balances and checklist for every client (only the name and NUI change). | Prototype limitation, but the TeamLead should know the content is static. | Data per client when this is built for real. | M | Low | Not built |
| F5 | Drawer, narrow screens | At ≤ 1100 px the drawer goes *below* the table. Clicking a row seems to do nothing because the drawer is off screen. | Users think the row is broken. | Scroll the drawer into view when it opens on a narrow screen. | S | Med | Not built |
| F6 | Keyboard | Rows can't be focused (see G13). | | Tab and Enter open the drawer. | S | Med | Not built |
| F7 | Counts | The tabs say 18 / 3 / 5 / 7 but only 6 rows exist. "Pa pajtuar 5" shows 4 rows, "Të mitë 7" shows 3. | Fine for a prototype, but it looks like a bug when you click the tab. | A line under the table: "Prototip: shfaqen 6 nga 18 klientë". | S | Low | Not built |
| F8 | Primary action | The primary button is "Klient i ri", which is rare. The daily work is the deadline ("3 klientë pa dorëzuar"). | One primary button should be the most frequent action. | Make the primary action "Përgatit TVSH-në (3)" during VAT week, and move "Klient i ri" to secondary. | S | Low | Not built |
| F9 | Copying | `user-select:none` on client cells means the NUI can't be copied from the table. | Accountants copy NUIs into EDI and emails all the time. | Allow selecting the NUI line (`.sub2{user-select:text}`). | S | Low | Not built |

Good, keep as is:

- Sorted by the next ATK deadline (research decision 12).
- The bulk bar with "Esc për të anuluar".
- Select-all only selects the visible (filtered) rows.

Compared with others: Xero HQ is Xero's practice home with a client list for advisers (xero.com/xero-hq). Pennylane describes a "production tool" for firms next to a management tool for clients (pennylane.com/fr/expert-comptable). Neither page shows a deadline-first table like this one, which is a real strength of the prototype.

## 2. New documents: Dokumente të reja (firm and single-company)

| # | Area | Problem | Why it matters | Proposal | Effort | Priority | Status |
|---|---|---|---|---|---|---|---|
| D1 | Single-company mode | In single-company mode the page still lists documents from Market Fusha, Kafe Ura and Auto Servis Ibri, with a "Klienti" column. | A company's own accountant must never see other companies' documents. That's the multi-tenant rule (`company_id` + RLS) shown in the UI. | In single-company mode show only Furra Dardania's documents and hide the "Klienti" column. | S | High | Not built |
| D2 | Tabs | The status tabs (Duke u lexuar, Për shqyrtim, …) don't filter. | Prototype limitation. | Filter by status when built. | S | Low | Not built |
| D3 | Loading state | "Duke u lexuar 2" exists as a tab but there is no design for a document being read. | Documents read by the import agent take time, and the user needs to see progress. | A row with the file name, "Duke u lexuar…", and no actions until it's ready. | S | Med | Not built |
| D4 | Actions | Only one "Shqyrto" button goes somewhere (QIRA-10.pdf → entry). | Prototype limitation. | — | — | Low | Not built |

Good, keep as is: "Asgjë nuk postohet pa miratimin tuaj" is said right in the lede, and the notes column says *why* a document needs attention ("NUI e furnitorit mungon").

## 3. Today's work: Puna e sotme (firm with a client open, single-company)

| # | Area | Problem | Why it matters | Proposal | Effort | Priority | Status |
|---|---|---|---|---|---|---|---|
| C1 | Recent entries | "Regjistrimet e fundit" are plain text. The draft can't be opened and the statuses have no badge. | The most likely next click (continue the draft) needs a trip through the menu. | Entry numbers as links (RK-0187 opens the draft) and statuses as the same badges used in lists. | S | Med | Not built |
| C2 | Payroll | "Hap pagat" does nothing, and payroll is tier 3 in `notes/project-idea.md`. | A task with a dead button. | Keep the task (the deadline is real), but say where it's done today ("Pagat përgatiten jashtë Kontix-it për tani"). | S | Low | Not built |
| C3 | Phone | The three-column task grid collapses to ~3 px for the text at 375 px (see G2). | | Stack the deadline and button under the text. | S | High | Not built |

Good, keep as is: every task says what, how much and by when, and the disabled last task says *why* it's not available yet ("Pasi të pajtohet banka dhe të dorëzohet TVSH-ja").

## 4. Journal: Regjistrimet (firm, single-company)

| # | Area | Problem | Why it matters | Proposal | Effort | Priority | Status |
|---|---|---|---|---|---|---|---|
| J1 | Reversal | The reversed entry RK-0179 shows its amount **struck through**, and its description is replaced by "Shuma e gabuar, u stornua me RK-0180". The reversing entry RK-0180 shows **−221,48 €**. | Strikethrough reads as "deleted", but a reversed entry stays posted and still counts. The reversal offsets it. An entry's total (sum of debits = sum of credits) is never negative. Both signals teach the wrong model of invariant 3 in `AGENTS.md`. | Keep the original description and a normal amount. Status "Stornuar" plus "nga RK-0180" as a link. Show RK-0180 as a positive 221,48 with a *Stornim i RK-0179* link. | S | High | Not built |
| J2 | Search and period | No search and no period filter. The status tabs don't filter. | Research decision 10: saved views and filter chips on every list, and the period is the main filter. | A search input in the empty right slot of the tab bar (the `tabs()` helper already has `data-right`), plus the period chip "tetor 2026". | S | Med | Not built |
| J3 | Numbers | The same entry is "RK-2026-0182" in the journal and "RK-0182" in the ledger card and today's work. | Searching for one form doesn't find the other. | One format everywhere. The full form in lists, the short form only where the year is obvious. | S | Low | Not built |
| J4 | Order | RK-0180 (the reversal) is listed *below* RK-0179 in a list sorted newest first. | Small, but accountants notice. | Sort by number within the same date. | S | Low | Not built |
| J5 | "Krijuar nga" | "Propozim, Genti V." doesn't say that the AI proposed it and that Genti must approve it. | AI drafts must be clearly marked as "waiting for a person". | "AI, pret miratimin e Genti V." | S | Low | Not built |

## 5. Journal entry: RK-2026-0187 (firm, single-company)

| # | Area | Problem | Why it matters | Proposal | Effort | Priority | Status |
|---|---|---|---|---|---|---|---|
| E1 | Balance check | When debit ≠ credit, "Posto" is dimmed and the reason is only in a `title` tooltip ("Debia dhe kredia duhet të jenë të barabarta"), which you see only on mouse hover. | Research decision 4: "the button explains why". Keyboard and touch users never see a tooltip. | A visible line next to the buttons: "Posto është i bllokuar: debia dhe kredia ndryshojnë me 15,00 €. Shtypni = te shuma për ta mbushur." It goes away when the difference is 0,00. | S | High | Not built |
| E2 | Draft → posted | After "Posto" (or Ctrl+Enter) a toast says "U postua", but the page stays a **Draft**, every amount is still editable, and "Posto" can be pressed again. | Posted entries are immutable (invariant 3). The prototype should show the state change, because it's the most important rule in the system. | After posting: status "Postuar", the cells become read-only, the hash appears, and the actions become "Storno" (reverse) instead of "Ruaj draftin" and "Posto". | M | High | Not built |
| E3 | Audit trail | The entry page has no history. Who created it, from which document, when it was saved and by whom it was posted are only on the separate audit page. | `notes/project-idea.md`: "Six months later, nobody remembers why an entry was booked that way." The history belongs *on* the entry. | A short "Historia" list under the grid: "AI propozoi nga QIRA-10.pdf", "Genti V. ruajti draftin, 12:04", and after posting "Postuar nga … , gjurma 7f3a…". | S | High | Not built |
| E4 | New entry | "Regjistrim i ri" (button and `N`) opens the existing draft RK-2026-0187 instead of an empty entry. | A user who presses N expects an empty form. | Open an empty entry with today's date and the open period. | M | Med | Not built |
| E5 | Account field | The account and partner cells are plain text and can't be changed. | Account search by code *and* name is the core of fast entry. | A combobox: type "60" or "qira", get "6020 Shpenzime qiraje". | L | Med | Not built |
| E6 | Lines | There is no way to add a line (only the hint "Enter kalon te fusha tjetër"). | Real entries have 2 to 20 lines. | "+ Shto rresht" at the end of the grid, and Enter on the last cell adds a line. | M | Med | Not built |
| E7 | Locked period | There is no example of what happens when the date falls in a sealed period. | Invariant 5: posting into a closed period is rejected. The UI should show it. | When the date is in a sealed month: a red note "Gushti 2026 është i vulosur. Zgjidhni një datë në tetor ose bëni stornim." and Post is blocked with that reason. | M | Med | Not built |
| E8 | Status | The status is plain text in the lede ("Draft, regjistrim kontabël"). | Lists show a badge, the detail page should too. | The same status badge as in the list. | S | Low | Not built |

Good, keep as is:

- The live Debi / Kredi / Diferenca footer.
- `=` fills the difference.
- Enter moves to the next field.
- Ctrl+Enter posts.
- The AI banner says *why* it proposed the entry.

## 6. Invoices: Faturat (firm, single-company, owner)

| # | Area | Problem | Why it matters | Proposal | Effort | Priority | Status |
|---|---|---|---|---|---|---|---|
| I1 | Money format | "Pa TVSH" and "TVSH" have no €, but "Gjithsej" does, in the same row. | See G3. | Bare numbers in cells and "(€)" in the headers. | S | High | Not built |
| I2 | Owner mode | The owner (read-only) sees "Importo nga Excel" and the primary "Faturë e re", and can open the draft SH-2026-0413 and click **Posto faturën**. | The owner role is "vetëm shikim" (Settings). A read-only user must never see a post button. | In owner mode, hide the create and import actions, show "Vetëm për shikim", and don't link the draft. | S | High | Not built |
| I3 | Order | The list isn't sorted (08.09 sits between 15.10 and 02.10). | | Sort by date, newest first. | S | Low | Not built |
| I4 | Totals | No total for the filtered list ("Të papaguara: 11, 9 842,30 €"). | Owners and accountants both ask "how much is unpaid?". | A sticky totals row (research decision 5). | S | Low | Not built |

## 7. Invoice detail: SH-2026-0413 (firm, single-company)

| # | Area | Problem | Why it matters | Proposal | Effort | Priority | Status |
|---|---|---|---|---|---|---|---|
| V1 | After posting | The same issue as E2: after "Posto faturën" the page stays a draft with both buttons active. | The immutability rule again. | Show "Postuar" and replace the actions. Corrections go through a correcting document, whose exact Kosovo name is an open question. | S | Med | Not built |
| V2 | PDF preview | The preview shows no due date, payment details (bank account) or buyer address, even though the form has the due date. | Customers pay from the PDF. | Add the due date and the bank account. What Kosovo law requires on an invoice is an open question. | S | Low | Not built |
| V3 | VAT rate | "Tortë për evente" is at 8%. | *Unverified*: whether cakes for events fall under the reduced rate. A wrong rate in a demo will be spotted. | Ask the lecturer (open questions). | — | Low | Not built |

Good, keep as is: VAT per line, a VAT summary per rate, and a live PDF preview on white paper in both themes.

## 8. Partners: Partnerët (firm, single-company)

| # | Area | Problem | Why it matters | Proposal | Effort | Priority | Status |
|---|---|---|---|---|---|---|---|
| P1 | Balance | Hotel Bjeshka's balance is 2 878,50 € with 2 open invoices, which is SH-0401 (1 960,50) **plus the draft SH-0413 (918,00)**. | A draft has no effect on the books. Only posted documents create a receivable. The owner page already shows Hotel Bjeshka at 1 960,50 €. | 1 960,50 € and 1 open invoice. | S | High | Not built |
| P2 | Totals | The partner balances add up to 10 769,65 €, but account 2410 (customers) is 7 215,80 € and the owner page lists 7 215,80 €. Market Fusha is 4 995,85 € here and 2 480,00 € on the owner page, while SH-0412 (1 240,00 €) is unpaid in the invoice list. | Sub-ledger = general ledger is the first thing an accountant checks. | Make the sample data agree (partners = 2410 = owner list). Listed, not built, because it touches the invoice list too. | M | Med | Not built |
| P3 | Missing NUI | Hysen Krasniqi, a person, is flagged "Mungon" (missing NUI) in orange. | *Unverified*: whether a sale to a private person needs a buyer NUI in the sales book. If not, the warning is noise. | Ask the lecturer. Maybe "Person fizik" instead of a warning. | S | Low | Not built |

## 9. Bank and cash: Banka dhe arka (firm, single-company)

| # | Area | Problem | Why it matters | Proposal | Effort | Priority | Status |
|---|---|---|---|---|---|---|---|
| B1 | Running balance | The statement has a running "Saldo" column. If a user sorts by amount later, the running balance no longer makes sense. | | Keep the running balance only in date order, and hide it when sorted otherwise. | S | Low | Not built |
| B2 | Statement period | The table title says "ProCredit Bank, tetor 2026", but there's no way to pick another account or month. | | An account and period chip, as on Reports. | S | Low | Not built |

Good, keep as is:

- "Hyrje" and "Dalje" (in and out) instead of debit and credit on a bank statement. That's plain words for the right audience.
- Blank cells instead of 0,00.
- Masked account numbers.
- "Arka: numëruar më 19.10".

## 10. Bank reconciliation: Pajtimi bankar (firm, single-company)

| # | Area | Problem | Why it matters | Proposal | Effort | Priority | Status |
|---|---|---|---|---|---|---|---|
| R1 | **Enter accepts twice** | The page-wide Enter handler accepts the *current* suggestion even when focus is on another button or link. Tabbing to "Gjej tjetër" or to a menu link and pressing Enter reconciles the current line, and the focused button then also fires. | An accidental reconciliation changes the books. It's the worst kind of keyboard bug. | Only accept with Enter when focus is on the page or on the reconciliation list itself, not on a button, link or field. | S | High | Not built |
| R2 | Progress | "44 nga 58 të pajtuara" and the bar don't move after accepting. The toast says "Mbeten 3 rreshta" (visible rows), but 14 are unreconciled. | The meter is the reward for the work, and it should count. | Update the count and the bar on every accept. "Mbeten" = 58 − reconciled. | S | Med | Not built |
| R3 | Empty state | After the last row only the header row is left. | The best moment of the day has no design. | "Të gjitha rreshtat e shfaqura u pajtuan" plus a link back to the bank. | S | Med | Not built |
| R4 | Undo | Accepting can't be undone (research decision 11: undo by default). | Fast keyboard work means occasional mistakes. | "Zhbëj" in the toast for a few seconds, or `Ctrl Z`. | M | Med | Not built |
| R5 | Phone | Three columns at 375 px (see G2). | | Stack bank line, suggestion and actions. | S | High | Not built |
| R6 | Alignment | Amounts are left-aligned under the description, so bank and book amounts don't line up for a quick compare. | | Right-align both amounts in their column. | S | Low | Not built |

Good, keep as is:

- Bank line on the left, proposal on the right (the Xero pattern, see `design/ux-research.md`).
- The "why" line under each suggestion.
- "Prano pjesërisht" for a partial payment, "Krijo regjistrimin" for a bank fee.
- J/K/Enter.

Compared with others: Xero suggests matches from invoices, bills and payments for each statement line and lets you accept them, or create a new transaction when nothing matches (xero.com bank reconciliation page). Xero community posts say its suggestions are based mainly on equal amounts, and matching by invoice number is a *requested* feature (productideas.xero.com). The prototype's "Shuma dhe numri i faturës përputhen" goes one step further. Pennylane says 84% of its reconciliations come from AI suggestions (vendor claim, *unverified*).
