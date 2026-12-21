import { describe, expect, it } from "vitest";
import { translate } from "../shell/messages";
import {
  workloadDeadline, deadlinePresentation, filterAndSortClients, firmTodayTasks, type RealClient,
} from "./workload";
import type { T } from "../business/i18n";
import type { FirmWorkload } from "@/modules/tenancy/queries";

const t: T = (key, vars) => translate("sq", key, vars);

function client(overrides: Partial<RealClient> & Pick<RealClient, "id" | "name">): RealClient {
  return {
    nui: "",
    color: "#123456",
    role: "accountant",
    open: false,
    vatRegistered: true,
    draftsWaiting: 0,
    bankLinesOpen: 0,
    documentsOpen: 0,
    requestsOpen: 0,
    monthsOpenBefore: 0,
    deadline: null,
    ...overrides,
  };
}

describe("workload deadlines", () => {
  it("shows tomorrow in both languages and rejects incomplete deadlines", () => {
    const deadline = workloadDeadline({ next_vat_date: "2026-11-20", vat_days_left: 1 });
    expect(deadlinePresentation(deadline, t).status).toBe("nesër");
    expect(deadlinePresentation(deadline, (key, vars) => translate("en", key, vars)).status).toBe("tomorrow");
    expect(workloadDeadline({ next_vat_date: null, vat_days_left: null })).toBeNull();
    expect(() => workloadDeadline({ next_vat_date: null, vat_days_left: 1 })).toThrow();
  });

  it("uses the requested Albanian overdue wording", () => {
    expect(deadlinePresentation({ date: "2026-11-20", daysLeft: -10 }, t))
      .toEqual({ date: "20.11.2026", status: "me vonesë 10 ditë", weekendReason: null });
  });

  it("moves Saturday deadlines to Monday and explains the change", () => {
    expect(deadlinePresentation({ date: "2026-11-21", daysLeft: 1 }, t))
      .toEqual({
        date: "23.11.2026",
        status: "pas 3 ditësh",
        weekendReason: "Afati ra në fundjavë: nga 21.11.2026 u shty në 23.11.2026.",
      });
  });

  it("moves Sunday deadlines to Monday without changing VAT-free clients", () => {
    expect(deadlinePresentation({ date: "2026-11-22", daysLeft: 2 }, t).date).toBe("23.11.2026");
    expect(deadlinePresentation(null, t).date).toBeNull();
    expect(deadlinePresentation(null, t).status).toBe("Pa afat të TVSH-së");
  });
});

describe("client workload filtering and ordering", () => {
  const clients = [
    client({ id: "c2", name: "Market Fusha", nui: "810000002", deadline: { date: "2026-11-21", daysLeft: 1 }, requestsOpen: 1 }),
    client({ id: "c1", name: "Furra Dardania", nui: "810000001", deadline: { date: "2026-11-20", daysLeft: 0 }, draftsWaiting: 2 }),
    client({ id: "c3", name: "Studio Lumi", nui: "810000003", vatRegistered: false }),
  ];

  it("sorts by adjusted deadline and puts clients without VAT deadlines last", () => {
    expect(filterAndSortClients(clients, "", "all").map(({ id }) => id)).toEqual(["c1", "c2", "c3"]);
  });

  it("searches by name or NUI and filters counts without changing the source", () => {
    expect(filterAndSortClients(clients, "dardania", "all").map(({ id }) => id)).toEqual(["c1"]);
    expect(filterAndSortClients(clients, "810000002", "requests").map(({ id }) => id)).toEqual(["c2"]);
    expect(filterAndSortClients(clients, "", "action").map(({ id }) => id)).toEqual(["c1", "c2"]);
    expect(clients.map(({ id }) => id)).toEqual(["c2", "c1", "c3"]);
  });
});

describe("cross-client today workload", () => {
  const workloads: FirmWorkload[] = [
    {
      company_id: "c-furra",
      company_name: "Furra Dardania",
      role: "accountant",
      drafts_waiting: 2,
      bank_lines_open: 3,
      documents_open: 1,
      requests_open: 4,
      months_open_before: 5,
      next_vat_date: "2026-11-20",
      vat_days_left: -10,
    },
    {
      company_id: "c-market",
      company_name: "Market Fusha",
      role: "admin",
      drafts_waiting: 0,
      bank_lines_open: 0,
      documents_open: 0,
      requests_open: 0,
      months_open_before: 0,
      next_vat_date: "2026-12-20",
      vat_days_left: 10,
    },
  ];

  it("maps actionable workload counts to each client's exact destination", () => {
    const tasks = firmTodayTasks(workloads, t);
    expect(tasks.map(({ companyId, key, href }) => [companyId, key, href])).toEqual([
      ["c-furra", "c-furra:vat", "/vat"],
      ["c-furra", "c-furra:drafts", "/approve"],
      ["c-furra", "c-furra:bank", "/reconciliation"],
      ["c-furra", "c-furra:documents", "/documents"],
      ["c-furra", "c-furra:requests", "/documents"],
      ["c-furra", "c-furra:months", "/periods"],
    ]);
    expect(tasks.every(({ companyName }) => companyName === "Furra Dardania")).toBe(true);
    expect(tasks[1].title).toBe("Draftet që presin miratim: 2");
    expect(firmTodayTasks([workloads[1]], t)).toEqual([]);
  });

  it("uses localized task copy in Albanian and English", () => {
    const english = firmTodayTasks(workloads, (key, vars) => translate("en", key, vars));
    expect(english[0].title).toBe("Next VAT filing deadline");
    expect(english[1].title).toBe("Drafts waiting for approval: 2");
    expect(english[1].action).toBe("Review drafts");
    expect(firmTodayTasks(workloads, t)[1].action).toBe("Shqyrto draftet");
  });
});
