Project Idea: CashCode for Small Businesses

Author: Alberti

Who it is for

Owners of small businesses in Kosovo: shops, cafés, salons, workshops and freelancers. These businesses usually have 1 to 10 employees and no in-house accountant.

The second user is the external accountant, who keeps the books for several such businesses at the same time.

What problem it solves
Records are kept in a notebook, in Excel, or only in the owner's head. Invoices pile up in a bag and are handed to the accountant at the end of the month.
The owner doesn't know the real profit until the month is closed.
Personal money and business money get mixed.
VAT (TVSH) is calculated by hand, so there is a risk of mistakes, delays and fines.
The accountant loses hours retyping data from paper.
How it solves it

CashCode is a simple web application that also works well on a phone. With it:

the owner records every money in and money out in a few seconds;
each transaction is linked to a photo of its invoice;
the system categorizes the transaction and calculates VAT automatically, using configurable rates (currently 18% / 8% in Kosovo);
the current state of the business is visible at any moment: how much came in, how much went out and how much is left.

Behind the simple screens, every transaction is posted as a balanced double-entry journal entry (debit = credit) against a chart of accounts. This gives the accountant a real general ledger, trial balance, income statement and balance sheet.

At the end of the month, the accountant no longer gets a bag of paper, but a ready-made report.

Users and roles
Role	What they can do
Owner	Records transactions, views the dashboard and reports, invites the accountant
Accountant	Views and corrects transactions, exports reports
Employee (optional)	Records daily sales only
Main features (first version)
Recording transactions: money in or out, amount, date, category, payment method (cash or bank) and a note.
Invoice upload: photo or PDF, linked to the transaction.
Categories: ready-made ones (rent, electricity, supplies, salaries...) plus the option to create new ones.
Automatic VAT calculation for each transaction and for the month.
Dashboard: income, expenses, profit and cash balance for the current month.
Reports: monthly and yearly, with export to PDF or Excel for the accountant.
Accounts and roles: sign-in with email and password, with access based on role.
Later (if there is time)
Reminders for tax filing deadlines
Tracking debts and unpaid invoices
Reading invoices automatically from the photo (OCR)
One accountant managing many businesses from a single account
Charts that compare months with each other
A short scenario

Agron owns a small grocery store. In the evening, in two minutes, he records the day's sales and takes a photo of the supplier's invoice. On Saturday he sees on the dashboard that his electricity costs are 30% higher than last month. At the end of the month, his accountant opens CashCode, finds all the transactions together with their invoices and exports the report. She prepares the tax return in an hour instead of a full day.

Why it is valuable
Saves time for both the owner and the accountant.
Reduces mistakes in VAT and in tax returns.
The owner decides based on data, not guesses.
It is realistic for one semester: the core is transactions, reports and roles, and it can be extended step by step.
Approach

The interface is in Albanian by default, with English as a second language. It is simple and designed for phones. The goal is that even someone with no accounting knowledge can use it without training.
