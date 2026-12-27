import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  Package,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AdminShell, PageTitle } from "@/components/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type PackageItem = {
  name: string;
  details: string;
  quantity?: number;
  unitPrice?: number;
  optional?: boolean;
  unitCost?: number;
};

type StudioPackage = {
  id: string;
  name: string;
  category: string;
  description: string;
  price: number;
  currency: "RON" | "EUR" | "USD";
  duration_hours: number;
  delivery_days: number;
  included_photos: number;
  revision_rounds: number;
  notes: string;
  items: PackageItem[];
  active: boolean;
  created_at: string;
  updated_at: string;
  estimated_cost: number;
};

type PackageDraft = {
  name: string;
  category: string;
  description: string;
  price: string;
  currency: "RON" | "EUR" | "USD";
  durationHours: string;
  deliveryDays: string;
  includedPhotos: string;
  revisionRounds: string;
  notes: string;
  items: PackageItem[];
  active: boolean;
  estimatedCost: string;
};

const emptyDraft: PackageDraft = {
  name: "",
  category: "Fotografie",
  description: "",
  price: "0",
  currency: "RON",
  durationHours: "0",
  deliveryDays: "0",
  includedPhotos: "0",
  revisionRounds: "0",
  notes: "",
  items: [{ name: "", details: "", quantity: 1, unitPrice: 0, optional: false }],
  active: true,
  estimatedCost: "0",
};

const categories = ["Fotografie", "Video", "Foto + Video", "Nuntă", "Eveniment", "Personalizat"];

function money(value: number, currency: string) {
  return `${value.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

export const Route = createFileRoute("/_authenticated/admin/packages/")({
  head: () => ({
    meta: [
      { title: "Pachete — Foto-Video Studio" },
      { name: "description", content: "Construiește pachete reutilizabile de servicii foto și video." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Packages,
});

function Packages() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<PackageDraft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("Toate");

  const { data: packages, isLoading } = useQuery({
    queryKey: ["admin", "studio-packages"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("studio_packages")
        .select(
          "id, name, category, description, price, currency, duration_hours, delivery_days, included_photos, revision_rounds, notes, items, active, created_at, updated_at, estimated_cost",
        )
        .order("active", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as StudioPackage[];
    },
  });

  const visiblePackages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (packages ?? []).filter((pkg) => {
      const matchesSearch =
        !q ||
        pkg.name.toLowerCase().includes(q) ||
        pkg.description.toLowerCase().includes(q) ||
        pkg.category.toLowerCase().includes(q);
      const matchesCategory = categoryFilter === "Toate" || pkg.category === categoryFilter;
      return matchesSearch && matchesCategory;
    });
  }, [packages, search, categoryFilter]);

  const save = useMutation({
    mutationFn: async () => {
      const name = draft.name.trim();
      if (!name) throw new Error("Numele pachetului este obligatoriu.");

      const price = Number(draft.price);
      const durationHours = Number(draft.durationHours);
      const deliveryDays = Number(draft.deliveryDays);
      const includedPhotos = Number(draft.includedPhotos);
      const revisionRounds = Number(draft.revisionRounds);
      const estimatedCost = Number(draft.estimatedCost);

      if (!Number.isFinite(price) || price < 0) throw new Error("Introdu un preț valid pentru pachet.");
      if (![durationHours, deliveryDays, includedPhotos, revisionRounds, estimatedCost].every((v) => Number.isFinite(v) && v >= 0)) {
        throw new Error("Limitele pachetului trebuie să fie zero sau mai mari.");
      }

      const items = draft.items
        .map((item) => ({
          name: item.name.trim(),
          details: item.details.trim(),
          quantity: Math.max(1, Number(item.quantity) || 1),
          unitPrice: Math.max(0, Number(item.unitPrice) || 0),
          optional: Boolean(item.optional),
          unitCost: Math.max(0, Number(item.unitCost) || 0),
        }))
        .filter((item) => item.name);

      if (items.length === 0) throw new Error("Adaugă cel puțin un serviciu în pachet.");

      const payload = {
        name,
        category: draft.category.trim() || "Personalizat",
        description: draft.description.trim(),
        price: Math.round(price * 100) / 100,
        currency: draft.currency,
        duration_hours: Math.round(durationHours * 100) / 100,
        delivery_days: Math.round(deliveryDays),
        included_photos: Math.round(includedPhotos),
        revision_rounds: Math.round(revisionRounds),
        notes: draft.notes.trim(),
        items,
        estimated_cost: Math.round(estimatedCost * 100) / 100,
        active: draft.active,
      };

      if (editingId) {
        const { error } = await supabase.from("studio_packages").update(payload).eq("id", editingId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("studio_packages").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "studio-packages"] });
      const wasEditing = Boolean(editingId);
      setDraft(emptyDraft);
      setEditingId(null);
      toast.success(wasEditing ? "Pachet actualizat" : "Pachet creat");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Pachetul nu a putut fi salvat"),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("studio_packages").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "studio-packages"] });
      setDraft(emptyDraft);
      setEditingId(null);
      toast.success("Pachet șters");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Pachetul nu a putut fi șters"),
  });

  function editPackage(pkg: StudioPackage) {
    setEditingId(pkg.id);
    setDraft({
      name: pkg.name,
      category: pkg.category || "Personalizat",
      description: pkg.description,
      price: String(pkg.price ?? 0),
      currency: pkg.currency,
      durationHours: String(pkg.duration_hours ?? 0),
      deliveryDays: String(pkg.delivery_days ?? 0),
      includedPhotos: String(pkg.included_photos ?? 0),
      revisionRounds: String(pkg.revision_rounds ?? 0),
      notes: pkg.notes ?? "",
      estimatedCost: String(pkg.estimated_cost ?? 0),
      items: pkg.items?.length
        ? pkg.items.map((item) => ({
            name: item.name ?? "",
            details: item.details ?? "",
            quantity: item.quantity ?? 1,
            unitPrice: item.unitPrice ?? 0,
            optional: Boolean(item.optional),
            unitCost: item.unitCost ?? 0,
          }))
        : emptyDraft.items,
      active: pkg.active,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function duplicatePackage(pkg: StudioPackage) {
    setEditingId(null);
    setDraft({
      name: `${pkg.name} Copie`,
      category: pkg.category || "Personalizat",
      description: pkg.description,
      price: String(pkg.price ?? 0),
      currency: pkg.currency,
      durationHours: String(pkg.duration_hours ?? 0),
      deliveryDays: String(pkg.delivery_days ?? 0),
      includedPhotos: String(pkg.included_photos ?? 0),
      revisionRounds: String(pkg.revision_rounds ?? 0),
      notes: pkg.notes ?? "",
      estimatedCost: String(pkg.estimated_cost ?? 0),
      items: pkg.items?.length ? pkg.items.map((item) => ({ ...item })) : emptyDraft.items,
      active: true,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
    toast.message("Pachetul a fost copiat în constructor. Verifică-l și salvează-l.");
  }

  function addItem() {
    setDraft((current) => ({
      ...current,
      items: [
        ...current.items,
        { name: "", details: "", quantity: 1, unitPrice: 0, unitCost: 0, optional: false },
      ],
    }));
  }

  function removeItem(index: number) {
    setDraft((current) => ({
      ...current,
      items:
        current.items.length === 1
          ? [{ name: "", details: "", quantity: 1, unitPrice: 0, unitCost: 0, optional: false }]
          : current.items.filter((_, i) => i !== index),
    }));
  }

  function updateItem(index: number, field: keyof PackageItem, value: string | boolean) {
    setDraft((current) => ({
      ...current,
      items: current.items.map((item, i) =>
        i === index
          ? {
              ...item,
              [field]:
                field === "quantity" || field === "unitPrice" || field === "unitCost"
                  ? Number(value)
                  : value,
            }
          : item,
      ),
    }));
  }

  function moveItem(index: number, direction: -1 | 1) {
    setDraft((current) => {
      const next = index + direction;
      if (next < 0 || next >= current.items.length) return current;
      const items = [...current.items];
      const currentItem = items[index];
      const nextItem = items[next];
      if (!currentItem || !nextItem) return current;
      items[index] = nextItem;
      items[next] = currentItem;
      return { ...current, items };
    });
  }

  function resetEditor() {
    setDraft(emptyDraft);
    setEditingId(null);
  }

  const itemEstimate = draft.items.reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0), 0);
  const itemCostEstimate = draft.items.reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitCost) || 0), 0);
  const internalCost = Math.max(0, Number(draft.estimatedCost) || 0);
  const grossMargin = Number(draft.price) - internalCost;
  const marginPercent = Number(draft.price) > 0 ? (grossMargin / Number(draft.price)) * 100 : 0;

  return (
    <AdminShell>
      <PageTitle
        title="Pachete"
        subtitle="Construiește pachete reutilizabile de servicii cu prețuri, livrabile, limite și termene de livrare."
      />

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
        <section className="rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.22)] sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                {editingId ? "Editează pachet" : "Constructor de pachete"}
              </p>
              <h2 className="mt-1 font-serif text-2xl font-light">
                {editingId ? "Actualizează pachetul de servicii" : "Creează un pachet de servicii"}
              </h2>
            </div>
            {editingId ? (
              <Button type="button" variant="ghost" size="sm" onClick={resetEditor}>
                <X className="mr-2 size-3.5" /> Anulează
              </Button>
            ) : null}
          </div>

          <form
            className="mt-7 space-y-7"
            onSubmit={(event) => {
              event.preventDefault();
              save.mutate();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
              <div className="space-y-2">
                <Label htmlFor="package-name">Numele pachetului</Label>
                <Input
                  id="package-name"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="Nuntă Premium"
                  maxLength={120}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="package-category">Categorie</Label>
                <select
                  id="package-category"
                  value={draft.category}
                  onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                >
                  {categories.map((category) => <option key={category}>{category}</option>)}
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
              <div className="space-y-2">
                <Label htmlFor="package-description">Descriere</Label>
                <textarea
                  id="package-description"
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  maxLength={500}
                  rows={3}
                  placeholder="O descriere scurtă, destinată clientului."
                  className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="package-price">Preț pachet</Label>
                <div className="flex gap-2">
                  <Input
                    id="package-price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={draft.price}
                    onChange={(e) => setDraft({ ...draft, price: e.target.value })}
                    required
                  />
                  <select
                    value={draft.currency}
                    onChange={(e) => setDraft({ ...draft, currency: e.target.value as PackageDraft["currency"] })}
                    className="w-24 rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                    aria-label="Monedă"
                  >
                    <option value="RON">RON</option>
                    <option value="EUR">EUR</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
              </div>
            </div>

            <div>
              <div className="mb-3">
                <Label>Livrabile și limite</Label>
                <p className="mt-1 text-xs text-muted-foreground">Informații care pot fi folosite ulterior în oferte și propuneri pentru clienți.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Timp de fotografiere/filmare" suffix="ore" value={draft.durationHours} setValue={(v) => setDraft({ ...draft, durationHours: v })} />
                <Field label="Termen de livrare" suffix="zile" value={draft.deliveryDays} setValue={(v) => setDraft({ ...draft, deliveryDays: v })} />
                <Field label="Fotografii editate" suffix="fotografii" value={draft.includedPhotos} setValue={(v) => setDraft({ ...draft, includedPhotos: v })} />
                <Field label="Runde de revizii" suffix="runde" value={draft.revisionRounds} setValue={(v) => setDraft({ ...draft, revisionRounds: v })} />
              </div>
            </div>

            <div>
              <div className="flex items-end justify-between gap-4">
                <div>
                  <Label>Servicii incluse</Label>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Adaugă servicii, cantități, costuri și poziții opționale.
                  </p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={addItem}>
                  <Plus className="mr-2 size-3.5" /> Adaugă serviciu
                </Button>
              </div>

              <div className="mt-4 space-y-3">
                {draft.items.map((item, index) => (
                  <div key={index} className="rounded-2xl border border-border/70 bg-background p-3">
                    <div className="grid gap-2 sm:grid-cols-[24px_minmax(0,1fr)_minmax(0,1fr)_65px_95px_95px_76px_40px] sm:items-center">
                      <GripVertical className="hidden size-4 text-muted-foreground sm:block" />
                      <Input value={item.name} onChange={(e) => updateItem(index, "name", e.target.value)} placeholder="Fotografie" aria-label={`Denumirea serviciului ${index + 1}`} />
                      <Input value={item.details} onChange={(e) => updateItem(index, "details", e.target.value)} placeholder="Detalii / livrabil" aria-label={`Detaliile serviciului ${index + 1}`} />
                      <Input type="number" min="1" step="1" value={item.quantity ?? 1} onChange={(e) => updateItem(index, "quantity", e.target.value)} aria-label={`Cantitatea serviciului ${index + 1}`} />
                      <Input type="number" min="0" step="0.01" value={item.unitPrice ?? 0} onChange={(e) => updateItem(index, "unitPrice", e.target.value)} aria-label={`Prețul unitar al serviciului ${index + 1}`} placeholder="Preț" />
                      <Input type="number" min="0" step="0.01" value={item.unitCost ?? 0} onChange={(e) => updateItem(index, "unitCost", e.target.value)} aria-label={`Costul intern al serviciului ${index + 1}`} placeholder="Cost" />
                      <div className="flex justify-end gap-0.5">
                        <Button type="button" variant="ghost" size="icon" onClick={() => moveItem(index, -1)} disabled={index === 0} aria-label="Mută serviciul în sus"><ArrowUp className="size-3.5" /></Button>
                        <Button type="button" variant="ghost" size="icon" onClick={() => moveItem(index, 1)} disabled={index === draft.items.length - 1} aria-label="Mută serviciul în jos"><ArrowDown className="size-3.5" /></Button>
                        <Button type="button" variant="ghost" size="icon" onClick={() => removeItem(index)} aria-label="Elimină serviciul">
                        <Trash2 className="size-4 text-muted-foreground" />
                      </Button>
                      </div>
                    </div>
                    <label className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
                      <input type="checkbox" checked={Boolean(item.optional)} onChange={(e) => updateItem(index, "optional", e.target.checked)} />
                      Serviciu opțional
                    </label>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-background px-4 py-3 text-xs">
                <div className="grid gap-3 sm:grid-cols-4 sm:items-center">
                  <div><span className="block text-muted-foreground">Valoare servicii</span><span className="font-medium">{money(itemEstimate, draft.currency)}</span></div>
                  <div><span className="block text-muted-foreground">Cost servicii</span><span className="font-medium">{money(itemCostEstimate, draft.currency)}</span></div>
                  <div><span className="block text-muted-foreground">Preț pachet</span><span className="font-medium">{money(Number(draft.price) || 0, draft.currency)}</span></div>
                  <div><span className="block text-muted-foreground">Marjă brută</span><span className="font-medium">{money(grossMargin, draft.currency)} ({marginPercent.toFixed(0)}%)</span></div>
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
              <div className="space-y-2">
                <Label htmlFor="package-notes">Note interne</Label>
                <textarea
                id="package-notes"
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                maxLength={2000}
                rows={3}
                placeholder="Note interne despre prețuri, excepții, cerințe de echipament etc."
                className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="package-cost">Cost intern estimat</Label>
                <Input id="package-cost" type="number" min="0" step="0.01" value={draft.estimatedCost} onChange={(e) => setDraft({ ...draft, estimatedCost: e.target.value })} />
                <p className="text-[11px] text-muted-foreground">Vizibil doar în Admin. Folosit pentru estimarea marjei.</p>
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-border/70 bg-background px-4 py-3 text-sm">
              <input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} className="size-4 accent-foreground" />
              <span>
                <span className="block font-medium">Pachet activ</span>
                <span className="block text-xs text-muted-foreground">Pachetele inactive rămân arhivate și pot fi reactivate ulterior.</span>
              </span>
            </label>

            <div className="flex justify-end border-t border-border pt-5">
              <Button type="submit" disabled={save.isPending}>
                <Package className="mr-2 size-4" />
                {save.isPending ? "Se salvează…" : editingId ? "Salvează pachetul" : "Creează pachet"}
              </Button>
            </div>
          </form>
        </section>

        <section className="rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.22)] sm:p-7">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Șabloanele tale</p>
              <h2 className="mt-1 font-serif text-2xl font-light">Pachete salvate</h2>
            </div>
            <span className="text-xs text-muted-foreground">{visiblePackages.length} afișate</span>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_150px]">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Caută pachete…" />
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
              <option>Toate</option>
              {categories.map((category) => <option key={category}>{category}</option>)}
            </select>
          </div>

          <div className="mt-5 space-y-3">
            {isLoading ? <p className="text-sm text-muted-foreground">Se încarcă pachetele…</p> : null}
            {!isLoading && visiblePackages.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border p-8 text-center">
                <Package className="mx-auto size-8 text-muted-foreground" strokeWidth={1.4} />
                <p className="mt-3 text-sm">Nu există pachete care corespund filtrului.</p>
              </div>
            ) : null}

            {visiblePackages.map((pkg) => (
              <article key={pkg.id} className="rounded-2xl border border-border/70 bg-background p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-medium">{pkg.name}</h3>
                      <span className="rounded-full border border-border px-2 py-0.5 text-[9px] uppercase tracking-[0.12em]">{pkg.category}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[9px] uppercase tracking-[0.12em] ${pkg.active ? "border-foreground/30" : "border-border text-muted-foreground"}`}>
                        {pkg.active ? "Activ" : "Arhivat"}
                      </span>
                    </div>
                    <p className="mt-2 text-lg font-medium">{money(Number(pkg.price), pkg.currency)}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {pkg.duration_hours ? `${pkg.duration_hours}h · ` : ""}
                      {pkg.included_photos ? `${pkg.included_photos} fotografii · ` : ""}
                      {pkg.delivery_days ? `${pkg.delivery_days} zile până la livrare` : "Livrare flexibilă"}
                    </p>
                    {pkg.description ? <p className="mt-2 text-xs leading-5 text-muted-foreground">{pkg.description}</p> : null}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button type="button" variant="ghost" size="icon" onClick={() => duplicatePackage(pkg)} aria-label={`Duplică ${pkg.name}`}>
                      <Copy className="size-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" onClick={() => editPackage(pkg)} aria-label={`Editează ${pkg.name}`}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" onClick={() => remove.mutate(pkg.id)} disabled={remove.isPending} aria-label={`Șterge ${pkg.name}`}>
                      <Trash2 className="size-4 text-muted-foreground" />
                    </Button>
                  </div>
                </div>

                <ul className="mt-4 space-y-2 border-t border-border/60 pt-4">
                  {pkg.items.map((item, index) => (
                    <li key={index} className="flex items-start justify-between gap-4 text-xs">
                      <div>
                        <span className="font-medium">{item.name}</span>
                        {item.optional ? <span className="ml-2 rounded-full border border-border px-1.5 py-0.5 text-[9px] text-muted-foreground">opțional</span> : null}
                        {item.details ? <span className="text-muted-foreground"> · {item.details}</span> : null}
                      </div>
                      {item.unitPrice ? <span className="shrink-0 text-muted-foreground">{item.quantity ?? 1} × {money(Number(item.unitPrice), pkg.currency)}</span> : null}
                    </li>
                  ))}
                </ul>
                {pkg.estimated_cost > 0 ? <p className="mt-3 border-t border-border/60 pt-3 text-[11px] text-muted-foreground">Cost intern: {money(Number(pkg.estimated_cost), pkg.currency)} · Marjă: {money(Number(pkg.price) - Number(pkg.estimated_cost), pkg.currency)}</p> : null}
              </article>
            ))}
          </div>
        </section>
      </div>
    </AdminShell>
  );
}

function Field({
  label,
  suffix,
  value,
  setValue,
}: {
  label: string;
  suffix: string;
  value: string;
  setValue: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="relative">
        <Input type="number" min="0" step="0.01" value={value} onChange={(event) => setValue(event.target.value)} className="pr-20" />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{suffix}</span>
      </div>
    </div>
  );
}
