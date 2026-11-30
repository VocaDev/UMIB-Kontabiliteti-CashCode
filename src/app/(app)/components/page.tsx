"use client";

// Developer page that shows every shared component, light and dark.
// It is not a product screen, so its sample texts are not translated.

import { useState, type ReactNode } from "react";
import {
  Button,
  DataTable,
  Money,
  SelectField,
  StatusTag,
  TextField,
  sumCents,
  type Column,
  type Tone,
} from "../../../components/ui";
import { InputsDemo } from "./InputsDemo";

type Row = {
  id: string;
  doc: string;
  partner: string;
  iso: string;
  date: string;
  debit: string | null;
  credit: string | null;
  status: "posted" | "draft" | "reversed";
};

const ROWS: Row[] = [
  { id: "1", doc: "RK-2026-0187", partner: "Pronat Gashi SH.P.K.", iso: "2026-10-20", date: "20.10.2026", debit: "590.00", credit: null, status: "draft" },
  { id: "2", doc: "RK-2026-0182", partner: "Mulliri Drini SH.P.K.", iso: "2026-10-15", date: "15.10.2026", debit: null, credit: "6120.00", status: "posted" },
  { id: "3", doc: "RK-2026-0180", partner: "Market Fusha", iso: "2026-10-12", date: "12.10.2026", debit: "1240.00", credit: null, status: "posted" },
  { id: "4", doc: "RK-2026-0179", partner: "KEDS", iso: "2026-10-12", date: "12.10.2026", debit: null, credit: "221.48", status: "reversed" },
  { id: "5", doc: "RK-2026-0176", partner: "Hotel Bjeshka SH.P.K.", iso: "2026-10-09", date: "09.10.2026", debit: "1960.50", credit: null, status: "posted" },
];

const TONE: Record<Row["status"], Tone> = { posted: "ok", draft: "neutral", reversed: "warn" };
const STATUS_LABEL: Record<Row["status"], string> = { posted: "Posted", draft: "Draft", reversed: "Reversed" };

const COLUMNS: Column<Row>[] = [
  { key: "doc", header: "Document", render: (r) => r.doc, sortValue: (r) => r.doc },
  { key: "partner", header: "Partner", render: (r) => r.partner, sortValue: (r) => r.partner },
  { key: "date", header: "Date", render: (r) => r.date, sortValue: (r) => r.iso },
  { key: "debit", header: "Debit (€)", align: "right", render: (r) => <Money value={r.debit} />, sortValue: (r) => r.debit ?? "0" },
  { key: "credit", header: "Credit (€)", align: "right", render: (r) => <Money value={r.credit} />, sortValue: (r) => r.credit ?? "0" },
  { key: "status", header: "Status", render: (r) => <StatusTag tone={TONE[r.status]}>{STATUS_LABEL[r.status]}</StatusTag> },
];

const LABELS = {
  empty: "No entries in this view",
  loading: "Loading entries",
  error: "The entries could not be loaded",
  retry: "Try again",
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default function ComponentsPage() {
  const [dark, setDark] = useState(false);
  const [compact, setCompact] = useState(false);
  const [opened, setOpened] = useState<string>("none");

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
  }
  function toggleDensity() {
    const next = !compact;
    setCompact(next);
    document.documentElement.dataset.density = next ? "compact" : "standard";
  }

  const totals = {
    debit: <Money value={sumCents(ROWS.map((r) => r.debit ?? "0"))} double />,
    credit: <Money value={sumCents(ROWS.map((r) => r.credit ?? "0"))} double />,
  };

  return (
    <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-10 px-4 py-6 sm:p-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Kontix UI components</h1>
        <div className="flex gap-2">
          <Button onClick={toggleTheme}>{dark ? "Light theme" : "Dark theme"}</Button>
          <Button onClick={toggleDensity}>{compact ? "Standard rows" : "Compact rows"}</Button>
        </div>
      </header>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary">Post</Button>
          <Button>Save draft</Button>
          <Button variant="danger">Reverse</Button>
          <Button variant="ghost">Cancel</Button>
          <Button variant="primary" disabledReason="Debit and credit differ by 15,00 €">
            Post
          </Button>
        </div>
      </Section>

      <Section title="Status tags">
        <div className="flex flex-wrap gap-2">
          <StatusTag>Neutral</StatusTag>
          <StatusTag tone="ok">Matched</StatusTag>
          <StatusTag tone="warn">Due soon</StatusTag>
          <StatusTag tone="bad">Overdue 42 days</StatusTag>
          <StatusTag tone="info">AI draft</StatusTag>
        </div>
      </Section>

      <Section title="Form fields">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Description" placeholder="Office rent, October" hint="Shown in the journal" />
          <TextField label="NUI" defaultValue="81120" error="The NUI must have 9 digits" />
          <SelectField
            label="VAT rate"
            placeholder="Choose a rate"
            options={[
              { value: "18", label: "18%" },
              { value: "8", label: "8%" },
              { value: "0", label: "Exempt" },
            ]}
          />
          <TextField label="Locked field" defaultValue="Sealed period" disabled />
        </div>
      </Section>

      <Section title="Money">
        <div className="flex flex-wrap items-baseline gap-8 text-lg">
          <Money value="1234.56" />
          <Money value="0.5" />
          <Money value="-18420.35" />
          <Money value="2316.40" double />
          <Money value={null} />
        </div>
      </Section>

      <InputsDemo section={(title, children) => <Section title={title}>{children}</Section>} />

      <Section title="Table: sortable, with keyboard (click it, then J/K, Enter) and a totals row. On a phone it scrolls inside its box">
        <DataTable
          caption="Journal entries"
          columns={COLUMNS}
          rows={ROWS}
          getRowId={(r) => r.id}
          labels={LABELS}
          totals={totals}
          totalsLabel="Total"
          onRowOpen={(r) => setOpened(r.doc)}
          maxHeight="360px"
        />
        <p className="text-xs text-ink-3">Last opened: {opened}</p>
      </Section>

      <Section title="Table states">
        <div className="grid gap-8 lg:grid-cols-3">
          <DataTable caption="Loading" columns={COLUMNS.slice(0, 3)} rows={[]} getRowId={(r) => r.id} labels={LABELS} state="loading" />
          <DataTable caption="Empty" columns={COLUMNS.slice(0, 3)} rows={[]} getRowId={(r) => r.id} labels={LABELS} />
          <DataTable caption="Error" columns={COLUMNS.slice(0, 3)} rows={[]} getRowId={(r) => r.id} labels={LABELS} state="error" onRetry={() => setOpened("retry")} />
        </div>
      </Section>
    </main>
  );
}
