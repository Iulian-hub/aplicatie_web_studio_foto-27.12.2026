import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Pencil, Plus, Ticket, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AdminShell, PageTitle } from "@/components/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const db: any = supabase as any;
type PromoCode = {
  id: string; code: string; discount_type: "percent" | "fixed"; discount_value: number;
  currency: "RON" | "EUR" | "USD"; max_uses: number | null; usage_count: number;
  starts_at: string | null; expires_at: string | null; active: boolean; created_at: string;
};
type Draft = {
  code: string; discountType: "percent" | "fixed"; discountValue: string; currency: "RON" | "EUR" | "USD";
  maxUses: string; startsAt: string; expiresAt: string; active: boolean;
};
const emptyDraft: Draft = { code: "", discountType: "percent", discountValue: "10", currency: "RON", maxUses: "", startsAt: "", expiresAt: "", active: true };
const localDateTime = (value: string | null) => value ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
const displayDiscount = (item: PromoCode) => item.discount_type === "percent"
  ? `${Number(item.discount_value)}%`
  : `${Number(item.discount_value).toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${item.currency}`;

export const Route = createFileRoute("/_authenticated/admin/promotions")({
  head: () => ({ meta: [{ title: "Coduri promoționale — TehnoBootStudio" }, { name: "robots", content: "noindex" }] }),
  component: PromoManagement,
});

function PromoManagement() {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyCopy, setBusyCopy] = useState<string | null>(null);

  const { data: promos = [], isLoading, error } = useQuery<PromoCode[]>({
    queryKey: ["admin", "promo-codes"],
    queryFn: async () => {
      const { data, error } = await db.from("promo_codes")
        .select("id,code,discount_type,discount_value,currency,max_uses,usage_count,starts_at,expires_at,active,created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as PromoCode[];
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      const code = draft.code.trim().toUpperCase();
      const value = Number(draft.discountValue);
      const maxUses = draft.maxUses.trim() ? Number(draft.maxUses) : null;
      if (!/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(code)) throw new Error("Codul trebuie să aibă 3–40 de caractere: litere, cifre, - sau _.");
      if (!Number.isFinite(value) || value <= 0 || (draft.discountType === "percent" && value > 100) || (draft.discountType === "fixed" && value > 100000)) throw new Error("Valoarea reducerii nu este validă.");
      if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 10000000)) throw new Error("Limita de utilizări trebuie să fie un număr întreg pozitiv.");
      const startsAt = draft.startsAt ? new Date(draft.startsAt).toISOString() : null;
      const expiresAt = draft.expiresAt ? new Date(draft.expiresAt).toISOString() : null;
      if (startsAt && expiresAt && new Date(startsAt) >= new Date(expiresAt)) throw new Error("Data de expirare trebuie să fie după data de început.");
      const values = { code, discount_type: draft.discountType, discount_value: value, currency: draft.currency, max_uses: maxUses, starts_at: startsAt, expires_at: expiresAt, active: draft.active, updated_at: new Date().toISOString() };
      const query = editingId
        ? db.from("promo_codes").update(values).eq("id", editingId)
        : db.from("promo_codes").insert(values);
      const { error } = await query;
      if (error) {
        if (error.code === "23505") throw new Error("Există deja un cod cu acest nume.");
        throw error;
      }
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["admin", "promo-codes"] });
      setDraft(emptyDraft); setEditingId(null);
      toast.success(editingId ? "Codul promoțional a fost actualizat." : "Codul promoțional a fost creat.");
    },
    onError: (e: Error) => toast.error(e.message || "Codul promoțional nu a putut fi salvat."),
  });

  const toggleActive = useMutation({
    mutationFn: async (item: PromoCode) => {
      const { error } = await db.from("promo_codes").update({ active: !item.active, updated_at: new Date().toISOString() }).eq("id", item.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "promo-codes"] }),
    onError: (e: Error) => toast.error(e.message || "Starea codului nu a putut fi modificată."),
  });

  function edit(item: PromoCode) {
    setEditingId(item.id);
    setDraft({ code: item.code, discountType: item.discount_type, discountValue: String(item.discount_value), currency: item.currency, maxUses: item.max_uses === null ? "" : String(item.max_uses), startsAt: localDateTime(item.starts_at), expiresAt: localDateTime(item.expires_at), active: item.active });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setBusyCopy(code);
      toast.success("Cod copiat.");
      window.setTimeout(() => setBusyCopy(null), 1500);
    } catch {
      toast.error("Codul nu a putut fi copiat automat.");
    }
  }

  return <AdminShell>
    <PageTitle title="Coduri promoționale" subtitle="Creează reduceri pentru clienți și folosește codurile în formularul public de programare. Codurile sunt verificate din nou pe server la trimiterea solicitării." />
    <section className="mb-8 rounded-3xl border border-border/70 bg-card p-5 sm:p-7">
      <div className="mb-5 flex items-center gap-3"><Ticket className="size-5" /><h2 className="font-serif text-2xl font-light">{editingId ? "Editează codul" : "Creează un cod"}</h2></div>
      <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={e => { e.preventDefault(); save.mutate(); }}>
        <div className="space-y-2"><Label htmlFor="promo-code">Cod promoțional</Label><Input id="promo-code" required minLength={3} maxLength={40} value={draft.code} onChange={e => setDraft(d => ({ ...d, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "") }))} placeholder="BUNVENIT10" /></div>
        <div className="space-y-2"><Label htmlFor="promo-type">Tipul reducerii</Label><select id="promo-type" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={draft.discountType} onChange={e => setDraft(d => ({ ...d, discountType: e.target.value as Draft["discountType"] }))}><option value="percent">Procent (%)</option><option value="fixed">Sumă fixă</option></select></div>
        <div className="space-y-2"><Label htmlFor="promo-value">Valoarea reducerii</Label><Input id="promo-value" type="number" required min="0.01" max={draft.discountType === "percent" ? 100 : 100000} step="0.01" value={draft.discountValue} onChange={e => setDraft(d => ({ ...d, discountValue: e.target.value }))} /></div>
        {draft.discountType === "fixed" ? <div className="space-y-2"><Label htmlFor="promo-currency">Monedă</Label><select id="promo-currency" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={draft.currency} onChange={e => setDraft(d => ({ ...d, currency: e.target.value as Draft["currency"] }))}><option>RON</option><option>EUR</option><option>USD</option></select></div> : null}
        <div className="space-y-2"><Label htmlFor="promo-limit">Număr maxim de utilizări (opțional)</Label><Input id="promo-limit" type="number" min="1" step="1" value={draft.maxUses} onChange={e => setDraft(d => ({ ...d, maxUses: e.target.value }))} placeholder="Nelimitat" /></div>
        <div className="space-y-2"><Label htmlFor="promo-start">Valabil de la (opțional)</Label><Input id="promo-start" type="datetime-local" value={draft.startsAt} onChange={e => setDraft(d => ({ ...d, startsAt: e.target.value }))} /></div>
        <div className="space-y-2"><Label htmlFor="promo-end">Expiră la (opțional)</Label><Input id="promo-end" type="datetime-local" value={draft.expiresAt} onChange={e => setDraft(d => ({ ...d, expiresAt: e.target.value }))} /></div>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={draft.active} onChange={e => setDraft(d => ({ ...d, active: e.target.checked }))} /> Activ imediat</label>
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
          <Button type="submit" disabled={save.isPending}><Plus className="mr-2 size-4" />{save.isPending ? "Se salvează…" : editingId ? "Salvează modificările" : "Creează codul"}</Button>
          {editingId ? <Button type="button" variant="outline" onClick={() => { setEditingId(null); setDraft(emptyDraft); }}><X className="mr-2 size-4" />Renunță la editare</Button> : null}
        </div>
      </form>
    </section>
    <section className="rounded-3xl border border-border/70 bg-card p-5 sm:p-7">
      <div className="mb-5 flex items-center gap-3"><Ticket className="size-5" /><h2 className="font-serif text-2xl font-light">Coduri existente</h2><span className="ml-auto rounded-full bg-muted px-3 py-1 text-xs">{promos.length}</span></div>
      {isLoading ? <p className="text-sm text-muted-foreground">Se încarcă codurile…</p> : null}
      {error ? <p className="text-sm text-destructive">Nu s-au putut încărca codurile. Verifică dacă migrarea bazei de date a fost aplicată.</p> : null}
      <div className="space-y-3">{promos.map(item => <article key={item.id} className="flex flex-col gap-4 rounded-2xl border border-border/70 p-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-mono text-lg font-semibold tracking-wide">{item.code}</h3><span className={item.active ? "rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-700 dark:text-emerald-400" : "rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground"}>{item.active ? "Activ" : "Dezactivat"}</span></div><p className="mt-1 text-sm">{displayDiscount(item)} reducere · Folosit de {item.usage_count}{item.max_uses === null ? " ori" : ` din ${item.max_uses}`}</p><p className="mt-1 text-xs text-muted-foreground">{item.starts_at ? `De la ${new Date(item.starts_at).toLocaleString("ro-RO")}` : "Fără dată de început"} · {item.expires_at ? `Până la ${new Date(item.expires_at).toLocaleString("ro-RO")}` : "Fără expirare"}</p></div>
        <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={() => copyCode(item.code)}><Copy className="mr-2 size-3.5" />{busyCopy === item.code ? "Copiat" : "Copiază"}</Button><Button type="button" size="sm" variant="outline" onClick={() => edit(item)}><Pencil className="mr-2 size-3.5" />Editează</Button><Button type="button" size="sm" variant={item.active ? "secondary" : "default"} disabled={toggleActive.isPending} onClick={() => toggleActive.mutate(item)}>{item.active ? "Dezactivează" : "Activează"}</Button></div>
      </article>)}</div>
      {!isLoading && !error && promos.length === 0 ? <p className="rounded-2xl border border-dashed p-7 text-center text-sm text-muted-foreground">Nu ai creat încă niciun cod promoțional.</p> : null}
    </section>
  </AdminShell>;
}
