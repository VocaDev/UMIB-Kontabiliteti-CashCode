// Demo data for the own-business screens and the accountant's view (#79), until the
// ledger is in the database (#80). This folder is the only code that reads data/seed/.
// Screens import from "@/lib/demo", never from its files and never from data/seed/.
export * from "./queries";
export type * from "./types";
export { DEMO_COMPANY_ID, DEMO_PERIOD } from "./demo-only";
export { balanceSheet, periodEnd, profitAndLoss } from "./books";
export * from "./firm";
