import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/politica-cookies")({
  head: () => ({
    meta: [
      { title: "Politica privind cookie-urile — Tehno-Boot Studio" },
      {
        name: "description",
        content: "Informații despre cookie-uri și tehnologii similare folosite de Tehno-Boot Studio.",
      },
    ],
  }),
  component: CookiePolicyPage,
});

function CookiePolicyPage() {
  return (
    <main className="min-h-screen bg-background px-5 py-16 text-foreground sm:px-8">
      <article className="mx-auto max-w-3xl">
        <Link to="/" className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Înapoi la site
        </Link>
        <p className="mt-10 text-xs uppercase tracking-[0.2em] text-muted-foreground">Informații și transparență</p>
        <h1 className="mt-3 font-serif text-4xl font-light sm:text-5xl">Politica privind cookie-urile</h1>
        <p className="mt-5 text-sm leading-7 text-muted-foreground">
          Această pagină explică modul în care site-ul nostru utilizează cookie-uri și tehnologii similare, precum stocarea locală a browserului.
        </p>

        <section className="mt-10 space-y-3">
          <h2 className="font-serif text-2xl">1. Ce sunt cookie-urile și tehnologiile similare?</h2>
          <p className="text-sm leading-7 text-muted-foreground">
            Cookie-urile sunt fișiere mici salvate de site în browser. Tehnologii precum localStorage și sessionStorage pot păstra informații în browser fără a fi cookie-uri propriu-zise. Această politică le tratează separat, pentru claritate.
          </p>
        </section>

        <section className="mt-8 space-y-3">
          <h2 className="font-serif text-2xl">2. Tehnologii strict necesare</h2>
          <p className="text-sm leading-7 text-muted-foreground">
            Site-ul folosește stocare tehnică necesară pentru funcții solicitate de vizitator și pentru operarea serviciilor. În prezent, identificatorul temporar din sessionStorage este utilizat de mecanismul de monitorizare a sesiunilor active și de aplicare a limitei de acces simultan. Acesta nu este un cookie și nu este folosit pentru publicitate.
          </p>
          <p className="text-sm leading-7 text-muted-foreground">
            Alegerea privind consimțământul este păstrată în localStorage sub cheia tehnică tbs-cookie-consent, pentru a reține categoriile acceptate și versiunea politicii. Această înregistrare este necesară pentru memorarea opțiunii exprimate.
          </p>
        </section>

        <section className="mt-8 space-y-3">
          <h2 className="font-serif text-2xl">3. Categorii opționale</h2>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-7 text-muted-foreground">
            <li><strong className="text-foreground">Preferințe:</strong> pot reține opțiuni de afișare sau utilizare.</li>
            <li><strong className="text-foreground">Analiză:</strong> pot măsura modul în care este utilizat site-ul, pentru îmbunătățirea lui.</li>
            <li><strong className="text-foreground">Marketing:</strong> pot susține măsurarea și personalizarea comunicărilor de marketing.</li>
          </ul>
          <p className="text-sm leading-7 text-muted-foreground">
            Aceste categorii sunt dezactivate implicit. În această versiune a aplicației nu este activat niciun furnizor de analiză sau marketing prin intermediul acestei interfețe de consimțământ. Dacă astfel de servicii vor fi introduse, ele trebuie conectate la verificarea consimțământului și nu trebuie încărcate înainte de acordul relevant.
          </p>
        </section>

        <section className="mt-8 space-y-3">
          <h2 className="font-serif text-2xl">4. Cum îți poți modifica opțiunile?</h2>
          <p className="text-sm leading-7 text-muted-foreground">
            Poți accepta toate categoriile, poți permite doar tehnologiile strict necesare sau poți alege individual categoriile opționale. După salvare, butonul „Setări cookies” rămâne disponibil în partea de jos a paginilor publice, pentru redeschiderea panoului și modificarea ori retragerea opțiunilor.
          </p>
        </section>

        <section className="mt-8 space-y-3">
          <h2 className="font-serif text-2xl">5. Actualizări</h2>
          <p className="text-sm leading-7 text-muted-foreground">
            Putem actualiza această politică atunci când se schimbă funcționalitățile sau tehnologiile folosite. Versiunea politicii este verificată de interfața de consimțământ; o versiune nouă va solicita o nouă alegere.
          </p>
        </section>

        <div className="mt-12 border-t border-border pt-6">
          <Link to="/" className="text-sm underline underline-offset-4 hover:text-muted-foreground">Revino la pagina principală</Link>
        </div>
      </article>
    </main>
  );
}
