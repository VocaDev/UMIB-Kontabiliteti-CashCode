import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { translate, type Lang } from "../shell/messages";
import type { FirmTodayTask } from "./workload";

const navigation = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: (href: string) => navigation.calls.push(`navigate:${href}`),
    refresh: () => navigation.calls.push("refresh"),
  }),
}));
vi.mock("@/components/shell/i18n", async () => import("../shell/i18n"));
vi.mock("@/components/shell/open-client", async () => import("../shell/open-client"));
vi.mock("@/components/ui", async () => import("../ui"));
vi.mock("@/components/business/parts", () => ({
  List: ({ children }: { children: React.ReactNode }) => <ul>{children}</ul>,
  Row: ({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) =>
    <li>{children}{aside}</li>,
  Section: ({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) =>
    <section><h2>{title} {count}</h2>{children}</section>,
}));

const { I18nProvider } = await import("../shell/i18n");
const { navigateToTodayTask, TodayWorkloadList } = await import("./today-workload-list");
const { OpenClientContext, useOpenClient } = await import("../shell/open-client");

const task: FirmTodayTask = {
  key: "c-furra:drafts",
  companyId: "c-furra",
  companyName: "Furra Dardania",
  title: "Drafts waiting for approval: 2",
  text: "Review and approve drafts before anything is posted.",
  when: "No deadline",
  href: "/approve",
  action: "Review drafts",
};

function renderList(lang: Lang, tasks: FirmTodayTask[]) {
  return renderToStaticMarkup(
    <I18nProvider initialLang={lang}>
      <OpenClientContext value={() => {}}>
        <TodayWorkloadList tasks={tasks} />
      </OpenClientContext>
    </I18nProvider>,
  );
}

describe("cross-client today list", () => {
  it("renders client-specific tasks and the localized empty state", () => {
    const english = renderList("en", [task]);
    expect(english).toContain("Needs action across clients");
    expect(english).toContain("Furra Dardania");
    expect(english).toContain(task.title);
    expect(english).toContain(task.action);
    expect(renderList("en", [])).toContain(translate("en", "firm.today.real.noFirmTasks"));

    const albanian = renderList("sq", []);
    expect(albanian).toContain("Punë për t&#x27;u kryer në të gjithë klientët");
    expect(albanian).toContain("Sot nuk ka punë për t&#x27;u kryer në asnjë klient.");
  });

  it("switches to the task's client before navigating to its exact destination", () => {
    navigation.calls.length = 0;
    function Probe() {
      navigateToTodayTask(task, useOpenClient());
      return null;
    }
    renderToStaticMarkup(
      <I18nProvider initialLang="en">
        <OpenClientContext value={(clientId) => navigation.calls.push(`select:${clientId}`)}>
          <Probe />
        </OpenClientContext>
      </I18nProvider>,
    );
    expect(navigation.calls).toEqual(["select:c-furra", "navigate:/approve", "refresh"]);
  });
});
