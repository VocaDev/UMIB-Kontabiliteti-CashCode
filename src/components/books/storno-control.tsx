"use client";

// Everything "Storno" on one posted entry of the journal (#154): the button with its confirm dialog,
// or the "reversed" tag with a link to the reversal, or the link back to the original.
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

export function StornoControl({ entry, role, today }: { entry: StornoEntry; role: Role; today: string }) {
  const t = useT();
  const state = stornoState(entry, role);
  return (
    <>
      {entry.reversedBy && (
        <>
          <StatusTag tone="warn">{t("storno.reversed")}</StatusTag>
          <EntryRef text={t("storno.reversedBy", { no: entry.reversedBy.entryNo ?? "" })} entry={entry.reversedBy} />
        </>
      )}
      {entry.reversalOf && <EntryRef text={t("storno.reversalOf", { no: entry.reversalOf.entryNo ?? "" })} entry={entry.reversalOf} />}
      {state === "available" && <span className="ml-auto"><StornoDialog entryId={entry.id} entryNo={entry.entryNo} today={today} /></span>}
      {state === "noRole" && <span className="ml-auto"><Button disabledReason={t("storno.reason.role")}>{t("storno.button")}</Button></span>}
    </>
  );
}

function StornoDialog({ entryId, entryNo, today }: { entryId: string; entryNo: string; today: string }) {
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
      <Button onClick={() => { setError(null); dialog.current?.showModal(); }}>{t("storno.button")}</Button>
      <dialog
        ref={dialog}
        aria-labelledby={`storno-${entryId}`}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-(--r-lg) border border-rule bg-bg p-5 text-ink backdrop:bg-black/40"
      >
        <form onSubmit={submit} className="flex flex-col gap-4">
          <h2 id={`storno-${entryId}`} className="text-base font-semibold">{t("storno.title", { no: entryNo })}</h2>
          <p className="text-sm text-ink-2">{t("storno.explain")}</p>
          <TextField name="date" type="date" required defaultValue={today} label={t("storno.date")} hint={t("storno.dateHint")} />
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
