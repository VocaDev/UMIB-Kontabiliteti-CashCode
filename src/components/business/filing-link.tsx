"use client";
import { useRouter } from "next/navigation";
import { BUSINESS_PERIOD_COOKIE,writeCookie } from "../shell/preferences";
export function FilingLink({href,period,label}:{href:string;period?:string;label:string}){
  const router=useRouter();
  return <button className="text-link underline" type="button" onClick={()=>{if(period)writeCookie(BUSINESS_PERIOD_COOKIE,period);router.push(href);router.refresh();}}>{label}</button>;
}
