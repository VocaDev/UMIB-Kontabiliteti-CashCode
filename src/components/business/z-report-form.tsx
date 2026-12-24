"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoneyField, Button, Money } from "../ui";
import { CONTROL } from "../ui/Field";
import { useI18n } from "../shell/i18n";
import { moneyLabels } from "../ledger/draft-form";
import { toCents } from "../../lib/money";
import { normalized, RATE_CODES, zPreview, type ReadZ, type ZInput } from "../../modules/z-reports/calc";
import type { zReportData } from "../../modules/z-reports/queries";
import { bookZReport } from "../../modules/z-reports/actions";
import { errorMessageKey, type LedgerErrorCode } from "../../modules/ledger/errors";

const field = `${CONTROL} mt-1.5 block border-input text-sm font-normal`;
type Data = Awaited<ReturnType<typeof zReportData>>;
/** `read` is what the AI read on a photo (#330): the person checks it, adds how it was paid, and goes back to `backHref`. */
export function ZReportForm({ companyId, registered, today, data, read, backHref }: { companyId:string; registered:boolean; today:string; data:Data; read?:ReadZ; backHref?:string }) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [date,setDate]=useState(read?.date ?? today);
  const [cash,setCash]=useState<string|null>(null);
  const [card,setCard]=useState<string|null>(null);
  const [gross,setGross]=useState<Record<string,string|null>>(read?.gross ?? {});
  const [revenueId,setRevenueId]=useState(data.revenue[0]?.id ?? "");
  const [busy,start]=useTransition();
  const [result,setResult]=useState<LedgerErrorCode|"ok"|null>(null);
  const codes=registered ? RATE_CODES : ["none"] as const;
  const input:ZInput={date,cash:normalized(cash),card:normalized(card),revenueId,sales:codes.flatMap((code)=>{
    const value=gross[code];
    return value && normalized(value)!=="0.00" ? [{rate_code:code==="none"?null:code,gross:normalized(value)}] : [];
  })};
  const preview=zPreview(input, registered, data.rates);
  const duplicate=data.reports.some((row)=>row.report_date===date);
  const money=(name:string,value:string|null,onChange:(v:string|null)=>void)=><MoneyField label={name} value={value} onChange={onChange} labels={moneyLabels(t)} />;
  const account=data.revenue.find((a)=>a.id===revenueId);
  function post(){
    if(busy||duplicate||!preview?.balanced||!revenueId||!date||date>today)return;
    start(async()=>{const outcome=await bookZReport(companyId,input,read?.documentId ?? null);setResult(outcome);if(outcome!=="ok")return;if(backHref)router.push(backHref);else router.refresh();});
  }
  return <div className="space-y-4">
    <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
      <label className="text-[13px] font-medium text-ink-2">{t("export.date")}<input className={field} type="date" max={today} value={date} onChange={e=>{setDate(e.target.value);setResult(null);}} /></label>
      <label className="text-[13px] font-medium text-ink-2">{t("books.account")}<select className={field} value={revenueId} onChange={e=>setRevenueId(e.target.value)}>
        {data.revenue.map((a)=><option key={a.id} value={a.id}>{a.code} · {lang==="sq"?a.name_sq:a.name_en??a.name_sq}</option>)}
      </select></label>
      {money(t("ztill.cash"),cash,setCash)}{money(t("ztill.card"),card,setCard)}
      {codes.map(code=><div key={code}>{money(t(`ztill.${code}`),gross[code]??null,value=>setGross(old=>({...old,[code]:value})))}</div>)}
    </div>
    {preview && <>
      <h2 className="mb-(--gap-head) text-[15px] font-semibold">{t("ztill.preview")}</h2>
      <dl className="grid max-w-2xl grid-cols-[minmax(0,1fr)_auto] gap-y-1.5 rounded-(--r-lg) border border-rule-2 px-4 py-2.5 text-sm [&>dd]:text-right [&>dd]:font-medium">
        <dt>{t("books.debit")} · {data.posting.cash} · {t("ztill.cash")}</dt><dd><Money value={preview.cash} /></dd>
        <dt>{t("books.debit")} · {data.posting.card} · {t("ztill.card")}</dt><dd><Money value={preview.card} /></dd>
        <dt>{t("books.credit")} · {account?.code} · {t("ztill.net")}</dt><dd><Money value={preview.net} /></dd>
        <dt>{t("books.credit")} · {data.posting.vat} · {t("ztill.vat")}</dt><dd><Money value={preview.vat} /></dd>
      </dl>
      {!preview.balanced&&<p role="alert" className="text-bad">{t("ztill.unbalanced")}</p>}
    </>}
    {duplicate&&result!=="ok"&&<p role="alert" className="text-bad">{t("ztill.duplicate")}</p>}
    {result&&result!=="ok"&&<p role="alert" className="text-bad">{result==="KX010"?t("ztill.duplicate"):t(errorMessageKey(result))}</p>}
    {result==="ok"&&<p role="status">{t("ztill.done")}</p>}
    <Button variant="primary" disabled={busy||duplicate||result==="ok"||!preview?.balanced||!revenueId||!date||date>today} onClick={post}>{t("ztill.post")}</Button>
  </div>;
}

/** The schema stores the reported cash, not a separate physical cash count. Compare a count without writing it to the ledger. */
export function CashCountComparison({ reported }: { reported: string }) {
  const { t }=useI18n();
  const [counted,setCounted]=useState<string|null>(null);
  return <div className="mt-2 max-w-48">
    <MoneyField label={t("ztill.counted")} value={counted} onChange={setCounted} labels={moneyLabels(t)} />
    {counted!==null&&<p className="text-sm">{t("ztill.difference")} <Money value={toCents(counted)-toCents(reported)} /></p>}
  </div>;
}
