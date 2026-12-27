import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, FileText, XCircle } from "lucide-react";
import { toast } from "sonner";
import { getStudioBranding } from "@/lib/admin.functions";
import { getPublicQuote, respondToPublicQuote } from "@/lib/commercial.functions";
import { Button } from "@/components/ui/button";

function money(v:number,c:string){return v.toLocaleString("ro-RO",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+c;}

export const Route=createFileRoute("/q/$token")({
  head:()=>({meta:[{title:"Ofertă comercială — Foto-Video Studio"}]}),
  component:PublicQuote,
});

function PublicQuote(){
  const {token}=Route.useParams();
  const fetchQuote=useServerFn(getPublicQuote);
  const branding=useServerFn(getStudioBranding);
  const {data,isLoading,error}=useQuery({queryKey:["public-quote",token],queryFn:()=>fetchQuote({data:{token}})});
  const {data:studio}=useQuery({queryKey:["public-quote-branding"],queryFn:()=>branding()});
  const respond=useMutation({mutationFn:(action:"accepted"|"rejected")=>respondToPublicQuote({data:{token,action}}),onSuccess:(_,action)=>toast.success(action==="accepted"?"Oferta a fost acceptată.":"Oferta a fost respinsă."),onError:e=>toast.error(e instanceof Error?e.message:"Nu s-a putut salva răspunsul.")});

  if(isLoading)return <main className="grid min-h-screen place-items-center bg-background"><p className="text-sm text-muted-foreground">Se încarcă oferta…</p></main>;
  if(error||!data)return <main className="grid min-h-screen place-items-center bg-background px-6"><div className="max-w-md text-center"><FileText className="mx-auto size-9 text-muted-foreground"/><h1 className="mt-4 font-serif text-3xl">Oferta nu este disponibilă</h1><p className="mt-2 text-sm text-muted-foreground">{error instanceof Error?error.message:"Linkul nu este valabil."}</p></div></main>;

  const q=data; const quoteItems: Array<{name:string;details:string;quantity:number;unitPrice:number;optional:boolean}> = Array.isArray(q.items) ? q.items.filter((item): item is {name:string;details:string;quantity:number;unitPrice:number;optional:boolean} => !!item && typeof item === "object" && "name" in item).map(item => ({name:String(item.name),details:String("details" in item ? item.details ?? "" : ""),quantity:Number("quantity" in item ? item.quantity ?? 1 : 1),unitPrice:Number("unitPrice" in item ? item.unitPrice ?? 0 : 0),optional:Boolean("optional" in item ? item.optional : false)})) : []; const already=q.status==="accepted"||q.status==="rejected"; const expired=q.status==="expired";
  return <main className="min-h-screen bg-background px-5 py-10 sm:px-8">
    <div className="mx-auto max-w-3xl">
      <header className="border-b border-border pb-7">
        <p className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">{studio?.studioName??"Foto-Video Studio"}</p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4"><div><h1 className="font-serif text-4xl font-light">{q.title}</h1><p className="mt-2 text-sm text-muted-foreground">Oferta OF-{new Date().getFullYear()}-{String(q.quote_number).padStart(4,"0")}</p></div><p className="text-2xl font-medium">{money(Number(q.total),q.currency)}</p></div>
        <div className="mt-5 grid gap-2 text-sm sm:grid-cols-2"><p><span className="text-muted-foreground">Client:</span> {q.clientName??"—"}</p><p><span className="text-muted-foreground">Eveniment:</span> {q.eventTitle??"—"}</p>{q.package_name_snapshot?<p><span className="text-muted-foreground">Pachet:</span> {q.package_name_snapshot}</p>:null}{q.valid_until?<p><span className="text-muted-foreground">Valabilă până la:</span> {new Date(q.valid_until).toLocaleDateString("ro-RO")}</p>:null}</div>
      </header>
      <section className="mt-8 rounded-3xl border border-border/70 bg-card p-5 sm:p-7">
        <h2 className="font-serif text-2xl font-light">Servicii incluse</h2>
        <div className="mt-5 divide-y divide-border">{quoteItems.map((item,i)=><div key={i} className="flex items-start justify-between gap-4 py-4"><div><p className="font-medium">{item.name}{item.optional?<span className="ml-2 rounded-full border px-2 py-0.5 text-[9px]">opțional</span>:null}</p>{item.details?<p className="mt-1 text-sm text-muted-foreground">{item.details}</p>:null}</div><p className="shrink-0 text-sm">{item.quantity} × {money(Number(item.unitPrice),q.currency)}</p></div>)}</div>
        <div className="mt-6 space-y-2 border-t border-border pt-5 text-sm"><div className="flex justify-between"><span>Subtotal</span><span>{money(Number(q.subtotal),q.currency)}</span></div>{Number(q.discount_value)>0?<div className="flex justify-between"><span>Reducere</span><span>-{money(q.discount_type==="percent"?Number(q.subtotal)*Number(q.discount_value)/100:Number(q.discount_value),q.currency)}</span></div>:null}{q.vat_enabled?<div className="flex justify-between"><span>TVA {q.vat_rate}%</span><span>{money(Number(q.vat_amount),q.currency)}</span></div>:null}<div className="flex justify-between pt-2 text-lg font-medium"><span>Total</span><span>{money(Number(q.total),q.currency)}</span></div>{Number(q.deposit_amount)>0?<div className="flex justify-between text-muted-foreground"><span>Avans solicitat</span><span>{money(Number(q.deposit_amount),q.currency)}</span></div>:null}{Number(q.paid_amount)>0?<div className="flex justify-between text-muted-foreground"><span>Plătit</span><span>{money(Number(q.paid_amount),q.currency)}</span></div>:null}<div className="flex justify-between font-medium"><span>Sold</span><span>{money(Math.max(0,Number(q.total)-Number(q.paid_amount)),q.currency)}</span></div></div>
      </section>
      {q.notes?<section className="mt-6 rounded-3xl border border-border/70 bg-card p-5 sm:p-7"><h2 className="font-serif text-2xl font-light">Termeni și condiții</h2><p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{q.notes}</p></section>:null}
      <section className="mt-6 rounded-3xl border border-border/70 bg-card p-5 sm:p-7">
        {expired ? (
          <p className="text-sm text-muted-foreground">Această ofertă a expirat.</p>
        ) : already ? (
          <div className="flex items-center gap-3">
            {q.status === "accepted" ? <CheckCircle2 className="size-5" /> : <XCircle className="size-5" />}
            <p className="text-sm">
              {q.status === "accepted" ? "Oferta a fost acceptată." : "Oferta a fost respinsă."}
            </p>
          </div>
        ) : q.status === "sent" ? (
          <div>
            <p className="text-sm text-muted-foreground">Poți confirma răspunsul direct din această pagină.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={() => respond.mutate("accepted")} disabled={respond.isPending}>
                <CheckCircle2 className="mr-2 size-4" />Accept oferta
              </Button>
              <Button variant="outline" onClick={() => respond.mutate("rejected")} disabled={respond.isPending}>
                <XCircle className="mr-2 size-4" />Respinge oferta
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Oferta nu este încă deschisă pentru răspuns.</p>
        )}
      </section>
      <footer className="mt-8 text-center text-xs text-muted-foreground">Generat de {studio?.studioName??"Foto-Video Studio"}</footer>
    </div>
  </main>;
}
