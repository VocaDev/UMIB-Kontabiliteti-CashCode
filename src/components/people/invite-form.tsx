"use client";

// "Fto kontabilistin" / "Fto klientin" (#234): an email and a role. The link always shows with a Copy button,
// and the screen never says whether an email went (#280: that would tell who has an account).
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { useT } from "@/components/shell/i18n";
import type { MessageKey } from "@/components/shell/messages";
import { Button, SelectField, TextField } from "@/components/ui";
import { inviteMember } from "@/modules/tenancy/invite-actions";
import { inviteErrorKey, type InviteErrorCode, type InviteRole } from "@/modules/tenancy/invitations";

export function InviteForm({ companyId, roles }: { companyId: string; roles: readonly InviteRole[] }) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [sent, setSent] = useState<{ link: string; email: string } | null>(null);
  const [error, setError] = useState<InviteErrorCode | null>(null);
  const [copied, setCopied] = useState(false);
  const busy = useRef(false);
  if (roles.length === 0) return null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const element = event.currentTarget;
    const input = new FormData(element);
    const email = String(input.get("email") ?? "");
    busy.current = true;
    setError(null);
    setSent(null);
    setCopied(false);
    startTransition(async () => {
      try {
        const result = await inviteMember({ companyId, email, role: roles.length === 1 ? roles[0] : input.get("role") });
        if (result.ok) {
          setSent({ ...result.data, email });
          element.reset();
          // The new invitation shows in the list of open ones under the form.
          router.refresh();
        } else setError(result.code);
      } catch {
        setError("failed");
      } finally {
        busy.current = false;
      }
    });
  }

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="max-w-xl">
      <form onSubmit={submit}>
        <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <TextField name="email" type="email" label={t("people.invite.email")} autoComplete="off" inputMode="email" required />
          {roles.length > 1 && (
            <SelectField name="role" label={t("people.invite.role")} defaultValue={roles[0]}
              options={roles.map((role) => ({ value: role, label: t(`people.role.${role}` as MessageKey) }))} />
          )}
          <div className="sm:col-span-2">
            <Button type="submit" variant="primary">{t(pending ? "people.invite.sending" : "people.invite.send")}</Button>
          </div>
        </fieldset>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-bad">{t(inviteErrorKey(error))}</p>}
      {sent && (
        <div role="status" className="mt-3 rounded-(--r) border border-rule-2 p-3 text-sm">
          <p>{t("people.invite.copyIt", { email: sent.email })}</p>
          <p className="mt-2 break-all font-mono text-[13px] text-ink-2">{sent.link}</p>
          <Button variant="soft" className="mt-2 min-h-11" onClick={() => copy(sent.link)}>
            {t(copied ? "people.invite.copied" : "people.invite.copy")}
          </Button>
        </div>
      )}
    </div>
  );
}
