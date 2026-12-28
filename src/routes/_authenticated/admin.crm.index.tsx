import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Search, UserPlus, Users, ArrowUpRight } from "lucide-react";
import { AdminShell, PageTitle } from "@/components/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { crmCreateContact, crmListContacts } from "@/lib/crm.functions";

export const Route = createFileRoute("/_authenticated/admin/crm/")({
  head: () => ({ meta: [{ title: "Relații cu clienții — TehnoBootStudio" }, { name: "robots", content: "noindex" }] }),
  component: CrmContacts,
});
type CrmContactSummary = { id:string; full_name:string; email:string|null; phone:string|null; relationship_status:string; completedRequests:number; loyaltyScore:number };
const labels:Record<string,string>={new:"Nou",in_discussion:"În discuție",active_client:"Client activ",recurring_client:"Client recurent",archived:"Arhivat"};

function CrmContacts() {
  const qc=useQueryClient(), fetchContacts=useServerFn(crmListContacts), createContact=useServerFn(crmCreateContact);
  const [search,setSearch]=useState(""),[status,setStatus]=useState("all"),[showForm,setShowForm]=useState(false);
  const [form,setForm]=useState({fullName:"",email:"",phone:"",age:""});
  const {data:contacts,isLoading,error}=useQuery<CrmContactSummary[]>({queryKey:["admin","crm","contacts",search,status],queryFn:()=>fetchContacts({data:{search,status:status as "all"|"new"|"in_discussion"|"active_client"|"recurring_client"|"archived"}})});
  const create=useMutation({mutationFn:()=>createContact({data:{fullName:form.fullName,email:form.email,phone:form.phone,age:form.age?Number(form.age):null}}),onSuccess:async()=>{setForm({fullName:"",email:"",phone:"",age:""});setShowForm(false);await qc.invalidateQueries({queryKey:["admin","crm","contacts"]});toast.success("Profilul a fost creat.");},onError:(e:Error)=>toast.error(e.message)});
  const total=contacts?.length??0,converted=contacts?.filter(c=>c.completedRequests>0).length??0,pending=contacts?.filter(c=>["new","in_discussion"].includes(c.relationship_status)).length??0;
  return <AdminShell>
    <PageTitle title="Relații cu clienții" subtitle="Registrul central al persoanelor care au solicitat, au folosit sau au discutat despre serviciile studioului."/>
    <div className="mb-7 grid grid-cols-2 gap-3 md:grid-cols-3">{[{label:"Persoane în registru",value:total},{label:"Cu colaborări finalizate",value:converted},{label:"Solicitanți noi / în discuție",value:pending}].map(x=><div key={x.label} className="rounded-2xl border border-border/70 bg-card p-4"><p className="text-xs text-muted-foreground">{x.label}</p><p className="mt-2 font-serif text-3xl">{x.value}</p></div>)}</div>
    <div className="mb-5 flex flex-col gap-3 sm:flex-row"><div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"/><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Caută după nume, telefon sau e-mail…" className="pl-9"/></div><select aria-label="Filtrează după statut" value={status} onChange={e=>setStatus(e.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm"><option value="all">Toate statuturile</option><option value="new">Nou</option><option value="in_discussion">În discuție</option><option value="active_client">Client activ</option><option value="recurring_client">Client recurent</option><option value="archived">Arhivat</option></select><Button onClick={()=>setShowForm(v=>!v)}><UserPlus className="mr-2 size-4"/>{showForm?"Închide":"Persoană nouă"}</Button></div>
    {showForm?<form onSubmit={e=>{e.preventDefault();create.mutate();}} className="mb-6 grid gap-4 rounded-2xl border border-border bg-card p-5 sm:grid-cols-2 lg:grid-cols-5">
      <div className="space-y-2 lg:col-span-2"><Label htmlFor="crm-name">Nume și prenume *</Label><Input id="crm-name" required maxLength={160} value={form.fullName} onChange={e=>setForm({...form,fullName:e.target.value})}/></div>
      <div className="space-y-2"><Label htmlFor="crm-phone">Telefon</Label><Input id="crm-phone" maxLength={40} value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></div>
      <div className="space-y-2"><Label htmlFor="crm-email">E-mail</Label><Input id="crm-email" type="email" maxLength={254} value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></div>
      <div className="space-y-2"><Label htmlFor="crm-age">Vârstă (opțional)</Label><Input id="crm-age" type="number" min="1" max="120" value={form.age} onChange={e=>setForm({...form,age:e.target.value})}/></div>
      <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-5"><Button type="submit" disabled={create.isPending||!form.fullName.trim()}>{create.isPending?"Se salvează…":"Creează profil"}</Button><p className="text-xs text-muted-foreground">Solicitările și istoricul se adaugă după crearea profilului.</p></div>
    </form>:null}
    <section className="overflow-hidden rounded-2xl border border-border/70 bg-card"><div className="flex items-center justify-between border-b border-border/70 px-5 py-4"><div className="flex items-center gap-2"><Users className="size-4 text-muted-foreground"/><h2 className="font-medium">Registru persoane</h2></div><span className="text-xs text-muted-foreground">{total} rezultate · max. 500</span></div>
      {isLoading?<p className="p-8 text-center text-sm text-muted-foreground">Se încarcă registrul…</p>:null}{error?<p className="p-8 text-center text-sm text-destructive">{error instanceof Error?error.message:"Registrul nu este disponibil."}</p>:null}
      <div className="divide-y divide-border/70">{(contacts??[]).map(c=><Link key={c.id} to="/admin/crm/$contactId" params={{contactId:c.id}} className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="truncate font-medium">{c.full_name}</p><p className="mt-1 truncate text-xs text-muted-foreground">{c.phone||"Fără telefon"}{c.email?" · "+c.email:""}</p></div><div className="flex flex-wrap items-center gap-2 text-xs"><span className="rounded-full bg-muted px-3 py-1">{labels[c.relationship_status]??c.relationship_status}</span><span className="text-muted-foreground">{c.completedRequests} finalizate</span><span className="text-muted-foreground">Fidelitate {c.loyaltyScore}/100</span><ArrowUpRight className="size-4 text-muted-foreground"/></div></Link>)}
      {!isLoading&&!error&&total===0?<div className="p-10 text-center"><Users className="mx-auto size-8 text-muted-foreground"/><p className="mt-3 font-medium">Nu există persoane în registru.</p><p className="mt-1 text-sm text-muted-foreground">Adaugă și persoanele care au solicitat o ofertă, chiar dacă nu au finalizat comanda.</p></div>:null}</div>
    </section>
    <p className="mt-4 text-xs text-muted-foreground">Scorul este vizibil doar administratorilor. Formula inițială: 10 puncte pentru fiecare dintre primele 5 colaborări finalizate, 10 puncte pentru fiecare dintre primele 3 reveniri și 1 punct pentru fiecare 100 RON din valoarea finală cumulată (maximum 100). Solicitările nefinalizate și feedbackul negativ nu scad scorul; formula poate fi ajustată după testare.</p>
  </AdminShell>;
}
