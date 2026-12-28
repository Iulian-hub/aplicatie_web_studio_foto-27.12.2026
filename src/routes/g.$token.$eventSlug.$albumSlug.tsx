import { useState } from "react";
import { flushSync } from "react-dom";
import { ArrowLeft, Download, Heart, MessageSquare, Star } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { getAlbumDownloadUrls, getAlbumFeedback, getAlbumMedia, getOriginalDownloadUrl, saveAlbumFeedback, toggleFavorite, unlockAlbum } from "@/lib/gallery.functions";
import { Lightbox, type LightboxItem } from "@/components/Lightbox";
import { GalleryMessage } from "./g.$token.index";
import { Watermark, type WatermarkPosition } from "@/components/Watermark";
import JSZip from "jszip";
import { galleryThemeStyle } from "@/lib/gallery-theme";
import { PhysicalAlbumPreview } from "@/components/PhysicalAlbumPreview";
import { submitPublicAccessTermsDecision } from "@/lib/access-terms.functions";

export const Route = createFileRoute("/g/$token/$eventSlug/$albumSlug")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Album — Foto-Video Studio" },
      { name: "description", content: "Fotografiile din albumul tău, pregătite de studio." },
      { property: "og:title", content: "Album — Foto-Video Studio" },
      { property: "og:description", content: "Fotografiile din albumul tău, pregătite de studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AlbumGallery,
});

function accessSessionKey(token: string, eventSlug: string, albumSlug: string) {
  return `album-access-session:${token}:${eventSlug}:${albumSlug}`;
}

function createVisitorSessionToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function grantKey(token: string, eventSlug: string, albumSlug: string) {
  return `album-grant:${token}:${eventSlug}:${albumSlug}`;
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => { finished: Promise<void> };
};

function supportsAlbumViewTransition() {
  const viewTransitionDocument = document as ViewTransitionDocument;
  return (
    typeof viewTransitionDocument.startViewTransition === "function" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function startAlbumViewTransition(update: () => void, onFinished?: () => void) {
  const viewTransitionDocument = document as ViewTransitionDocument;
  if (!supportsAlbumViewTransition() || !viewTransitionDocument.startViewTransition) {
    update();
    onFinished?.();
    return;
  }

  const transition = viewTransitionDocument.startViewTransition(update);
  void transition.finished.then(
    () => onFinished?.(),
    () => onFinished?.(),
  );
}

function AlbumGallery() {
  const { token, eventSlug, albumSlug } = Route.useParams();
  const queryClient = useQueryClient();
  const fetchAlbum = useServerFn(getAlbumMedia);
  const unlock = useServerFn(unlockAlbum);
  const favorite = useServerFn(toggleFavorite);
  const download = useServerFn(getOriginalDownloadUrl);
  const downloadAll = useServerFn(getAlbumDownloadUrls);
  const fetchFeedback = useServerFn(getAlbumFeedback);
  const saveFeedback = useServerFn(saveAlbumFeedback);
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);
  const [visitorSessionToken, setVisitorSessionToken] = useState<string | null>(() =>
    typeof window === "undefined" ? null : window.localStorage.getItem(accessSessionKey(token, eventSlug, albumSlug)),
  );
  const [accessDecision, setAccessDecision] = useState<"refused" | null>(null);
  const [accessConfirmed, setAccessConfirmed] = useState(false);
  const [isSubmittingAccess, setIsSubmittingAccess] = useState(false);

  const [grant, setGrant] = useState<string | null>(() =>
    typeof window === "undefined"
      ? null
      : window.sessionStorage.getItem(grantKey(token, eventSlug, albumSlug)),
  );
  const [password, setPassword] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);
  const [feedbackRating, setFeedbackRating] = useState(0);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackEditing, setFeedbackEditing] = useState(false);

  const queryKey = ["galerie", token, eventSlug, albumSlug, grant, visitorSessionToken];
  const { data, isLoading, isError } = useQuery({
    queryKey,
    queryFn: () => fetchAlbum({ data: { token, eventSlug, albumSlug, grant, visitorSessionToken } }),
    retry: false,
  });


  const { data: feedback } = useQuery({
    queryKey: ["gallery-feedback", token, eventSlug, albumSlug, grant, visitorSessionToken],
    queryFn: () => fetchFeedback({ data: { token, eventSlug, albumSlug, grant, visitorSessionToken } }),
    enabled: !!data && !data.locked && !data.accessRequired,
    retry: false,
  });

  const feedbackMutation = useMutation({
    mutationFn: () =>
      saveFeedback({
        data: {
          token,
          eventSlug,
          albumSlug,
          grant,
          visitorSessionToken,
          rating: feedbackRating,
          message: feedbackMessage.trim(),
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["gallery-feedback", token, eventSlug, albumSlug, grant, visitorSessionToken] });
      setFeedbackEditing(false);
      toast.success("Feedback-ul tău a fost salvat.");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Feedback-ul tău nu a putut fi salvat."),
  });

  const unlockMutation = useMutation({
    mutationFn: () => unlock({ data: { token, eventSlug, albumSlug, password: password || undefined, accessCode: accessCode || undefined } }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error("Parola sau codul de acces nu este corect.");
        return;
      }
      setPassword("");
      setAccessCode("");
      if (result.grant) {
        window.sessionStorage.setItem(grantKey(token, eventSlug, albumSlug), result.grant);
        setGrant(result.grant);
      } else {
        queryClient.invalidateQueries({ queryKey });
      }
    },
    onError: () => toast.error("Acest album nu a putut fi deschis."),
  });

  const favoriteMutation = useMutation({
    mutationFn: (v: { mediaId: string; favorite: boolean }) =>
      favorite({ data: { token, mediaId: v.mediaId, favorite: v.favorite, grant, visitorSessionToken } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
    onError: (error) => toast.error(error instanceof Error ? error.message : "Selecția ta nu a putut fi salvată."),
  });


  async function decideAccessTerms(decision: "accepted" | "refused") {
    if (!data?.accessRequired) return;
    const sessionToken = decision === "accepted" ? createVisitorSessionToken() : createVisitorSessionToken();
    try {
      await submitPublicAccessTermsDecision({
        data: {
          token, eventSlug, albumSlug,
          visitorSessionToken: sessionToken,
          decision,
          generalVersionId: data.accessGeneralVersionId ?? null,
          albumVersionId: data.accessAlbumVersionId ?? null,
        },
      });
      if (decision === "accepted") {
        window.localStorage.setItem(accessSessionKey(token, eventSlug, albumSlug), sessionToken);
        setVisitorSessionToken(sessionToken);
        setAccessDecision(null);
        setAccessConfirmed(true);
        await queryClient.invalidateQueries({ queryKey: ["galerie", token, eventSlug, albumSlug] });
      } else {
        setAccessDecision("refused");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Nu am putut înregistra decizia.");
    }
  }

  async function startDownload(item: LightboxItem) {
    try {
      const result = await download({ data: { token, mediaId: item.id, grant, visitorSessionToken } });
      const a = document.createElement("a");
      a.href = result.url;
      a.download = result.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      toast.error("Această fotografie nu este disponibilă pentru descărcare.");
    }
  }

  async function startDownloadZip(mediaIds?: string[]) {
    const requestedCount = mediaIds?.length ?? data?.media.length ?? 0;
    if (isDownloadingAll || !data || requestedCount === 0) return;

    setIsDownloadingAll(true);
    const toastId = toast.loading(
      mediaIds ? "Se pregătesc fotografiile selectate…" : "Se pregătește descărcarea…",
    );

    try {
      const result = await downloadAll({
        data: { token, eventSlug, albumSlug, grant, mediaIds, visitorSessionToken },
      });

      if (result.files.length === 0) {
        toast.error("Nu există fotografii descărcabile în selecția ta.", { id: toastId });
        return;
      }

      const zip = new JSZip();
      const usedNames = new Set<string>();

      for (let i = 0; i < result.files.length; i += 1) {
        const file = result.files[i];
        if (!file) continue;
        const response = await fetch(file.url);
        if (!response.ok) throw new Error("Una dintre fotografii nu a putut fi descărcată.");

        let filename = file.filename || `photo-${i + 1}.jpg`;
        if (usedNames.has(filename)) {
          const dot = filename.lastIndexOf(".");
          const base = dot > 0 ? filename.slice(0, dot) : filename;
          const ext = dot > 0 ? filename.slice(dot) : "";
          let n = 2;
          while (usedNames.has(`${base} (${n})${ext}`)) n += 1;
          filename = `${base} (${n})${ext}`;
        }
        usedNames.add(filename);

        zip.file(filename, await response.blob());
        toast.loading(
          `Se pregătește fotografia ${i + 1} din ${result.files.length}…`,
          { id: toastId },
        );
      }

      const blob = await zip.generateAsync(
        { type: "blob", compression: "STORE" },
        (meta) => {
          toast.loading(`Se creează arhiva ZIP… ${Math.round(meta.percent)}%`, { id: toastId });
        },
      );

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${result.albumTitle || "album"} - ${mediaIds ? "selected photos" : "fotografii"}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);

      toast.success(
        mediaIds
          ? `Downloaded ${result.files.length} selected photos.`
          : `Au fost descărcate ${result.files.length} fotografii.`,
        { id: toastId },
      );
    } catch {
      toast.error(
        mediaIds
          ? "Descărcarea fotografiilor selectate nu a putut fi pregătită."
          : "Descărcarea albumului complet nu a putut fi pregătită.",
        { id: toastId },
      );
    } finally {
      setIsDownloadingAll(false);
    }
  }

  async function startDownloadAll() {
    await startDownloadZip();
  }

  async function startDownloadSelected() {
    const selectedIds = data?.media.filter((m) => m.favorite).map((m) => m.id) ?? [];
    if (selectedIds.length === 0) {
      toast.error("Selectează mai întâi cel puțin o fotografie.");
      return;
    }
    await startDownloadZip(selectedIds);
  }

  if (isError) return <GalleryMessage text="Acest link către galerie nu este valid." />;
  if (isLoading || !data) return <GalleryMessage text="Se încarcă…" />;

  const backLink = (
    <Link
      to="/g/$token/$eventSlug"
      params={{ token, eventSlug }}
      className="inline-flex items-center gap-2 rounded-full border border-border/70 px-3 py-2 text-[10px] uppercase tracking-[0.16em] text-muted-foreground transition hover:bg-muted hover:text-foreground"
    >
      <ArrowLeft className="h-3.5 w-3.5" /> {data.event.title}
    </Link>
  );


  if (data.accessRequired) {
    return (
      <div className="min-h-screen bg-background px-4 py-10 sm:px-6" style={galleryThemeStyle(data.galleryTheme)}>
        <main className="mx-auto max-w-3xl rounded-3xl border border-border bg-card p-6 shadow-sm sm:p-10">
          <p className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">TehnoBootStudio · Acces album</p>
          <h1 className="mt-3 font-serif text-3xl font-light">{data.album.title}</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">Pentru a continua, citește și confirmă toate condițiile aplicabile acestui album.</p>
          <div className="mt-7 space-y-6">
            {(data.accessTerms ?? []).map((term: {id:string;scope:string;versionNumber:number;body:string}) => (
              <section key={term.id} className="rounded-2xl border border-border/70 p-5">
                <h2 className="text-xs font-semibold uppercase tracking-[0.16em]">{term.scope === "general" ? "Condiții generale" : "Condiții suplimentare ale albumului"} · v{term.versionNumber}</h2>
                <div className="mt-4 whitespace-pre-wrap text-sm leading-7">{term.body}</div>
              </section>
            ))}
          </div>
          <label className="mt-7 flex items-start gap-3 text-sm leading-6">
            <input type="checkbox" checked={accessConfirmed} onChange={(e) => setAccessConfirmed(e.target.checked)} className="mt-1 h-4 w-4" />
            <span>Confirm că am citit și accept toate condițiile de acces afișate mai sus.</span>
          </label>
          {accessDecision === "refused" ? <p className="mt-4 text-sm text-destructive">Ai refuzat condițiile. Accesul la fotografii rămâne blocat.</p> : null}
          <div className="mt-7 flex flex-wrap gap-3">
            <button type="button" disabled={!accessConfirmed || isSubmittingAccess} onClick={() => void decideAccessTerms("accepted")} className="rounded-full bg-foreground px-6 py-3 text-xs font-medium uppercase tracking-[0.14em] text-background disabled:opacity-40">{isSubmittingAccess?"Se înregistrează…":"Accept condițiile"}</button>
            <button type="button" disabled={isSubmittingAccess} onClick={() => void decideAccessTerms("refused")} className="rounded-full border border-border px-6 py-3 text-xs font-medium uppercase tracking-[0.14em]">Refuz</button>
          </div>
        </main>
      </div>
    );
  }

  if (data.locked) {
    return (
      <div className="min-h-screen bg-background px-4 pb-16 pt-5 sm:px-6 sm:pt-7" style={galleryThemeStyle(data.galleryTheme)}>
        <div className="mx-auto max-w-md">
          {backLink}
          <h1 className="mt-8 font-serif text-3xl font-light">{data.album.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Acest album este protejat. Introdu {data.album.passwordRequired && data.album.accessCodeRequired ? "parola și codul de acces" : data.album.accessCodeRequired ? "codul de acces" : "parola"} primit(ă) de la studio.
          </p>
          <form
            className="mt-8 flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if ((!data.album.passwordRequired || password) && (!data.album.accessCodeRequired || accessCode)) unlockMutation.mutate();
            }}
          >
            {data.album.passwordRequired ? (
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder="Parolă" className="w-full rounded border border-border bg-background px-3 py-2 text-sm outline-none focus:border-foreground" />
            ) : null}
            {data.album.accessCodeRequired ? (
              <input type="text" value={accessCode} onChange={(e) => setAccessCode(e.target.value.toUpperCase().replace(/[^ABCDEFGHJKLMNPQRSTUVWXYZ23456789]/g, "").slice(0, 10))} autoComplete="one-time-code" inputMode="text" maxLength={10} placeholder="Cod de acces" className="w-full rounded border border-border bg-background px-3 py-2 font-mono text-sm uppercase tracking-[0.18em] outline-none focus:border-foreground" />
            ) : null}
            <button type="submit" disabled={unlockMutation.isPending || (data.album.passwordRequired && !password) || (data.album.accessCodeRequired && !accessCode)} className="rounded bg-foreground px-4 py-2 text-xs uppercase tracking-[0.15em] text-background disabled:opacity-50">
              {unlockMutation.isPending ? "Se verifică…" : "Deschide albumul"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const showRoadmap = data.album.status !== "delivered";
  const roadmapSteps = [
    { key: "draft", label: "Pregătire pentru selecția ta", description: "Studioul nostru îți pregătește cu grijă galeria și tot ce este necesar pentru procesul de selecție a fotografiilor." },
    { key: "proofing", label: "Fotografii selectate de studio", description: "Echipa noastră a selectat fotografiile care vor trece în etapa de editare finală." },
    { key: "approved", label: "Finalizarea fotografiilor selectate", description: "Studioul nostru finisează fotografiile selectate, adăugând ultimele retușuri pentru galeria finală." },
    { key: "delivered", label: "Album livrat", description: "Albumul finalizat a fost livrat și este pregătit pentru a fi vizualizat." },
  ] as const;
  const roadmapIndex = Math.max(0, roadmapSteps.findIndex((step) => step.key === data.album.status));
  const watermark = {
    ...data.album.watermark,
    position: data.album.watermark.position as WatermarkPosition,
  };

  const clientSelectionEnabled = data.album.status === "delivered" && data.album.selectionEnabled;
  const selectedCount = data.media.filter((m) => m.favorite).length;
  const visibleMedia = clientSelectionEnabled && showSelectedOnly ? data.media.filter((m) => m.favorite) : data.media;

  const items: LightboxItem[] = visibleMedia.map((m) => ({
    id: m.id,
    filename: m.filename,
    previewUrl: m.previewUrl,
    favorite: m.favorite,
  }));

  function openPhoto(index: number) {
    const item = items[index];
    if (!item || !supportsAlbumViewTransition()) {
      setOpenIndex(index);
      return;
    }

    const source = document.getElementById(`gallery-photo-${item.id}`);
    if (!source) {
      setOpenIndex(index);
      return;
    }

    source.style.setProperty("view-transition-name", "album-photo");
    startAlbumViewTransition(
      () => {
        source.style.setProperty("view-transition-name", "none");
        flushSync(() => setOpenIndex(index));
      },
      () => source.style.removeProperty("view-transition-name"),
    );
  }

  function closePhoto() {
    const item = openIndex === null ? null : items[openIndex];
    const target = item ? document.getElementById(`gallery-photo-${item.id}`) : null;
    if (!target || !supportsAlbumViewTransition()) {
      setOpenIndex(null);
      return;
    }

    startAlbumViewTransition(
      () => {
        target.style.setProperty("view-transition-name", "album-photo");
        flushSync(() => setOpenIndex(null));
      },
      () => target.style.removeProperty("view-transition-name"),
    );
  }

  return (
    <div className="min-h-screen bg-background px-5 py-16" style={galleryThemeStyle(data.galleryTheme)}>
      <div className="mx-auto max-w-7xl">
        {backLink}
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Private album</p>
            <h1 className="mt-2 font-serif text-4xl font-light tracking-[-0.02em] sm:text-5xl">{data.album.title}</h1>
          </div>
          <span className="rounded-full border border-border px-3 py-1 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            {data.album.status === "proofing" ? "Verificare" : data.album.status === "approved" ? "Aprobat" : data.album.status === "delivered" ? "Livrat" : "Ciornă"}
          </span>
        </div>
        {data.album.description ? (
          <p className="mt-4 max-w-2xl text-sm text-muted-foreground">{data.album.description}</p>
        ) : null}

        {data.album.physicalAlbumEnabled ? (
          <PhysicalAlbumPreview
            token={token}
            eventSlug={eventSlug}
            albumSlug={albumSlug}
            grant={grant}
            visitorSessionToken={visitorSessionToken}
            albumTitle={data.album.title}
            eventTitle={data.event.title}
            photos={data.media.filter((m) => m.type !== "video").map((m) => ({ id: m.id, filename: m.filename, previewUrl: m.previewUrl }))}
          />
        ) : null}

        {showRoadmap ? (
          <section className="mt-8 rounded-3xl border border-border/70 bg-card/70 p-6 shadow-sm sm:p-8" aria-label="Etapele albumului">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Etapele albumului</p>
                <h2 className="mt-2 font-serif text-2xl font-light">Your photos are on their way</h2>
                <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
                  Your album is progressing through our studio workflow, from careful preparation and selection to the final delivery of your finished photographs.
                </p>
              </div>
              <span className="hidden rounded-full border border-border px-3 py-1 text-[10px] uppercase tracking-[0.14em] text-muted-foreground sm:inline-flex">
                {roadmapSteps[roadmapIndex]?.label}
              </span>
            </div>

            <div className="mt-7">
              <div className="relative ml-1">
                <div className="absolute left-[11px] top-3 bottom-3 w-px bg-border" />
                <div className="space-y-6">
                  {roadmapSteps.map((step, index) => {
                    const complete = index < roadmapIndex;
                    const current = index === roadmapIndex;
                    return (
                      <div key={step.key} className="relative flex gap-4">
                        <div className={`relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[10px] transition ${complete || current ? "border-foreground bg-foreground text-background" : "border-border bg-card text-muted-foreground"}`}>
                          {complete ? "✓" : index + 1}
                        </div>
                        <div className="pt-0.5">
                          <p className={`text-sm ${current ? "font-medium text-foreground" : "text-muted-foreground"}`}>{step.label}</p>
                          <p className="mt-1 text-xs leading-5 text-muted-foreground">{step.description}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {clientSelectionEnabled ? (
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card/60 px-4 py-3 shadow-sm">
          <div className="flex items-center gap-3 text-xs uppercase tracking-[0.15em] text-muted-foreground">
            <span>{data.media.length} photos</span>
            {data.album.selectionEnabled ? (
              <span className="text-foreground">
                {selectedCount} selected{data.album.selectionLimit ? ` / ${data.album.selectionLimit}` : ""}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {data.album.selectionEnabled && selectedCount > 0 ? (
              <button
                type="button"
                onClick={() => setShowSelectedOnly((v) => !v)}
                className="rounded border border-border px-3 py-2 text-xs uppercase tracking-[0.12em] transition hover:bg-muted"
              >
                {showSelectedOnly ? "Afișează toate" : `Selected (${selectedCount})`}
              </button>
            ) : null}
            {data.album.allowDownloads && data.album.selectionEnabled && selectedCount > 0 ? (
              <button
                type="button"
                onClick={startDownloadSelected}
                disabled={isDownloadingAll}
                className="rounded border border-border px-3 py-2 text-xs uppercase tracking-[0.12em] transition hover:bg-muted disabled:cursor-wait disabled:opacity-50"
              >
                {isDownloadingAll ? "Se pregătește…" : `Download selected (${selectedCount})`}
              </button>
            ) : null}
            {data.album.allowDownloads && data.media.length > 0 ? (
              <button
                type="button"
                onClick={startDownloadAll}
                disabled={isDownloadingAll}
                className="rounded border border-border px-3 py-2 text-xs uppercase tracking-[0.12em] transition hover:bg-muted disabled:cursor-wait disabled:opacity-50"
              >
                {isDownloadingAll ? "Se pregătește…" : "Descarcă tot"}
              </button>
            ) : null}
          </div>
        </div>
        ) : null}

        {clientSelectionEnabled && data.album.selectionLimit ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Select up to {data.album.selectionLimit} {data.album.selectionLimit === 1 ? "photo" : "fotografii"} for the studio.
          </p>
        ) : null}


        <section className="mt-8 rounded-3xl border border-border/70 bg-card/70 p-6 shadow-sm sm:p-8">
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border">
              <MessageSquare className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Feedback-ul tău</p>
              <h2 className="mt-1 font-serif text-2xl font-light">Cum ți se pare acest album?</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Spune-ne ce părere ai despre acest album. Îți poți actualiza recenzia oricând.</p>

              {!feedbackEditing && feedback ? (
                <div className="mt-5 rounded-2xl border border-border/60 bg-background/50 p-4">
                  <div className="flex items-center gap-1" aria-label={`${feedback.rating} out of 5 stars`}>
                    {Array.from({ length: 5 }, (_, i) => (
                      <Star key={i} className="h-4 w-4" fill={i < feedback.rating ? "currentColor" : "none"} />
                    ))}
                  </div>
                  {feedback.message ? <p className="mt-3 text-sm leading-6">{feedback.message}</p> : null}
                  <p className="mt-3 text-[11px] text-muted-foreground">Submitted {new Date(feedback.updated_at ?? feedback.created_at).toLocaleString()}</p>
                  <button type="button" onClick={() => { setFeedbackRating(feedback.rating); setFeedbackMessage(feedback.message ?? ""); setFeedbackEditing(true); }} className="mt-4 text-xs uppercase tracking-[0.14em] underline-offset-4 hover:underline">
                    Edit feedback
                  </button>
                </div>
              ) : (
                <div className="mt-5">
                  <div className="flex items-center gap-1">
                    {Array.from({ length: 5 }, (_, i) => {
                      const rating = i + 1;
                      return (
                        <button key={rating} type="button" onClick={() => setFeedbackRating(rating)} aria-label={`${rating} star`} className="rounded p-1 transition hover:scale-110">
                          <Star className="h-6 w-6" fill={rating <= feedbackRating ? "currentColor" : "none"} />
                        </button>
                      );
                    })}
                  </div>
                  <textarea
                    value={feedbackMessage}
                    onChange={(e) => setFeedbackMessage(e.target.value)}
                    maxLength={2000}
                    rows={4}
                    placeholder="Ce ți-a plăcut la acest album?"
                    className="mt-4 w-full resize-y rounded-2xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-foreground"
                  />
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-[11px] text-muted-foreground">{feedbackMessage.length}/2000</span>
                    <div className="flex gap-2">
                      {feedback ? <button type="button" onClick={() => setFeedbackEditing(false)} className="rounded border border-border px-4 py-2 text-xs uppercase tracking-[0.12em]">Cancel</button> : null}
                      <button type="button" disabled={feedbackRating === 0 || feedbackMutation.isPending} onClick={() => feedbackMutation.mutate()} className="rounded bg-foreground px-4 py-2 text-xs uppercase tracking-[0.12em] text-background disabled:opacity-50">
                        {feedbackMutation.isPending ? "Se salvează…" : feedback ? "Actualizează feedback-ul" : "Trimite feedback"}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
        <div className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5">
          {visibleMedia.map((m, i) => (
            <div
              key={m.id}
              className="album-gallery-reveal group relative aspect-[4/5] overflow-hidden rounded-xl bg-muted shadow-sm ring-1 ring-black/5"
              style={{ animationDelay: `${Math.min(i, 14) * 45}ms` }}
            >
              <button
                type="button"
                onClick={() => openPhoto(i)}
                className="absolute inset-0 h-full w-full"
                aria-label={`Deschide ${m.filename}`}
              >
                {m.thumbUrl ? (
                  <img
                    id={`gallery-photo-${m.id}`}
                    src={m.thumbUrl}
                    alt={m.filename}
                    loading="lazy"
                    className="album-gallery-image h-full w-full object-cover"
                  />
                ) : null}
                <Watermark {...watermark} />
              </button>

              {clientSelectionEnabled ? (
                <button
                  type="button"
                  aria-label={m.favorite ? "Elimină din selecție" : "Selectează fotografia"}
                  onClick={(e) => {
                    e.stopPropagation();
                    favoriteMutation.mutate({ mediaId: m.id, favorite: !m.favorite });
                  }}
                  className={`absolute right-2 top-2 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-black/45 text-lg text-white shadow backdrop-blur-sm transition hover:scale-105 ${m.favorite ? "bg-white text-black" : ""}`}
                >
                  <Heart className="h-4 w-4" fill={m.favorite ? "currentColor" : "none"} />
                </button>
              ) : null}

              {clientSelectionEnabled && m.favorite ? (
                <div className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-black/55 px-2.5 py-1 text-[10px] uppercase tracking-[0.12em] text-white backdrop-blur-sm">
                  Selected
                </div>
              ) : null}
            </div>
          ))}
        </div>

        {visibleMedia.length === 0 && clientSelectionEnabled && showSelectedOnly ? (
          <p className="mt-12 text-sm text-muted-foreground">
            You have not selected any photos yet.
          </p>
        ) : null}
      </div>

      {openIndex !== null ? (
        <Lightbox
          items={items}
          index={openIndex}
          onClose={closePhoto}
          onIndex={setOpenIndex}
          onToggleFavorite={(item) =>
            favoriteMutation.mutate({ mediaId: item.id, favorite: !item.favorite })
          }
          onDownload={startDownload}
          allowDownloads={data.album.allowDownloads}
          watermark={watermark}
        />
      ) : null}
    </div>
  );
}
