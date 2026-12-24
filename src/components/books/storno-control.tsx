"use client";

// Everything "Storno" on one posted entry of the journal (#154): the button with its confirm dialog,
// and the "reversed" tag with a link to the reversal, or the link back to the original.
// The server action posts as the signed-in user; the database refuses a closed month, a second Storno
// and a role that can't post. Relative imports, so vitest can load this file (it has no "@/" alias).
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { errorMessageKey, reverseEntry } from "../../modules/ledger";
import { stornoState, type Role } from "../../modules/ledger/storno";
import { useT } from "../shell/i18n";
import { Button, StatusTag, TextField } from "../ui";

type Ref = { id: string; entryNo: string | null; onPage: boolean };
export type StornoEntry = { id: string; entryNo: string; source: string; reversedBy: Ref | null; reversalOf: Ref | null };

/** A link to another entry of the journal, only when that entry is on this page. */
function EntryRef({ text, entry }: { text: string; entry: Ref }) {
  return entry.onPage
    ? <a href={`#entry-${entry.id}`} className="text-link underline">{text}</a>
    : <span className="text-ink-2">{text}</span>;
}

/** What reversed this entry, or what it reverses. Nothing for an ordinary entry. */
export function StornoRefs({ entry }: { entry: StornoEntry }) {
  const t = useT();
  if (!entry.reversedBy && !entry.reversalOf) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pb-2 pl-9 text-[13px] lg:pl-[17.5rem]">
      {entry.reversedBy && (
        <>
          <StatusTag tone="warn">{t("storno.reversed")}</StatusTag>
          <EntryRef text={t("storno.reversedBy", { no: entry.reversedBy.entryNo ?? "" })} entry={entry.reversedBy} />
        </>
      )}
      {entry.reversalOf && <EntryRef text={t("storno.reversalOf", { no: entry.reversalOf.entryNo ?? "" })} entry={entry.reversalOf} />}
    </div>
  );
}

export function StornoControl({ entry, role, date }: {
  entry: StornoEntry; role: Role;
  /** The date the dialog starts with: the entry's own while its month is open, so the mistake disappears from that month. */
  date: string;
}) {
  const t = useT();
  const state = stornoState(entry, role);
  if (state === "available") return <StornoDialog entryId={entry.id} entryNo={entry.entryNo} date={date} />;
  // The reason is read out and shows on hover; written beside the button it would cover the row's figures.
  if (state === "noRole") return <span title={t("storno.reason.role")}><Button variant="ghost" disabled aria-label={`${t("storno.button")}. ${t("storno.reason.role")}`}>{t("storno.button")}</Button></span>;
  return null;
}

function StornoDialog({ entryId, entryNo, date }: { entryId: string; entryNo: string; date: string }) {
  const t = useT();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    start(async () => {
      const result = await reverseEntry({ entryId, entryDate: data.get("date"), reason: data.get("reason") });
      if (result.ok) {
        setError(null);
        form.reset();
        dialog.current?.close();
        router.refresh();
      } else {
        // KX010 on a Storno means "already reversed", not "already posted".
        setError(t(result.code === "KX010" ? "storno.error.KX010" : errorMessageKey(result.code)));
      }
    });
  }

  return (
    <>
      <Button variant="ghost" onClick={() => { setError(null); dialog.current?.showModal(); }}>{t("storno.button")}</Button>
      <dialog
        ref={dialog}
        aria-labelledby={`storno-${entryId}`}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-(--r-lg) border border-rule bg-bg p-5 text-ink backdrop:bg-black/40"
      >
        <form onSubmit={submit} className="flex flex-col gap-4">
          <h2 id={`storno-${entryId}`} className="text-base font-semibold">{t("storno.title", { no: entryNo })}</h2>
          <p className="text-sm text-ink-2">{t("storno.explain")}</p>
          <TextField name="date" type="date" required defaultValue={date} label={t("storno.date")} hint={t("storno.dateHint")} />
          <TextField name="reason" required maxLength={200} autoComplete="off" label={t("storno.reason")} hint={t("storno.reasonHint")} />
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => dialog.current?.close()}>{t("storno.cancel")}</Button>
            <Button type="submit" variant="primary" disabled={pending}>{pending ? t("storno.saving") : t("storno.confirm")}</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
