# Kosovo accounting and VAT rules (starter reference)

**Status:** Working reference for Kontix, not legal advice. Verify rules against current legislation and ATK guidance before production tax calculations or submissions.

## VAT rates and scope

- **Standard rate: 18%.** ATK identifies 18% as a VAT rate. Apply it to taxable supplies unless a reduced rate, exemption, export treatment, or another statutory treatment applies. Source: [ATK Interactive Tax Guide – VAT rates](https://crmm.atk-ks.org/en/Public/InteractiveTaxGuide?ParentId=d65ea1cf-bbba-4b31-2fe9-08dba4862e41&StartingQuestionId=e4dea38e-c11a-4376-2fc7-08dba4862e41).
- **Reduced rate: 8%.** It applies only to goods and services specified by law/ATK guidance, including listed categories such as certain water and electricity supplies, specified food staples, books/publications, IT equipment, and medicines/medical products. Do not assume every food item or utility qualifies. Source: [ATK Interactive Tax Guide – reduced-rate categories](https://crmm.atk-ks.org/en/Public/InteractiveTaxGuide?ParentId=54d52bc9-2bc6-4379-2fec-08dba4862e41&StartingQuestionId=e4dea38e-c11a-4376-2fc7-08dba4862e41).
- ATK's VAT declaration distinguishes taxable supplies at 18% and 8%, exports, exempt supplies with and without crediting rights, and purchases/imports by VAT treatment. Source: [ATK VAT declaration form](https://crmm.atk-ks.org/en/Public/CalculatorDetail?id=8).
- **Scope detail:** registration thresholds, place-of-supply rules, exemptions, and input-tax deduction conditions must be checked against current VAT legislation and the taxpayer's circumstances. **to confirm** for product implementation.

## ATK filing and payment deadlines

- **VAT declaration and payment (TV):** ATK lists the filing window as the 1st through the 20th of each month, for the previous tax month. Source: [ATK – General Information on Taxes in Kosovo](https://www.atk-ks.org/en/portfolio/informata-te-pergjithshme-per-tatimet-ne-kosove/).
- **Purchase Book (LB) and Sales Book (LSH) for VAT declarants:** submit monthly through EDI, from the 1st through the 20th of the following month. Source: [ATK notice – Purchase and Sales Books required](https://www.atk-ks.org/en/notice-to-taxpayers-declaration-of-the-purchase-book-and-the-sales-book-is-required-from-all-taxpayers/).
- **Purchase Book (LB) and Sales Book (LSH) for other taxpayers who are not VAT declarants:** ATK says these are submitted quarterly through EDI, from the 1st through the 15th of the month following the quarter. Source: [ATK notice – Purchase and Sales Books required](https://www.atk-ks.org/en/notice-to-taxpayers-declaration-of-the-purchase-book-and-the-sales-book-is-required-from-all-taxpayers/).
- This document does not list every payroll, withholding, income-tax, or annual-reporting deadline. Use ATK's current deadline table for those obligations. Source: [ATK – General Information on Taxes in Kosovo](https://www.atk-ks.org/en/portfolio/informata-te-pergjithshme-per-tatimet-ne-kosove/).

## Sales and Purchase VAT Books

- ATK requires the books to be submitted electronically through EDI on the schedules above. The official ATK page provides separate completion guides and book templates: [ATK – Sales and Purchase Books](https://www.atk-ks.org/en/librat-e-blerjes-dhe-te-shitjes/).
- ATK's EDI notice confirms that the Sales Book has a UIN/Fiscal Number/Personal Number field and describes codes for different sales cases; the Purchase Book has corresponding identification rules for suppliers and imports. Source: [ATK notice – EDI identification-number rules](https://www.atk-ks.org/en/notice-to-taxpayers-tak-imposes-restrictions-on-the-purchase-book-and-the-sales-book/).
- **Implementation-level column list:** use the latest downloadable ATK VAT Sales Book and Purchase Book guides/templates as the source of truth. Exact current EDI column names, order, required/conditional status, and treatment of corrections/imports are **to confirm** by reviewing those guides with an accountant. Do not treat a simplified internal table as an ATK-compliant export.
- **Buyer NUI for sales to private individuals:** **to confirm** against the current Sales Book guide and ATK guidance. The project specification also records this as an open question.
- **Weekend/public-holiday deadline adjustment:** **to confirm** against current ATK guidance before implementing automatic due-date shifts.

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
