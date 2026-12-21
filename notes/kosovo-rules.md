# Kosovo accounting and VAT rules (starter reference)

**Status:** Working reference for Kontix, not legal advice. Verify rules against current legislation and ATK guidance before production tax calculations or submissions.

## VAT rates and scope

- **Standard rate: 18%.** ATK identifies 18% as a VAT rate. Apply it to taxable supplies unless a reduced rate, exemption, export treatment, or another statutory treatment applies. Source: [ATK Interactive Tax Guide – VAT rates](https://crmm.atk-ks.org/en/Public/InteractiveTaxGuide?ParentId=d65ea1cf-bbba-4b31-2fe9-08dba4862e41&StartingQuestionId=e4dea38e-c11a-4376-2fc7-08dba4862e41).
- **Reduced rate: 8%.** It applies only to goods and services specified by law/ATK guidance, including listed categories such as certain water and electricity supplies, specified food staples, books/publications, IT equipment, and medicines/medical products. Do not assume every food item or utility qualifies. Source: [ATK Interactive Tax Guide – reduced-rate categories](https://crmm.atk-ks.org/en/Public/InteractiveTaxGuide?ParentId=54d52bc9-2bc6-4379-2fec-08dba4862e41&StartingQuestionId=e4dea38e-c11a-4376-2fc7-08dba4862e41).
- ATK's VAT declaration distinguishes taxable supplies at 18% and 8%, exports, exempt supplies with and without crediting rights, and purchases/imports by VAT treatment. Source: [ATK VAT declaration form](https://crmm.atk-ks.org/en/Public/CalculatorDetail?id=8).
- **Credit from earlier months:** the declaration's calculation part has box 68 (VAT credit carried forward from the previous period), 69 (credit balance: 67 + 68 − 30, when above zero), 70 (claim for refund), 71 (credit for the next period: 69 − 70) and 72 (VAT to pay: 30 − 67 − 68, when above zero). Kontix fills 68, 71 and 72 (#384); a refund claim is not in Kontix. Source: [ATK VAT declaration form](https://crmm.atk-ks.org/en/Public/CalculatorDetail?id=8), read 21 Dec 2026.
- **Scope detail:** registration thresholds, place-of-supply rules, exemptions, and input-tax deduction conditions must be checked against current VAT legislation and the taxpayer's circumstances. **to confirm** for product implementation.

## ATK filing and payment deadlines

- **VAT declaration and payment (TV):** ATK lists the filing window as the 1st through the 20th of each month, for the previous tax month. Source: [ATK – General Information on Taxes in Kosovo](https://www.atk-ks.org/en/portfolio/informata-te-pergjithshme-per-tatimet-ne-kosove/).
- **Purchase Book (LB) and Sales Book (LSH) for VAT declarants:** submit monthly through EDI, from the 1st through the 20th of the following month. Source: [ATK notice – Purchase and Sales Books required](https://www.atk-ks.org/en/notice-to-taxpayers-declaration-of-the-purchase-book-and-the-sales-book-is-required-from-all-taxpayers/).
- **Purchase Book (LB) and Sales Book (LSH) for other taxpayers who are not VAT declarants:** ATK says these are submitted quarterly through EDI, from the 1st through the 15th of the month following the quarter. Source: [ATK notice – Purchase and Sales Books required](https://www.atk-ks.org/en/notice-to-taxpayers-declaration-of-the-purchase-book-and-the-sales-book-is-required-from-all-taxpayers/).
- This document does not list every payroll, withholding, income-tax, or annual-reporting deadline. Use ATK's current deadline table for those obligations. Source: [ATK – General Information on Taxes in Kosovo](https://www.atk-ks.org/en/portfolio/informata-te-pergjithshme-per-tatimet-ne-kosove/).


## Sales and Purchase VAT Books

ATK provides separate completion guides for VAT-registered and non-VAT-registered taxpayers. The following column names and descriptions are based on the official English guides published by ATK in April 2024.

### 1. Sales Book – VAT registered

Source: [ATK – Sales Book with VAT (PDF)](https://www.atk-ks.org/wp-content/uploads/2024/04/ENG-Udhezues-per-plotesimin-e-LIBRIT-TE-SHITJES-me-TVSH.pdf)

| Column | Column name (ATK guide) | What goes in it |
|---|---|---|
| 1 | Date | Invoice date, in DD.MM.YYYY format. Mandatory. |
| 2 | Invoice number | Sales invoice number. Mandatory. |
| 3 | Name of the purchaser | Full name of the purchaser. Mandatory. |
| 4 | Unique Business Registration Number / Fiscal Number | Purchaser's 9-digit UIN or FN, or applicable special code. Mandatory. |
| 5 | VAT number of the purchaser | Purchaser's VAT number, if available. Optional. |
| 9 | Exempt sales with no credit right | Exempt sales without the right to deduct VAT, under Articles 27 and 28. |
| 10a | Sales of services abroad | Services supplied to persons headquartered outside Kosovo, under Article 20. |
| 10b | Domestic sales with reverse charge of VAT | Domestic supplies where the obligation to pay VAT is transferred to the recipient. |
| 10c | Other exempt sales with credit right | Other exempt supplies with the right to deduct VAT, including supplies under Articles 32 and 33. |
| 10 | Total exempt sales with credit right | Calculated sum of columns 10a + 10b + 10c. |
| 11 | Exports | Exported goods under Article 31. |
| 12 | Taxable sales | Domestic taxable sales at the standard VAT rate of 18%. |
| 16 | Debit note issued, credit note received | Corrections to taxable amounts and VAT under Article 47. |
| 20 | Received bad debt invoice | Bad debt cases under Article 48. |
| 24 | Adjustments to increase VAT | Adjustments under Article 41 where the previously deducted VAT was higher than the permitted deduction. |
| 28 | Purchases that are subject to reverse charge | Purchase amount without VAT subject to reverse charge at 18%. |
| K1 | Total VAT calculated at the rate of 18% | Calculated VAT: (12 + 16 + 20 + 24 + 28) × 18%. |
| 14 | Taxable sales | Domestic taxable sales at the reduced VAT rate of 8%. |
| 18 | Debit note issued, credit note received | Corrections to taxable amounts and VAT under Article 47. |
| 22 | Bad debt invoice received | Bad debt cases under Article 48. |
| 26 | Adjustments to increase VAT | Adjustments under Article 41 where the previously deducted VAT was higher than the permitted deduction. |
| K2 | Total VAT calculated with the rate of 8% | Calculated VAT: (14 + 18 + 22 + 26) × 8%. |
| 30 | Total VAT calculated with 18% and 8% | Calculated sum of K1 + K2. |

**UIN/FN identification rules:**

| Value | Meaning |
|---|---|
| 81XXXXXXX | Purchaser registered with KBRA. |
| 60XXXXXXX | Purchaser registered with TAK. |
| 1 | Sales through an Electronic Fiscal Device / Fiscal System (daily turnover). |
| 2 | Sales of services abroad (column 10a). |
| 3 | Exports (column 11). |
| 4 | Adjustments to increase VAT at 18% (column 24). |
| 5 | Adjustments to increase VAT at 8% (column 26). |
| 6 | Purchases abroad subject to reverse charge (column 28). |
| 7 | Sales to International Organizations without a TAK Fiscal Number. |
| 0 | Sales Book declared without transactions. |

The purchaser's VAT number is optional and must contain 9 digits starting with 3.

### 2. Purchase Book – VAT registered

Source: [ATK – Purchase Book with VAT (PDF)](https://www.atk-ks.org/wp-content/uploads/2024/04/ENG-Udhezues-per-plotesimin-e-LIBRIT-TE-BLERJES-me-TVSH.pdf)

| Column | Column name (ATK guide) | What goes in it |
|---|---|---|
| 1 | Date | Invoice date, in DD.MM.YYYY format. Mandatory. |
| 2 | Invoice number | Purchase invoice number. Mandatory. |
| 3 | Seller name | Full name of the seller. Mandatory. |
| 4 | Unique Business Registration Number / Fiscal Number / Personal Number | Seller's UIN, FN or personal number, or applicable special code. Mandatory. |
| 5 | Seller's VAT number | Seller's VAT number, if available. Optional. |
| 31 | VAT-free purchases and imports | Domestic purchases and imports not subject to VAT. |
| 32 | VAT-free investment purchases and imports | Investment purchases and imports not subject to VAT. |
| 33 | Purchases and imports with non-deductible VAT | Purchases and imports subject to VAT without the right to deduct it. |
| 34 | Investment purchases and imports with non-deductible VAT | Investment purchases and imports subject to VAT without deduction rights. |
| 35 | Imports | Imports subject to the standard VAT rate of 18%. |
| 39 | Investment imports | Investment imports subject to 18% VAT. |
| 43 | Domestic purchases | Domestic purchases subject to 18% VAT. |
| 47 | Domestic investment purchases | Domestic investment purchases subject to 18% VAT. |
| 53 | Debit note received, credit note issued | Corrections to taxable amounts and VAT under Article 47. |
| 57 | Bad debt invoice issued | Bad debt invoices under Article 48. |
| 61 | Adjustments to reduce VAT for payment | Adjustments under Article 41 and deductible VAT in opening inventory under Article 42. |
| 65 | The right to credit VAT in relation to the Reverse Charge | Deductible VAT for foreign services and domestic reverse-charge supplies under Article 52. |
| K1 | Deductible VAT at 18% | Calculated VAT: (35 + 39 + 43 + 47 + 53 + 57 + 61 + 65) × 18%. |
| 37 | Imports | Imports subject to the reduced VAT rate of 8%. |
| 41 | Investment imports | Investment imports subject to 8% VAT. |
| 45 | Domestic purchases | Domestic purchases subject to 8% VAT. |
| 49 | Domestic investment purchases | Domestic investment purchases subject to 8% VAT. |
| 51 | Purchases from farmers (flat rate application) | Purchases from local farmers with an identification number from MAFRD. |
| 55 | Debit note received, credit note issued | Corrections to taxable amounts and VAT under Article 47. |
| 59 | Bad debt invoice issued | Bad debt invoices under Article 48. |
| 63 | Adjustments to reduce VAT for payment | Adjustments under Article 41 and deductible VAT in opening inventory under Article 42. |
| K2 | VAT deductible at 8% | Calculated VAT: (37 + 41 + 45 + 49 + 51 + 55 + 59 + 63) × 8%. |
| 67 | Total VAT deductible at 18% and 8% | Calculated sum of K1 + K2. |

**UIN/FN/PN identification rules:**

| Value | Meaning |
|---|---|
| 81XXXXXXX | Seller registered with KBRA. |
| 60XXXXXXX | Seller registered with TAK. |
| 1XXXXXXXXX or 2XXXXXXXXX | Personal number of a non-business natural person. |
| 8 | Imports; used when applicable import columns are completed. |
| 9 | Adjustments to reduce VAT at 18% (column 61). |
| 10 | Adjustments to reduce VAT at 8% (column 63). |
| 11 | Expenditures abroad. |
| 0 | Purchase Book declared without transactions. |

The seller's VAT number is optional and must contain 9 digits starting with 3.

### 3. Sales Book – not VAT registered

Source: [ATK – Sales Book without VAT (PDF)](https://www.atk-ks.org/wp-content/uploads/2024/04/ENG-Udhezues-per-plotesimin-e-LIBRIT-TE-SHITJES.pdf)

| Column | Column name (ATK guide) | What goes in it |
|---|---|---|
| 1 | Date | Invoice date, in DD.MM.YYYY format. Mandatory. |
| 2 | Invoice number | Sales invoice number. Mandatory. |
| 3 | Buyer name | Full name of the buyer. Mandatory. |
| 4 | Unique Business Registration Number / Fiscal Number | Buyer's UIN, FN or applicable special code. Mandatory. |
| a | Sales of goods/services within the country | All domestic sales of goods and services. |
| b | Sale of services abroad | All sales of services abroad. |
| c | Exports | All sales of goods abroad. |
| d | Total sales | Calculated sum of columns a + b + c. |

**UIN/FN identification rules:**

| Value | Meaning |
|---|---|
| 81XXXXXXX | Buyer registered with KBRA. |
| 60XXXXXXX | Buyer registered with TAK. |
| 1 | Sales through a Fiscal Electronic Device / Fiscal System (daily turnover). |
| 2 | Sales of services abroad (column b). |
| 3 | Exports (column c). |
| 0 | Sales Book declared without transactions. |

### 4. Purchase Book – not VAT registered

Source: [ATK – Purchase Book without VAT (PDF)](https://www.atk-ks.org/wp-content/uploads/2024/04/ENG-Udhezues-per-plotesimin-e-LIBRIT-TE-BLERJES.pdf)

| Column | Column name (ATK guide) | What goes in it |
|---|---|---|
| 1 | Date | Invoice date, in DD.MM.YYYY format. Mandatory. |
| 2 | Invoice number | Purchase invoice number. Mandatory. |
| 3 | Seller name | Full name of the seller. Mandatory. |
| 4 | Unique Business Registration Number / Fiscal Number / Personal Number | Seller's UIN, FN or personal number, or applicable special code. Mandatory. |
| a | Purchases of goods/services | Domestic purchases of goods and services. |
| b | Purchases for expenses | Domestic purchases for expenses. |
| c | Investment purchases | Domestic purchases for investment purposes. |
| d | Import of goods | Imported goods purchased for resale. |
| e | Investment imports | Imports for investment purposes. |
| f | Purchase of services abroad | Services purchased from persons abroad. |
| g | Total purchases | Calculated sum of columns a + b + c + d + e + f. |

**UIN/FN/PN identification rules:**

| Value | Meaning |
|---|---|
| 81XXXXXXX | Seller registered with KBRA. |
| 60XXXXXXX | Seller registered with TAK. |
| 1XXXXXXXXX or 2XXXXXXXXX | Personal number of a non-business natural person. |
| 8 | Imports. |
| 0 | Purchase Book declared without transactions. |

**Declaration requirement:** ATK states that both the Sales Book and Purchase Book must be declared even when there are no transactions in the tax period. In such cases, the book is declared with zero (0).

**Implementation note:** These tables document the fields and explanations in ATK's English completion guides. They are not a complete specification of the EDI submission format, validation logic, or an approved tax calculation engine. Verify implementation and any changes to ATK requirements with a practising accountant before production use.


## Chart of accounts

- `data/seed/chart-of-accounts.csv` is a starter Kontix chart based on account examples in the team's Genti design prototype. It is not presented as an official or mandatory national Kosovo chart of accounts.
- Account codes and account coverage should be reviewed by a Kosovo practising accountant before production use. **to confirm**.

## Source register

All links below are official Tax Administration of Kosovo (ATK/TAK) pages or tools:

1. [General Information on Taxes in Kosovo](https://www.atk-ks.org/en/portfolio/informata-te-pergjithshme-per-tatimet-ne-kosove/)
2. [Interactive Tax Guide – VAT rates](https://crmm.atk-ks.org/en/Public/InteractiveTaxGuide?ParentId=d65ea1cf-bbba-4b31-2fe9-08dba4862e41&StartingQuestionId=e4dea38e-c11a-4376-2fc7-08dba4862e41)
3. [Interactive Tax Guide – 8% reduced-rate categories](https://crmm.atk-ks.org/en/Public/InteractiveTaxGuide?ParentId=54d52bc9-2bc6-4379-2fec-08dba4862e41&StartingQuestionId=e4dea38e-c11a-4376-2fc7-08dba4862e41)
4. [VAT declaration form](https://crmm.atk-ks.org/en/Public/CalculatorDetail?id=8)
5. [Purchase and Sales Books – guides and templates](https://www.atk-ks.org/en/librat-e-blerjes-dhe-te-shitjes/)
6. [ATK notice – Purchase and Sales Books required](https://www.atk-ks.org/en/notice-to-taxpayers-declaration-of-the-purchase-book-and-the-sales-book-is-required-from-all-taxpayers/)
7. [ATK notice – EDI identification-number rules](https://www.atk-ks.org/en/notice-to-taxpayers-tak-imposes-restrictions-on-the-purchase-book-and-the-sales-book/)
8. [Sales Book with VAT – English guide](https://www.atk-ks.org/wp-content/uploads/2024/04/ENG-Udhezues-per-plotesimin-e-LIBRIT-TE-SHITJES-me-TVSH.pdf)
9. [Purchase Book with VAT – English guide](https://www.atk-ks.org/wp-content/uploads/2024/04/ENG-Udhezues-per-plotesimin-e-LIBRIT-TE-BLERJES-me-TVSH.pdf)
10. [Sales Book without VAT – English guide](https://www.atk-ks.org/wp-content/uploads/2024/04/ENG-Udhezues-per-plotesimin-e-LIBRIT-TE-SHITJES.pdf)
11. [Purchase Book without VAT – English guide](https://www.atk-ks.org/wp-content/uploads/2024/04/ENG-Udhezues-per-plotesimin-e-LIBRIT-TE-BLERJES.pdf)
