import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { paymentCashSummary, paymentCloseCashDay, paymentCreateCashClosingAdjustment } from "@/lib/payments.functions";

const money=(n:number)=>Number(n||0).toLocaleString("ro-RO",{minimumFractionDigits:2,maximumFractionDigits:2})+" lei";
function localDate(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;}

export function CashRegisterPanel(){
  const qc=useQueryClient();const load=useServerFn(paymentCashSummary),close=useServerFn(paymentCloseCashDay),adjust=useServerFn(paymentCreateCashClosingAdjustment);
  const [businessDate,setBusinessDate]=useState(localDate());const [countedAmount,setCountedAmount]=useState("");const [differenceReason,setDifferenceReason]=useState("");
  const [adjustment,setAdjustment]=useState({direction:"cash_in",amount:"",reason:""});
  const {data,isLoading,error}=useQuery({queryKey:["admin","cash-register",businessDate],queryFn:()=>load({data:{businessDate}})});
  const refresh=()=>qc.invalidateQueries({queryKey:["admin","cash-register",businessDate]});
  const closeDay=useMutation({mutationFn:()=>close({data:{businessDate,countedAmount:Number(countedAmount),differenceReason}}),onSuccess:async(result)=>{setCountedAmount("");setDifferenceReason("");await refresh();toast.success("Ziua a fost închisă. Sold teoretic: "+money(result.theoretical_amount));},onError:(e:Error)=>toast.error(e.message)});
  const addAdjustment=useMutation({mutationFn:()=>adjust({data:{businessDate,direction:adjustment.direction as "cash_in"|"cash_out",amount:Number(adjustment.amount),reason:adjustment.reason}}),onSuccess:async()=>{setAdjustment({direction:"cash_in",amount:"",reason:""});await refresh();toast.success("Corecția distinctă a fost înregistrată. Va influența soldul următoarei zile neînchise.");},onError:(e:Error)=>toast.error(e.message)});
  const theoretical=Number(data?.theoretical_amount??0);const counted=Number(countedAmount||0);const difference=counted-theoretical;
  return <section className="mt-7 rounded-2xl border border-border bg-card p-5">
    <h2 className="font-serif text-2xl">Registrul zilnic de numerar</h2>
    <p className="mt-1 text-sm text-muted-foreground">Soldul teoretic este calculat automat din soldul anterior, încasările cash, restituirile cash și ajustările casieriei. O zi închisă nu poate fi redeschisă.</p>
    <div className="mt-4 max-w-xs space-y-1"><Label>Ziua verificată</Label><Input type="date" value={businessDate} onChange={e=>{setBusinessDate(e.target.value);setCountedAmount("");setDifferenceReason("");}}/></div>
    {isLoading?<p className="mt-4 text-sm text-muted-foreground">Se calculează soldul…</p>:error?<p className="mt-4 text-sm text-destructive">{error instanceof Error?error.message:"Registrul nu este disponibil."}</p>:data?<div className="mt-5 space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[{label:"Sold inițial",value:data.opening_balance??0},{label:"Încasări numerar",value:data.cash_received??0},{label:"Restituiri numerar",value:data.cash_refunded??0},{label:"Ajustări casierie",value:data.cash_adjustments??0}].map(x=><div key={x.label} className="rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">{x.label}</p><p className="mt-1 font-serif text-xl">{money(Number(x.value))}</p></div>)}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/40 p-4"><div><p className="text-sm text-muted-foreground">Sold teoretic la închidere</p><p className="font-serif text-3xl">{money(theoretical)}</p></div>{data.is_closed?<div className="text-right"><p className="text-xs text-muted-foreground">Numerar efectiv declarat</p><p className="font-serif text-2xl">{money(Number(data.counted_amount))}</p><p className="text-xs text-muted-foreground">Diferență: {money(Number(data.difference_amount))}</p></div>:null}</div>
      {!data.is_closed?<form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();closeDay.mutate();}}>
        <div className="space-y-1"><Label>Numerar efectiv numărat (RON) *</Label><Input required type="number" min="0" step="0.01" value={countedAmount} onChange={e=>setCountedAmount(e.target.value)}/></div>
        <div className="space-y-1"><Label>Diferență față de soldul teoretic</Label><p className="rounded-md border border-border px-3 py-2 text-sm">{countedAmount===""?"Introdu numerarul numărat":money(difference)}</p></div>
        {countedAmount!==""&&Math.abs(difference)>0.009?<div className="space-y-1 sm:col-span-2"><Label>Justificarea diferenței (obligatorie)</Label><Input required value={differenceReason} onChange={e=>setDifferenceReason(e.target.value)} placeholder="Explică diferența constatată"/></div>:null}
        <div><Button disabled={closeDay.isPending||countedAmount===""||(Math.abs(difference)>0.009&&!differenceReason.trim())}>{closeDay.isPending?"Se închide…":"Verifică și închide ziua"}</Button></div>
      </form>:<div className="space-y-4 rounded-xl border border-amber-500/30 p-4"><p className="text-sm font-medium">Zi închisă definitiv · {data.closed_at?new Date(data.closed_at).toLocaleString("ro-RO"):""}</p><p className="text-sm text-muted-foreground">Operațiunile obișnuite pentru această zi sunt blocate. Dacă este necesară o corecție, înregistreaz-o separat; ziua inițială și soldul închis rămân neschimbate.</p>
        {data.corrections?.length?<div className="space-y-2"><p className="text-xs font-semibold">Corecții distincte înregistrate</p>{data.corrections.map((item:any)=><div key={item.id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-border p-3 text-sm"><span>{item.direction==="cash_in"?"Plus numerar":"Minus numerar"} · {item.reason}</span><strong>{money(Number(item.amount))}</strong><span className="w-full text-xs text-muted-foreground">{new Date(item.created_at).toLocaleString("ro-RO")}</span></div>)}</div>:null}
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();addAdjustment.mutate();}}>
          <div className="space-y-1"><Label>Tip corecție distinctă</Label><select value={adjustment.direction} onChange={e=>setAdjustment({...adjustment,direction:e.target.value})} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="cash_in">Plus numerar</option><option value="cash_out">Minus numerar</option></select></div>
          <div className="space-y-1"><Label>Valoare (RON)</Label><Input type="number" min="0.01" step="0.01" value={adjustment.amount} onChange={e=>setAdjustment({...adjustment,amount:e.target.value})}/></div>
          <div className="space-y-1 sm:col-span-2"><Label>Motiv obligatoriu</Label><Input value={adjustment.reason} onChange={e=>setAdjustment({...adjustment,reason:e.target.value})}/></div>
          <div><Button variant="outline" disabled={addAdjustment.isPending||!adjustment.amount||!adjustment.reason.trim()}>Înregistrează corecția distinctă</Button></div>
        </form>
      </div>}
    </div>:null}
  </section>;
}
