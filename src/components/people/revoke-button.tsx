"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { useT } from "@/components/shell/i18n";
import { Button } from "@/components/ui";
import { revokeInvitation } from "@/modules/tenancy/invite-actions";
import { inviteErrorKey, type InviteErrorCode } from "@/modules/tenancy/invitations";

export function RevokeButton({ invitationId }: { invitationId: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<InviteErrorCode | null>(null);
  const busy = useRef(false);

  function revoke() {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    startTransition(async () => {
      try {
        const result = await revokeInvitation(invitationId);
        if (result.ok) router.refresh();
        else setError(result.code);
      } catch {
        setError("failed");
      } finally {
        busy.current = false;
      }
    });
  }

  return (
    <span>
      <Button variant="ghost" onClick={revoke} disabled={pending} className="min-h-11">{t("people.revoke")}</Button>
      {error && <span role="alert" className="ml-2 text-sm text-bad">{t(inviteErrorKey(error))}</span>}
    </span>
  );
}
