import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { FileText, Link2, Package, Plus, Trash2, Copy, Download, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AdminShell, PageTitle } from "@/components/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createQuotePublicLink } from "@/lib/commercial.functions";
import { getStudioBranding } from "@/lib/admin.functions";
import { useServerFn } from "@tanstack/react-start";

type QuoteItem = { name: string; details: string; quantity: number; unitPrice: number; optional: boolean };
type QuoteStatus = "draft" | "sent" | "accepted" | "rejected" | "expired";
type PaymentStatus = "unpaid" | "partial" | "paid";
type Quote = {
  id: string; quote_number: number; client_id: string | null; event_id: string | null; package_id: string | null;
  package_name_snapshot: string | null; title: string; status: QuoteStatus; currency: "RON" | "EUR" | "USD";
  subtotal: number; discount_type: "fixed" | "percent"; discount_value: number; vat_enabled: boolean;
  vat_rate: number; vat_amount: number; total: number; deposit_amount: number; paid_amount: number;
  payment_status: PaymentStatus; valid_until: string | null; notes: string; items: QuoteItem[]; created_at: string;
};
type Client = { id: string; name: string };
type Event = { id: string; title: string; client_id: string };
type StudioPackage = { id: string; name: string; description: string; price: number; currency: Quote["currency"]; items: QuoteItem[]; duration_hours: number; delivery_days: number; included_photos: number };

function money(v: number, c: string) {
  return v.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " " + c;
}
function pdfText(value: string) {
  return value.replace(/[ăâîșşțţĂÂÎȘŞȚŢ]/g, (c) => ({ă:"a",â:"a",î:"i",ș:"s",ş:"s",ț:"t",ţ:"t",Ă:"A",Â:"A",Î:"I",Ș:"S",Ş:"S",Ț:"T",Ţ:"T"}[c] ?? c));
}

export const Route = createFileRoute("/_authenticated/admin/quotes/")({
  head: () => ({ meta: [{ title: "Oferte — Foto-Video Studio" }, { name: "robots", content: "noindex" }] }),
  component: Quotes,
});

function Quotes() {
  const qc = useQueryClient();
  const fetchBranding = useServerFn(getStudioBranding);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [clientId, setClientId] = useState("");
  const [eventId, setEventId] = useState("");
  const [packageId, setPackageId] = useState("");
  const [currency, setCurrency] = useState<Quote["currency"]>("RON");
  const [discountType, setDiscountType] = useState<Quote["discount_type"]>("fixed");
  const [discountValue, setDiscountValue] = useState("0");
  const [vatEnabled, setVatEnabled] = useState(false);
  const [vatRate, setVatRate] = useState("19");
  const [depositAmount, setDepositAmount] = useState("0");
  const [paidAmount, setPaidAmount] = useState("0");
  const [validUntil, setValidUntil] = useState("");
  const [notes, setNotes] = useState("Oferta este valabilă până la data indicată. Programarea datei evenimentului se confirmă după acceptarea ofertei și achitarea avansului, dacă este prevăzut.");
  const [items, setItems] = useState<QuoteItem[]>([{ name: "", details: "", quantity: 1, unitPrice: 0, optional: false }]);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [paymentQuoteId, setPaymentQuoteId] = useState<string | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("transfer");
  const [paymentReference, setPaymentReference] = useState("");

  const { data: clients = [] } = useQuery({ queryKey: ["admin","quote-clients"], queryFn: async () => {
    const { data, error } = await supabase.from("clients").select("id,name").order("name"); if (error) throw error; return data as Client[];
  }});
  const { data: events = [] } = useQuery({ queryKey: ["admin","quote-events",clientId], queryFn: async () => {
    let q = supabase.from("events").select("id,title,client_id").order("date",{ascending:false});
    if (clientId) q=q.eq("client_id",clientId); const {data,error}=await q; if(error) throw error; return data as Event[];
  }});
  const { data: packages = [] } = useQuery({ queryKey:["admin","quote-packages"], queryFn:async()=>{
    const {data,error}=await supabase.from("studio_packages").select("id,name,description,price,currency,items,duration_hours,delivery_days,included_photos").eq("active",true).order("name");
    if(error) throw error; return data as unknown as StudioPackage[];
  }});
  const { data: payments = [] } = useQuery({ queryKey:["admin","quote-payments"], queryFn:async()=>{ const {data,error}=await supabase.from("studio_quote_payments").select("*").order("payment_date",{ascending:false}); if(error) throw error; return data as Array<{id:string;quote_id:string;amount:number;payment_date:string;method:string;reference:string;notes:string}>; }});
  const { data: quotes = [], isLoading } = useQuery({ queryKey:["admin","quotes"], queryFn:async()=>{
    const {data,error}=await supabase.from("studio_quotes").select("*").order("created_at",{ascending:false});
    if(error) throw error; return data as unknown as Quote[];
  }});

  const subtotal = useMemo(() => items.reduce((s,i)=>s+Math.max(0,i.quantity)*Math.max(0,i.unitPrice),0),[items]);
  const discount = discountType==="percent" ? subtotal*Math.min(100,Math.max(0,Number(discountValue)||0))/100 : Math.min(subtotal,Math.max(0,Number(discountValue)||0));
  const taxable = Math.max(0,subtotal-discount);
  const vatAmount = vatEnabled ? taxable*Math.min(100,Math.max(0,Number(vatRate)||0))/100 : 0;
  const total = taxable+vatAmount;
  const deposit = Math.min(total,Math.max(0,Number(depositAmount)||0));
  const paid = Math.min(total,Math.max(0,Number(paidAmount)||0));
  const balance = Math.max(0,total-paid);

  function reset() {
    setEditingId(null); setTitle(""); setClientId(""); setEventId(""); setPackageId(""); setCurrency("RON");
    setDiscountType("fixed"); setDiscountValue("0"); setVatEnabled(false); setVatRate("19"); setDepositAmount("0"); setPaidAmount("0"); setValidUntil("");
    setNotes("Oferta este valabilă până la data indicată. Programarea datei evenimentului se confirmă după acceptarea ofertei și achitarea avansului, dacă este prevăzut.");
    setItems([{name:"",details:"",quantity:1,unitPrice:0,optional:false}]); setShareUrl(null);
  }

  function importPackage(id: string) {
    setPackageId(id);
    const pkg=packages.find(p=>p.id===id); if(!pkg) return;
    setTitle(pkg.name); setCurrency(pkg.currency);
    setItems((pkg.items?.length ? pkg.items : [{name:pkg.name,details:pkg.description,quantity:1,unitPrice:Number(pkg.price),optional:false}]).map(i=>({...i,quantity:Number(i.quantity)||1,unitPrice:Number(i.unitPrice)||0})));
    toast.success(`Pachetul „${pkg.name}” a fost importat. Prețurile au fost copiate în ofertă.`);
  }

  function editQuote(q: Quote) {
    setEditingId(q.id); setTitle(q.title); setClientId(q.client_id??""); setEventId(q.event_id??""); setPackageId(q.package_id??"");
    setCurrency(q.currency); setDiscountType(q.discount_type); setDiscountValue(String(q.discount_value??0)); setVatEnabled(Boolean(q.vat_enabled)); setVatRate(String(q.vat_rate??19));
    setDepositAmount(String(q.deposit_amount??0)); setPaidAmount(String(q.paid_amount??0)); setValidUntil(q.valid_until??""); setNotes(q.notes??"");
    setItems(q.items?.length?q.items:[{name:"",details:"",quantity:1,unitPrice:0,optional:false}]); setShareUrl(null);
    window.scrollTo({top:0,behavior:"smooth"});
  }

  const save = useMutation({ mutationFn:async()=>{
    const clean=items.filter(i=>i.name.trim()).map(i=>({...i,name:i.name.trim(),details:i.details.trim(),quantity:Math.max(1,Number(i.quantity)||1),unitPrice:Math.max(0,Number(i.unitPrice)||0),optional:Boolean(i.optional)}));
    if(!title.trim()) throw new Error("Titlul ofertei este obligatoriu.");
    if(!clean.length) throw new Error("Adaugă cel puțin un serviciu sau importă un pachet.");
    const payload={title:title.trim(),client_id:clientId||null,event_id:eventId||null,package_id:packageId||null,package_name_snapshot:packageId?(packages.find(p=>p.id===packageId)?.name??null):null,currency,subtotal,discount_type:discountType,discount_value:Math.max(0,Number(discountValue)||0),vat_enabled:vatEnabled,vat_rate:vatEnabled?Math.max(0,Number(vatRate)||0):0,vat_amount:vatAmount,total,deposit_amount:deposit,paid_amount:paid,payment_status:paid>=total&&total>0?"paid":paid>0?"partial":"unpaid",valid_until:validUntil||null,notes:notes.trim(),items:clean};
    if(editingId){const {error}=await supabase.from("studio_quotes").update(payload).eq("id",editingId);if(error)throw error;}
    else{const {error}=await supabase.from("studio_quotes").insert({...payload,status:"draft"});if(error)throw error;}
  },onSuccess:()=>{qc.invalidateQueries({queryKey:["admin","quotes"]});toast.success(editingId?"Oferta a fost actualizată.":"Oferta a fost creată.");if(!editingId)reset();else setEditingId(null);},onError:e=>toast.error(e instanceof Error?e.message:"Oferta nu a putut fi salvată.")});

  const updateStatus=useMutation({mutationFn:async({id,status}:{id:string,status:QuoteStatus})=>{
    const now=new Date().toISOString(); const patch:{status:string;sent_at?:string;accepted_at?:string;rejected_at?:string}={status}; if(status==="sent")patch.sent_at=now; if(status==="accepted")patch.accepted_at=now; if(status==="rejected")patch.rejected_at=now;
    const {error}=await supabase.from("studio_quotes").update(patch).eq("id",id);if(error)throw error;
  },onSuccess:()=>qc.invalidateQueries({queryKey:["admin","quotes"]})});
  const remove=useMutation({mutationFn:async(id:string)=>{const {error}=await supabase.from("studio_quotes").delete().eq("id",id);if(error)throw error;},onSuccess:()=>{qc.invalidateQueries({queryKey:["admin","quotes"]});toast.success("Oferta a fost ștearsă.")}});
  const addPayment=useMutation({mutationFn:async()=>{
    if(!paymentQuoteId) throw new Error("Selectează oferta.");
    const q=quotes.find(x=>x.id===paymentQuoteId); if(!q) throw new Error("Oferta nu a fost găsită.");
    const amount=Math.max(0,Number(paymentAmount)||0); if(!amount) throw new Error("Introdu o sumă.");
    const newPaid=Math.min(Number(q.total),Number(q.paid_amount)+amount);
    const {error}=await supabase.from("studio_quote_payments").insert({quote_id:q.id,amount,payment_date:new Date().toISOString().slice(0,10),method:paymentMethod,reference:paymentReference.trim()});
    if(error) throw error;
    const {error:updateError}=await supabase.from("studio_quotes").update({paid_amount:newPaid,payment_status:newPaid>=Number(q.total)&&Number(q.total)>0?"paid":"partial"}).eq("id",q.id);
    if(updateError) throw updateError;
  },onSuccess:()=>{qc.invalidateQueries({queryKey:["admin","quotes"]});qc.invalidateQueries({queryKey:["admin","quote-payments"]});setPaymentQuoteId(null);setPaymentAmount("");setPaymentReference("");toast.success("Plata a fost înregistrată.")},onError:e=>toast.error(e instanceof Error?e.message:"Plata nu a putut fi înregistrată.")});

  async function makeLink(id:string) {
    try { const {token}=await createQuotePublicLink({data:{quoteId:id}}); await supabase.from("studio_quotes").update({status:"sent",sent_at:new Date().toISOString()}).eq("id",id); qc.invalidateQueries({queryKey:["admin","quotes"]}); const url=`${window.location.origin}/q/${token}`; setShareUrl(url); await navigator.clipboard?.writeText(url); toast.success("Linkul securizat a fost copiat și oferta a fost marcată ca trimisă."); }
    catch(e){toast.error(e instanceof Error?e.message:"Nu s-a putut genera linkul.");}
  }

  async function downloadPdf(q: Quote) {
    const { jsPDF } = await import("jspdf/dist/jspdf.es.min.js"); const branding=await fetchBranding(); const doc=new jsPDF({unit:"mm",format:"a4"}); const left=18; let y=18;
    const studio=pdfText(branding?.studioName??"Foto-Video Studio");
    doc.setFont("helvetica","bold");doc.setFontSize(20);doc.text(studio,left,y);y+=9;
    doc.setFont("helvetica","normal");doc.setFontSize(10);doc.text("OFERTA COMERCIALA",left,y);doc.text(`OF-${new Date(q.created_at).getFullYear()}-${String(q.quote_number).padStart(4,"0")}`,190,y,{align:"right"});y+=8;
    doc.setDrawColor(180);doc.line(left,y,192,y);y+=8;
    const client=clients.find(c=>c.id===q.client_id)?.name??"Client"; const event=events.find(e=>e.id===q.event_id)?.title??"";
    doc.setFont("helvetica","bold");doc.text(pdfText(q.title),left,y);y+=6;doc.setFont("helvetica","normal");
    doc.text(`Client: ${pdfText(client)}`,left,y);if(event)doc.text(`Eveniment: ${pdfText(event)}`,110,y);y+=6;
    if(q.package_name_snapshot){doc.text(`Pachet: ${pdfText(q.package_name_snapshot)}`,left,y);y+=6;}
    if(q.valid_until)doc.text(`Valabila pana la: ${new Date(q.valid_until).toLocaleDateString("ro-RO")}`,left,y);y+=8;
    doc.setFont("helvetica","bold");doc.text("Servicii",left,y);y+=6;doc.setFont("helvetica","normal");
    for(const item of q.items??[]){
      if(y>270){doc.addPage();y=18;}
      const line=`${item.quantity} x ${pdfText(item.name)}${item.optional?" (optional)":""}`;
      doc.text(line,left,y);doc.text(money(Number(item.quantity)*Number(item.unitPrice),q.currency),192,y,{align:"right"});y+=5;
      if(item.details){doc.setFontSize(8);doc.setTextColor(90);doc.text(pdfText(item.details),left+5,y);doc.setTextColor(0);doc.setFontSize(10);y+=5;}
    }
    y+=3;doc.line(left,y,192,y);y+=7;
    const row=(label:string,value:string)=>{doc.text(label,left,y);doc.text(value,192,y,{align:"right"});y+=6;};
    row("Subtotal",money(Number(q.subtotal),q.currency)); if(q.discount_value>0)row("Reducere",`-${money(q.discount_type==="percent"?Number(q.subtotal)*Number(q.discount_value)/100:Number(q.discount_value),q.currency)}`);
    if(q.vat_enabled)row(`TVA ${q.vat_rate}%`,money(Number(q.vat_amount),q.currency));
    doc.setFont("helvetica","bold");row("TOTAL",money(Number(q.total),q.currency));doc.setFont("helvetica","normal");
    if(q.deposit_amount>0)row("Avans",money(Number(q.deposit_amount),q.currency));row("Sold",money(Math.max(0,Number(q.total)-Number(q.paid_amount)),q.currency));
    y+=4;doc.setFont("helvetica","bold");doc.text("Termeni si conditii",left,y);y+=6;doc.setFont("helvetica","normal");
    const terms=doc.splitTextToSize(pdfText(q.notes||"Oferta comerciala conform serviciilor de mai sus."),174);doc.text(terms,left,y);y+=terms.length*5+8;
    doc.setFontSize(8);doc.setTextColor(100);doc.text("Document generat din Foto-Video Studio",left,286);doc.text("Pagina 1",192,286,{align:"right"});
    doc.save(`OF-${new Date(q.created_at).getFullYear()}-${String(q.quote_number).padStart(4,"0")}.pdf`);
  }

  const stats=useMemo(()=>({draft:quotes.filter(q=>q.status==="draft").length,sent:quotes.filter(q=>q.status==="sent").length,accepted:quotes.filter(q=>q.status==="accepted").length,pipelineRon:quotes.filter(q=>["sent","accepted"].includes(q.status)&&q.currency==="RON").reduce((s,q)=>s+Number(q.total),0)}),[quotes]);

  return <AdminShell>
    <PageTitle title="Oferte" subtitle="Flux comercial complet: Pachet → Ofertă → Client → Eveniment → Acceptare → Avans → Proiect." />
    <div className="mb-8 grid gap-3 sm:grid-cols-4">
      {[[`Ciorne`,stats.draft],[`Trimise`,stats.sent],[`Acceptate`,stats.accepted],[`Pipeline RON`,money(stats.pipelineRon,"RON")]].map(([label,value])=><div key={String(label)} className="rounded-2xl border border-border/70 bg-card p-4"><p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{label}</p><p className="mt-2 text-xl font-medium">{value}</p></div>)}
    </div>
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(380px,0.9fr)]">
      <section className="rounded-3xl border border-border/70 bg-card p-6 sm:p-7">
        <div className="flex items-center justify-between gap-3"><div><p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">{editingId?"Editare":"Ofertă nouă"}</p><h2 className="font-serif text-2xl font-light">{editingId?"Actualizează oferta":"Construiește oferta"}</h2></div>{editingId?<Button variant="ghost" size="sm" onClick={reset}>Anulează</Button>:null}</div>
        <form className="mt-7 space-y-6" onSubmit={e=>{e.preventDefault();save.mutate();}}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label>Titlu ofertă</Label><Input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Pachet Nuntă Premium" required/></div>
            <div className="space-y-2"><Label>Pachet reutilizabil</Label><div className="flex gap-2"><select value={packageId} onChange={e=>importPackage(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Fără pachet / ofertă personalizată</option>{packages.map(p=><option key={p.id} value={p.id}>{p.name} — {money(Number(p.price),p.currency)}</option>)}</select><Button type="button" variant="outline" size="icon" onClick={()=>packageId&&importPackage(packageId)} aria-label="Reîncarcă pachet"><Package className="size-4"/></Button></div></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label>Client</Label><select value={clientId} onChange={e=>{setClientId(e.target.value);setEventId("");}} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Fără client</option>{clients.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div className="space-y-2"><Label>Eveniment</Label><select value={eventId} onChange={e=>setEventId(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Fără eveniment</option>{events.map(e=><option key={e.id} value={e.id}>{e.title}</option>)}</select></div>
            <div className="space-y-2"><Label>Monedă</Label><select value={currency} onChange={e=>setCurrency(e.target.value as Quote["currency"])} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option>RON</option><option>EUR</option><option>USD</option></select></div>
          </div>
          <div>
            <div className="flex items-center justify-between"><div><Label>Servicii și add-on-uri</Label><p className="text-xs text-muted-foreground">Prețurile sunt copiate în ofertă și rămân neschimbate dacă editezi ulterior pachetul.</p></div><Button type="button" variant="outline" size="sm" onClick={()=>setItems([...items,{name:"",details:"",quantity:1,unitPrice:0,optional:false}])}><Plus className="mr-2 size-3.5"/>Adaugă</Button></div>
            <div className="mt-3 space-y-2">{items.map((item,i)=><div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_70px_110px_80px_40px]"><Input placeholder="Serviciu" value={item.name} onChange={e=>setItems(items.map((x,j)=>j===i?{...x,name:e.target.value}:x))}/><Input placeholder="Detalii" value={item.details} onChange={e=>setItems(items.map((x,j)=>j===i?{...x,details:e.target.value}:x))}/><Input type="number" min="1" value={item.quantity} onChange={e=>setItems(items.map((x,j)=>j===i?{...x,quantity:Number(e.target.value)}:x))}/><Input type="number" min="0" step="0.01" placeholder="Preț" value={item.unitPrice} onChange={e=>setItems(items.map((x,j)=>j===i?{...x,unitPrice:Number(e.target.value)}:x))}/><label className="flex items-center justify-center gap-1 text-[10px] text-muted-foreground"><input type="checkbox" checked={item.optional} onChange={e=>setItems(items.map((x,j)=>j===i?{...x,optional:e.target.checked}:x))}/>Opțional</label><Button type="button" variant="ghost" size="icon" onClick={()=>setItems(items.length===1?[{name:"",details:"",quantity:1,unitPrice:0,optional:false}]:items.filter((_,j)=>j!==i))}><Trash2 className="size-4"/></Button></div>)}</div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-2"><Label>Reducere</Label><div className="flex gap-2"><Input type="number" min="0" step="0.01" value={discountValue} onChange={e=>setDiscountValue(e.target.value)}/><select value={discountType} onChange={e=>setDiscountType(e.target.value as Quote["discount_type"])} className="w-24 rounded-md border border-input bg-background px-2 text-sm"><option value="fixed">Sumă</option><option value="percent">%</option></select></div></div>
            <div className="space-y-2"><Label>TVA</Label><label className="flex h-10 items-center gap-2 rounded-md border border-input px-3 text-sm"><input type="checkbox" checked={vatEnabled} onChange={e=>setVatEnabled(e.target.checked)}/>Aplică TVA <Input className="ml-auto w-20" type="number" min="0" max="100" step="0.01" value={vatRate} onChange={e=>setVatRate(e.target.value)} disabled={!vatEnabled}/>%</label></div>
            <div className="space-y-2"><Label>Valabil până la</Label><Input type="date" value={validUntil} onChange={e=>setValidUntil(e.target.value)}/></div>
            <div className="rounded-2xl border border-border/70 bg-background px-4 py-3 text-sm"><span className="text-muted-foreground">Total</span><p className="text-xl font-medium">{money(total,currency)}</p><span className="text-xs text-muted-foreground">Subtotal {money(subtotal,currency)} · TVA {money(vatAmount,currency)}</span></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>Avans solicitat</Label><Input type="number" min="0" step="0.01" value={depositAmount} onChange={e=>setDepositAmount(e.target.value)}/></div><div className="space-y-2"><Label>Plătit până acum</Label><Input type="number" min="0" step="0.01" value={paidAmount} onChange={e=>setPaidAmount(e.target.value)}/></div></div>
          <div className="rounded-2xl border border-border/70 bg-background p-4 text-sm"><div className="flex justify-between"><span>Avans solicitat</span><strong>{money(deposit,currency)}</strong></div><div className="mt-1 flex justify-between"><span>Plătit</span><strong>{money(paid,currency)}</strong></div><div className="mt-1 flex justify-between"><span>Sold</span><strong>{money(balance,currency)}</strong></div></div>
          <div className="space-y-2"><Label>Note / termeni și condiții</Label><textarea value={notes} onChange={e=>setNotes(e.target.value)} rows={4} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"/></div>
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-5"><Button type="button" variant="outline" onClick={reset}>Ofertă nouă</Button><Button type="submit" disabled={save.isPending}><FileText className="mr-2 size-4"/>{save.isPending?"Se salvează…":editingId?"Salvează modificările":"Creează oferta"}</Button></div>
        </form>
        {shareUrl?<div className="mt-5 rounded-2xl border border-border/70 bg-background p-4"><p className="text-xs font-medium">Link client</p><p className="mt-1 break-all text-xs text-muted-foreground">{shareUrl}</p><div className="mt-3 flex gap-2"><Button size="sm" onClick={()=>navigator.clipboard?.writeText(shareUrl)}><Copy className="mr-2 size-3.5"/>Copiază</Button><Button size="sm" variant="outline" onClick={()=>window.open(shareUrl,"_blank","noopener,noreferrer")}><Link2 className="mr-2 size-3.5"/>Deschide</Button></div></div>:null}
      </section>
      <section className="rounded-3xl border border-border/70 bg-card p-6 sm:p-7">
        <p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Istoric comercial</p><h2 className="mt-1 font-serif text-2xl font-light">Oferte salvate</h2>
        <div className="mt-5 space-y-3">{isLoading?<p className="text-sm text-muted-foreground">Se încarcă…</p>:quotes.map(q=><article key={q.id} className="rounded-2xl border border-border/70 bg-background p-4">
          <div className="flex items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><h3 className="font-medium">{q.title}</h3><span className="rounded-full border px-2 py-0.5 text-[9px]">OF-{new Date(q.created_at).getFullYear()}-{String(q.quote_number).padStart(4,"0")}</span></div><p className="mt-1 text-lg">{money(Number(q.total),q.currency)}</p><p className="text-xs text-muted-foreground">{q.package_name_snapshot??"Ofertă personalizată"} · {q.payment_status==="paid"?"Plătită":q.payment_status==="partial"?"Plată parțială":"Neplătită"}</p></div><select value={q.status} onChange={e=>updateStatus.mutate({id:q.id,status:e.target.value as QuoteStatus})} className="rounded-md border border-input bg-background px-2 py-1 text-xs"><option value="draft">Ciornă</option><option value="sent">Trimisă</option><option value="accepted">Acceptată</option><option value="rejected">Respinsă</option><option value="expired">Expirată</option></select></div>
          <p className="mt-2 text-xs text-muted-foreground">{q.valid_until?"Valabilă până la "+new Date(q.valid_until).toLocaleDateString("ro-RO"):"Fără termen"} · Sold {money(Math.max(0,Number(q.total)-Number(q.paid_amount)),q.currency)}</p>
          <div className="mt-3 flex flex-wrap justify-end gap-1"><Button size="sm" variant="ghost" onClick={()=>editQuote(q)}><FileText className="mr-1.5 size-3.5"/>Editează</Button><Button size="sm" variant="ghost" onClick={()=>{setEditingId(null);setTitle(q.title+" — copie");setClientId(q.client_id??"");setEventId(q.event_id??"");setPackageId(q.package_id??"");setCurrency(q.currency);setDiscountType(q.discount_type);setDiscountValue(String(q.discount_value));setVatEnabled(q.vat_enabled);setVatRate(String(q.vat_rate));setDepositAmount(String(q.deposit_amount));setPaidAmount("0");setValidUntil(q.valid_until??"");setNotes(q.notes);setItems(q.items);window.scrollTo({top:0,behavior:"smooth"});}}><Copy className="mr-1.5 size-3.5"/>Duplică</Button><Button size="sm" variant="ghost" onClick={()=>downloadPdf(q)}><Download className="mr-1.5 size-3.5"/>PDF</Button><Button size="sm" variant="ghost" onClick={()=>makeLink(q.id)}><Link2 className="mr-1.5 size-3.5"/>Link client</Button><Button size="sm" variant="ghost" onClick={()=>setPaymentQuoteId(paymentQuoteId===q.id?null:q.id)}>Înregistrează plată</Button><Button size="sm" variant="ghost" onClick={()=>remove.mutate(q.id)}><Trash2 className="size-3.5"/></Button></div>{paymentQuoteId===q.id?<div className="mt-3 rounded-2xl border border-border/70 p-3"><div className="grid gap-2 sm:grid-cols-[120px_130px_1fr_auto]"><Input type="number" min="0.01" step="0.01" placeholder="Sumă" value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)}/><select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm"><option value="transfer">Transfer</option><option value="cash">Numerar</option><option value="card">Card</option><option value="other">Altele</option></select><Input placeholder="Referință / OP" value={paymentReference} onChange={e=>setPaymentReference(e.target.value)}/><Button size="sm" onClick={()=>addPayment.mutate()} disabled={addPayment.isPending}>Salvează</Button></div><div className="mt-3 space-y-1 text-[11px] text-muted-foreground">{payments.filter(p=>p.quote_id===q.id).map(p=><p key={p.id}>{new Date(p.payment_date).toLocaleDateString("ro-RO")} · {money(Number(p.amount),q.currency)} · {p.method}{p.reference?" · "+p.reference:""}</p>)}</div></div> : null}
        </article>)}</div>
      </section>
    </div>
  </AdminShell>;
}
