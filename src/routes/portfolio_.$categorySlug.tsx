import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowLeftCircle, ArrowRightCircle, Camera, X } from "lucide-react";
import { getPublicPortfolioCategory } from "@/lib/portfolio-workspace.functions";

export const Route = createFileRoute("/portfolio_/$categorySlug")({
  loader: ({ params }) => getPublicPortfolioCategory({ data: { slug: params.categorySlug } }),
  head: ({ loaderData, params }) => ({
    meta: [
      { title: loaderData?.category?.seoTitle || `${loaderData?.category?.name ?? params.categorySlug} — Portofoliu Tehno-Boot Studio` },
      { name: "description", content: loaderData?.category?.seoDescription || loaderData?.category?.description || "Colecție foto Tehno-Boot Studio." },
      { property: "og:image", content: loaderData?.category?.coverUrl || "" },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: PublicPortfolioCategory,
});

type PortfolioPhoto = { id: string; title: string; description: string; imageUrl: string; previewUrl: string };
type CategoryResult = {
  category: null | { id: string; name: string; slug: string; description: string; seoTitle: string; seoDescription: string; coverUrl: string | null };
  items: PortfolioPhoto[];
};

function PublicPortfolioCategory() {
  const data = Route.useLoaderData() as CategoryResult;
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const touchStartX = useRef<number | null>(null);
  const category = data?.category;
  const items = data?.items ?? [];

  useEffect(() => {
    if (lightboxIndex === null) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setLightboxIndex(null);
      if (event.key === "ArrowRight") setLightboxIndex((index) => index === null ? null : (index + 1) % items.length);
      if (event.key === "ArrowLeft") setLightboxIndex((index) => index === null ? null : (index - 1 + items.length) % items.length);
    }
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [lightboxIndex, items.length]);

  if (!category) return <main className="grid min-h-screen place-items-center bg-[#101010] px-5 text-center text-[#f3f0e9]"><div><h1 className="font-serif text-4xl font-light">Categoria nu a fost găsită</h1><a href="/portfolio" className="mt-5 inline-flex items-center gap-2 text-sm underline"><ArrowLeft className="size-4" />Înapoi la portofoliu</a></div></main>;

  return (
    <main className="min-h-screen bg-[#101010] text-[#f3f0e9]">
      <header className="absolute inset-x-0 top-0 z-10 border-b border-white/20 px-5 py-5 text-white sm:px-8">
        <div className="mx-auto flex max-w-7xl items-center justify-between"><a href="/" className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-full border border-white/50"><Camera className="size-4" /></span><span className="wordmark text-sm">Tehno-Boot Studio</span></a><a href="/portfolio" className="rounded-full border border-white/50 px-4 py-2 text-xs hover:bg-white/15">Toate categoriile</a></div>
      </header>
      <section className="relative flex min-h-[65vh] items-end overflow-hidden bg-[#282622] px-5 pb-12 pt-28 text-white sm:min-h-[75vh] sm:px-8 sm:pb-16">
        {category.coverUrl ? <img src={category.coverUrl} alt={category.name} className="absolute inset-0 h-full w-full object-cover" /> : null}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/25" />
        <div className="relative mx-auto w-full max-w-7xl">
          <a href="/portfolio" className="mb-8 inline-flex items-center gap-2 text-xs text-white/80 hover:text-white"><ArrowLeft className="size-4" />Portofoliu</a>
          <p className="text-[10px] uppercase tracking-[0.25em] text-white/70">Colecție foto</p>
          <h1 className="mt-3 max-w-4xl font-serif text-5xl font-light leading-[1.05] sm:text-7xl">{category.name}</h1>
          {category.description ? <p className="mt-5 max-w-2xl text-sm leading-7 text-white/85 sm:text-base">{category.description}</p> : null}
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
        <div className="mb-7 flex items-end justify-between border-b border-white/10 pb-4"><div><p className="text-[10px] uppercase tracking-[0.2em] text-[#aaa69e]">Selecție editorială</p><h2 className="mt-2 font-serif text-3xl font-light">Fotografii</h2></div><span className="text-xs text-[#aaa69e]">{items.length} cadre</span></div>
        {items.length ? <div className="columns-2 gap-3 sm:columns-3 sm:gap-5 lg:columns-4">
          {items.map((item, index) => <button key={item.id} type="button" onClick={() => setLightboxIndex(index)} className="group mb-3 block w-full break-inside-avoid overflow-hidden bg-[#1a1a19] text-left sm:mb-5">
            <img src={item.imageUrl} alt={item.title} loading="lazy" className="block h-auto max-h-[780px] w-full object-cover transition-transform duration-300 group-hover:scale-[1.015]" />
            {(item.title || item.description) ? <span className="block px-3 py-3"><span className="block font-serif text-lg">{item.title}</span>{item.description ? <span className="mt-1 block text-xs leading-5 text-[#aaa69e]">{item.description}</span> : null}</span> : null}
          </button>)}
        </div> : <p className="rounded-2xl border border-dashed border-white/15 p-10 text-center text-sm text-[#b4afa6]">Această categorie nu are încă fotografii publicate.</p>}
      </section>
      <footer className="border-t border-white/10 px-5 py-10 text-center sm:px-8"><a href="/portfolio" className="text-xs uppercase tracking-[0.18em] text-[#aaa69e] hover:text-white">Descoperă și celelalte categorii</a><p className="mt-3 font-serif text-2xl font-light">Tehno-Boot Studio</p></footer>

      {lightboxIndex !== null && items[lightboxIndex] ? <div className="fixed inset-0 z-50 flex flex-col bg-[#111]/[.98] text-white" role="dialog" aria-modal="true" aria-label="Vizualizare fotografie" onClick={() => setLightboxIndex(null)} onTouchStart={(event) => { touchStartX.current = event.touches[0]?.clientX ?? null; }} onTouchEnd={(event) => { const start = touchStartX.current; const end = event.changedTouches[0]?.clientX ?? null; touchStartX.current = null; if (start === null || end === null || Math.abs(end - start) < 50) return; setLightboxIndex((index) => index === null ? null : end < start ? (index + 1) % items.length : (index - 1 + items.length) % items.length); }}>
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4 sm:px-6" onClick={(event) => event.stopPropagation()}>
          <span className="text-xs text-white/65">{lightboxIndex + 1} / {items.length}</span>
          <button type="button" aria-label="Închide" onClick={() => setLightboxIndex(null)} className="grid size-10 place-items-center rounded-full bg-white/10 hover:bg-white/20"><X className="size-5" /></button>
        </div>
        <div className="relative flex min-h-0 flex-1 items-center justify-center px-3 py-5" onClick={(event) => event.stopPropagation()}>
          <button type="button" aria-label="Fotografia anterioară" onClick={() => setLightboxIndex((lightboxIndex - 1 + items.length) % items.length)} className="absolute left-2 z-10 grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/20 sm:left-6"><ArrowLeftCircle className="size-6" /></button>
          <img src={items[lightboxIndex].previewUrl} alt={items[lightboxIndex].title} className="max-h-full max-w-[calc(100%-5rem)] object-contain" />
          <button type="button" aria-label="Fotografia următoare" onClick={() => setLightboxIndex((lightboxIndex + 1) % items.length)} className="absolute right-2 z-10 grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/20 sm:right-6"><ArrowRightCircle className="size-6" /></button>
        </div>
        <div className="shrink-0 px-4 pb-5 text-center"><p className="font-serif text-xl">{items[lightboxIndex].title}</p><p className="mt-1 text-[10px] uppercase tracking-[0.2em] text-white/40">Tehno-Boot Studio</p></div>
      </div> : null}
    </main>
  );
}
