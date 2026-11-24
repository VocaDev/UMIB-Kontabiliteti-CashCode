// Made-up data for the shell while the backend isn't ready.
// It will be replaced by API data, so the swap is a change to this one file.
import type { MessageKey } from "./messages";
import type { Badges, Mode } from "./nav-config";

export type Client = { id: string; name: string; short: string; nui: string; color: string };

export const FIRM = { name: "Zyra Kontabël Voca", clientCount: 18 };

// Each client has an identity colour. It only helps to recognise the client and never
// means a status, so the name is always shown next to it.
export const CLIENTS: Client[] = [
  { id: "fd", name: "Furra Dardania SH.P.K.", short: "Furra Dardania", nui: "811204563", color: "#B4532A" },
  { id: "mf", name: "Market Fusha SH.P.K.", short: "Market Fusha", nui: "811558907", color: "#2E7D4F" },
  { id: "ku", name: "Kafe Ura", short: "Kafe Ura", nui: "812015339", color: "#2B5FA8" },
  { id: "ai", name: "Auto Servis Ibri SH.P.K.", short: "Auto Servis Ibri", nui: "810977102", color: "#1F7A78" },
  { id: "kd", name: "Klinika Dentare Shëndeti", short: "Klinika Dentare Shëndeti", nui: "812330418", color: "#8A6B1F" },
  { id: "sk", name: "Studio Arkitektonike Kodra", short: "Studio Arkitektonike Kodra", nui: "810412776", color: "#B0355F" },
];

// The one company of a client's CEO.
export const COMPANY = CLIENTS[0];

// What the platform admin sees in the top bar.
export const PLATFORM = { userCount: 38, companyCount: 64 };

export const USERS: Record<Mode, { name: string; initials: string; role: MessageKey }> = {
  firm: { name: "Genti Voca", initials: "GV", role: "user.freelance" },
  business: { name: "Besnik Krasniqi", initials: "BK", role: "user.businessOwner" },
  owner: { name: "Besnik Krasniqi", initials: "BK", role: "user.owner" },
  admin: { name: "Genti Voca", initials: "GV", role: "user.platformAdmin" },
};

// The badges in the menu, as in the prototype. Firm: the clients, the drafts to approve, the new
// documents, the bank lines to reconcile, and a VAT deadline that is today. Own business: the
// Z reports to finish.
export const BADGES: Record<Mode, Badges> = {
  firm: { clients: FIRM.clientCount, approve: 12, documents: 10, reconciliation: 5, vat: "today" },
  business: { "daily-till": 2 },
  owner: {},
  admin: {},
};

// January to August are sealed, September is still open, October is the current month.
export const PERIODS = { year: 2026, currentMonth: 10, sealedThrough: 8 };
