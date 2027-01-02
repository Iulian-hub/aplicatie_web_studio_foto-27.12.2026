import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, BookOpen, Check, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { submitPhysicalAlbumOrder } from "@/lib/gallery.functions";

type Photo = { id: string; filename: string; previewUrl: string | null };
type Props = {
  token: string; eventSlug: string; albumSlug: string; grant: string | null; visitorSessionToken: string | null;
  albumTitle: string; eventTitle: string; photos: Photo[];
};
export function PhysicalAlbumPreview({ token, eventSlug, albumSlug, grant, visitorSessionToken, albumTitle, eventTitle, photos }: Props) {
  const [opened, setOpened] = useState(false);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string[]>(() => photos.map((p) => p.id));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");
  const submit = useServerFn(submitPhysicalAlbumOrder);
  const mutation = useMutation({
    mutationFn: () => submit({ data: { token, eventSlug, albumSlug, grant, visitorSessionToken, fullName: name, email, phone, quantity, notes, mediaIds: selected } }),
    onSuccess: () => { toast.success("Cererea pentru albumul fizic a fost trimisă. Revenim cu o ofertă."); setOpened(false); setName(""); setEmail(""); setPhone(""); setNotes(""); },
    onError: (error: Error) => toast.error(error.message || "Cererea nu a putut fi trimisă."),
  });
  const usablePhotos = useMemo(() => photos.filter((p) => !!p.previewUrl), [photos]);
  const spreads = Math.max(1, Math.ceil(usablePhotos.length / 2));
  const left = usablePhotos[page * 2];
  const right = usablePhotos[page * 2 + 1];
  return <section className="mt-8 rounded-3xl border border-border/70 bg-card/70 p-5 shadow-sm sm:p-7">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div><p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Album foto tipărit</p><h2 className="mt-2 font-serif text-2xl font-light">Răsfoiește albumul tău fizic</h2><p className="mt-2 max-w-xl text-sm text-muted-foreground">Previzualizare realizată din fotografiile acestui album privat. Selectează imaginile pe care dorești să le incluzi.</p></div>
      <button type="button" onClick={() => setOpened(v => !v)} className="inline-flex items-center gap-2 rounded-full bg-foreground px-5 py-3 text-xs uppercase tracking-[0.12em] text-background hover:opacity-90"><BookOpen className="h-4 w-4"/>{opened ? "Închide previzualizarea" : "Previzualizează și comandă"}</button>
    </div>
    {opened ? <div className="mt-7 grid gap-7 lg:grid-cols-[1.1fr_0.9fr]">
      <div className="min-w-0 rounded-2xl border border-border/70 bg-background p-4 sm:p-6">
        <div className="mb-4 flex items-center justify-between text-xs text-muted-foreground"><span>{albumTitle}</span><span>{page + 1} / {spreads}</span></div>
        <div key={page} className="grid min-h-[240px] grid-cols-2 overflow-hidden rounded-lg bg-[#f5f0e7] shadow-xl sm:min-h-[400px]" style={{ perspective: "1200px" }}>
          <div className="relative flex items-center justify-center overflow-hidden border-r border-black/10 bg-[#f8f3e9]">
            {left?.previewUrl ? <img src={left.previewUrl} alt={left.filename} className="h-full w-full object-contain p-2 sm:p-4" /> : <span className="p-4 text-center font-serif text-xl text-stone-500">{albumTitle}</span>}
            <div className="pointer-events-none absolute inset-y-0 right-0 w-4 bg-gradient-to-l from-black/15 to-transparent"/>
          </div>
          <div className="relative flex items-center justify-center overflow-hidden bg-[#fbf8f1]">
            {right?.previewUrl ? <img src={right.previewUrl} alt={right.filename} className="h-full w-full object-contain p-2 sm:p-4" /> : <span className="p-4 text-center font-serif text-xl text-stone-500">{eventTitle}</span>}
            <div className="pointer-events-none absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-black/10 to-transparent"/>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3"><button type="button" disabled={page===0} onClick={()=>setPage(p=>Math.max(0,p-1))} className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-xs disabled:opacity-40"><ArrowLeft className="h-4 w-4"/>Anterior</button><button type="button" disabled={page>=spreads-1} onClick={()=>setPage(p=>Math.min(spreads-1,p+1))} className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-xs disabled:opacity-40">Următoarea<ArrowRight className="h-4 w-4"/></button></div>
        <p className="mt-3 text-xs text-muted-foreground">Previzualizare orientativă. Aspectul final, coperta, hârtia și machetarea se confirmă înainte de tipărire.</p>
      </div>
      <div className="space-y-5">
        <div><h3 className="font-serif text-xl">Fotografii incluse</h3><p className="mt-1 text-xs text-muted-foreground">Bifează imaginile dorite pentru selecția inițială ({selected.length} selectate).</p>
          <div className="mt-3 grid max-h-64 grid-cols-3 gap-2 overflow-auto sm:grid-cols-4 lg:grid-cols-3">
            {usablePhotos.map(photo => <button type="button" key={photo.id} onClick={()=>setSelected(old=>old.includes(photo.id)?old.filter(id=>id!==photo.id):[...old,photo.id])} className={`relative aspect-[3/4] overflow-hidden rounded-lg border-2 ${selected.includes(photo.id)?"border-foreground":"border-transparent"}`} aria-pressed={selected.includes(photo.id)} title={photo.filename}>
              <img src={photo.previewUrl!} alt={photo.filename} loading="lazy" className="h-full w-full object-cover"/>{selected.includes(photo.id)?<span className="absolute right-1 top-1 rounded-full bg-foreground p-1 text-background"><Check className="h-3 w-3"/></span>:null}
            </button>)}
          </div>
          {usablePhotos.length===0?<p className="mt-3 text-sm text-muted-foreground">Nu există fotografii cu previzualizare disponibile în acest album.</p>:null}
        </div>
        <form className="space-y-3" onSubmit={e=>{e.preventDefault();mutation.mutate();}}>
          <h3 className="font-serif text-xl">Solicită comanda</h3>
          <p className="text-xs text-muted-foreground">Solicitarea este legată de albumul privat „{albumTitle}”. Nu se efectuează nicio plată acum.</p>
          <label className="block space-y-1 text-xs"><span>Nume complet</span><input required maxLength={160} autoComplete="name" value={name} onChange={e=>setName(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"/></label>
          <label className="block space-y-1 text-xs"><span>E-mail</span><input required type="email" maxLength={254} autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"/></label>
          <label className="block space-y-1 text-xs"><span>Telefon (opțional)</span><input type="tel" maxLength={40} value={phone} onChange={e=>setPhone(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"/></label>
          <label className="block space-y-1 text-xs"><span>Număr de exemplare</span><input required type="number" min={1} max={100} value={quantity} onChange={e=>setQuantity(Number(e.target.value))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"/></label>
          <label className="block space-y-1 text-xs"><span>Observații / personalizare</span><textarea rows={3} maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Copertă, text, format sau alte preferințe…" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"/></label>
          <button type="submit" disabled={mutation.isPending||usablePhotos.length===0||selected.length===0} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-foreground px-5 py-3 text-xs uppercase tracking-[0.12em] text-background disabled:opacity-50"><ShoppingBag className="h-4 w-4"/>{mutation.isPending?"Se trimite…":"Trimite cererea de comandă"}</button>
        </form>
      </div>
    </div> : null}
  </section>;
}
