import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getClientGallery, getEventGallery } from "@/lib/gallery.functions";
import { ClientHomeView, GalleryMessage } from "./g.$token.index";
import { ArrowLeft, ArrowUpRight, Lock, Images } from "lucide-react";
import { galleryThemeStyle } from "@/lib/gallery-theme";

export const Route = createFileRoute("/g/$token/$eventSlug/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Galeria evenimentului — Foto-Video Studio" },
      { name: "description", content: "Albumele evenimentului tău, pregătite de studio." },
      { property: "og:title", content: "Galeria evenimentului — Foto-Video Studio" },
      { property: "og:description", content: "Albumele evenimentului tău, pregătite de studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: EventGallery,
});

function EventGallery() {
  const { token, eventSlug } = Route.useParams();
  const fetchEvent = useServerFn(getEventGallery);
  const fetchClient = useServerFn(getClientGallery);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["galerie", token, eventSlug],
    queryFn: async () => {
      try {
        return { kind: "event" as const, data: await fetchEvent({ data: { token, eventSlug } }) };
      } catch {
        const client = await fetchClient({ data: { token } });
        if (client.galleryAlias?.toLowerCase() !== eventSlug.toLowerCase()) throw new Error("Galeria nu a fost găsită");
        return { kind: "alias" as const, data: client };
      }
    },
    retry: false,
  });

  if (isError) return <GalleryMessage text="Acest link către galerie nu este valid." />;
  if (isLoading || !data) return <GalleryMessage text="Se încarcă…" />;
  if (data.kind === "alias") return <ClientHomeView token={token} alias={eventSlug} />;
  const eventData = data.data;

  return (
    <div className="min-h-screen bg-background px-4 pb-16 pt-5 sm:px-6 sm:pt-7" style={galleryThemeStyle(eventData.galleryTheme)}>
      <div className="mx-auto max-w-7xl">
        <Link
          to="/g/$token"
          params={{ token }}
          className="inline-flex items-center gap-2 rounded-full border border-border/70 px-3 py-2 text-[10px] uppercase tracking-[0.16em] text-muted-foreground transition hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {eventData.clientName}
        </Link>
        <div className="mt-8 flex flex-wrap items-end justify-between gap-5 border-b border-border/70 pb-8"><div><p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Colecție privată</p><h1 className="mt-2 font-serif text-5xl font-light tracking-[-0.025em]">{eventData.event.title}</h1>
        <p className="mt-2 text-xs uppercase tracking-[0.15em] text-muted-foreground">
          {eventData.event.eventDate ?? ""}
        </p></div><div className="text-right text-xs text-muted-foreground"><span className="block text-[10px] uppercase tracking-[0.16em]">Albume</span><span className="mt-1 block">{eventData.albums.length}</span></div></div>
        {eventData.event.description ? (
          <p className="mt-5 max-w-2xl text-sm leading-7 text-muted-foreground">{eventData.event.description}</p>
        ) : null}

        <div className="mt-10 grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {eventData.albums.map((a) => (
            <Link
              key={a.slug}
              to="/g/$token/$eventSlug/$albumSlug"
              params={{ token, eventSlug, albumSlug: a.slug }}
              className="group block"
            >
              <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-muted shadow-sm ring-1 ring-black/5">
                {a.coverUrl ? (
                  <img
                    src={a.coverUrl}
                    alt={a.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.04]"
                  />
                ) : null}
              </div>
              <div className="mt-4 flex items-start justify-between gap-3"><div><h2 className="font-serif text-2xl font-light">{a.title}</h2>
              <p className="text-xs uppercase tracking-[0.15em] text-muted-foreground">
                {a.count} photos {a.locked ? "· parolă" : ""}
              </p></div><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border transition group-hover:bg-foreground group-hover:text-background"><ArrowUpRight className="h-4 w-4" /></span></div>
            </Link>
          ))}
        </div>
        {eventData.albums.length === 0 ? (
          <p className="mt-12 text-sm text-muted-foreground">Niciun album aici încă.</p>
        ) : null}
      </div>
    </div>
  );
}
