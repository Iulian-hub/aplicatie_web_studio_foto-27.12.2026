import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getClientGallery } from "@/lib/gallery.functions";
import { getStudioBranding } from "@/lib/admin.functions";
import { ArrowUpRight, Images } from "lucide-react";
import { galleryThemeStyle } from "@/lib/gallery-theme";

export const Route = createFileRoute("/g/$token/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Galeria ta — Foto-Video Studio" },
      { name: "description", content: "O galerie privată pregătită pentru tine de studio." },
      { property: "og:title", content: "Galeria ta — Foto-Video Studio" },
      { property: "og:description", content: "O galerie privată pregătită pentru tine de studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ClientHome,
});

export function ClientHomeView({ token, alias }: { token: string; alias?: string }) {
  const fetchGallery = useServerFn(getClientGallery);
  const fetchBranding = useServerFn(getStudioBranding);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["galerie", token],
    queryFn: () => fetchGallery({ data: { token } }),
    retry: false,
  });
  const { data: branding } = useQuery({
    queryKey: ["studio-branding"],
    queryFn: () => fetchBranding(),
    staleTime: 60_000,
  });

  if (isError) return <GalleryMessage text="Acest link către galerie nu este valid." branding={branding} />;
  if (isLoading || !data) return <GalleryMessage text="Se încarcă…" branding={branding} />;

  return (
    <div className="min-h-screen bg-background" style={galleryThemeStyle(data.galleryTheme)}>
      <header className="border-b border-border/70 bg-background/90 px-5 py-5 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div className="flex min-w-0 items-center gap-3">
            {branding?.logoUrl ? (
              <img src={branding.logoUrl} alt="" className="h-9 w-9 rounded-full object-contain" />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-foreground text-[10px] font-semibold tracking-[0.08em] text-background">FV</div>
            )}
            <span className="wordmark truncate text-xs">{branding?.studioName ?? "Foto-Video Studio"}</span>
          </div>
          <span className="hidden text-[10px] uppercase tracking-[0.2em] text-muted-foreground sm:block">Private gallery</span>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 py-12 sm:py-16">
        <section className="max-w-3xl">
          <p className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Colecția ta privată</p>
          <h1 className="mt-4 font-serif text-5xl font-light tracking-[-0.025em] sm:text-6xl">{data.clientName}</h1>
          <p className="mt-4 max-w-xl text-sm leading-7 text-muted-foreground">
            Your photographs, carefully prepared and organized by the studio.
          </p>
        </section>

        <div className="mt-12 border-t border-border/70 pt-8">
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Colecții</p>
              <h2 className="mt-2 font-serif text-2xl font-light">Galeriile tale</h2>
            </div>
            <span className="text-xs text-muted-foreground">{data.events.length} {data.events.length === 1 ? "galerie" : "galerii"}</span>
          </div>

          <div className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {data.events.map((e) => (
              <Link
                key={e.slug}
                to="/g/$token/$eventSlug"
                params={{ token, eventSlug: e.slug }}
                className="group block"
              >
                <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-muted shadow-sm ring-1 ring-black/5">
                  {e.coverUrl ? (
                    <img src={e.coverUrl} alt={e.title} loading="lazy" className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.04]" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-muted-foreground"><Images className="h-8 w-8 opacity-40" strokeWidth={1} /></div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/65 via-black/10 to-transparent p-5 pt-16 text-white">
                    <span className="text-[10px] uppercase tracking-[0.18em]">{e.eventDate ?? "Galerie"}</span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-white/10 backdrop-blur transition group-hover:bg-white group-hover:text-black"><ArrowUpRight className="h-4 w-4" /></span>
                  </div>
                </div>
                <h2 className="mt-4 font-serif text-2xl font-light transition group-hover:translate-x-0.5">{e.title}</h2>
                <p className="mt-1 text-xs uppercase tracking-[0.15em] text-muted-foreground">Deschide galeria</p>
              </Link>
            ))}
          </div>
          {data.events.length === 0 ? <p className="mt-10 text-sm text-muted-foreground">Nu a fost publicat nimic încă.</p> : null}
        </div>
      </main>

      <footer className="px-5 pb-10 pt-8 text-center text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
        Private gallery · {branding?.studioName ?? "Foto-Video Studio"}
      </footer>
    </div>
  );
}

function ClientHome() {
  const { token } = Route.useParams();
  return <ClientHomeView token={token} />;
}

export function GalleryMessage({ text, branding }: { text: string; branding?: { studioName: string; logoUrl: string | null } | undefined }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5">
      <div className="text-center">
        {branding?.logoUrl ? (
          <img src={branding.logoUrl} alt="" className="mx-auto h-10 w-10 object-contain" />
        ) : (
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-foreground text-[10px] font-semibold tracking-[0.08em] text-background">FV</div>
        )}
        <p className="mt-3 text-xs uppercase tracking-[0.14em] text-muted-foreground">{branding?.studioName ?? "Foto-Video Studio"}</p>
        <p className="mt-3 text-sm text-muted-foreground">{text}</p>
      </div>
    </div>
  );
}
