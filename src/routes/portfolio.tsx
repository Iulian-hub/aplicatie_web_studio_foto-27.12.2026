import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowUpRight, Camera, Images } from "lucide-react";
import { getPublicPortfolioIndex } from "@/lib/portfolio-workspace.functions";

export const Route = createFileRoute("/portfolio")({
  head: () => ({
    meta: [
      { title: "Portofoliu — Tehno-Boot Studio" },
      { name: "description", content: "Explorează colecțiile foto-video Tehno-Boot Studio." },
      { property: "og:title", content: "Portofoliu — Tehno-Boot Studio" },
      { property: "og:description", content: "Colecții editoriale de fotografie și film." },
      { property: "og:type", content: "website" },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: PublicPortfolio,
});

type Category = {
  id: string; name: string; slug: string; description: string;
  photoCount: number; coverUrl: string;
};

function PublicPortfolio() {
  const fetchCategories = useServerFn(getPublicPortfolioIndex);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["public-portfolio-categories"],
    queryFn: () => fetchCategories(),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const categories: Category[] = data?.categories ?? [];

  return (
    <main className="min-h-screen bg-[#101010] text-[#f3f0e9]">
      <header className="border-b border-white/10 px-5 py-5 sm:px-8">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <a href="/" className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-full border border-white/15 bg-[#1b1b1a]"><Camera className="size-4" /></span><span className="wordmark text-sm">Tehno-Boot Studio</span></a>
          <nav className="flex flex-wrap items-center gap-2"><a href="/albume-fizice" className="rounded-full border border-white/15 px-3 py-2 text-xs hover:bg-[#1b1b1a]/10">Albume fizice</a><a href="/cariere" className="rounded-full border border-white/15 px-3 py-2 text-xs hover:bg-[#1b1b1a]/10">Cariere</a><a href="#contact" className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-xs transition hover:bg-[#1b1b1a]/10">Contact <ArrowUpRight className="size-3.5" /></a></nav>
        </div>
      </header>
      <section className="mx-auto max-w-7xl px-5 pb-12 pt-16 sm:px-8 sm:pb-16 sm:pt-24">
        <p className="text-[10px] uppercase tracking-[0.28em] text-[#aaa69e]">Fotografie · Film · Povești</p>
        <h1 className="mt-4 max-w-4xl font-serif text-5xl font-light leading-[1.05] tracking-[-0.035em] sm:text-7xl">Momente reale.<br />Povești păstrate pentru totdeauna.</h1>
        <p className="mt-6 max-w-2xl text-sm leading-7 text-[#b4afa6] sm:text-base">Explorează colecțiile Tehno-Boot Studio. Fiecare categorie reunește cadre selectate cu grijă și povești surprinse în imagini.</p>
      </section>
      <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8">
        <div className="mb-7 flex items-end justify-between border-b border-white/10 pb-4"><div><p className="text-[10px] uppercase tracking-[0.2em] text-[#aaa69e]">Selecție de lucrări</p><h2 className="mt-2 font-serif text-3xl font-light">Explorează categoriile</h2></div><span className="text-xs text-[#aaa69e]">{isLoading ? "Se încarcă…" : `${categories.length} categorii`}</span></div>
        {isError ? <p className="rounded-2xl border border-white/10 bg-[#1b1b1a] p-8 text-center text-sm text-[#b4afa6]">Portofoliul nu este disponibil momentan.</p> : null}
        {!isLoading && !isError && categories.length === 0 ? <div className="rounded-3xl border border-dashed border-white/15 p-12 text-center"><Images className="mx-auto size-8 text-[#aaa69e]" /><h3 className="mt-4 font-serif text-2xl font-light">Portofoliul se pregătește</h3><p className="mt-2 text-sm text-[#b4afa6]">Revenim în curând cu o selecție de lucrări.</p></div> : null}
        <div className="grid gap-5 sm:grid-cols-2">
          {categories.map((category, index) => <a key={category.id} href={`/portfolio/${category.slug}`} className="group relative isolate block min-h-[300px] overflow-hidden bg-[#222220] sm:min-h-[380px]">
            <img src={category.coverUrl} alt={category.name} loading={index > 1 ? "lazy" : "eager"} className="absolute inset-0 h-full w-full object-cover transition-transform duration-[380ms] ease-out group-hover:scale-[1.04]" />
            <div className="absolute inset-0 bg-black/10 transition-colors duration-[380ms] group-hover:bg-black/25" />
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-6 text-white sm:p-8">
              <div className="translate-y-1 transition-transform duration-[380ms] group-hover:translate-y-0">
                <p className="text-[10px] uppercase tracking-[0.2em] text-white/75">{category.photoCount} fotografii</p>
                <h3 className="mt-2 font-serif text-3xl font-light sm:text-4xl">{category.name}</h3>
                {category.description ? <p className="mt-2 max-w-md text-sm leading-6 text-white/85">{category.description}</p> : null}
              </div>
              <span className="grid size-11 shrink-0 place-items-center rounded-full border border-white/60 transition-colors group-hover:bg-[#1b1b1a]/10 group-hover:text-black"><ArrowUpRight className="size-5" /></span>
            </div>
          </a>)}
        </div>
      </section>
      <footer id="contact" className="border-t border-white/10 px-5 py-10 text-center sm:px-8"><p className="font-serif text-2xl font-light">Hai să spunem povestea ta.</p><p className="mt-2 text-sm text-[#aaa69e]">Tehno-Boot Studio · Copyright 2026</p></footer>
    </main>
  );
}
