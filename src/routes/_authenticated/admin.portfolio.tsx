import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, ChevronDown, ChevronUp, ExternalLink, FolderPlus, ImagePlus, Layers, Plus, Save, Upload, X } from "lucide-react";
import { AdminShell, PageTitle } from "@/components/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deletePortfolioItem, updatePortfolioItem } from "@/lib/portfolio.functions";
import {
  addPortfolioBatchMedia, createPortfolioBatch, getPortfolioWorkspace, searchPortfolioMedia,
  getPrivatePortfolioCategoryPreview, importPortfolioBatch, removePortfolioBatchMedia, reorderPortfolioCategoryItems, savePortfolioCategory,
} from "@/lib/portfolio-workspace.functions";

export const Route = createFileRoute("/_authenticated/admin/portfolio")({
  head: () => ({ meta: [{ title: "Portofoliu — Tehno-Boot Studio" }, { name: "robots", content: "noindex" }] }),
  component: PortfolioWorkspace,
});

type Workspace = {
  categories: Array<{ id: string; name: string; slug: string; description: string; is_active: boolean; sort_order: number; cover_portfolio_item_id: string | null; seo_title: string; seo_description: string }>;
  batches: Array<{ id: string; name: string; notes: string; target_category_id: string | null; status: string; itemCount: number; items: Array<{ media_id: string; sort_order: number }> }>;
  media: Array<{ id: string; filename: string; thumbnailUrl: string | null; previewUrl: string | null; source: string; existingPortfolioItem: null | { id: string; title: string; description: string; categoryId: string; category: string; published: boolean; sortOrder: number } }>;
};

function slugify(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function PortfolioWorkspace() {
  const qc = useQueryClient();
  const fetchWorkspace = useServerFn(getPortfolioWorkspace);
  const searchMediaFn = useServerFn(searchPortfolioMedia);
  const createBatchFn = useServerFn(createPortfolioBatch);
  const addMediaFn = useServerFn(addPortfolioBatchMedia);
  const removeMediaFn = useServerFn(removePortfolioBatchMedia);
  const importBatchFn = useServerFn(importPortfolioBatch);
  const saveCategoryFn = useServerFn(savePortfolioCategory);
  const reorderCategoryFn = useServerFn(reorderPortfolioCategoryItems);
  const previewCategoryFn = useServerFn(getPrivatePortfolioCategoryPreview);
  const { data, isLoading, isError } = useQuery<Workspace>({
    queryKey: ["admin", "portfolio-workspace"],
    queryFn: () => fetchWorkspace() as Promise<Workspace>,
  });
  const refresh = () => { setCategoryOrders({}); return qc.invalidateQueries({ queryKey: ["admin", "portfolio-workspace"] }); };
  const [activeBatchId, setActiveBatchId] = useState("");
  const [batchName, setBatchName] = useState("");
  const [filter, setFilter] = useState("");
  const [debouncedFilter, setDebouncedFilter] = useState("");
  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedFilter(filter.trim()), 300);
    return () => window.clearTimeout(timeout);
  }, [filter]);
  const [selectedMedia, setSelectedMedia] = useState<string[]>([]);
  const [targetCategoryId, setTargetCategoryId] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [decisions, setDecisions] = useState<Record<string, "add" | "keep" | "move" | "skip">>({});
  const [categoryName, setCategoryName] = useState("");
  const [categoryDescription, setCategoryDescription] = useState("");
  const [categorySeoTitle, setCategorySeoTitle] = useState("");
  const [categorySeoDescription, setCategorySeoDescription] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [coverItemId, setCoverItemId] = useState("");
  const [categoryActive, setCategoryActive] = useState(false);
  const [previewCategoryId, setPreviewCategoryId] = useState("");
  const [categoryOrders, setCategoryOrders] = useState<Record<string, string[]>>({});

  const batches = data?.batches ?? [];
  const categories = data?.categories ?? [];
  const media = data?.media ?? [];
  const activeBatch = batches.find((batch) => batch.id === activeBatchId) ?? batches[0];
  const batchMediaIds = activeBatch?.items.map((item) => item.media_id) ?? [];
  const batchMedia = useMemo(() => batchMediaIds.map((id) => media.find((row) => row.id === id)).filter(Boolean) as Workspace["media"], [batchMediaIds.join("|"), media]);
  const previewQuery = useQuery({
    queryKey: ["admin", "portfolio-category-preview", previewCategoryId],
    queryFn: () => previewCategoryFn({ data: { categoryId: previewCategoryId } }),
    enabled: Boolean(previewCategoryId),
  });
  const mediaSearchQuery = useQuery<Workspace["media"]>({
    queryKey: ["admin", "portfolio-media-search", debouncedFilter],
    queryFn: () => searchMediaFn({ data: { query: debouncedFilter } }) as Promise<Workspace["media"]>,
    enabled: Boolean(activeBatch) && debouncedFilter.length >= 2,
    staleTime: 15_000,
  });
  const coverCandidates = media.filter((row) => row.existingPortfolioItem?.categoryId === selectedCategoryId && Boolean(row.existingPortfolioItem?.published));
  const previewCoverItem = previewQuery.data?.items?.find((item: any) => item.id === previewQuery.data?.category?.cover_portfolio_item_id) ?? previewQuery.data?.items?.find((item: any) => item.published);
  const localFilteredMedia = media.filter((row) =>
    `${row.filename} ${row.source}`.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()));
  const filteredMedia = filter.trim().length >= 2
    ? (mediaSearchQuery.data ?? [])
    : localFilteredMedia;

  const createBatch = useMutation({
    mutationFn: () => createBatchFn({ data: { name: batchName.trim(), notes: "" } }),
    onSuccess: (batch: any) => { setBatchName(""); setSelectedMedia([]); setActiveBatchId(batch.id); refresh(); toast.success("Colecția a fost creată."); },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Colecția nu a putut fi creată."),
  });
  const addMedia = useMutation({
    mutationFn: () => { if (!activeBatch) throw new Error("Selectează o colecție."); return addMediaFn({ data: { batchId: activeBatch.id, mediaIds: selectedMedia } }); },
    onSuccess: () => { setSelectedMedia([]); refresh(); toast.success("Selecția a fost salvată în colecție."); },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Fotografiile nu au putut fi adăugate."),
  });
  const removeMedia = useMutation({
    mutationFn: (mediaId: string) => { if (!activeBatch) throw new Error("Selectează o colecție."); return removeMediaFn({ data: { batchId: activeBatch.id, mediaId } }); },
    onSuccess: refresh,
    onError: (error) => toast.error(error instanceof Error ? error.message : "Fotografia nu a putut fi eliminată."),
  });
  const importBatch = useMutation({
    mutationFn: () => {
      if (!activeBatch) throw new Error("Selectează o colecție.");
      return importBatchFn({ data: {
        batchId: activeBatch.id, categoryId: targetCategoryId,
        decisions: batchMedia.map((row) => ({
          mediaId: row.id,
          action: decisions[row.id] ?? (row.existingPortfolioItem ? "skip" : "add"),
        })),
      }});
    },
    onSuccess: (result: any) => {
      setReviewOpen(false); refresh();
      toast.success(`Import finalizat: ${result.added ?? 0} adăugate, ${result.moved ?? 0} mutate, ${result.kept ?? 0} păstrate, ${result.skipped ?? 0} omise.`);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Importul nu a putut fi finalizat."),
  });
  const saveOrder = useMutation({
    mutationFn: (input: { categoryId: string; itemIds: string[] }) => reorderCategoryFn({ data: input }),
    onSuccess: () => { refresh(); toast.success("Ordinea fotografiilor a fost salvată."); },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Ordinea nu a putut fi salvată."),
  });
  const saveCategory = useMutation({
    mutationFn: () => saveCategoryFn({ data: {
      id: selectedCategoryId || undefined,
      name: categoryName.trim(), slug: slugify(categoryName), description: categoryDescription,
      coverPortfolioItemId: coverItemId || null, seoTitle: categorySeoTitle, seoDescription: categorySeoDescription,
      sortOrder: categories.find((row) => row.id === selectedCategoryId)?.sort_order ?? categories.length,
      isActive: categoryActive,
    }}),
    onSuccess: (result: any) => { setSelectedCategoryId(result.id); refresh(); toast.success(categoryActive ? "Categoria a fost actualizată și activată." : "Categoria a fost salvată."); },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Categoria nu a putut fi creată."),
  });

  function toggleMedia(id: string) {
    setSelectedMedia((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }

  return (
    <AdminShell>
      <PageTitle title="Portofoliu editorial" subtitle="Organizează fotografiile în categorii și pregătește colecții de lucru înainte de importul în portofoliul public." />

      <section className="mb-10 grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,.7fr)]">
        <div className="rounded-3xl border border-border/70 bg-card p-5 sm:p-7">
          <div className="mb-4 flex items-center gap-2"><Layers className="size-5" /><h2 className="font-serif text-2xl">Colecții de lucru</h2></div>
          <div className="mb-5 flex flex-wrap gap-2">
            <Input value={batchName} onChange={(event) => setBatchName(event.target.value)} placeholder="Numele noii colecții…" className="min-w-0 flex-1" maxLength={120} />
            <Button onClick={() => createBatch.mutate()} disabled={!batchName.trim() || createBatch.isPending}><Plus className="mr-2 size-4" />Creează</Button>
          </div>
          {batches.length ? <div className="grid gap-2 sm:grid-cols-2">
            {batches.map((batch) => <button key={batch.id} type="button" onClick={() => { setActiveBatchId(batch.id); setSelectedMedia([]); setReviewOpen(false); }} className={`rounded-2xl border p-4 text-left transition ${activeBatch?.id === batch.id ? "border-foreground bg-accent" : "border-border hover:bg-accent/50"}`}>
              <span className="block truncate text-sm font-medium">{batch.name}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{batch.itemCount} fotografii · {batch.status === "completed" ? "Finalizată" : batch.status === "archived" ? "Arhivată" : "În lucru"}</span>
            </button>)}
          </div> : <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">Nu ai încă nicio colecție. Creează una pentru a începe o selecție.</p>}
        </div>

        <div className="rounded-3xl border border-border/70 bg-card p-5 sm:p-7">
          <div className="mb-4 flex items-center gap-2"><FolderPlus className="size-5" /><h2 className="font-serif text-2xl">Categorii</h2></div>
          <div className="space-y-2">
            <Input value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="Nume categorie" maxLength={100} />
            <Input value={categoryDescription} onChange={(event) => setCategoryDescription(event.target.value)} placeholder="Descriere editorială (opțional)" maxLength={1000} />
            <Input value={categorySeoTitle} onChange={(event) => setCategorySeoTitle(event.target.value)} placeholder="Titlu SEO (opțional)" maxLength={160} />
            <Input value={categorySeoDescription} onChange={(event) => setCategorySeoDescription(event.target.value)} placeholder="Descriere SEO (opțional)" maxLength={320} />
            {selectedCategoryId ? <label className="block space-y-1 text-xs text-muted-foreground">Copertă (fotografie publicată din categorie)
              <select value={coverItemId} onChange={(event) => setCoverItemId(event.target.value)} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground">
                <option value="">Alege coperta…</option>
                {coverCandidates.map((photo) => <option key={photo.id} value={photo.existingPortfolioItem!.id}>{photo.filename}</option>)}
              </select>
            </label> : null}
            <label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={categoryActive} onChange={(event) => setCategoryActive(event.target.checked)} />Categorie activă public</label>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => saveCategory.mutate()} disabled={!categoryName.trim() || !slugify(categoryName) || saveCategory.isPending}>{selectedCategoryId ? "Salvează categoria" : "Creează categorie"}</Button>
              {selectedCategoryId ? <Button variant="ghost" onClick={() => { setSelectedCategoryId(""); setCategoryName(""); setCategoryDescription(""); setCategorySeoTitle(""); setCategorySeoDescription(""); setCoverItemId(""); setCategoryActive(false); }}>Nouă</Button> : null}
            </div>
          </div>
          <div className="mt-5 space-y-2">
            {categories.map((category) => <div key={category.id} className="flex items-center justify-between gap-3 rounded-xl border border-border/70 px-3 py-2">
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { setSelectedCategoryId(category.id); setCategoryName(category.name); setCategoryDescription(category.description); setCategorySeoTitle(category.seo_title ?? ""); setCategorySeoDescription(category.seo_description ?? ""); setCategoryActive(category.is_active); setCoverItemId(category.cover_portfolio_item_id ?? ""); }}>
                <p className="truncate text-sm font-medium">{category.name}</p><p className="truncate text-xs text-muted-foreground">/portfolio/{category.slug}</p>
              </button>
              <span className={`shrink-0 text-[10px] uppercase tracking-wider ${category.is_active ? "text-emerald-700" : "text-muted-foreground"}`}>{category.is_active ? "Activă" : "Draft"}</span>
              <button type="button" aria-label="Preview privat" onClick={() => setPreviewCategoryId(category.id)} className="grid size-8 shrink-0 place-items-center rounded-lg border"><Check className="size-4" /></button>
              {category.is_active ? <a href={`/portfolio/${category.slug}`} target="_blank" rel="noreferrer" aria-label="Deschide pagina publică" className="grid size-8 shrink-0 place-items-center rounded-lg border"><ExternalLink className="size-4" /></a> : null}
            </div>)}
          </div>
        </div>
      </section>

      <section className="mb-10 rounded-3xl border border-border/70 bg-card p-5 sm:p-7">
        <div className="mb-4"><p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Control editorial</p><h2 className="mt-1 font-serif text-3xl">Ordinea fotografiilor</h2><p className="mt-1 text-sm text-muted-foreground">Reordonează manual fotografiile din fiecare categorie. Modificările sunt aplicate numai după salvare.</p></div>
        <div className="grid gap-5 lg:grid-cols-2">
          {categories.map((category) => {
            const currentItems = media.filter((row) => row.existingPortfolioItem?.categoryId === category.id)
              .sort((a, b) => (a.existingPortfolioItem?.sortOrder ?? 0) - (b.existingPortfolioItem?.sortOrder ?? 0));
            const order = categoryOrders[category.id] ?? currentItems.map((row) => row.existingPortfolioItem!.id);
            const ordered = order.map((id) => currentItems.find((row) => row.existingPortfolioItem?.id === id)).filter(Boolean) as Workspace["media"];
            return <div key={category.id} className="rounded-2xl border border-border/70 p-4">
              <div className="mb-3 flex items-center justify-between gap-2"><h3 className="font-medium">{category.name}</h3><span className="text-xs text-muted-foreground">{ordered.length} fotografii</span></div>
              {ordered.length ? <div className="space-y-2">
                {ordered.map((photo, index) => <div key={photo.id} className="flex items-center gap-2 rounded-xl bg-muted/50 p-2">
                  {photo.thumbnailUrl ? <img src={photo.thumbnailUrl} alt="" className="size-12 rounded-lg object-cover" /> : <div className="size-12 rounded-lg bg-muted" />}
                  <div className="min-w-0 flex-1"><p className="truncate text-xs font-medium">{photo.filename}</p><p className="text-[10px] text-muted-foreground">{photo.existingPortfolioItem?.published ? "Publicată" : "Draft"}</p><PortfolioItemControls item={photo.existingPortfolioItem!} filename={photo.filename} categoryName={category.name} onSaved={refresh} /></div>
                  <button type="button" aria-label="Mută mai sus" disabled={index === 0} onClick={() => setCategoryOrders((current) => { const next = [...(current[category.id] ?? order)]; const previous = next[index - 1]!; const currentItem = next[index]!; next[index - 1] = currentItem; next[index] = previous; return { ...current, [category.id]: next }; })} className="grid size-8 place-items-center rounded-lg border disabled:opacity-30"><ChevronUp className="size-4" /></button>
                  <button type="button" aria-label="Mută mai jos" disabled={index === ordered.length - 1} onClick={() => setCategoryOrders((current) => { const next = [...(current[category.id] ?? order)]; const currentItem = next[index]!; const following = next[index + 1]!; next[index + 1] = currentItem; next[index] = following; return { ...current, [category.id]: next }; })} className="grid size-8 place-items-center rounded-lg border disabled:opacity-30"><ChevronDown className="size-4" /></button>
                </div>)}
                <Button size="sm" variant="outline" className="mt-2" onClick={() => saveOrder.mutate({ categoryId: category.id, itemIds: order })} disabled={saveOrder.isPending}><Save className="mr-2 size-4" />Salvează ordinea</Button>
              </div> : <p className="text-xs text-muted-foreground">Nu există fotografii atribuite acestei categorii.</p>}
            </div>;
          })}
        </div>
      </section>

      {activeBatch ? <>
        <section className="mb-8 rounded-3xl border border-border/70 bg-card p-5 sm:p-7">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Colecție selectată</p><h2 className="mt-1 font-serif text-3xl">{activeBatch.name}</h2><p className="mt-1 text-sm text-muted-foreground">{batchMedia.length} fotografii în selecție</p></div>
            <Button variant="outline" onClick={() => setReviewOpen((open) => !open)} disabled={!batchMedia.length}><Check className="mr-2 size-4" />Verifică importul</Button>
          </div>
          {batchMedia.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {batchMedia.map((photo) => <article key={photo.id} className="overflow-hidden rounded-xl border border-border/70">
              <div className="aspect-square bg-muted">{photo.thumbnailUrl ? <img src={photo.thumbnailUrl} alt={photo.filename} loading="lazy" className="h-full w-full object-cover" /> : null}</div>
              <div className="p-2"><p className="truncate text-xs">{photo.filename}</p><p className="mt-1 text-[10px] text-muted-foreground">{photo.existingPortfolioItem ? `Deja în: ${photo.existingPortfolioItem.category}` : "Nouă în portofoliu"}</p><button className="mt-2 text-xs text-destructive hover:underline" onClick={() => removeMedia.mutate(photo.id)}><X className="mr-1 inline size-3" />Elimină</button></div>
            </article>)}
          </div> : <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">Selectează fotografii din biblioteca de mai jos.</p>}
          {reviewOpen ? <div className="mt-6 rounded-2xl border border-border bg-background p-4 sm:p-5">
            <h3 className="font-serif text-2xl">Verificare individuală</h3>
            <p className="mt-1 text-sm text-muted-foreground">Fotografiile noi intră ca draft. Pentru cele existente, alege explicit dacă le păstrezi, le muți sau le omiți.</p>
            <label className="mt-4 block max-w-md space-y-1 text-xs text-muted-foreground">Categoria destinație
              <select value={targetCategoryId} onChange={(event) => setTargetCategoryId(event.target.value)} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground">
                <option value="">Alege categoria…</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>
            <div className="mt-4 space-y-2">
              {batchMedia.map((photo) => <div key={photo.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 p-3">
                <div className="min-w-0"><p className="truncate text-sm font-medium">{photo.filename}</p><p className="text-xs text-muted-foreground">{photo.existingPortfolioItem ? `Există în categoria ${photo.existingPortfolioItem.category}` : "Nu există încă în portofoliu"}</p></div>
                <select value={decisions[photo.id] ?? (photo.existingPortfolioItem ? "skip" : "add")} onChange={(event) => setDecisions((current) => ({ ...current, [photo.id]: event.target.value as any }))} className="rounded-md border border-input bg-background px-2 py-2 text-xs">
                  {photo.existingPortfolioItem ? <>
                    <option value="keep">Păstrează categoria actuală</option>
                    <option value="move">Mută în categoria destinație</option>
                    <option value="skip">Omite</option>
                  </> : <>
                    <option value="add">Adaugă ca draft</option>
                    <option value="skip">Omite</option>
                  </>}
                </select>
              </div>)}
            </div>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setReviewOpen(false)}>Anulează</Button>
              <Button onClick={() => importBatch.mutate()} disabled={!targetCategoryId || importBatch.isPending}><Upload className="mr-2 size-4" />Confirmă importul</Button>
            </div>
          </div> : null}
        </section>

        <section className="mb-12">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Biblioteca media</p><h2 className="mt-1 font-serif text-3xl">Adaugă fotografii în colecție</h2></div><span className="text-xs text-muted-foreground">{selectedMedia.length} selectate</span></div>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Caută după fișier, album, eveniment sau client…" className="max-w-lg" />
            {filter.trim().length >= 2 && mediaSearchQuery.isFetching ? <span className="text-xs text-muted-foreground">Se caută în biblioteca media…</span> : null}
            {filter.trim().length >= 2 && !mediaSearchQuery.isFetching && mediaSearchQuery.isSuccess && filteredMedia.length === 0 ? <span className="text-xs text-muted-foreground">Nu am găsit fotografii pentru „{filter.trim()}”.</span> : null}
            {mediaSearchQuery.isError && filter.trim().length >= 2 ? <span className="text-xs text-destructive">Căutarea nu a putut fi efectuată. Încearcă din nou.</span> : null}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {filteredMedia.map((photo) => {
              const selected = selectedMedia.includes(photo.id);
              const inBatch = batchMediaIds.includes(photo.id);
              return <button key={photo.id} type="button" disabled={inBatch} onClick={() => toggleMedia(photo.id)} className={`overflow-hidden rounded-2xl border text-left transition ${selected ? "border-foreground ring-2 ring-foreground/20" : "border-border/70 hover:border-foreground/50"} ${inBatch ? "opacity-40" : ""}`}>
                <div className="relative aspect-[4/3] bg-muted">{photo.thumbnailUrl ? <img src={photo.thumbnailUrl} alt={photo.filename} loading="lazy" className="h-full w-full object-cover" /> : null}<span className="absolute right-2 top-2 grid size-6 place-items-center rounded-full bg-background/90 text-xs">{selected ? <Check className="size-4" /> : "+"}</span></div>
                <div className="p-2"><p className="truncate text-xs font-medium">{photo.filename}</p><p className="truncate text-[10px] text-muted-foreground">{photo.source || "Biblioteca media"}</p>{photo.existingPortfolioItem ? <p className="mt-1 text-[10px] text-amber-700">Deja în portofoliu</p> : null}</div>
              </button>;
            })}
          </div>
          <div className="sticky bottom-4 mt-5 flex justify-end">
            <Button onClick={() => addMedia.mutate()} disabled={!selectedMedia.length || addMedia.isPending}><ImagePlus className="mr-2 size-4" />Adaugă selecția ({selectedMedia.length})</Button>
          </div>
        </section>
      </> : null}

      {isLoading ? <p className="py-10 text-sm text-muted-foreground">Se încarcă spațiul de lucru…</p> : null}
      {isError ? <p className="rounded-xl border border-destructive/30 p-6 text-sm text-destructive">Nu s-a putut încărca spațiul de lucru. Verifică migrarea bazei de date și accesul administratorului.</p> : null}
      {!activeBatch && !isLoading ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Creează o colecție de lucru pentru a începe selecția multiplă.</p> : null}
      {previewCategoryId ? <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 p-4 sm:p-8" role="dialog" aria-modal="true" aria-label="Preview privat categorie">
        <div className="mx-auto max-w-6xl rounded-3xl bg-background p-5 sm:p-8">
          <div className="mb-5 flex items-center justify-between"><div><p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Previzualizare privată</p><h2 className="font-serif text-3xl">{previewQuery.data?.category?.name ?? "Categorie"}</h2></div><Button variant="outline" onClick={() => setPreviewCategoryId("")}><X className="mr-2 size-4" />Închide</Button></div>
          {previewQuery.isLoading ? <p className="py-8 text-sm text-muted-foreground">Se pregătește previzualizarea…</p> : null}
          {previewQuery.data ? <><p className="mb-4 text-xs text-muted-foreground">Această previzualizare include și fotografiile nepublicate, marcate ca draft.</p>{previewCoverItem ? <div className="relative mb-5 flex min-h-48 items-end overflow-hidden rounded-2xl bg-muted p-5 text-white"><img src={previewCoverItem.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" /><div className="absolute inset-0 bg-gradient-to-t from-black/70 to-black/10" /><div className="relative"><p className="text-[10px] uppercase tracking-[0.2em]">Colecție foto</p><h3 className="mt-1 font-serif text-3xl">{previewQuery.data.category.name}</h3><p className="mt-1 max-w-2xl text-sm text-white/85">{previewQuery.data.category.description}</p></div></div> : null}<div className="columns-2 gap-3 sm:columns-3 lg:columns-4">{previewQuery.data.items.map((item: any) => <article key={item.id} className="mb-3 break-inside-avoid overflow-hidden rounded-xl border"><img src={item.imageUrl} alt={item.title} className="block h-auto w-full" /><div className="flex items-center justify-between gap-2 p-2"><span className="truncate text-xs">{item.title}</span><span className={`shrink-0 text-[9px] uppercase ${item.published ? "text-emerald-700" : "text-amber-700"}`}>{item.published ? "Publicată" : "Draft"}</span></div></article>)}</div></> : null}
          {previewQuery.isError ? <p className="py-8 text-sm text-destructive">Previzualizarea nu a putut fi încărcată.</p> : null}
        </div>
      </div> : null}

    </AdminShell>
  );
}


function PortfolioItemControls({ item, filename, categoryName, onSaved }: {
  item: NonNullable<Workspace["media"][number]["existingPortfolioItem"]>;
  filename: string;
  categoryName: string;
  onSaved: () => void;
}) {
  const saveItemFn = useServerFn(updatePortfolioItem);
  const deleteItemFn = useServerFn(deletePortfolioItem);
  const [title, setTitle] = useState(item.title || filename.replace(/\.[^.]+$/, ""));
  const [description, setDescription] = useState(item.description || "");
  const [published, setPublished] = useState(item.published);
  useEffect(() => {
    setTitle(item.title || filename.replace(/\.[^.]+$/, ""));
    setDescription(item.description || "");
    setPublished(item.published);
  }, [item.id, item.title, item.description, item.published, filename]);
  const save = useMutation({
    mutationFn: () => saveItemFn({ data: {
      id: item.id, title: title.trim(), category: categoryName, description,
      published, sortOrder: item.sortOrder,
    }}),
    onSuccess: () => { onSaved(); toast.success("Fotografia a fost actualizată."); },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Fotografia nu a putut fi actualizată."),
  });
  const remove = useMutation({
    mutationFn: () => deleteItemFn({ data: { id: item.id } }),
    onSuccess: () => { onSaved(); toast.success("Fotografia a fost scoasă din portofoliu. Fișierul original a rămas în biblioteca media."); },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Fotografia nu a putut fi eliminată."),
  });
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-[10px] text-muted-foreground hover:text-foreground">Editează / publică</summary>
      <div className="mt-2 space-y-2">
        <Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} aria-label="Titlul fotografiei" />
        <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} rows={2} placeholder="Descriere opțională" className="w-full rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground" />
        <label className="flex items-center gap-2 text-[10px]"><input type="checkbox" checked={published} onChange={(event) => setPublished(event.target.checked)} />Publicată</label>
        <Button size="sm" variant="outline" className="w-full" onClick={() => save.mutate()} disabled={!title.trim() || save.isPending}>Salvează fotografia</Button>
        <Button size="sm" variant="ghost" className="w-full text-destructive" onClick={() => { if (window.confirm("Scoți fotografia din portofoliu? Fișierul original nu va fi șters.")) remove.mutate(); }} disabled={remove.isPending}>Scoate din portofoliu</Button>
      </div>
    </details>
  );
}
