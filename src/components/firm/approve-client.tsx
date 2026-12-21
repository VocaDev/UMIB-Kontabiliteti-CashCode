"use client";

// Për miratim (#181), the part that clicks: "Mirato të sigurtat" for one client or for all, with
// "Zhbëj" for 5 seconds before anything is sent, and the draft card (Po / Ndrysho / Jo / Pse?) for
// the drafts that need a decision. The safe drafts go through approve_drafts, which posts each one
// on its own and refuses any draft that isn't safe (KX014) or isn't the user's client (KX006).
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DraftCardView } from "@/components/business/documents-client";
import { DraftNotice } from "@/components/business/draft-notice";
import { Disclosure, LinkButton, PageHeader } from "@/components/business/parts";
import { useI18n } from "@/components/shell/i18n";
import { Button, SelectField, StatusTag, formatDate } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { approveHref, groupDrafts, isBulkSafe, notPostedKey, safeIds, type ApprovalClient } from "@/modules/documents/approval-groups";
import type { DraftCard } from "@/modules/documents";
import { askOwner } from "@/modules/documents/actions";
import { MAX_QUESTION } from "@/modules/documents/schema";
import { approveDrafts } from "@/modules/ledger";
import { UNDO_MS, undoable } from "./undo";

type Outcome = { posted: number; notPosted: number; rejected: number } | { failed: true } | { unknown: true };
type ClientOption = { id: string; name: string };

export function ApproveQueue({ clients, options, selected }: { clients: ApprovalClient[]; options: ClientOption[]; selected?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  // The drafts sent or waiting to be sent: hidden here until the page reads them again.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [waiting, setWaiting] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // Why each draft of the last approval wasn't posted, shown on its row.
  const [problems, setProblems] = useState<ReadonlyMap<string, string>>(new Map());

  const queue = useRef<ReturnType<typeof undoable<string>> | null>(null);
  useEffect(() => {
    const show = (ids: string[]) => setHidden((h) => new Set([...h].filter((id) => !ids.includes(id))));
    const send = async (ids: string[]) => {
      setWaiting(0);
      const result = await approveDrafts({ draftIds: ids }).catch(() => null);
      if (!result || (!result.ok && result.code === "failed")) {
        // The connection dropped or the server failed midway: some may be posted. Read the list again.
        show(ids);
        setOutcome({ unknown: true });
        router.refresh();
        return;
      }
      if (!result.ok) {
        // Refused before anything was posted (signed out, a bad list, a database error for the whole call).
        show(ids);
        setOutcome({ failed: true });
        return;
      }
      // approveDrafts revalidates /approve, so the list read again comes with the answer.
      // A draft rejected meanwhile is gone from the list: it isn't "left in the list" and isn't shown again.
      const left = result.data.notPosted.filter((row) => row.code !== "rejected");
      show(left.map((row) => row.draftId));
      setProblems(new Map(left.map((row) => [row.draftId, row.code])));
      setOutcome({ posted: result.data.posted, notPosted: left.length, rejected: result.data.notPosted.length - left.length });
    };
    queue.current = undoable<string>((ids) => void send(ids));
    // Leaving the page before the 5 seconds end sends nothing: the drafts are still here next time.
    return () => void queue.current?.undo();
  }, [router]);

  const approve = (ids: string[]) => {
    if (!ids.length) return;
    queue.current?.start(ids);
    setHidden((h) => new Set([...h, ...ids]));
    setWaiting(ids.length);
    setOutcome(null);
    setProblems(new Map());
  };
  const undo = () => {
    const back = new Set(queue.current?.undo() ?? []);
    setHidden((h) => new Set([...h].filter((id) => !back.has(id))));
    setWaiting(0);
  };

  const shown = useMemo(
    () => clients
      .filter((client) => !selected || client.id === selected)
      .map((client) => ({ ...client, drafts: client.drafts.filter((draft) => !hidden.has(draft.id)) }))
      .filter((client) => client.drafts.length > 0),
    [clients, selected, hidden],
  );
  const allSafe = safeIds(shown);
  const selectedName = options.find((client) => client.id === selected)?.name;

  return (
    <>
      <PageHeader title={t("nav.approve")} lede={t("approve.lede")}>
        {allSafe.length > 0 && (
          <Button variant="primary" onClick={() => approve(allSafe)}>
            {t(selected ? "approve.safeOfClient" : "approve.safeOfAll", { count: allSafe.length })}
          </Button>
        )}
      </PageHeader>

      {options.length > 1 && (
        <SelectField
          label={t("approve.client")}
          className="max-w-sm"
          value={selected ?? ""}
          onChange={(e) => router.push(approveHref(e.target.value || undefined))}
          options={[{ value: "", label: t("approve.allClients") }, ...options.map((client) => ({ value: client.id, label: client.name }))]}
        />
      )}

      <p role="status" className="mt-4 flex min-h-9 flex-wrap items-center gap-3 text-sm text-ink-2 empty:mt-0 empty:min-h-0">
        {waiting > 0 && (
          <>
            <span>{t("approve.waiting", { count: waiting, seconds: UNDO_MS / 1000 })}</span>
            <Button onClick={undo}>{t("approve.undo")}</Button>
          </>
        )}
        {outcome && "unknown" in outcome && <span className="text-bad">{t("approve.unknown")}</span>}
        {outcome && "failed" in outcome && <span className="text-bad">{t("approve.failed")}</span>}
        {outcome && "posted" in outcome && (
          <span>
            {t("approve.posted", { count: outcome.posted })}
            {outcome.notPosted > 0 && ` ${t("approve.notPosted", { count: outcome.notPosted })}`}
            {outcome.rejected > 0 && ` ${t("approve.rejectedMeanwhile", { count: outcome.rejected })}`}
          </span>
        )}
      </p>

      <DraftNotice />
      {shown.length === 0 && (
        <p className="mt-6 text-sm text-ink-2">
          {selectedName ? t("approve.emptyClient", { client: selectedName }) : t(clients.length ? "approve.allDone" : "approve.empty")}
        </p>
      )}
      {shown.map((client) => <ClientDrafts key={client.id} client={client} filter={selected} problems={problems} onApprove={approve} />)}
    </>
  );
}

function ClientDrafts({ client, filter, problems, onApprove }: {
  client: ApprovalClient; filter?: string; problems: ReadonlyMap<string, string>; onApprove: (ids: string[]) => void;
}) {
  const { t } = useI18n();
  const groups = groupDrafts(client.drafts);
  const safe = safeIds([client]);
  const headingId = `client-${client.id}`;
  return (
    <section aria-labelledby={headingId} className="mt-10 min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id={headingId} className="flex min-w-0 items-center gap-2 text-[15px] font-semibold">
          <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: client.color }} aria-hidden="true" />
          <span className="wrap-anywhere">{client.name}</span>
          <span className="font-normal text-ink-3">{t("approve.count", { count: client.drafts.length })}</span>
        </h2>
        {safe.length > 0 && <Button onClick={() => onApprove(safe)}>{t("approve.safeOfOne", { count: safe.length })}</Button>}
      </div>

      {groups.safe.length > 0 && (
        <Group title={t("approve.group.safe")}>
          {groups.safe.map((draft) => isBulkSafe(draft)
            ? <SafeRow key={draft.id} draft={draft} filter={filter} problem={problems.get(draft.id)} onApprove={onApprove} />
            // A warning, or a check that couldn't run: the full card, read and answered one by one.
            : <DraftCardView key={draft.id} draft={draft} canPost changeLink={false}><OpenLink id={draft.id} filter={filter} />
              {draft.checkFailed && <CheckFailed />}<NotPosted code={problems.get(draft.id)} /></DraftCardView>)}
        </Group>
      )}
      {groups.decide.length > 0 && (
        <Group title={t("approve.group.decide")}>
          {groups.decide.map((draft) => <DraftCardView key={draft.id} draft={draft} canPost changeLink={false}>
            <OpenLink id={draft.id} filter={filter} /><NotPosted code={problems.get(draft.id)} /></DraftCardView>)}
        </Group>
      )}
      {groups.ask_owner.length > 0 && (
        <Group title={t("approve.group.askOwner")}>
          {groups.ask_owner.map((draft) => <DraftCardView key={draft.id} draft={draft} canPost changeLink={false}>
            <OpenLink id={draft.id} filter={filter} /><NotPosted code={problems.get(draft.id)} /></DraftCardView>)}
        </Group>
      )}
    </section>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-4">
      <h3 className="mb-2 text-sm font-medium text-ink-2">{title}</h3>
      <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule">{children}</ul>
    </div>
  );
}

/** A safe draft: the AI's proposal, the amount, "Pse?" and "Mirato" (with the same 5 seconds to undo). */
function SafeRow({ draft, filter, problem, onApprove }: {
  draft: DraftCard; filter?: string; problem?: string; onApprove: (ids: string[]) => void;
}) {
  const { t } = useI18n();
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3.5">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-medium wrap-anywhere">{draft.partnerName}</p>
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
          <span className="tabular-nums">{formatMoney(draft.amount)} €</span>
          <span>{formatDate(draft.entryDate)}</span>
          <StatusTag tone="ok">{t("approve.tag.safe")}</StatusTag>
        </p>
        {problem && <p className="mt-1"><NotPosted code={problem} /></p>}
        <Disclosure label={t("business.why")}>
          {draft.reason || t("approve.noReason")}
          {draft.confidence !== null && <span className="mt-1 block">{t("business.why.score", { value: draft.confidence })}</span>}
        </Disclosure>
      </div>
      <div className="flex flex-wrap gap-2">
        <OpenLink id={draft.id} filter={filter} />
        <Button onClick={() => onApprove([draft.id])} disabledReason={draft.hasLines ? undefined : t("business.documents.draft.noLines")} disabled={!draft.hasLines}>
          {t("approve.one")}
        </Button>
      </div>
    </li>
  );
}

/** "Hap": the document and the draft side by side. */
function OpenLink({ id, filter }: { id: string; filter?: string }) {
  const { t } = useI18n();
  return <LinkButton href={approveHref(filter, id)}>{t("approve.open")}</LinkButton>;
}

type AskState = "closed" | "open" | "sending" | "sent" | "notAllowed" | "tooMany" | "asked" | "failed";

/**
 * "Pyet pronarin": a question about the draft to the client's owner (#389). The owner sees it on the CEO's home
 * and answers in words or with a document; the answer shows on the draft, which keeps waiting here. One question
 * waits at a time, so with `waiting` there is nothing to ask.
 */
export function AskOwner({ draftId, question, waiting }: { draftId: string; question: string; waiting: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [state, setState] = useState<AskState>("closed");
  const [note, setNote] = useState(question);
  const send = async () => {
    setState("sending");
    const result = await askOwner({ draftId, note }).catch(() => null);
    setState(result?.ok ? "sent" : result?.code === "notAllowed" || result?.code === "tooMany" ? result.code : result?.code === "closed" ? "asked" : "failed");
    // The question then shows on the draft beside it.
    if (result?.ok) router.refresh();
  };
  if (state === "closed") return waiting ? null : <Button className="mt-4" onClick={() => setState("open")}>{t("approve.ask")}</Button>;
  if (state === "sent") return <p role="status" className="mt-4 text-sm text-ink-2">{t("approve.ask.sent")}</p>;
  if (waiting) return null;
  return (
    <div className="mt-4">
      <label htmlFor="ask-owner" className="text-sm font-medium">{t("approve.ask.label")}</label>
      <textarea id="ask-owner" value={note} maxLength={MAX_QUESTION} rows={3} onChange={(e) => setNote(e.target.value)}
        className="mt-1 block w-full rounded-(--r) border border-rule bg-bg p-2 text-sm" />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button disabled={state === "sending" || !note.trim()} onClick={() => void send()}>
          {state === "sending" ? t("approve.ask.sending") : t("approve.ask.send")}
        </Button>
        <Button onClick={() => setState("closed")}>{t("approve.ask.cancel")}</Button>
      </div>
      {(state === "failed" || state === "notAllowed" || state === "tooMany" || state === "asked") && (
        <p role="alert" className="mt-2 text-sm text-bad">{t(`approve.ask.${state}`)}</p>
      )}
    </div>
  );
}

export function CheckFailed() {
  const { t } = useI18n();
  return <span className="text-sm text-warn">{t("approve.checkFailed")}</span>;
}

/** Why the last approval left this draft out, on its own row or card (KX014 moves it to "Kërkojnë vendimin tuaj"). */
function NotPosted({ code }: { code?: string }) {
  const { t } = useI18n();
  if (!code) return null;
  return <span role="alert" className="text-sm text-bad">{t("approve.notPostedBecause", { reason: t(notPostedKey(code)) })}</span>;
}
