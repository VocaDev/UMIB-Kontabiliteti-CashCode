"use client";

// The import screen (#124): choose the file, the job reads it, the preview shows the rows and
// the errors, then "Konfirmo" or "Anulo". Nothing is saved without the confirmation, and
// nothing is posted: confirm_import only adds bank lines or accounts.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
// Relative imports, so the render test can load this file (vitest has no "@/" alias).
import { createClient } from "../../lib/supabase/client";
import { cancelImport, confirmImport, finishUpload, readImport, startImport } from "../../modules/io/actions";
import { IMPORT_MAX_BYTES } from "../../modules/io/schema";
import { asCsvFile } from "../../modules/io/xlsx-to-csv";
import { rawText } from "../../modules/io/parser-shape";
import type { ActionResult, BankAccountOption, BatchView, ImportKind, ImportRow, IoErrorCode } from "../../modules/io/types";
import { useT } from "../shell/i18n";
import type { MessageKey } from "../shell/messages";
import { Button, DataTable, Money, SelectField, formatDate, type Column } from "../ui";
import { StatementGuide } from "./statement-guide";

type Step = "choose" | "sending" | "reading" | "preview" | "confirmed" | "cancelled";

type ImportFlowProps = {
  kind: ImportKind;
  companyId: string;
  /** For a bank statement: the accounts to choose from. */
  bankAccounts?: BankAccountOption[];
  /** Where "Kthehu" goes. */
  backHref: string;
};

// The codes of the parser (services/ai/kontix_ai/imports, #138) that have their own text.
// Any other code gets the general one, so a new code never shows a missing text.
const ROW_ERRORS = [
  "bad_date", "bad_amount", "missing_amount", "zero_amount", "negative_amount", "both_in_out", "bad_currency", "mixed_currency", "bad_balance",
  "balance_mismatch", "duplicate_row", "missing_code", "bad_account_code", "missing_name", "name_too_long", "bad_type", "bad_parent", "bad_nui", "unknown_opening_account", "unknown_opening_partner", "unbalanced_opening",
];
const REFUSED = ["bad_header", "bad_csv", "empty_file", "no_rows", "unsupported_file", "file_too_large", "too_many_rows", "formula_refused"];
const known = (list: string[], code: string | null) => (code && list.includes(code) ? code : "other");

const POLL_MS = 2000;
const POLL_LIMIT = 60; // 2 minutes: the worker may wake up from sleep first.
const ERRORS_SHOWN = 50; // a broken file can have thousands of bad rows

export function ImportFlow({ kind, companyId, bankAccounts = [], backHref }: ImportFlowProps) {
  const t = useT();
  const fileInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>("choose");
  const [bankAccountId, setBankAccountId] = useState(bankAccounts.length === 1 ? bankAccounts[0].id : "");
  const [file, setFile] = useState<File | null>(null);
  const [batch, setBatch] = useState<BatchView | null>(null);
  const [error, setError] = useState<IoErrorCode | null>(null);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(0);

  const target = (batchId: string) => ({ companyId, batchId });

  // While the job reads the file, ask again every 2 seconds.
  useEffect(() => {
    if (step !== "reading" || !batch) return;
    let left = POLL_LIMIT;
    const timer = setInterval(async () => {
      try {
        const read = await readImport(target(batch.id));
        if (!read.ok) throw new Error(read.code);
        if (read.data.status !== "reading" && read.data.status !== "uploading") {
          setBatch(read.data);
          setStep("preview");
        } else if (--left <= 0) {
          setError("failed");
          setStep("choose");
        }
      } catch {
        setError("failed");
        setStep("choose");
      }
    }, POLL_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per batch while reading
  }, [step, batch?.id]);

  async function send() {
    if (!file) return;
    setStep("sending");
    setError(null);
    const fail = (code: IoErrorCode) => {
      setError(code);
      setStep("choose");
    };
    try {
      if (file.size > IMPORT_MAX_BYTES) return fail("fileSize");
      // An Excel statement becomes CSV here, in the browser: the job reads CSV only.
      const sent = await asCsvFile(file).catch(() => null);
      if (!sent) return fail("excel");
      const started = await startImport({ companyId, kind, bankAccountId: kind === "bank_statement" ? bankAccountId : null, fileName: sent.name, sizeBytes: sent.size });
      if (!started.ok) return fail(started.code);
      const { batchId, path } = started.data;
      // The file goes straight to the private bucket: admins and accountants upload to {companyId}/{batchId}.
      const { error: stored } = await createClient().storage.from("imports").upload(path, sent, { contentType: "text/csv", upsert: false });
      if (stored) return fail("failed");
      const queued = await finishUpload(target(batchId));
      if (!queued.ok) return fail(queued.code);
      const read = await readImport(target(batchId));
      if (!read.ok) return fail(read.code);
      setBatch(read.data);
      setStep(read.data.status === "reading" || read.data.status === "uploading" ? "reading" : "preview");
    } catch {
      fail("failed");
    }
  }

  async function finish<T>(action: (input: unknown) => Promise<ActionResult<T>>, done: (data: T) => void) {
    if (!batch) return;
    setBusy(true);
    setError(null);
    try {
      const result = await action(target(batch.id));
      if (result.ok) done(result.data);
      else setError(result.code);
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }

  const confirm = () =>
    finish(confirmImport, (data) => {
      setAdded(data.added);
      setStep("confirmed");
    });
  const cancel = () => finish(cancelImport, () => setStep("cancelled"));

  function again() {
    setStep("choose");
    setBatch(null);
    setFile(null);
    setError(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  const errorLine = error && (
    <p role="alert" className="text-sm text-bad">
      {t(`io.error.${error}` as MessageKey)}
    </p>
  );

  if (step === "confirmed" || step === "cancelled") {
    return (
      <div role="status" className={`flex flex-col items-start gap-3 rounded-(--r-lg) p-4 ${step === "confirmed" ? "bg-ok-bg" : "bg-info-bg"}`}>
        <p className={`font-medium ${step === "confirmed" ? "text-ok" : ""}`}>
          {step === "confirmed" ? t(`io.confirmed.${kind}`, { count: added }) : t("io.cancelled")}
        </p>
        {/* confirm_import skips a line or an account that is already there. */}
        {step === "confirmed" && batch && batch.rows.length > added && <p className="text-sm">{t("io.skipped", { count: batch.rows.length - added })}</p>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={again}>{t("io.another")}</Button>
          <Link href={backHref} className="inline-flex h-9 items-center rounded-(--r) px-3.5 text-sm font-medium text-ink-2 hover:bg-hover">
            {t("io.back")}
          </Link>
        </div>
      </div>
    );
  }

  if ((step === "preview" || step === "reading") && batch) {
    return <ImportPreview batch={batch} reading={step === "reading"} busy={busy} errorLine={errorLine} onConfirm={confirm} onCancel={cancel} onAgain={again} />;
  }

  const blocked = kind === "bank_statement" && !bankAccountId ? t("io.blocked.account") : !file ? t("io.blocked.file") : undefined;
  return (
    <div className="flex max-w-md flex-col gap-5">
      {kind === "bank_statement" && <StatementGuide />}
      {kind === "bank_statement" && (
        <SelectField
          label={t("io.bankAccount")}
          placeholder={t("io.pick")}
          value={bankAccountId}
          onChange={(e) => setBankAccountId(e.target.value)}
          options={bankAccounts.map((a) => ({ value: a.id, label: a.label }))}
        />
      )}
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-ink-2">{t("io.file")}</span>
        {/* Our own button: the browser's file button can't be translated. */}
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <Button onClick={() => fileInput.current?.click()} aria-describedby="import-file-hint">
            {t("io.chooseFile")}
          </Button>
          <span className="min-w-0 truncate text-sm">{file ? file.name : t("io.noFile")}</span>
        </div>
        <input ref={fileInput} type="file" accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <p id="import-file-hint" className="text-xs text-ink-3">
          {t(`io.fileHint.${kind}`)}
        </p>
      </div>
      <div className="flex flex-col items-start gap-2">
        <Button variant="primary" onClick={send} disabled={step === "sending"} disabledReason={step === "sending" ? undefined : blocked}>
          {step === "sending" ? t("io.sending") : t("io.read")}
        </Button>
        {errorLine}
      </div>
    </div>
  );
}

export function ImportPreview({
  batch,
  reading,
  busy,
  errorLine,
  onConfirm,
  onCancel,
  onAgain,
}: {
  batch: BatchView;
  reading: boolean;
  busy: boolean;
  errorLine: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
  onAgain: () => void;
}) {
  const t = useT();
  if (reading) {
    return (
      <p role="status" className="text-ink-2">
        {t("io.reading", { file: batch.fileName })}
      </p>
    );
  }
  if (batch.status === "failed") {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="rounded-(--r) bg-bad-bg px-3 py-2 text-sm text-bad">
          {t("io.refused", { file: batch.fileName })} {t(`io.refusedCode.${known(REFUSED, batch.failureCode)}` as MessageKey)}
        </p>
        <Button onClick={onAgain}>{t("io.tryAnother")}</Button>
      </div>
    );
  }

  const bank = batch.kind === "bank_statement";
  const columns: Column<ImportRow>[] = bank
    ? [
        { key: "date", header: t("io.col.date"), render: (r) => formatDate(r.fields.booking_date ?? "") },
        { key: "description", header: t("io.col.description"), render: (r) => r.fields.description || r.fields.counterparty },
        { key: "amount", header: t("io.col.amount"), align: "right", render: (r) => <Money value={r.fields.amount} /> },
        { key: "balance", header: t("io.col.balance"), align: "right", render: (r) => <Money value={r.fields.balance} /> },
      ]
    : batch.kind === "opening_balances" ? [
        { key: "row", header: t("io.opening.row"), render: (r) => r.rowNo },
        { key: "code", header: t("io.col.code"), render: (r) => r.fields.code },
        { key: "debit", header: t("books.debit"), align: "right", render: (r) => <Money value={r.fields.debit} /> },
        { key: "credit", header: t("books.credit"), align: "right", render: (r) => <Money value={r.fields.credit} /> },
        { key: "partner", header: t("export.partner"), render: (r) => r.fields.partner_nui ?? "–" },
      ] : [
        { key: "code", header: t("io.col.code"), render: (r) => <span className="tabular-nums">{r.fields.code}</span> },
        { key: "name", header: t("io.col.name"), render: (r) => r.fields.name_sq },
        { key: "type", header: t("io.col.type"), render: (r) => t(`books.type.${r.fields.type}` as MessageKey) },
      ];
  const s = batch.summary;
  const errors = batch.errors.length;
  // confirm_import needs the opening and closing balance, so a statement without them can't be saved.
  const noBalance = bank && (s?.openingBalance == null || s.closingBalance == null);
  const blocked = errors ? t("io.blocked.errors", { count: errors }) : batch.rows.length === 0 ? t("io.noRows") : noBalance ? t("io.blocked.noBalance") : undefined;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="font-medium">{t("io.summary", { file: batch.fileName, rows: batch.rows.length, errors })}</p>
        {bank && s && (
          <p className="text-sm text-ink-2">
            {s.fromDate && s.toDate ? t("io.period", { from: formatDate(s.fromDate), to: formatDate(s.toDate) }) : null}{" "}
            {s.openingBalance !== null && s.closingBalance !== null && (
              <>
                {t("io.balances")} <Money value={s.openingBalance} /> → <Money value={s.closingBalance} /> {s.currency}
              </>
            )}
          </p>
        )}
      </div>

      {errors > 0 && (
        <section aria-labelledby="import-errors" className="rounded-(--r-lg) bg-bad-bg p-4">
          <h2 id="import-errors" className="font-medium text-bad">
            {t("io.errorsTitle", { count: errors })}
          </h2>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {batch.errors.slice(0, ERRORS_SHOWN).map((e, i) => (
              <li key={`${e.rowNo}-${i}`}>
                {e.rowNo > 0 ? t("io.errorRow", { row: e.rowNo }) : t("io.file")} {t(`io.rowError.${known(ROW_ERRORS, e.code)}` as MessageKey)}
                {rawText(e) && <span className="text-ink-2"> («{rawText(e)}»)</span>}
              </li>
            ))}
          </ul>
          {errors > ERRORS_SHOWN && <p className="mt-2 text-sm">{t("io.moreErrors", { count: errors - ERRORS_SHOWN })}</p>}
        </section>
      )}

      <DataTable
        caption={batch.fileName}
        columns={columns}
        rows={batch.rows}
        getRowId={(r) => String(r.rowNo)}
        labels={{ empty: t("io.noRows"), loading: t("io.sending"), error: t("io.error.failed"), retry: t("io.tryAnother") }}
        maxHeight="420px"
      />

      <div className="flex flex-col items-start gap-2">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            onClick={onConfirm}
            disabled={busy}
            disabledReason={blocked}
          >
            {t("io.confirm")}
          </Button>
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            {t("io.cancel")}
          </Button>
        </div>
        <p className="text-xs text-ink-3">{t(`io.confirmNote.${batch.kind}`)}</p>
        {errorLine}
      </div>
    </div>
  );
}
