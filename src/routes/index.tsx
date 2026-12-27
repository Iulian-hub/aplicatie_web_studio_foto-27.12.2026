import { createFileRoute, Link } from "@tanstack/react-router";
import { BookingPortal } from "@/components/BookingPortal";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Foto-Video Studio — Galerii private pentru clienți" },
      {
        name: "description",
        content:
          "Foto-Video Studio delivers wedding and event photography through private, password-protected online galleries.",
      },
      { property: "og:title", content: "Foto-Video Studio — Galerii private pentru clienți" },
      {
        property: "og:description",
        content: "Fotografii de nuntă și evenimente livrate prin galerii private online.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-10 px-6 py-12 text-center">
      <p className="wordmark text-xs text-muted-foreground">Foto — Video</p>
      <h1 className="wordmark mt-4 text-4xl sm:text-6xl">Studio</h1>
      <p className="mt-8 max-w-md text-sm leading-relaxed text-muted-foreground">
         Fotografiile tale se află într-o galerie privată. Accesează linkul personal pe care ți l-am trimis pentru a le vizualiza,
         a marca fotografiile preferate și a le descărca.
      </p>
      <BookingPortal />\n      <nav className="mt-8 flex flex-wrap justify-center gap-3 text-xs"><Link to="/portfolio" className="rounded-full border border-border px-4 py-2 hover:bg-accent">Portofoliu</Link><Link to="/albume-fizice" className="rounded-full border border-border px-4 py-2 hover:bg-accent">Albume fizice</Link><Link to="/cariere" className="rounded-full border border-border px-4 py-2 hover:bg-accent">Cariere și colaborări</Link></nav>
      <Link
        to="/auth"
        className="mt-12 text-[11px] uppercase tracking-[0.25em] text-muted-foreground underline-offset-8 transition hover:text-foreground hover:underline"
      >
        Studio sign in
      </Link>
    </main>
  );
}
