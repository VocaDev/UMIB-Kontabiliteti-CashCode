# UI/UX proposal: Arianiti (#30)

Live after merge: https://vocadev.github.io/UMIB-Kontabiliteti-CashCode/proposals/arianiti/

## Angle

Genti's proposal (#28) already covers a lot: one source of truth for the numbers, tables, the account picker, accessibility and a visual restyle. I didn't want to rebuild the same things, so I started from the original `design/index.html` and focused on the **workflow around the screens**: the things that go wrong for a real accountant even when every single screen looks fine.

1. **Posting to the wrong client.** This is the top complaint in our own research (Xero refused "several companies at once").
2. **Not knowing which period you are in.**
3. **Clicking "done" before the work is done** (VAT filing, sealing a month).
4. **Slow bank reconciliation** when most lines are obvious.
5. **Chasing the owner for missing documents** by phone and Viber, outside the system.

Alberti's proposal (#29) covers the language switch (SQ/EN), the phone layout, one money format, WCAG contrast and freezing a posted entry. I didn't rebuild those either; our proposals agree on the number fixes and the sealed-period guard, which were found independently.

## Answers to the four questions

### 1. What would slow an accountant down on these screens?

- **Accepting bank lines one by one**, when most of them are POS deposits and exact invoice payments. Built: confidence groups and "Prano të gjitha" with undo.
- **Finding problems at the deadline instead of at entry.** The VAT page shows "2 fatura blerjeje pa NUI" on the 20th; the missing NUI should have been flagged the day each invoice was entered.
- **Typing VAT lines by hand.** In Regjistrimi you type 90,00 into 4710 yourself. Pick the VAT rate on the line and let the system add the VAT line.
- **Chasing the owner by phone and Viber** for a missing invoice or an unknown transfer. Built: "Pyet pronarin" on the bank line, answered on the owner's home page.
- **Retyping what is already on paper:** the owner can only drag files on a computer, there is no "Bëj foto" on the phone, and there is no email address to forward documents to.

### 2. What is confusing, missing or in the wrong place?

- **Confusing:** the same bank line is posted in ledger 2610 but "pa pajtuar" in reconciliation (#19); "Pagat" in a checklist could mean last month's or this month's payroll; the period you post into was never visible (fixed here: the period chip and "Postohet në").
- **Missing:** a payroll page ("Hap pagat" goes nowhere), a partner page with aging and a statement of account, the bank balance vs. book balance, a camera button for the owner, and the sub-tabs of Cilësimet.
- **In the wrong place:** the EDI export exists both in the VAT page and in Import dhe eksport; the firm's staff and the client's owner share one list in Cilësimet; asset account 4710 sits under the heading "Detyrimet".

All of them are in "Page by page" below, with what I would do.

### 3. What would make it look and feel more professional?

- **Numbers that agree on every screen.** An accountant checks the trial balance first; if it doesn't balance, nothing else on the page is trusted. This mattered more than any visual change (#12, #13, #18, #21).
- **Follow our own number rule** (decision 5 in `ux-research.md`): the trial balance shows 0,00 in 11 empty cells, two of them in a row I added. Empty cells should stay blank, so the real amounts stand out.
- **One money format** everywhere: 38 amounts carry "€" and 109 don't. Put the currency in the column header (Alberti's proposal does this).
- **The VAT summary as the EDI form, not as 5 KPI tiles.** Our own "anti-AI-slop" rules forbid a row of identical KPI cards; the accountant thinks in the boxes of the ATK form, so show those boxes with their numbers.
- **Designed empty and finished states:** "Asnjë pyetje e hapur", "Të gjitha rreshtat janë pajtuar", instead of an empty table.
- **Printed reports with a proper header:** company, NUI, period, "Përgatitur nga" and page numbers. Accountants hand these to banks and inspectors.

What already works and should stay: IBM Plex Sans with tabular figures, one primary button per screen (I checked every page), the calm black-and-white palette, and light as the default.

### 4. If I could change only one thing, what would it be?

**"Postohet në ● Furra Dardania · tetor 2026" next to the Post button, with the date deciding the period and a sealed month refusing the entry.**

The top complaint in our research is posting to the wrong client, and the worst mistake in accounting is posting into a closed period. Both happen at the same moment: when you press Post. One line in the place you look at that moment answers "which client, which month?", and the guard stops the mistake instead of warning about it. It is cheap to build, and every other screen (VAT, close, reports) depends on entries landing in the right place.

## How I reviewed it

- I used every page in all three modes (accounting firm, company accountant, owner) and both themes, at 1440 px, 800 px and 375 px (phone).
- I checked the numbers on each page against the other pages (trial balance, ledger, bank, partners), the way an accountant would on day one.
- I read the prototype's code to find states the UI hides (for example, what the drawer shows for each client).
- I compared the screens with how other products solve the same problem: Xero, QuickBooks Online Accountant, Odoo, Pennylane, SAP S/4HANA, Dext.

## What I changed and why

### Everywhere

- **Every client has a fixed identity colour (a dot).**
  - The dot sits next to the client name in the firm table, the top bar, the sidebar group ("Klienti i hapur: …") and the browser tab title.
  - The colour is only for recognising the client and never means a status, and the name is always next to it, so colour is never the only signal.
  - *Why:* when you switch between 18 clients all day, the eye should catch "wrong client" before the brain does. Xero HQ and Pennylane use client avatars for the same reason.
- **The browser tab title names the client and page** ("Furra Dardania · Regjistrimet · Kontix"), so several tabs on different clients can't be confused. This is the cheap version of "several companies at once".
- **A period chip in the top bar:** "Periudha **tetor 2026** · shtatori pa mbyllur". The open period is always visible inside a company, and a red hint shows while an older month is still open. Clicking it opens Periudhat. It is hidden on the firm home (which spans clients), and for the owner it shows without the warning and isn't clickable.
- **Density toggle (Kompakt / Komod)** in the top bar, remembered per user. Decision 6 in `ux-research.md` promised it, but the prototype didn't have it. Compact rows are 32 px.
- **The theme is remembered.** Light stays the default, as in the research.
- **Undo instead of "are you sure".** The toast can carry a **Zhbëj** (undo) button, which stays 8 s, and `Ctrl Z` triggers it. Used in reconciliation (see below). This matches decision 11 in the research ("undo by default"), which the old toast couldn't do.
- **Time is 24-hour.** The old "Ruajtur 10:36 PM" was wrong for Kosovo.

### Klientët (firm home)

- **The side panel now shows the client you clicked**, and its button says "Hap Market Fusha" instead of a generic "Hap klientin".
- **Opening a client switches the whole workspace to it:** top bar, sidebar group, tab title, the "Postohet në" line and the post message. Before, every client opened Furra Dardania.
- **A new panel section "Pret përgjigje nga klienti"** (waiting for the client) lists open questions to the owner and how many days they have waited. This is the firm-side view of the questions feature below.

### Regjistrimi (journal entry)

- **Next to the Post button: "Postohet në ● Furra Dardania · tetor 2026"** (posts to this client, this period). It answers "where does this go?" exactly at the moment it matters.
- **The post message names the client and period:** "U postua RK-2026-0187 në Market Fusha, tetor 2026: 590,00 €".
- **The AI draft is balanced now** (credit 590,00 instead of 575,00). The old one said "everything matches" and was still 15 € off. Rule for the real system: **AI must never propose an unbalanced draft.** If it can't balance it, it should say why instead.

### Faturat (invoices)

- The invoice draft header shows the client dot and name before "Posto faturën", and the message names the client.
- **The owner no longer sees "Faturë e re", "Importo nga Excel", "Ruaj draftin" or "Posto faturën".** These buttons were visible in owner mode even though the owner is view-only. The owner sees "Vetëm për shikim" (view only) instead.

### Pajtimi bankar (bank reconciliation)

- **Lines are grouped by confidence:**
  1. **Përputhje të sigurta** (safe matches): amount plus reference, or a rule, match exactly.
  2. **Kërkojnë vendimin tuaj** (need your decision): there is a proposal, but something differs (a partial payment, a bank fee with no document).
  3. **Pa asnjë gjurmë në libra** (no trace in the books): only the client knows what it is.
- **"Prano të gjitha (2)" accepts all safe matches at once,** with Undo. In a normal month most lines are POS deposits and exact invoice payments. Accepting them one by one is the slow part (Xero's "OK" per line, QuickBooks' batch actions on bank feeds).
- **Accepting is undoable, not confirmed.** The row returns exactly where it was. The meter updates live: "46 nga 58 të pajtuara, mbeten 12".
- **"Krijo rregull" (create rule) right on a bank fee line:** "every ProCredit line with KOMISION → 6810". This is the moment you think "I'll see this every month" (Xero bank rules, Odoo reconciliation models).
- **"Pyet pronarin" (ask the owner) on an unknown transfer.** The line stays open and shows "Pritet përgjigje" (waiting for a reply), and the button becomes "Kujtoje sërish" (remind again).
- A group heading disappears when its last row is accepted.

### TVSH dhe librat (VAT)

- **Filing is a 4-step wizard** (the "Wizard" template from our six page templates):
  1. **Kontrollo librat:** fix the 2 invoices without a NUI.
  2. **Eksporto për EDI:** download the books.
  3. **Dorëzo në EDI:** done in ATK's EDI, outside Kontix. The step says honestly that Kontix doesn't file for you.
  4. **Paguaj dhe ruaj:** the EDI confirmation number is **required**, plus a payment reminder.
- **Why:** the old page had "Shëno si të dorëzuar" (mark as filed) as the primary button while a blocking warning was on screen. Now the only primary button is the next step, so you can't mark it filed before the books are clean. The confirmation number is saved and shown on the period checklist.

### Periudhat (month-end close)

- **A close checklist for the oldest open month** (September): sales, purchases, payroll, bank, VAT filed in EDI, trial balance. Each open item links to the page that fixes it.
- **"Vulos shtatorin" only unlocks when every item is done**, and the reason is written next to the button ("Mungon: TVSH dhe librat të dorëzuara në EDI"), not hidden in a tooltip.
- **Months close in order.** The old prototype let you seal **October**, half done, while September was still open. Now October says "Mbyllet pasi të vuloset shtatori" (closes after September is sealed).
- The seal dialog names the client ("Vulos shtatorin 2026 për Market Fusha?") and pre-fills the reason from the VAT confirmation. The reason is still required.
- After sealing, the checklist disappears, September shows the seal, and the warning in the top bar goes away. Inspired by SAP's financial close cockpit and Odoo's lock dates, but as a short checklist instead of a cockpit.

### Pronar (owner)

- **"Kontabilisti ka 2 pyetje për ju"** (the accountant has 2 questions for you) at the top of the owner's summary. Each question has **Dërgo faturën** (send the invoice) or **Përgjigju** (reply), which opens a text box.
  - *Why:* the owner's only real job in Kontix is to send documents and answer "what was this payment?". Today that happens on the phone and gets lost. Pennylane and Dext both make "missing receipt" requests part of the product.
- **The loop is complete:**
  - the accountant asks from the bank line;
  - the firm home shows "Pret përgjigje nga klienti" with the days waited;
  - the owner answers on their home page.

## Bugs I found in the original prototype

| # | Where | Problem | Status here |
|---|---|---|---|
| 1 | Owner → Faturat | Owner sees create, import and post buttons | Fixed |
| 2 | Regjistrimi | "Ruajtur 10:36 PM" in 12-hour time | Fixed |
| 3 | Regjistrimi | AI draft says "matches" but is 15 € unbalanced | Fixed |
| 4 | Periudhat | October can be sealed while September is open | Fixed |
| 5 | TVSH | "Mark as filed" is primary while a blocking warning shows | Fixed (wizard) |
| 6 | Klientët | "Hap klientin" always opens Furra Dardania | Fixed |
| 7 | Klientët | The drawer balances are Furra's for every client | Fixed (one record per client, see below) |
| 8 | Sidebar | "Klienti i hapur: Furra Dardania" is hard-coded | Fixed |
| 9 | Klientët | Pension contributions shown due on the 10th; they are due with payroll tax on the 15th | Fixed |
| 10 | Everywhere | No undo, although the research says "undo by default" | Fixed for reconciliation |
| 11 | Everywhere | Density option from the research is missing | Fixed |
| 12 | Raportet | The trial balance rows don't add up to the totals | Fixed |
| 13 | Kartela e llogarisë | Account 2610 ends at 13 019,30 €, while the trial balance and the bank page say 18 420,35 € | Fixed |
| 14 | Owner → Faturat | The owner's invoice view still shows "+ Shto artikull (Enter)" | Fixed |
| 15 | Faturat, Regjistrimi | The tab title says "Faturë e re" / "Regjistrim i ri" while you look at an existing draft | Fixed (the tab shows the document number) |
| 16 | Klientët | Clicking "14 rreshta" or "Përgatit" in the side panel opened the page for the previously open client | Fixed |
| 17 | Partnerët | Hotel Bjeshka's balance (2 878,50 €) includes the **draft** invoice SH-2026-0413 (918,00 €). Drafts are not posted and must not count | Not fixed, see "Page by page" |
| 18 | Partnerët | The listed customers alone owe 10 769,65 €, more than account 2410 Klientët (7 215,80 €) | Not fixed |
| 19 | Banka, Pajtimi, Kartela | Ledger 2610 shows the POS line (BK-0316), Market Fusha (BK-0314) and the bank fee (BK-0309) as posted, while the bank page and reconciliation show the same lines as unreconciled; for the fee, reconciliation even says "Nuk ka dokument në libra" | Not fixed |
| 20 | Puna e sotme | The last task is "Vulos periudhën e tetorit", but September is still open and months close in order | Not fixed |
| 21 | Plani kontabël | The chart doesn't match the trial balance: it has 4410 and 4710 (not in the trial balance), lacks 4200 and 3400, and shows 5 090,10 for 4010 where the trial balance shows −5 090,10. The trial balance also lacks 2620 Banka, TEB (2 110,00 €), which Puna e sotme, Banka dhe arka and Plani kontabël all show | Not fixed |
| 22 | Import dhe eksport | "44 të pajtuar automatikisht" contradicts the rule in this proposal that reconciliation is never automatic, only suggested | Not fixed |
| 23 | Cilësimet | The sub-tabs (Kompania, TVSH, Gjuha) don't change the content, and Market Fusha's settings list Furra's owner, Besnik Krasniqi | Not fixed |
| 24 | Pronar → Dërgo dokumente | KEDS-shtator.pdf shows as Furra's and "U regjistrua", but in Dokumente të reja it belongs to Kafe Ura and is still "Për shqyrtim" | Not fixed |
| 25 | Single company → Dokumente të reja, Cilësimet | A company keeping its own books saw other clients' documents (Market Fusha, Kafe Ura, Auto Servis) and the accounting firm's staff as its users. The list also showed 5 documents under a "7" tab, and only 2 of Furra's 4 | Fixed: the company sees only its 4 documents (no "Klienti" column) and its own users; the firm sees all 7. Names like "Genti V." in Regjistrimet, Periudhat and Historia still come from the firm. Alberti found this too (#29) |

### Second pass (21 Oct): making the numbers agree

I tested every page in all three modes with a script (46 page renders, no JavaScript errors) and then checked the numbers by hand, the way an accountant would on day one.

- **Side panel per client (#7).** Each client now has one record: bank and balance, September VAT, whether September is sealed, the October close checklist, and the open questions. The table's "Mbyllja e tetorit" column is computed from the same checklist, so the table and the panel can't disagree. The checklist items are now named precisely ("Pagat e shtatorit, 15.10", "TVSH e shtatorit, 20.10", "Vulosja e tetorit"), because "Pagat" alone could mean October payroll, which isn't due yet. A client with no open questions says "Asnjë pyetje e hapur." Kafe Ura moved from "3 nga 5" to "2 nga 5", because its VAT is only a draft.
- **Deadline strip (#9).** One box for "15 tetor: Tatimi në paga dhe kontributet", and the freed slot shows the next deadline, October payroll (due 16 November, see the time line below).
- **Trial balance (#12).** Opening balances summed to 15 514,00 € instead of 0, and credits were 2 585,15 € more than debits. I added the two accounts that were missing: **4200 Pagat për pagesë** (September gross 6 515,15 € paid on 15.10, October gross 3 930,00 € accrued) and **3400 Fitimi i mbajtur** (−8 998,85 €, same account code as in Genti's chart). Now opening = 0,00, Debit = Credit = 53 037,75 €, closing = 0,00.
- **Ledger 2610 (#13).** I added the missing October lines (daily POS 1–13.10, Elkos on 14.10, payroll tax and contributions on 15.10). The running balance now matches the bank page line by line (for example 15 491,45 after payroll), and "Shpjego këtë shumë" explains 16 210,40 + 11 902,60 − 9 692,65 = 18 420,35.

**Lesson for the real system:** every one of these came from numbers typed by hand into separate screens. In the product, every figure must be computed from posted entries, and we should have an automatic check (opening balances sum to 0, Debit = Credit, ledger closing = trial balance closing) that runs on every period close.

### Deadline time line on the firm home (idea 1, built on 21 Oct)

The four deadline boxes showed dates, but not how much time is left or how they relate. Now a thin time line sits above them:

- **A 6-week window, 1 October to 16 November.** Past days are darker, weekends lighter, today is a red "Sot" line, and every deadline has a marker. You see at a glance that month end is 11 days away and November payroll comes right after it.
- **Each card shows the weekday and the distance:** "e shtunë 31.10, pas 11 ditësh", "e enjte 15.10, para 5 ditësh". There is also a small progress bar "x nga 18" (red only for the deadline that is today and not done).
- **Weekend rule.** 15 November 2026 is a Sunday, so the ATK deadline moves to Monday 16 November, and the card says why ("15.11 bie të dielën, afati kalon të hënën"). The prototype said "15.11" in five places; all now say 16.11. Month-end close is marked "Afat i zyrës, jo i ATK-së", so it is not shifted.
- **The VAT card is a button:** clicking it filters the table to "Me afat sot", the 3 clients behind the red number.
- **Deadlines are data, not text.** The strip computes the weekday, the days left and the weekend shift from dates. In the real system the same list must also know Kosovo's public holidays (for example 1 and 2 January, 17 February, 9 April, 9 May, Eid days).

### Posting date guard in Regjistrimi (idea 7, built on 21 Oct)

Sealing a month only protects the books if the journal entry form respects it. Before, the date was plain text and the period was always "tetor 2026, e hapur", whatever the date said. Now the **date field is real and decides the period**:

| Date typed | What the form says | Post |
|---|---|---|
| October | Nothing, it's the open month | Allowed |
| September, still open | "Shtatori 2026 është ende i hapur, por nuk është muaji aktual." The rest depends on the VAT wizard: VAT is due today / the EDI books were already downloaded, download them again / VAT was filed (confirmation number), this needs a corrected return | Allowed, with a warning |
| A sealed month | "Gushti 2026 është i vulosur (Genti V., 20.09.2026). Regjistrimi nuk mund të postohet aty." plus a hint to reverse in the open period and a **Përdor 01.09.2026** button (the first open day; 01.10.2026 once September is sealed) | Blocked |
| Wrong year (20.10.2025, 20.10.2062) | "A keni dashur 20.10.2026?" with a button | Blocked |
| November | "Data është në të ardhmen. Regjistrimi hyn në nëntor 2026." | Allowed, with a warning |
| Further ahead, or not a date (abc, 31.09.2026) | "Kontrolloni vitin." / "Data 31.09.2026 nuk ekziston në kalendar." | Blocked |

- The **Periudha** field and the **"Postohet në … · {periudha}"** line next to Post follow the date live, and so does the post message.
- **Typing shortcuts:** "20.10" becomes 20.10.2026 and "1/9/2026" becomes 01.09.2026 when you leave the field. Errors show only when you leave the field, never while you type.
- **Why not just an error:** a bare "period closed" error tells you what's wrong but not what to do. Each message says why and offers the nearest date that works, and for a correction it points to reversal (stornim), which is how a sealed month must be fixed.
- Small fix on the way: sealing September wrote "21.10.2026" in the periods table, though the prototype's today is 20.10.

### Final check (21 Oct)

- **164 page renders** (every page in all three modes, both themes, both densities) with no JavaScript errors and no duplicate IDs.
- **Every flow end to end:** accept all safe bank matches and undo with Ctrl Z, ask the owner, the VAT wizard (it won't finish without the confirmation number), seal September, the date guard after sealing, open Kafe Ura from the side panel and post there, the owner's reply, and the command palette (Ctrl K).
- **Fixed on the way:** a double full stop after the company name in three messages ("…SH.P.K.. Veprimi"); "Pyetja iu dërgua … më 21.10" now says 20.10; the debit, credit and description cells in Regjistrimi have names for screen readers ("Debi, rreshti 1"); single-company mode no longer shows other clients' documents or the firm's users (#25).

## Page by page (Faqe pas faqeje)

The sections above cover the pages I changed. These are the eight pages I reviewed but didn't change: what works, what's wrong, and what I would do. I opened each one in the modes where it appears, and checked its numbers against the other pages.

One problem applies to all of them: after you open another client (for example Market Fusha), these pages still show Furra Dardania's data (bank balances, partners, settings, tasks). The real system needs one data set per client, as Genti's proposal already shows.

### Puna e sotme (today's work)

- **Works:** a short task list with a due date and one action per task. The "Gjendja sot" figures (ProCredit, cash, receivables, payables) match the trial balance; only TEB is missing there (#21).
- **Wrong:** the last task asks to seal October, but September is still open (#20). It should say "Vulos shtatorin", unlocked once the VAT is filed. "Hap pagat" goes nowhere, because there is no payroll page.
- **Ideas:**
  - Build the task list from the same deadline data as the firm time line, so the two can never disagree.
  - Let a task be ticked off or assigned to a colleague.
  - Under "Klientët ju detyrohen 7 215,80 €" show how much of it is overdue (SH-0398 and SH-0401: 4 440,50 €), linked to Partnerët filtered to "Me vonesë".

### Partnerët (partners)

- **Works:** separate tabs for customers and suppliers, and the filters an accountant needs ("Me borxh", "Me vonesë", "Pa NUI").
- **Wrong:** the balance includes a draft invoice (#17), and the customer balances add up to more than account 2410 (#18). "Institucion publik" stands in the NUI column, but public institutions also have a fiscal number.
- **Ideas:**
  - **Aging columns** (0–30, 31–60, over 60 days), the standard aged-receivables view in Xero and QuickBooks.
  - **A partner page** when you click a row: open invoices, payments, the partner ledger, and a **"Dërgo gjendjen e llogarisë"** (send statement of account) button.
  - **NUI check:** in the prototype every NUI is 9 digits starting with 81. Confirm the real format with ATK, then warn on a wrong format right away. Later we could look the business up in the ARBK registry.
  - **Natural persons** (Hysen Krasniqi) have no NUI. Mark them as "Person fizik" instead of "NUI mungon", so they don't show up as an error.

### Banka dhe arka (bank and cash)

- **Works:** one card per account, with the balance and how many lines are left to reconcile.
- **Wrong:** the ledger and the bank page disagree on which lines are already in the books (#19). Rule for the real system: **a bank line reaches the books only through reconciliation**, so it is either reconciled or not in the ledger, never both.
- **Ideas:**
  - **Bank balance vs. book balance:** "Saldo sipas bankës … · sipas librave 18 420,35 € · diferenca = 14 rreshta pa pajtuar". This is the classic reconciliation statement, and it proves the month is done.
  - **Cash count (numërimi i arkës)** by banknote type, with the difference posted on purpose. Cash must never go below 0: warn at posting time.
  - **A saved import template per bank**, as long as we have no bank API for statements (to check which Kosovo banks offer one).

### Plani kontabël (chart of accounts)

- **Works:** the "Përdorimi" column explains which accounts the system fills automatically (VAT, bank).
- **Wrong:** it doesn't match the trial balance (#21). Asset account 4710 sits under the heading "4 Detyrimet". Only classes 2, 4, 6 and 7 are shown, although the page says "134 konto aktive".
- **Ideas:**
  - **Group by class number** ("Klasa 4"), not by type.
  - **Show all classes**, including fixed assets and equity.
  - **One sign convention across all screens:** Debit/Credit columns, or a "D/K" suffix.
  - **A used account can only be deactivated, never deleted.**
  - **Chart templates per business type** (bakery, shop, services) when a new client is created.
  - **VAT accounts are filled by the system:** in Regjistrimi you pick the VAT rate on a line and the 4710 line is created, instead of typing 90,00 into 4710 by hand.

### Import dhe eksport

- **Works:** "Ju tregojmë rreshtat para se të ruhet çdo gjë". A preview before saving is the right promise, and the history of recent imports is useful.
- **Wrong:** "44 të pajtuar automatikisht" (#22). It should read "44 me përputhje të sigurta", pending your acceptance.
- **Ideas:**
  - **Catch double imports:** "Rreshtat 01–15.10 të ProCredit janë importuar më 08.10."
  - **Undo a whole import** while none of its lines are reconciled or posted.
  - **Remember the column mapping** per file type.
  - **One place for the EDI export:** keep it in the VAT wizard, and here only show "Shkarkuar më 20.10 nga Genti V.".
  - **Every export goes into the change history,** because who downloaded the books matters.
  - **A full export of all of a client's data** (data portability), so leaving Kontix is never a hostage situation.

### Historia e ndryshimeve (audit log)

- **Works:** "Çdo veprim ruhet dhe nuk mund të fshihet", a hash per posted entry, and a chain check. This is a strong trust signal for accountants and inspectors.
- **Wrong:** what you do in the prototype (post, file VAT, seal September, accept a bank line, ask the owner) never appears here, although the seal message says it was recorded. "7f3a…c219" means nothing to an accountant.
- **Ideas:**
  - **Filters** by user, client, action and date.
  - **"Before → after"** for every change (for example 221,48 → 212,48).
  - **Click an object to open it,** plus a "Historia" tab on every entry and invoice.
  - **Explain the hash on hover:** "Gjurma provon që regjistrimi nuk është ndryshuar pas postimit".
  - **Log sign-ins and exports too.**

### Cilësimet (settings)

- **Works:** roles are described by what they can do ("Regjistron dhe poston, nuk vulos periudha"), not by technical names. VAT rates have an effective date.
- **Wrong:** the sub-tabs don't switch (#23). The firm's staff and the client's owner are mixed in one list, and the owner is Furra's for every client.
- **Ideas:**
  - **Split firm and client settings:** "Ekipi i zyrës" (firm level, all clients) and "Qasja e klientit" (owner and the client's own staff).
  - **A role × permission table,** so you can see at a glance who can post, seal or export.
  - **An "Fto përdorues" (invite user) button.**
  - **Company data used on invoices:** NUI, VAT number, address, bank accounts, logo, and numbering series (SH-2026-…).
  - **Notifications** (email or Viber for the owner's questions), two-factor sign-in, and the language switch.
  - **A VAT rate change is a new row with a start date,** never an edit of the old one.

### Dërgo dokumente (owner, send documents)

- **Works:** a simple page with one job and a status per document the owner sent.
- **Wrong:** there is no button or file field, only "Tërhiqni faturat këtu" (drag here). Most owners will use a phone, where dragging doesn't exist. The list mixes in another client's document (#24).
- **Ideas:**
  - **"Bëj foto" as the main button** (opens the camera on a phone), with several pages per document.
  - **An email address per client** that documents can be forwarded to, the way receipt-capture apps like Dext work.
  - **An optional note at upload: "Për çfarë është?"** (what is it for?). This answers the accountant's question before it is asked.
  - **A third status, "Kontabilisti ka një pyetje",** linked to the questions on the owner's home page.

## Ideas I could not build (yet)

1. ~~ATK calendar strip on the firm home.~~ Built on 21 Oct, see "Deadline time line" above.
2. **Questions on any object, not just bank lines.** The same "ask the client" thread on an invoice, a document or an entry, with an email or Viber notification and a weekly reminder. The owner answers from the phone without logging in (a magic link).
3. **EDI helper.** ATK's EDI has no public API that I know of. So instead of only exporting Excel, show "the values for each EDI box" with a copy button next to each. That's the fastest legal way to fill the form.
4. **Close checklist per client on the firm home.** The "2 nga 5" in "Mbyllja e tetorit" should open that client's checklist directly.
5. **A rule editor for reconciliation:** see every rule, how many lines it matched this month, and switch it off. A rule should never auto-post. It only moves lines into "Përputhje të sigurta".
6. **Duplicate detection in Dokumente të reja:** "this looks like MD-7731, already posted on 18.10" before posting the same invoice twice.
7. ~~Posting date guard.~~ Built on 21 Oct, see "Posting date guard" above.
8. **Identity colour chosen at client creation** (6–8 colours that work in both themes), with a monogram for colour-blind users.
9. **The owner's weekly email:** profit so far, who owes them, what they must pay this week, and open questions. Many owners will never open the app.

## Questions for the team and for accountants

- Should "Prano të gjitha" also cover **rule-based** matches, or only exact amount + reference matches?
- Is a **required** EDI confirmation number realistic, or do accountants sometimes file without getting one right away?
- Does the owner want to **see** the accountant's questions in the app, or only get them by Viber or email?
- Should posting into the previous open month (September, before it's sealed) need a second click, or is the warning enough?
- Confirm with an accountant: an ATK deadline that falls on a weekend or public holiday moves to the next working day (the time line assumes this).
- Are identity colours useful, or noise? Test with 2–3 accountants who handle 10+ clients.

## Files

- `design/proposals/arianiti/index.html`: my copy of the prototype with the changes above.
- `design/proposals/arianiti/notes.md`: this file.
