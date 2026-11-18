// DEMO ONLY: the clients of the freelance accountant on Klientët and Puna e sotme (#129). The
// prototype's six clients (design/index.html, CLIENTS), with the dates moved to the demo books:
// October 2026, its VAT due on 20 November. Each client shows the books of one seed company
// (the seed has two, so several clients share one). Everything that needs attention is counted
// from those books, so a client's list row and its pages never disagree.
// Delete this file when the screens read the database (#80, #108).
import { DEMO_COMPANY_ID, DEMO_PERIOD } from "./demo-only";
import { getBankSummary, getMonthClose } from "./queries";

/** "Today" in the demo, so the deadlines read the same on every run. */
export const DEMO_TODAY = "2026-11-18";

/** The accountant's firm has 18 clients; the demo has the first six. */
export const FIRM_CLIENT_COUNT = 18;

export type DeadlineKind = "vat" | "close" | "payroll";

export type FirmClient = {
  id: string;
  /** The seed company whose books this client shows. */
  booksCompanyId: string;
  who: string;
  mine: boolean;
  deadline: { date: string; kind: DeadlineKind };
};

const OTHER_COMPANY = "COMP_01";

const CLIENTS: FirmClient[] = [
  { id: "fd", booksCompanyId: DEMO_COMPANY_ID, who: "Genti V.", mine: true, deadline: { date: "2026-11-20", kind: "vat" } },
  { id: "mf", booksCompanyId: OTHER_COMPANY, who: "Arta K.", mine: false, deadline: { date: "2026-11-20", kind: "vat" } },
  { id: "ku", booksCompanyId: DEMO_COMPANY_ID, who: "Genti V.", mine: true, deadline: { date: "2026-11-20", kind: "vat" } },
  { id: "ai", booksCompanyId: OTHER_COMPANY, who: "Arta K.", mine: false, deadline: { date: "2026-11-30", kind: "close" } },
  { id: "kd", booksCompanyId: DEMO_COMPANY_ID, who: "Genti V.", mine: true, deadline: { date: "2026-12-16", kind: "payroll" } },
  { id: "sk", booksCompanyId: OTHER_COMPANY, who: "Blerta L.", mine: false, deadline: { date: "2026-12-16", kind: "payroll" } },
];

/** What needs the accountant's attention at a client, counted from its books. */
export type ClientStatus = FirmClient & {
  vatFiled: boolean;
  vatDue: bigint;
  /** Bank movements without an explanation, and the difference between the bank and the books. */
  unreconciled: number;
  bankDifference: bigint;
  /** Documents the client sent that are not booked, and questions the client has not answered. */
  newDocuments: number;
  questions: number;
  /** Suppliers on VAT invoices without a NUI: the VAT filing stops at step 1 while there are any. */
  missingNui: string[];
  /** Items of the month close that are not done. */
  left: number;
};

const DAY = 24 * 60 * 60 * 1000;

/** Whole days from one ISO date to another; negative when the second is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}

/** The "needs action" of the prototype: the VAT is not filed and its deadline is within three days. */
export const needsAction = (client: ClientStatus) => !client.vatFiled && daysBetween(DEMO_TODAY, client.deadline.date) <= 3;

async function statusOf(client: FirmClient): Promise<ClientStatus> {
  const [close, bank] = await Promise.all([getMonthClose(client.booksCompanyId, DEMO_PERIOD), getBankSummary(client.booksCompanyId, DEMO_PERIOD)]);
  const problems = (key: string) => close.checklist.find((item) => item.key === key)?.problems ?? 0;
  return {
    ...client,
    vatFiled: close.vat ? close.vat.step === 4 : true,
    vatDue: close.vat?.due.amount ?? BigInt(0),
    unreconciled: bank.unmatched.length,
    bankDifference: bank.unexplained,
    newDocuments: problems("documents"),
    questions: problems("questions"),
    missingNui: close.vat?.blockedBy ?? [],
    left: close.left,
  };
}

export async function getFirmClients(): Promise<ClientStatus[]> {
  return Promise.all(CLIENTS.map(statusOf));
}

export async function getFirmClient(clientId: string): Promise<ClientStatus | null> {
  const client = CLIENTS.find((c) => c.id === clientId);
  return client ? statusOf(client) : null;
}

/** The seed company behind a client; an unknown client shows the own-business demo company. */
export const booksCompanyOf = (clientId: string) => CLIENTS.find((c) => c.id === clientId)?.booksCompanyId ?? DEMO_COMPANY_ID;
