// Demo data for the own-business screens and the accountant's view (#79), until the
// ledger is in the database (#80). This folder is the only code that reads data/seed/.
// Screens import from "@/lib/demo", never from its files and never from data/seed/.
import type { Period } from "./types";

export * from "./queries";
export type * from "./types";

// DEMO ONLY: the company and month the own-business screens show. Dardania Logistics
// has an unpaid supplier invoice and a bank line that isn't in the books yet.
// TODO(#66, #80): the company comes from the signed-in user, the month from the period picker.
export const DEMO_COMPANY_ID = "COMP_02";
export const DEMO_PERIOD: Period = { year: 2026, month: 10 };
