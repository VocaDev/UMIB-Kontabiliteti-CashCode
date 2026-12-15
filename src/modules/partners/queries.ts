import { toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import { getPostingAccounts } from "../ledger/queries";
import { periodEnd, periodKey, periodStart } from "../periods/calendar";
import type { PeriodContext } from "../periods/queries";
import type { CompanyContext } from "../tenancy/queries";
import { isPartnerId, type PartnerFields } from "./schema";

export function getPartners({ db, company }: CompanyContext) {
  return readRows<PartnerFields & { id: string }>((from, to) => db.from("partners")
    .select("id,name,nui,kind").eq("company_id", company.id).order("name").order("id")
    .range(from, to).overrideTypes<(PartnerFields & { id: string })[], { merge: false }>());
}

type PartnerLine = { partner_id: string | null; account_id: string; debit: string; credit: string; partner: { name: string } | null };

export async function getPartnerBalances(context: PeriodContext, partnerId?: string) {
  const { db, company, period, periods } = context;
  const posting = await getPostingAccounts(context);
  const ar = posting.get("receivables");
  const ap = posting.get("payables");
  const accountIds = [ar, ap].filter((id) => id !== undefined);
  const receivables = ar ? new Map<string, PartnerBalance>() : null;
  const payables = ap ? new Map<string, PartnerBalance>() : null;
  // Include opening entries and unpaid invoices from all earlier periods, even sealed ones.
  const firstPeriod = periods.reduce((first, candidate) => periodKey(candidate) < periodKey(first) ? candidate : first, period);
  const query = db.from("journal_lines")
    .select("partner_id,account_id,debit::text,credit::text,partner:partners(name),journal_entries!inner(entry_date)")
    .eq("company_id", company.id).in("account_id", accountIds)
    .gte("journal_entries.entry_date", periodStart(firstPeriod))
    .lte("journal_entries.entry_date", periodEnd(period)).order("id");
  if (partnerId) query.eq("partner_id", partnerId);
  const rows = accountIds.length ? await readRows<PartnerLine>((from, to) => query.range(from, to).overrideTypes<PartnerLine[], { merge: false }>()) : [];
  let unattributed = false;
  // What is owed on the payables account with no supplier on the line (#214): old AI bills, mostly.
  let unattributedPayables = BigInt(0);
  for (const line of rows) {
    if (!line.partner_id || !line.partner) {
      unattributed = true;
      if (line.account_id === ap) unattributedPayables += toCents(line.credit) - toCents(line.debit);
      continue;
    }
    const isReceivable = line.account_id === ar;
    const balances = isReceivable ? receivables! : payables!;
    const debit = toCents(line.debit);
    const credit = toCents(line.credit);
    const balance = balances.get(line.partner_id) ?? { partnerId: line.partner_id, partnerName: line.partner.name, amountOpen: BigInt(0) };
    balance.amountOpen += isReceivable ? debit - credit : credit - debit;
    balances.set(line.partner_id, balance);
  }
  return { receivables, payables, unattributed, unattributedPayables };
}

export type PartnerBalance = { partnerId: string; partnerName: string; amountOpen: bigint };

export function outstanding(balances: Map<string, PartnerBalance> | null) {
  return balances && [...balances.values()].filter((row) => row.amountOpen > BigInt(0))
    .sort((a, b) => a.amountOpen === b.amountOpen ? a.partnerName.localeCompare(b.partnerName) : a.amountOpen > b.amountOpen ? -1 : 1);
}

/** The payables to show, plus one "Pa furnitor" row for what is owed without a supplier, so the list adds up to 4010. */
export function withUnattributed(rows: PartnerBalance[] | null, amount: bigint, label: string) {
  if (rows === null || amount <= BigInt(0)) return rows;
  return [...rows, { partnerId: "unattributed", partnerName: label, amountOpen: amount }];
}

export async function getPartner({ db, company }: CompanyContext, partnerId: string) {
  if (!isPartnerId(partnerId)) return null;
  const { data, error } = await db.from("partners").select("id,name,kind,nui").eq("company_id", company.id).eq("id", partnerId).maybeSingle();
  if (error) throw error;
  return data;
}
