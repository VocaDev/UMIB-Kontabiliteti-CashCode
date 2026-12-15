// "Njerëzit" (#234): the people who have access to a company, name, email, role and since when, and the open
// invitations with Revoke. Its own component, so Cilësimet (#221) can put it in when it merges.
import { serverT, formatDate } from "@/components/business/i18n";
import { List, Row, Section } from "@/components/business/parts";
import type { MessageKey } from "@/components/shell/messages";
import { listInvitations, listMembers } from "@/modules/tenancy/people";
import { RevokeButton } from "./revoke-button";

export async function PeopleList({ db, companyId, canInvite }: {
  db: Parameters<typeof listMembers>[0]; companyId: string; canInvite: boolean;
}) {
  const { t } = await serverT();
  // A failed read shows a message in this section: the rest of the page works without it.
  const read = await Promise.all([
    listMembers(db, companyId),
    canInvite ? listInvitations(db, companyId) : Promise.resolve([]),
  ]).catch((error) => {
    console.error("the people of the company could not be read", error);
    return null;
  });
  if (!read) {
    return (
      <Section title={t("people.title")}>
        <p role="alert" className="text-sm text-bad">{t("people.failed")}</p>
      </Section>
    );
  }
  const [members, invitations] = read;
  const open = invitations.filter((invitation) => invitation.status === "open");
  return (
    <Section title={t("people.title")} count={members.length}>
      <List>
        {members.map((member) => (
          <Row key={member.userId} aside={<span className="text-sm text-ink-2">{t("people.since", { date: formatDate(member.since) })}</span>}>
            <span className="block font-medium wrap-anywhere">{member.name || member.email}</span>
            <span className="block text-sm text-ink-2 wrap-anywhere">{member.name ? `${member.email} · ` : ""}{t(`people.role.${member.role}` as MessageKey)}</span>
          </Row>
        ))}
      </List>
      {open.length > 0 && (
        <>
          <h3 className="mt-6 mb-2 text-sm font-medium text-ink-2">{t("people.open")}</h3>
          <List>
            {open.map((invitation) => (
              <Row key={invitation.id} aside={invitation.canRevoke ? <RevokeButton invitationId={invitation.id} /> : null}>
                <span className="block font-medium wrap-anywhere">{invitation.email}</span>
                <span className="block text-sm text-ink-2">
                  {t(`people.role.${invitation.role}` as MessageKey)} · {t("people.expires", { date: formatDate(invitation.expiresAt) })}
                  {!invitation.canRevoke && invitation.invitedBy ? ` · ${t("people.invitedBy", { name: invitation.invitedBy })}` : ""}
                </span>
              </Row>
            ))}
          </List>
        </>
      )}
    </Section>
  );
}
