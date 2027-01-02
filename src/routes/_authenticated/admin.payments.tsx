import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { AdminShell, PageTitle } from "@/components/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { paymentCancelRefund, paymentCorrectPayment, paymentCreatePayment, paymentCreateRefund, paymentCreateSource, paymentDashboard } from "@/lib/payments.functions";
import { PaymentCertificatesPanel } from "@/components/admin/PaymentCertificatesPanel";
import { CashRegisterPanel } from "@/components/admin/CashRegisterPanel";

export const Route = createFileRoute("/_authenticated/admin/payments")({
  head: () => ({ meta: [{ title: "Evidență financiară — TehnoBootStudio" }, { name: "robots", content: "noindex" }] }),
  component: PaymentLedger,
});

const methodLabels: Record<string,string> = { cash:"Numerar", bank_transfer:"Transfer bancar", card:"Card bancar", revolut:"Revolut", other:"Altă modalitate" };
const money = (n:number) => Number(n || 0).toLocaleString("ro-RO",{minimumFractionDigits:2,maximumFractionDigits:2})+" lei";

function PaymentLedger() {
  const qc=useQueryClient();
  const load=useServerFn(paymentDashboard), addPayment=useServerFn(paymentCreatePayment), addSource=useServerFn(paymentCreateSource), addRefund=useServerFn(paymentCreateRefund), cancelRefund=useServerFn(paymentCancelRefund), correctPaymentFn=useServerFn(paymentCorrectPayment);
  const {data,isLoading,error}=useQuery({queryKey:["admin","payments"],queryFn:()=>load({data:{}})});
  const [payment,setPayment]=useState({contactId:"",requestId:"",sourceId:"",method:"cash",amount:"",paidAt:new Date().toISOString().slice(0,16),reference:"",notes:""});
  const [source,setSource]=useState({label:"",method:"bank_transfer",sourceType:"bank_account"});
  const [refund,setRefund]=useState({paymentId:"",amount:"",method:"cash",reason:""});
  const [refundCancel,setRefundCancel]=useState({id:"",reason:""});\n  const [correction,setCorrection]=useState({id:"",amount:"",method:"cash",paidAt:"",reference:"",notes:"",reason:""});
  const refresh=()=>qc.invalidateQueries({queryKey:["admin","payments"]});
  const createPayment=useMutation({mutationFn:()=>addPayment({data:{contactId:payment.contactId,requestId:payment.requestId||null,sourceId:payment.sourceId||null,method:payment.method as "cash"|"bank_transfer"|"card"|"revolut"|"other",amount:Number(payment.amount),paidAt:new Date(payment.paidAt).toISOString(),reference:payment.reference,notes:payment.notes}}),onSuccess:async(result:any)=>{setPayment({...payment,amount:"",reference:"",notes:""});await refresh();toast.success(result.excessAmount>0?"Încasare înregistrată. Excedent înregistrat separat: "+money(result.excessAmount):"Încasare înregistrată.");},onError:(e:Error)=>toast.error(e.message)});
  const createSource=useMutation({mutationFn:()=>addSource({data:{label:source.label,method:source.method as "cash"|"bank_transfer"|"card"|"revolut"|"other",sourceType:source.sourceType as "cashbox"|"bank_account"|"pos"|"wallet"|"other"}}),onSuccess:async()=>{setSource({...source,label:""});await refresh();toast.success("Sursa de încasare a fost adăugată.");},onError:(e:Error)=>toast.error(e.message)});
  const createRefund=useMutation({mutationFn:()=>addRefund({data:{paymentId:refund.paymentId,amount:Number(refund.amount),method:refund.method as "cash"|"bank_transfer"|"card"|"revolut"|"other",reason:refund.reason}}),onSuccess:async()=>{setRefund({paymentId:"",amount:"",method:"cash",reason:""});await refresh();toast.success("Restituire înregistrată.");},onError:(e:Error)=>toast.error(e.message)});
  const cancel=useMutation({mutationFn:()=>cancelRefund({data:{refundId:refundCancel.id,reason:refundCancel.reason}}),onSuccess:async()=>{setRefundCancel({id:"",reason:""});await refresh();toast.success("Restituirea a fost anulată în istoric.");},onError:(e:Error)=>toast.error(e.message)});
  const correct=useMutation({mutationFn:()=>correctPaymentFn({data:{paymentId:correction.id,amount:Number(correction.amount),method:correction.method as "cash"|"bank_transfer"|"card"|"revolut"|"other",paidAt:new Date(correction.paidAt).toISOString(),reference:correction.reference,notes:correction.notes,reason:correction.reason}}),onSuccess:async()=>{setCorrection({id:"",amount:"",method:"cash",paidAt:"",reference:"",notes:"",reason:""});await refresh();toast.success("Încasarea a fost corectată, cu păstrarea istoricului.");},onError:(e:Error)=>toast.error(e.message)});
  const orders=(data?.orders??[]);
  const selectedContactOrders=orders.filter((o:any)=>o.contact_id===payment.contactId);
  if(isLoading)return <AdminShell><p className="text-sm text-muted-foreground">Se încarcă registrul financiar…</p></AdminShell>;
  if(error||!data)return <AdminShell><p className="text-sm text-destructive">{error instanceof Error?error.message:"Registrul financiar nu este disponibil."}</p></AdminShell>;
  return <AdminShell>
    <PageTitle title="Evidență financiară" subtitle="Registru centralizat al încasărilor și restituirilor, cu separarea numerarului de conturile și canalele fără numerar. Acces exclusiv administratorilor."/>
    <div className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[{label:"Valoare servicii",value:data.totals.serviceValue},{label:"Total încasat",value:data.totals.received},{label:"Total restituit",value:data.totals.refunded},{label:"Sold net încasat",value:data.totals.netReceived},{label:"Excedent în așteptare",value:data.totals.pendingExcess}].map((x:any)=><div key={x.label} className="rounded-2xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">{x.label}</p><p className="mt-2 font-serif text-2xl">{money(x.value)}</p></div>)}
    </div>
    <div className="grid gap-6 xl:grid-cols-[1.1fr_.9fr]">
      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="mb-4 font-serif text-2xl">Înregistrează o încasare</h2>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();createPayment.mutate();}}>
          <div className="space-y-1 sm:col-span-2"><Label>Client</Label><select required value={payment.contactId} onChange={e=>setPayment({...payment,contactId:e.target.value,requestId:""})} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Selectează clientul</option>{data.contacts.map((c:any)=><option key={c.id} value={c.id}>{c.full_name}</option>)}</select></div>
          <div className="space-y-1 sm:col-span-2"><Label>Comandă / eveniment (opțional)</Label><select value={payment.requestId} onChange={e=>setPayment({...payment,requestId:e.target.value})} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Fără asociere la comandă</option>{selectedContactOrders.map((o:any)=><option key={o.id} value={o.id}>{o.service_type} · {o.final_amount===null?"valoare nestabilită":money(Number(o.final_amount))}</option>)}</select></div>
          <div className="space-y-1"><Label>Metodă</Label><select value={payment.method} onChange={e=>setPayment({...payment,method:e.target.value,sourceId:""})} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">{Object.entries(methodLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>
          <div className="space-y-1"><Label>Sumă (RON)</Label><Input required type="number" min="0.01" step="0.01" value={payment.amount} onChange={e=>setPayment({...payment,amount:e.target.value})}/></div>
          <div className="space-y-1"><Label>Cont / canal</Label><select value={payment.sourceId} onChange={e=>setPayment({...payment,sourceId:e.target.value})} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Nespecificat</option>{data.sources.filter((s:any)=>s.is_active&&s.method===payment.method).map((s:any)=><option key={s.id} value={s.id}>{s.label}</option>)}</select></div>
          <div className="space-y-1"><Label>Data și ora</Label><Input type="datetime-local" value={payment.paidAt} onChange={e=>setPayment({...payment,paidAt:e.target.value})}/></div>
          <div className="space-y-1"><Label>Referință tranzacție</Label><Input value={payment.reference} onChange={e=>setPayment({...payment,reference:e.target.value})}/></div>
          <div className="space-y-1"><Label>Note</Label><Input value={payment.notes} onChange={e=>setPayment({...payment,notes:e.target.value})}/></div>
          <div className="sm:col-span-2"><Button disabled={createPayment.isPending||!payment.contactId||!payment.amount}>{createPayment.isPending?"Se înregistrează…":"Înregistrează încasarea"}</Button></div>
        </form>
      </section>
      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="mb-4 font-serif text-2xl">Conturi și canale</h2>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();createSource.mutate();}}>
          <div className="space-y-1 sm:col-span-2"><Label>Denumire sursă</Label><Input required value={source.label} onChange={e=>setSource({...source,label:e.target.value})} placeholder="Cont bancar principal, POS…"/></div>
          <div className="space-y-1"><Label>Metodă</Label><select value={source.method} onChange={e=>setSource({...source,method:e.target.value})} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">{Object.entries(methodLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>
          <div className="space-y-1"><Label>Tip sursă</Label><select value={source.sourceType} onChange={e=>setSource({...source,sourceType:e.target.value})} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="cashbox">Casierie</option><option value="bank_account">Cont bancar</option><option value="pos">POS</option><option value="wallet">Portofel digital</option><option value="other">Altele</option></select></div>
          <div className="sm:col-span-2"><Button variant="outline" disabled={createSource.isPending||!source.label}>Adaugă sursa</Button></div>
        </form>
        <div className="mt-5 space-y-2">{data.sources.map((s:any)=><div key={s.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm"><div><p>{s.label}</p><p className="text-xs text-muted-foreground">{methodLabels[s.method]} · {s.source_type}</p></div><span className={s.is_active?"text-xs text-emerald-600":"text-xs text-muted-foreground"}>{s.is_active?"Activ":"Dezactivat"}</span></div>)}</div>
      </section>
    </div>
    <section className="mt-7 rounded-2xl border border-border bg-card p-5">
      <h2 className="mb-4 font-serif text-2xl">Registrul încasărilor</h2>
      <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead><tr className="border-b border-border text-xs text-muted-foreground"><th className="py-3">Data</th><th>Client</th><th>Metodă</th><th>Sumă</th><th>Reconciliere</th><th>Restituibil</th><th>Acțiuni</th></tr></thead><tbody>{data.payments.map((p:any)=><tr key={p.id} className="border-b border-border/60"><td className="py-3">{new Date(p.paid_at).toLocaleString("ro-RO")}</td><td>{data.contacts.find((c:any)=>c.id===p.contact_id)?.full_name??"—"}</td><td>{methodLabels[p.method]}</td><td>{money(Number(p.amount))}</td><td>{p.reconciliation_status==="matched"?"Verificată":p.reconciliation_status==="unmatched"?"Neconcordanță":"Neverificată"}</td><td>{money(p.refundableAmount)}</td><td><Button size="sm" variant="outline" onClick={()=>{const d=new Date(p.paid_at);setCorrection({id:p.id,amount:String(p.amount),method:p.method,paidAt:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}T${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`,reference:p.reference??"",notes:p.notes??"",reason:""});}}>Corectează</Button></td></tr>)}</tbody></table></div>
      {data.payments.length===0?<p className="py-5 text-sm text-muted-foreground">Nu există încasări înregistrate.</p>:null}
      {correction.id?<form className="mt-5 grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();correct.mutate();}}>
        <h3 className="font-medium sm:col-span-2">Corectare încasare · motiv obligatoriu</h3>
        <div className="space-y-1"><Label>Sumă (RON)</Label><Input required type="number" min="0.01" step="0.01" value={correction.amount} onChange={e=>setCorrection({...correction,amount:e.target.value})}/></div>
        <div className="space-y-1"><Label>Metodă</Label><select value={correction.method} onChange={e=>setCorrection({...correction,method:e.target.value})} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">{Object.entries(methodLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>
        <div className="space-y-1"><Label>Data și ora</Label><Input type="datetime-local" value={correction.paidAt} onChange={e=>setCorrection({...correction,paidAt:e.target.value})}/></div>
        <div className="space-y-1"><Label>Referință</Label><Input value={correction.reference} onChange={e=>setCorrection({...correction,reference:e.target.value})}/></div>
        <div className="space-y-1 sm:col-span-2"><Label>Note</Label><Input value={correction.notes} onChange={e=>setCorrection({...correction,notes:e.target.value})}/></div>
        <div className="space-y-1 sm:col-span-2"><Label>Motivul corectării</Label><Input required value={correction.reason} onChange={e=>setCorrection({...correction,reason:e.target.value})}/></div>
        <div className="flex gap-2 sm:col-span-2"><Button disabled={correct.isPending||!correction.amount||!correction.reason.trim()}>{correct.isPending?"Se corectează…":"Salvează corectarea"}</Button><Button type="button" variant="outline" onClick={()=>setCorrection({id:"",amount:"",method:"cash",paidAt:"",reference:"",notes:"",reason:""})}>Renunță</Button></div>
      </form>:null}
      {data.paymentAudits.length?<div className="mt-5 border-t border-border pt-4"><h3 className="mb-3 text-sm font-semibold">Istoric corectări încasări</h3><div className="space-y-2">{data.paymentAudits.map((a:any)=><div key={a.id} className="rounded-lg bg-muted/40 p-3 text-xs"><p className="font-medium">{a.action==="updated"?"Încasare corectată":"Încasare înregistrată"} · {new Date(a.occurred_at).toLocaleString("ro-RO")}</p>{a.action==="updated"?<p className="mt-1">Sumă: {money(Number(a.old_values?.amount))} → {money(Number(a.new_values?.amount))}</p>:null}<p className="mt-1">Administrator: {a.actor_id??"—"} · {a.reason||"Fără motiv suplimentar"}</p></div>)}</div></div>:null}
    </section>
    <section className="mt-7 rounded-2xl border border-border bg-card p-5">
      <h2 className="mb-2 font-serif text-2xl">Sume excedentare în așteptarea clarificării</h2>
      <p className="mb-4 text-sm text-muted-foreground">Diferențele peste valoarea comenzilor sunt păstrate separat. Restituirile reduc automat soldul excedentar aferent încasării.</p>
      <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead><tr className="border-b border-border text-xs text-muted-foreground"><th className="py-3">Client</th><th>Comandă</th><th>Excedent inițial</th><th>Disponibil</th><th>Data</th></tr></thead><tbody>{data.excessBalances.filter((x:any)=>x.status==="unresolved"&&Number(x.remaining_amount)>0).map((x:any)=><tr key={x.id} className="border-b border-border/60"><td className="py-3">{data.contacts.find((c:any)=>c.id===x.contact_id)?.full_name??"—"}</td><td>{data.orders.find((o:any)=>o.id===x.request_id)?.service_type??"—"}</td><td>{money(Number(x.amount))}</td><td>{money(Number(x.remaining_amount))}</td><td>{new Date(x.created_at).toLocaleDateString("ro-RO")}</td></tr>)}</tbody></table></div>
      {data.excessBalances.filter((x:any)=>x.status==="unresolved"&&Number(x.remaining_amount)>0).length===0?<p className="py-4 text-sm text-muted-foreground">Nu există sume excedentare în așteptarea clarificării.</p>:null}
    </section>
    <section className="mt-7 grid gap-6 xl:grid-cols-2">
      <div className="rounded-2xl border border-border bg-card p-5"><h2 className="mb-4 font-serif text-2xl">Înregistrează restituire</h2><form className="grid gap-3" onSubmit={e=>{e.preventDefault();createRefund.mutate();}}>
        <div className="space-y-1"><Label>Încasare inițială</Label><select required value={refund.paymentId} onChange={e=>setRefund({...refund,paymentId:e.target.value})} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Selectează încasarea</option>{data.payments.filter((p:any)=>p.refundableAmount>0).map((p:any)=><option key={p.id} value={p.id}>{data.contacts.find((c:any)=>c.id===p.contact_id)?.full_name} · {money(p.refundableAmount)} disponibili</option>)}</select></div>
        <div className="grid grid-cols-2 gap-3"><div className="space-y-1"><Label>Sumă (RON)</Label><Input required type="number" min="0.01" step="0.01" value={refund.amount} onChange={e=>setRefund({...refund,amount:e.target.value})}/></div><div className="space-y-1"><Label>Metodă</Label><select value={refund.method} onChange={e=>setRefund({...refund,method:e.target.value})} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">{Object.entries(methodLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div></div>
        <div className="space-y-1"><Label>Motiv obligatoriu</Label><Input required value={refund.reason} onChange={e=>setRefund({...refund,reason:e.target.value})}/></div><Button disabled={createRefund.isPending||!refund.paymentId||!refund.amount||!refund.reason.trim()}>Înregistrează restituirea</Button>
      </form></div>
      <div className="rounded-2xl border border-border bg-card p-5"><h2 className="mb-4 font-serif text-2xl">Restituiri înregistrate</h2><div className="space-y-3">{data.refunds.map((r:any)=><div key={r.id} className="rounded-lg border border-border p-3 text-sm"><div className="flex justify-between gap-3"><span>{money(Number(r.amount))} · {methodLabels[r.method]}</span><span className="text-xs text-muted-foreground">{r.status==="completed"?"Finalizată":"Anulată"}</span></div><p className="mt-1 text-xs text-muted-foreground">{r.reason}</p></div>)}</div>
        <form className="mt-5 space-y-2 border-t border-border pt-4" onSubmit={e=>{e.preventDefault();cancel.mutate();}}><Label>Anulează o restituire introdusă greșit</Label><select required value={refundCancel.id} onChange={e=>setRefundCancel({...refundCancel,id:e.target.value})} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Selectează restituirea</option>{data.refunds.filter((r:any)=>r.status==="completed").map((r:any)=><option key={r.id} value={r.id}>{money(Number(r.amount))} · {r.reason}</option>)}</select><Input required value={refundCancel.reason} onChange={e=>setRefundCancel({...refundCancel,reason:e.target.value})} placeholder="Motivul anulării"/><Button variant="outline" disabled={cancel.isPending||!refundCancel.id||!refundCancel.reason.trim()}>Anulează în istoric</Button></form>
      </div>
    </section>
    <CashRegisterPanel />
    <PaymentCertificatesPanel />
    <p className="mt-6 text-xs text-muted-foreground">Aceasta este prima etapă a registrului financiar. Emiterea PDF, numerotarea TH, verificarea QR, reconcilierea extraselor și închiderea zilnică a numerarului vor fi adăugate în etapele următoare. Nicio adeverință nu este emisă automat de această pagină.</p>
  </AdminShell>;
}
