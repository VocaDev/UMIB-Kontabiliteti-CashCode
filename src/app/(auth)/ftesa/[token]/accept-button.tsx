"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { useT } from "@/components/shell/i18n";
import { Button } from "@/components/ui";
import { acceptAndOpen } from "@/modules/tenancy/accept-actions";
import { inviteErrorKey, type InviteErrorCode } from "@/modules/tenancy/invitations";

export function AcceptButton({ token }: { token: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<InviteErrorCode | null>(null);
  const busy = useRef(false);

  function accept() {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    startTransition(async () => {
      try {
        const result = await acceptAndOpen(token);
        if (result.ok) router.push(result.path);
        else setError(result.code);
      } catch {
        setError("failed");
      } finally {
        busy.current = false;
      }
    });
  }

  return (
    <>
      <Button variant="primary" onClick={accept} disabled={pending} className="min-h-11 w-full">
        {t(pending ? "invite.accept.accepting" : "invite.accept.button")}
      </Button>
      {error && <p role="alert" className="mt-3 rounded-(--r) bg-bad-bg px-3.5 py-3 text-sm text-bad">{t(inviteErrorKey(error))}</p>}
    </>
  );
}
