import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Wallet, PlusCircle, CheckCircle2 } from "lucide-react";
import { AdminShell, PageTitle } from "@/components/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminGetPartnerData } from "@/lib/partner.functions";
import { adminCreateCommission, adminGetCommissions, adminUpdateCommission } from "@/lib/collaboration.functions";

export const Route = createFileRoute("/_authenticated/admin/commissions")({
  head: () => ({ meta: [{ title: "Comisioane parteneri — TehnoBootStudio" }, { name: "robots", content: "noindex" }] }),
  component: CommissionManagement,
});
const statusLabels: Record<string, string> = { pending: "În așteptare", approved: "Aprobat", paid: "Achitat", cancelled: "Anulat" };

function CommissionManagement() {
  const qc = useQueryClient();
  const fetchCommissions = useServerFn(adminGetCommissions);
  const fetchPartners = useServerFn(adminGetPartnerData);
  const create = useServerFn(adminCreateCommission);
  const update = useServerFn(adminUpdateCommission);
  const commissionsQuery = useQuery({ queryKey: ["admin", "commissions"], queryFn: () => fetchCommissions() });
  const partnersQuery = useQuery({ queryKey: ["admin", "partners"], queryFn: () => fetchPartners() });
  const [partnerId, setPartnerId] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [referralId, setReferralId] = useState("");
  const [status, setStatus] = useState<"pending" | "approved">("pending");
  const refresh = async () => { await Promise.all([qc.invalidateQueries({ queryKey: ["admin", "commissions"] }), qc.invalidateQueries({ queryKey: ["partner-earnings"] })]); };
  const createMutation = useMutation({
    mutationFn: () => create({ data: { partnerId, description, amount: Number(amount), referralId: referralId || null, currency: "RON", status } }),
    onSuccess: async () => { setDescription(""); setAmount(""); setReferralId(""); setStatus("pending"); await refresh(); toast.success("Comision înregistrat."); },
    onError: (error: Error) => toast.error(error.message),
  });
  const updateMutation = useMutation({
    mutationFn: (input: { commissionId: string; status: "pending" | "approved" | "paid" | "cancelled" }) => update({ data: input }),
    onSuccess: async () => { await refresh(); toast.success("Statusul comisionului a fost actualizat."); },
    onError: (error: Error) => toast.error(error.message),
  });
  const activePartners = (partnersQuery.data?.profiles ?? []).filter((p: any) => p.status === "active");
  return <AdminShell>
    <PageTitle title="Comisioane parteneri" subtitle="Înregistrează comisioane și urmărește aprobarea și plata lor. Încasările trebuie confirmate înainte de marcare."/>
    <section className="mb-8 rounded-3xl border border-border/70 bg-card p-5 sm:p-7">
      <div className="mb-5 flex items-center gap-3"><PlusCircle className="size-5"/><h2 className="font-serif text-2xl font-light">Înregistrează un comision</h2></div>
      {partnersQuery.isLoading ? <p className="text-sm text-muted-foreground">Se încarcă partenerii…</p> : null}
      <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={e => { e.preventDefault(); createMutation.mutate(); }}>
        <div className="space-y-1.5 sm:col-span-2 lg:col-span-1"><Label>Partener activ</Label><select required value={partnerId} onChange={e=>setPartnerId(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Selectează partenerul</option>{activePartners.map((p:any)=><option key={p.user_id} value={p.user_id}>{p.company_name || p.contact_name || p.email}</option>)}</select></div>
        <div className="space-y-1.5"><Label>Descriere / client</Label><Input required maxLength={240} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Ex.: Recomandare ședință foto"/></div>
        <div className="space-y-1.5"><Label>Comision (RON)</Label><Input required type="number" min="0.01" max="10000000" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)}/></div>
        <div className="space-y-1.5"><Label>ID recomandare (opțional)</Label><Input value={referralId} onChange={e=>setReferralId(e.target.value)} placeholder="UUID-ul recomandării"/></div>
        <div className="space-y-1.5"><Label>Status inițial</Label><select value={status} onChange={e=>setStatus(e.target.value as "pending"|"approved")} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="pending">În așteptare</option><option value="approved">Aprobat</option></select></div>
        <div className="flex items-end"><Button type="submit" disabled={createMutation.isPending || !partnerId || !description.trim() || !(Number(amount)>0)}><Wallet className="mr-2 size-4"/>{createMutation.isPending?"Se salvează…":"Înregistrează comisionul"}</Button></div>
      </form>
    </section>
    <section className="rounded-3xl border border-border/70 bg-card p-5 sm:p-7">
      <div className="mb-5 flex items-center gap-3"><CheckCircle2 className="size-5"/><h2 className="font-serif text-2xl font-light">Istoric comisioane</h2></div>
      {commissionsQuery.isLoading ? <p className="text-sm text-muted-foreground">Se încarcă…</p> : null}
      {commissionsQuery.error ? <p className="text-sm text-destructive">{commissionsQuery.error instanceof Error ? commissionsQuery.error.message : "Nu s-au putut încărca comisioanele."}</p> : null}
      <div className="space-y-3">{(commissionsQuery.data ?? []).map((item:any)=><article key={item.id} className="grid gap-3 rounded-2xl border border-border/70 p-4 sm:grid-cols-[1fr_auto] sm:items-center"><div><p className="font-medium">{item.description}</p><p className="mt-1 text-xs text-muted-foreground">{item.partner_profiles?.company_name || item.partner_profiles?.contact_name || item.partner_profiles?.email || item.partner_id} · {new Date(item.earned_at).toLocaleDateString("ro-RO")}</p><p className="mt-2 text-lg tabular-nums">{Number(item.amount).toLocaleString("ro-RO",{maximumFractionDigits:2})} {item.currency}</p>{item.paid_at?<p className="text-xs text-muted-foreground">Achitat la {new Date(item.paid_at).toLocaleDateString("ro-RO")}</p>:null}</div><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-muted px-3 py-1 text-xs">{statusLabels[item.status]??item.status}</span><select aria-label="Status comision" value={item.status} disabled={updateMutation.isPending} onChange={e=>updateMutation.mutate({commissionId:item.id,status:e.target.value as "pending"|"approved"|"paid"|"cancelled"})} className="h-9 rounded-md border border-input bg-background px-2 text-xs"><option value="pending">În așteptare</option><option value="approved">Aprobat</option><option value="paid">Achitat</option><option value="cancelled">Anulat</option></select></div></article>)}</div>
      {!commissionsQuery.isLoading && !commissionsQuery.error && (commissionsQuery.data??[]).length===0 ? <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nu există comisioane înregistrate încă.</p> : null}
    </section>
  </AdminShell>;
}
