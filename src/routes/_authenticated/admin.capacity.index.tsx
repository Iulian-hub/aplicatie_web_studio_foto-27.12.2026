import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Gauge,
  HardDriveDownload,
  Images,
  MemoryStick,
  Network,
  Server,
  Users,
  Upload,
} from "lucide-react";
import { AdminShell, PageTitle } from "@/components/AdminShell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { getSiteCapacityStatus, updateSiteCapacitySettings } from "@/lib/site-capacity.functions";

export const Route = createFileRoute("/_authenticated/admin/capacity/")({
  head: () => ({
    meta: [
      { title: "Capacity & Stress Analyzer — Foto-Video Studio" },
      {
        name: "description",
        content:
          "Estimează concurența galeriilor, descărcările, încărcările, stocarea, lățimea de bandă și presiunea asupra infrastructurii.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CapacityEstimator,
});

function num(value: string, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function whole(value: number) {
  return Math.max(1, Math.floor(value));
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function CapacityEstimator() {
  const [bandwidth, setBandwidth] = useState("100");
  const [uploadBandwidth, setUploadBandwidth] = useState("20");
  const [requestCap, setRequestCap] = useState("100");
  const [previewSize, setPreviewSize] = useState("0.8");
  const [viewerRate, setViewerRate] = useState("0.25");
  const [downloadSpeed, setDownloadSpeed] = useState("8");
  const [downloadRequestCap, setDownloadRequestCap] = useState("25");
  const [originalSize, setOriginalSize] = useState("8");
  const [albumPhotos, setAlbumPhotos] = useState("300");
  const [photosPerViewer, setPhotosPerViewer] = useState("40");
  const [uploadSize, setUploadSize] = useState("8");
  const [uploadConcurrency, setUploadConcurrency] = useState("3");
  const [cpuCores, setCpuCores] = useState("4");
  const [ramGb, setRamGb] = useState("8");
  const [storageGb, setStorageGb] = useState("100");
  const [safety, setSafety] = useState("70");

  const result = useMemo(() => {
    const bw = num(bandwidth, 100);
    const upBw = num(uploadBandwidth, 20);
    const req = num(requestCap, 100);
    const preview = num(previewSize, 0.8);
    const rate = num(viewerRate, 0.25);
    const dlSpeed = num(downloadSpeed, 8);
    const dlReq = num(downloadRequestCap, 25);
    const original = num(originalSize, 8);
    const photos = whole(num(albumPhotos, 300));
    const viewedPhotos = whole(num(photosPerViewer, 40));
    const uploadFile = num(uploadSize, 8);
    const uploadSlots = whole(num(uploadConcurrency, 3));
    const cores = whole(num(cpuCores, 4));
    const ram = num(ramGb, 8);
    const storage = num(storageGb, 100);
    const safetyFactor = clamp(num(safety, 70) / 100, 0.25, 0.95);

    const mbpsPerViewer = preview * 8 * rate;
    const networkViewers = bw / Math.max(mbpsPerViewer, 0.001);
    const requestViewers = req / Math.max(1, rate * 4);

    const networkDownloads = bw / dlSpeed;
    const downloads = Math.floor(Math.min(networkDownloads, dlReq) * safetyFactor);

    const albumGb = (original * photos) / 1024;
    const albumMinutesAtFullBandwidth =
      albumGb > 0 ? (albumGb * 8 * 1024) / bw / 60 : 0;

    const uploadMbpsPerFile = uploadFile * 8 / Math.max(1, 60);
    const uploadNetworkSlots = upBw / Math.max(uploadMbpsPerFile, 0.01);
    const uploadClients = Math.floor(
      Math.min(uploadNetworkSlots, uploadSlots) * safetyFactor,
    );

    // Rough resource pressure model. These values are intentionally conservative
    // planning multipliers, not measurements of the actual host.
    const browserCpuPerViewer = 0.018;
    const downloadCpu = 0.035;
    const uploadCpu = 0.18;
    const cpuCapacity = Math.max(1, cores) * 100;
    const cpuLimitedViewers = cpuCapacity / browserCpuPerViewer;
    const cpuLimitedDownloads = cpuCapacity / downloadCpu;
    const cpuLimitedUploads = cpuCapacity / uploadCpu / Math.max(1, uploadSlots);

    const browserRamMb = 18;
    const downloadRamMb = 12;
    const uploadRamMb = 90;
    const ramAvailableMb = Math.max(512, (ram * 1024) - 1024);
    const ramLimitedViewers = ramAvailableMb / browserRamMb;
    const ramLimitedDownloads = ramAvailableMb / downloadRamMb;
    const ramLimitedUploads = ramAvailableMb / uploadRamMb;

    const browserCeiling = Math.floor(
      Math.min(networkViewers, requestViewers, cpuLimitedViewers, ramLimitedViewers) *
        safetyFactor,
    );
    const browsingWithPreviews = Math.floor(
      Math.min(browserCeiling, networkViewers) * safetyFactor,
    );
    const downloadCeiling = Math.floor(
      Math.min(networkDownloads, dlReq, cpuLimitedDownloads, ramLimitedDownloads) *
        safetyFactor,
    );
    const uploadCeiling = Math.floor(
      Math.min(uploadNetworkSlots, uploadSlots, cpuLimitedUploads, ramLimitedUploads) *
        safetyFactor,
    );

    const storageUsedForTypicalAlbum = albumGb;
    const remainingStorageGb = Math.max(0, storage - storageUsedForTypicalAlbum);
    const albumsUntilStorageFull = Math.max(
      1,
      Math.floor(storage / Math.max(albumGb, 0.001)),
    );

    const bottlenecks = [
      {
        name: "Lățime de bandă la descărcare",
        ratio: networkDownloads / Math.max(downloadCeiling, 1),
        detail: `${networkDownloads.toFixed(0)} theoretical downloads`,
      },
      {
        name: "Buget HTTP/cereri",
        ratio: requestViewers / Math.max(browserCeiling, 1),
        detail: `${requestViewers.toFixed(0)} vizitatori care navighează`,
      },
      {
        name: "CPU",
        ratio: cpuLimitedViewers / Math.max(browserCeiling, 1),
        detail: `${cpuLimitedViewers.toFixed(0)} echivalent vizitatori`,
      },
      {
        name: "RAM",
        ratio: ramLimitedViewers / Math.max(browserCeiling, 1),
        detail: `${ramLimitedViewers.toFixed(0)} echivalent vizitatori`,
      },
      {
        name: "Lățime de bandă la încărcare",
        ratio: uploadNetworkSlots / Math.max(uploadCeiling, 1),
        detail: `${uploadNetworkSlots.toFixed(0)} concurrent upload streams`,
      },
    ].sort((a, b) => a.ratio - b.ratio);

    return {
      mbpsPerViewer,
      networkViewers: Math.floor(networkViewers),
      requestViewers: Math.floor(requestViewers),
      browserCeiling: Math.max(1, browserCeiling),
      browsingWithPreviews: Math.max(1, browsingWithPreviews),
      networkDownloads: Math.floor(networkDownloads),
      downloadCeiling: Math.max(1, downloadCeiling),
      uploadCeiling: Math.max(1, uploadCeiling),
      albumGb,
      albumMinutesAtFullBandwidth,
      remainingStorageGb,
      albumsUntilStorageFull,
      bottlenecks,
      cpuLimitedViewers: Math.floor(cpuLimitedViewers),
      ramLimitedViewers: Math.floor(ramLimitedViewers),
      viewedPhotos,
      uploadClients: Math.max(1, uploadClients),
    };
  }, [
    bandwidth,
    uploadBandwidth,
    requestCap,
    previewSize,
    viewerRate,
    downloadSpeed,
    downloadRequestCap,
    originalSize,
    albumPhotos,
    photosPerViewer,
    uploadSize,
    uploadConcurrency,
    cpuCores,
    ramGb,
    storageGb,
    safety,
  ]);

  const pressure = result.browserCeiling < 10 || result.downloadCeiling < 3 ? "high" : result.browserCeiling < 40 || result.downloadCeiling < 10 ? "medium" : "low";
  const pressureLabel =
    pressure === "high" ? "Presiune ridicată" : pressure === "medium" ? "Presiune moderată" : "Interval confortabil de planificare";

  return (
    <AdminShell>
      <PageTitle
        title="Analizator de capacitate și stres"
        subtitle="Model browsing, previews, downloads, uploads, storage and basic CPU/RAM pressure before putting the gallery under real client traffic."
      />

      <LiveCapacityPanel />

      <section className="mb-8 rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.22)] sm:p-7">
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-2xl border border-border bg-background">
            <Server className="size-5" strokeWidth={1.5} />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              Planning status
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <h2 className="font-serif text-2xl font-light">{pressureLabel}</h2>
              {pressure === "low" ? (
                <CheckCircle2 className="size-5 text-muted-foreground" />
              ) : (
                <AlertTriangle className="size-5 text-muted-foreground" />
              )}
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              The analyzer is deliberately conservative. CPU and RAM figures are estimates for planning, not telemetry from your machine or Supabase.
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.22)] sm:p-7">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-2xl border border-border bg-background">
              <Gauge className="size-5" strokeWidth={1.5} />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                Infrastructure
              </p>
              <h2 className="mt-1 font-serif text-2xl font-light">Server assumptions</h2>
            </div>
          </div>

          <div className="mt-7 grid gap-5 sm:grid-cols-2">
            <Field label="Lățime de bandă la descărcare" suffix="Mbps" value={bandwidth} setValue={setBandwidth} />
            <Field label="Lățime de bandă la încărcare" suffix="Mbps" value={uploadBandwidth} setValue={setUploadBandwidth} />
            <Field label="Buget de cereri HTTP simultane" suffix="requests" value={requestCap} setValue={setRequestCap} />
            <Field label="Nuclee CPU disponibile" suffix="cores" value={cpuCores} setValue={setCpuCores} />
            <Field label="RAM disponibil" suffix="GB" value={ramGb} setValue={setRamGb} />
            <Field label="Stocare media disponibilă" suffix="GB" value={storageGb} setValue={setStorageGb} />
            <Field label="Marjă de siguranță" suffix="%" value={safety} setValue={setSafety} />
          </div>
        </section>

        <section className="space-y-4">
          <Metric icon={Users} label="Vizitatori simultani siguri" value={result.browserCeiling} detail={`network ≈ ${result.networkViewers} · request ≈ ${result.requestViewers}`} />
          <Metric icon={Images} label="Vizitatori care încarcă activ previzualizări" value={result.browsingWithPreviews} detail={`${result.viewedPhotos} fotografii modelate per vizitator`} />
          <Metric icon={HardDriveDownload} label="Descărcări simultane sigure" value={result.downloadCeiling} detail={`rețea ≈ ${result.networkDownloads} înainte de marja de siguranță`} />
          <Metric icon={Upload} label="Încărcări simultane sigure" value={result.uploadCeiling} detail={`${result.uploadClients} client-equivalent upload load`} />
        </section>
      </div>

      <section className="mt-8 rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)] sm:p-7">
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-2xl border border-border bg-background">
            <Network className="size-5" strokeWidth={1.5} />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              Traffic model
            </p>
            <h2 className="mt-1 font-serif text-2xl font-light">Gallery workload</h2>
          </div>
        </div>

        <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Previzualizare livrată per cerere" suffix="MB" value={previewSize} setValue={setPreviewSize} />
          <Field label="Cereri per vizitator activ" suffix="req/s" value={viewerRate} setValue={setViewerRate} />
          <Field label="Viteză țintă pentru fotografia completă" suffix="Mbps" value={downloadSpeed} setValue={setDownloadSpeed} />
          <Field label="Buget de descărcări simultane" suffix="descărcări" value={downloadRequestCap} setValue={setDownloadRequestCap} />
          <Field label="Dimensiunea medie a fotografiei originale" suffix="MB" value={originalSize} setValue={setOriginalSize} />
          <Field label="Număr tipic de fotografii în album" suffix="fotografii" value={albumPhotos} setValue={setAlbumPhotos} />
          <Field label="Media fotografiilor vizualizate/client" suffix="fotografii" value={photosPerViewer} setValue={setPhotosPerViewer} />
          <Field label="Dimensiunea medie a fișierului încărcat" suffix="MB" value={uploadSize} setValue={setUploadSize} />
          <Field label="Încărcări simultane" suffix="fluxuri" value={uploadConcurrency} setValue={setUploadConcurrency} />
        </div>
      </section>

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <section className="rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)] sm:p-7">
          <div className="flex items-center gap-3">
            <MemoryStick className="size-5 text-muted-foreground" strokeWidth={1.5} />
            <h2 className="font-serif text-2xl font-light">Bottleneck model</h2>
          </div>
          <div className="mt-5 space-y-3">
            {result.bottlenecks.map((item, index) => (
              <div key={item.name} className="flex items-center justify-between gap-4 rounded-2xl border border-border/70 bg-background p-4">
                <div>
                  <p className="text-sm font-medium">{item.name}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{item.detail}</p>
                </div>
                <span className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                  {index === 0 ? "limitare" : index === 1 ? "next" : "rezervă"}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)] sm:p-7">
          <div className="flex items-center gap-3">
            <Images className="size-5 text-muted-foreground" strokeWidth={1.5} />
            <h2 className="font-serif text-2xl font-light">Storage & full-album load</h2>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <Stat label="Album tipic" value={`${result.albumGb.toFixed(1)} GB`} />
            <Stat label="Transfer album complet" value={result.albumMinutesAtFullBandwidth < 1 ? "< 1 min" : `${result.albumMinutesAtFullBandwidth.toFixed(1)} min`} />
            <Stat label="Albume în stocarea configurată" value={`${result.albumsUntilStorageFull}`} />
            <Stat label="Stocare după un album" value={`${result.remainingStorageGb.toFixed(1)} GB`} />
          </div>
          <p className="mt-5 text-xs leading-5 text-muted-foreground">
            Full-album downloads are the heaviest operation because they combine many original files and can saturate egress even when normal gallery browsing feels light.
          </p>
        </section>
      </div>

      <section className="mt-8 rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)] sm:p-7">
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-2xl border border-border bg-background">
            <Activity className="size-5" strokeWidth={1.5} />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Ghid de scenarii</p>
            <h2 className="mt-1 font-serif text-2xl font-light">Ce înseamnă fiecare valoare</h2>
          </div>
        </div>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <Info title="Navigare" text="Models clients opening galleries, requesting thumbnails/previews and moving through an album. It does not assume every viewer downloads originals." />
          <Info title="Selecție și favorite" text="Selecția este apropiată de navigarea normală ca trafic, dar adaugă scrieri în baza de date. Un benchmark real ar trebui să includă marcarea/eliminarea favoritelor și trimiterea feedback-ului." />
          <Info title="Descărcări" text="Descărcările originalelor sunt separate deoarece consumă mult mai multă lățime de bandă. Descărcările albumelor complete ar trebui testate ca scenariu separat de vârf." />
          <Info title="Încărcări" text="Încărcările sunt limitate atât de lățimea de bandă de upload, cât și de sloturile simultane ale aplicației. Procesarea imaginilor poate adăuga presiune și pe CPU și RAM." />
          <Info title="CPU / RAM" text="Valorile CPU și RAM sunt euristici conservatoare. Devin relevante doar după compararea lor cu telemetria reală a serverului în timpul unui test de încărcare controlat." />
          <Info title="Supabase / stocare" text="Dacă aplicația folosește Supabase Storage găzduit, traficul de ieșire și limitele serviciului pot deveni factorul limitativ înaintea laptopului sau mini-PC-ului local." />
        </div>
      </section>
    </AdminShell>
  );
}


function LiveCapacityPanel() {
  const queryClient = useQueryClient();
  const getStatus = useServerFn(getSiteCapacityStatus);
  const saveSettings = useServerFn(updateSiteCapacitySettings);
  const [maxSessions, setMaxSessions] = useState("20");
  const [scope, setScope] = useState<"global" | "galleries">("global");
  const [enforcementEnabled, setEnforcementEnabled] = useState(false);

  const statusQuery = useQuery({
    queryKey: ["admin", "site-capacity-live"],
    queryFn: () => getStatus(),
    refetchInterval: 15_000,
  });

  useEffect(() => {
    if (!statusQuery.data) return;
    setMaxSessions(String(statusQuery.data.settings.max_sessions));
    setScope(statusQuery.data.settings.scope === "galleries" ? "galleries" : "global");
    setEnforcementEnabled(Boolean(statusQuery.data.settings.enforcement_enabled));
  }, [statusQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () => saveSettings({
      data: {
        maxSessions: Number(maxSessions),
        scope,
        enforcementEnabled,
      },
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "site-capacity-live"] });
    },
  });

  const sessions = statusQuery.data?.sessions ?? [];
  const activeCount = statusQuery.data?.activeCount ?? 0;
  const limit = Number(maxSessions);
  const validLimit = Number.isInteger(limit) && limit >= 1 && limit <= 10000;

  return (
    <section className="mb-8 rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.22)] sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-2xl border border-border bg-background">
            <Users className="size-5" strokeWidth={1.5} />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Telemetrie live</p>
            <h2 className="mt-1 font-serif text-2xl font-light">Vizitatori și sesiuni active</h2>
            <p className="mt-2 max-w-2xl text-xs leading-5 text-muted-foreground">Actualizare la 15 secunde. O sesiune este considerată activă dacă browserul a trimis un semnal în ultimele 90 de secunde.</p>
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-background px-4 py-3">
          <p className="text-xs text-muted-foreground">Sesiuni active</p>
          <p className="mt-1 font-serif text-3xl font-light">{statusQuery.isLoading ? "—" : activeCount}</p>
        </div>
      </div>

      {statusQuery.error ? (
        <p className="mt-5 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          Nu s-a putut încărca monitorizarea. Verifică dacă migrarea live-capacity a fost aplicată pe Supabase.
        </p>
      ) : null}

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="live-capacity-limit">Limită de sesiuni</Label>
          <Input id="live-capacity-limit" type="number" min="1" max="10000" step="1" value={maxSessions} onChange={(e) => setMaxSessions(e.target.value)} />
          <p className="text-xs text-muted-foreground">Valoare între 1 și 10.000.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="live-capacity-scope">Aplică limita pentru</Label>
          <select id="live-capacity-scope" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={scope} onChange={(e) => setScope(e.target.value as "global" | "galleries")}>
            <option value="global">Site public + albume private</option>
            <option value="galleries">Doar albume private</option>
          </select>
          <p className="text-xs text-muted-foreground">Panoul admin și autentificarea sunt exceptate de la blocare.</p>
        </div>
        <div className="flex flex-col justify-end gap-3">
          <label className="flex min-h-10 items-center gap-3 rounded-xl border border-border px-3 text-sm">
            <input type="checkbox" checked={enforcementEnabled} onChange={(e) => setEnforcementEnabled(e.target.checked)} className="size-4 accent-foreground" />
            Activează blocarea la atingerea limitei
          </label>
          <Button type="button" disabled={!validLimit || saveMutation.isPending || statusQuery.isLoading} onClick={() => saveMutation.mutate()}>
            {saveMutation.isPending ? "Se salvează…" : "Salvează limita"}
          </Button>
          {saveMutation.error ? <p className="text-xs text-destructive">{saveMutation.error instanceof Error ? saveMutation.error.message : "Setările nu au putut fi salvate."}</p> : null}
        </div>
      </div>

      <div className="mt-7 border-t border-border/70 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-medium">Sesiuni observate</h3>
          <span className="text-xs text-muted-foreground">{sessions.length} înregistrări recente · expiră automat după inactivitate</span>
        </div>
        {statusQuery.isLoading ? <p className="mt-4 text-sm text-muted-foreground">Se încarcă sesiunile…</p> : null}
        <div className="mt-3 space-y-2">
          {sessions.slice(0, 30).map((session: { page_path: string; is_gallery: boolean; last_seen_at: string; created_at: string }, index: number) => (
            <div key={session.page_path + session.last_seen_at + index} className="flex flex-wrap items-center gap-3 rounded-xl border border-border/70 bg-background px-3 py-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-border"><Activity className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{session.is_gallery ? "Album privat" : "Site public"} <span className="font-normal text-muted-foreground">· {session.page_path}</span></p>
                <p className="mt-1 text-xs text-muted-foreground">Ultimul semnal: {new Date(session.last_seen_at).toLocaleTimeString("ro-RO")}</p>
              </div>
              <span className="rounded-full border border-border px-2.5 py-1 text-[10px] text-muted-foreground">{session.is_gallery ? "Galerie" : "Public"}</span>
            </div>
          ))}
          {!statusQuery.isLoading && sessions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Nu există sesiuni active în acest interval.</p>
          ) : null}
        </div>
      </div>
      <p className="mt-5 text-xs leading-5 text-muted-foreground">Notă: numărătoarea reprezintă sesiuni de browser, nu persoane identificate. Mai multe file pot conta separat. La limită, sesiunile deja admise continuă; sesiunile noi sunt puse în așteptare. Dacă monitorizarea nu este disponibilă, site-ul funcționează în regim fail-open pentru a evita blocarea accidentală a clienților.</p>
    </section>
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
        <Input
          type="number"
          min="0.01"
          step="0.01"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className="pr-20"
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
          {suffix}
        </span>
      </div>
    </div>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
  detail,
}: {
  icon: typeof Users;
  label: string;
  value: string | number;
  detail: string;
}) {
  return (
    <div className="rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.22)]">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
          <p className="mt-3 font-serif text-4xl font-light tracking-tight">{value}</p>
          <p className="mt-2 text-[11px] text-muted-foreground">{detail}</p>
        </div>
        <Icon className="size-5 text-muted-foreground" strokeWidth={1.5} />
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border/70 bg-background p-4">
      <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
      <p className="mt-2 font-serif text-2xl font-light">{value}</p>
    </div>
  );
}

function Info({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-border/70 bg-background p-5">
      <h3 className="text-sm font-medium">{title}</h3>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">{text}</p>
    </div>
  );
}
