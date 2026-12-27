import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AdminShell, PageTitle } from "@/components/AdminShell";
import { getStudioBranding, saveStudioBranding } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ImagePlus, Trash2, UploadCloud } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/")({
  head: () => ({
    meta: [
      { title: "Studio overview — Foto-Video Studio" },
      { name: "description", content: "Clienți, evenimente, albume și încărcări într-o singură privire." },
      { property: "og:title", content: "Studio overview — Foto-Video Studio" },
      { property: "og:description", content: "Clienți, evenimente, albume și încărcări într-o singură privire." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Dashboard,
});

async function count(table: "clients" | "events" | "albums" | "media") {
  const { count: n } = await supabase.from(table).select("id", { count: "exact", head: true });
  return n ?? 0;
}

function BrandingSettings() {
  const queryClient = useQueryClient();
  const fetchBranding = useServerFn(getStudioBranding);
  const saveBranding = useServerFn(saveStudioBranding);
  const { data: branding, isLoading } = useQuery({
    queryKey: ["studio-branding"],
    queryFn: () => fetchBranding(),
    staleTime: 60_000,
  });
  const [studioName, setStudioName] = useState("");
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async ({ studioName: name, logoPath }: { studioName: string; logoPath: string | null }) => {
      const normalizedName = name.trim();
      if (!normalizedName) throw new Error("Numele studioului nu poate fi gol.");
      return saveBranding({ data: { studioName: normalizedName, logoPath } });
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(["studio-branding"], {
        ...branding,
        studioName: saved.studioName,
        logoPath: saved.logoPath,
        logoUrl: saved.logoUrl,
      });
      queryClient.invalidateQueries({ queryKey: ["studio-branding"] });
      setMessage("Branding-ul a fost salvat.");
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Branding-ul nu a putut fi salvat."),
  });

  const currentName = studioName || branding?.studioName || "";

  async function saveName() {
    await save.mutateAsync({ studioName: currentName, logoPath: branding?.logoPath ?? null });
  }

  async function uploadLogo(file: File) {
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    const supportedTypes: Record<string, string> = {
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      webp: "image/webp",
      svg: "image/svg+xml",
    };
    const contentType = supportedTypes[extension];
    if (!contentType || (file.type && file.type !== contentType && !(extension === "jpg" && file.type === "image/jpg"))) {
      setMessage("Format neacceptat. Folosește PNG, JPG, WebP sau SVG.");
      return;
    }
    if (file.size === 0 || file.size > 2 * 1024 * 1024) {
      setMessage("Sigla trebuie să aibă între 1 byte și 2 MB.");
      return;
    }

    setUploading(true);
    setMessage(null);
    let uploadedPath: string | null = null;
    try {
      const normalizedExtension = extension === "jpeg" ? "jpg" : extension;
      const path = `studio/logo-${crypto.randomUUID()}.${normalizedExtension}`;
      const { error: uploadError } = await supabase.storage.from("branding").upload(path, file, {
        cacheControl: "3600",
        contentType,
        upsert: false,
      });
      if (uploadError) throw uploadError;
      uploadedPath = path;

      // Save the new path directly. Do not first save the previous logo path:
      // that intermediate mutation used the unsaved studioName state and could
      // fail (empty state), causing the freshly uploaded valid file to be deleted.
      const saved = await saveBranding({
        data: { studioName: currentName.trim() || "Foto-Video Studio", logoPath: path },
      });
      queryClient.setQueryData(["studio-branding"], {
        studioName: saved.studioName,
        logoPath: saved.logoPath,
        logoUrl: saved.logoUrl,
      });
      await queryClient.invalidateQueries({ queryKey: ["studio-branding"] });
      uploadedPath = null;
      setMessage("Sigla a fost încărcată.");
    } catch (error) {
      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage.from("branding").remove([uploadedPath]);
        if (cleanupError) {
          setMessage(`Salvarea siglei a eșuat, iar fișierul temporar nu a putut fi șters: ${cleanupError.message}`);
        } else {
          setMessage(error instanceof Error ? error.message : "Sigla nu a putut fi încărcată.");
        }
      } else {
        setMessage(error instanceof Error ? error.message : "Sigla nu a putut fi încărcată.");
      }
    } finally {
      setUploading(false);
    }
  }

  async function removeLogo() {
    setMessage(null);
    try {
      const saved = await saveBranding({
        data: { studioName: currentName || "Foto-Video Studio", logoPath: null },
      });
      queryClient.setQueryData(["studio-branding"], {
        studioName: saved.studioName,
        logoPath: null,
        logoUrl: null,
      });
      queryClient.invalidateQueries({ queryKey: ["studio-branding"] });
      setMessage("Sigla a fost eliminată.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sigla nu a putut fi eliminată.");
    }
  }

  if (isLoading) return null;



  return (
    <section className="mt-14 rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)] sm:p-7">
      <div className="flex flex-col gap-2">
        <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-muted-foreground">Identitatea brandului</p>
        <h2 className="font-serif text-2xl font-light">Branding studio</h2>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
          Change the studio name and logo shown throughout the admin area and private client galleries.
        </p>
      </div>

      <div className="mt-7 grid gap-7 lg:grid-cols-[220px_1fr]">
        <div className="flex min-h-40 items-center justify-center rounded-2xl border border-dashed border-border bg-muted/30 p-6">
          {branding?.logoUrl ? (
            <img src={branding.logoUrl} alt="Sigla studioului" className="max-h-28 max-w-[180px] object-contain" />
          ) : (
            <div className="text-center text-muted-foreground">
              <ImagePlus className="mx-auto size-8" strokeWidth={1.4} />
              <p className="mt-3 text-xs">Nicio siglă încărcată</p>
            </div>
          )}
        </div>

        <div className="space-y-5">
          <div>
            <label htmlFor="studio-name" className="text-xs font-medium">Numele studioului</label>
            <div className="mt-2 flex gap-2">
              <Input
                id="studio-name"
                value={currentName}
                onChange={(e) => setStudioName(e.target.value)}
                maxLength={120}
                placeholder="Foto-Video Studio"
              />
              <Button type="button" onClick={saveName} disabled={save.isPending || !currentName.trim()}>
                {save.isPending ? "Se salvează…" : "Salvează"}
              </Button>
            </div>
          </div>

          <div>
            <p className="text-xs font-medium">Sigla studioului</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-4 py-2 text-xs font-medium transition-colors hover:bg-accent">
                <UploadCloud className="size-3.5" />
                {uploading ? "Se încarcă…" : "Încarcă sigla"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="sr-only"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.currentTarget.value = "";
                    if (file) void uploadLogo(file);
                  }}
                />
              </label>
              {branding?.logoPath ? (
                <Button type="button" variant="ghost" size="sm" onClick={removeLogo} disabled={uploading}>
                  <Trash2 className="mr-2 size-3.5" />
                  Remove
                </Button>
              ) : null}
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">PNG, JPG, WebP sau SVG · maximum 2 MB.</p>
          </div>

          {message ? <p className="text-xs text-muted-foreground">{message}</p> : null}
        </div>
      </div>
    </section>
  );
}

function Dashboard() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const channel = supabase
      .channel("client-activity-feed")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "client_activity" }, () => {
        queryClient.invalidateQueries({ queryKey: ["admin", "recent-client-activity"] });
      })
      .subscribe();

    return () => { void supabase.removeChannel(channel); };
  }, [queryClient]);

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "dashboard"],
    queryFn: async () => {
      const [clients, events, albums, media] = await Promise.all([
        count("clients"),
        count("events"),
        count("albums"),
        count("media"),
      ]);
      const { data: recentEvents } = await supabase
        .from("events")
        .select("id, title, event_date, clients(name)")
        .order("created_at", { ascending: false })
        .limit(5);
      const { data: recentMedia } = await supabase
        .from("media")
        .select("id, filename, created_at, albums(title)")
        .order("created_at", { ascending: false })
        .limit(6);
      return { clients, events, albums, media, recentEvents, recentMedia };
    },
  });

  const { data: recentActivity } = useQuery({
    queryKey: ["admin", "recent-client-activity"],
    queryFn: async () => {
      const { data } = await supabase
        .from("client_activity")
        .select("id, action, metadata, created_at, clients(name), events(title)")
        .order("created_at", { ascending: false })
        .limit(12);
      return data ?? [];
    },
    refetchInterval: 15_000,
  });


  const stats = [
    { label: "Clienți", value: data?.clients },
    { label: "Evenimente", value: data?.events },
    { label: "Albume", value: data?.albums },
    { label: "Fotografii", value: data?.media },
  ];

  return (
    <AdminShell>
      <PageTitle title="Prezentare" subtitle="Tot ce se află în arhiva studioului." />

      <BrandingSettings />

      <div className="mt-14 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="group rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.25)] transition-transform hover:-translate-y-0.5">
            <p className="text-xs uppercase tracking-[0.15em] text-muted-foreground">{s.label}</p>
            <p className="mt-3 font-serif text-4xl font-light tracking-tight">
              {isLoading ? "—" : (s.value ?? 0)}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-14 grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)]">
          <div className="flex items-end justify-between gap-4"><div><p className="text-[10px] font-medium uppercase tracking-[0.24em] text-muted-foreground">Activitate</p><h2 className="mt-1 font-serif text-2xl font-light">Evenimente recente</h2></div></div><div className="mt-5">
          <ul className="divide-y divide-border/60 border-y border-border/60">
            {(data?.recentEvents ?? []).map((e) => (
              <li key={e.id} className="py-4">
                <Link
                  to="/admin/events/$eventId"
                  params={{ eventId: e.id }}
                  className="flex items-center justify-between gap-4 text-sm transition-colors hover:text-muted-foreground"
                >
                  <span><span className="block font-medium">{e.title}</span><span className="mt-1 block text-xs text-muted-foreground">{(e.clients as { name: string } | null)?.name ?? "Client"}</span></span>
                  <span className="text-muted-foreground">
                    {(e.clients as { name: string } | null)?.name}
                  </span>
                </Link>
              </li>
            ))}
            {!isLoading && (data?.recentEvents ?? []).length === 0 ? (
              <li className="py-3 text-sm text-muted-foreground">Niciun eveniment încă.</li>
            ) : null}
          </ul>
          </div>
        </section>
        <section className="rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)]">
          <div className="flex items-end justify-between gap-4"><div><p className="text-[10px] font-medium uppercase tracking-[0.24em] text-muted-foreground">Activitate</p><h2 className="mt-1 font-serif text-2xl font-light">Încărcări recente</h2></div></div><div className="mt-5">
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {(data?.recentMedia ?? []).map((m) => (
              <li key={m.id} className="flex justify-between gap-4 py-4 text-sm">
                <span className="truncate">{m.filename}</span>
                <span className="shrink-0 rounded-full border border-border px-2.5 py-1 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                  {(m.albums as { title: string } | null)?.title}
                </span>
              </li>
            ))}
            {!isLoading && (data?.recentMedia ?? []).length === 0 ? (
              <li className="py-3 text-sm text-muted-foreground">Nicio fotografie încărcată încă.</li>
            ) : null}
          </ul>
          </div>
        </section>
      </div>
          <section className="mt-10 rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)]">
        <div className="flex items-center justify-between gap-4">
          <div><p className="text-[10px] font-medium uppercase tracking-[0.24em] text-muted-foreground">Activitatea live a clienților</p><h2 className="mt-1 font-serif text-2xl font-light">Activitate recentă în galerii</h2></div>
          <span className="text-xs text-muted-foreground">Actualizare automată · 15 s</span>
        </div>
        <div className="mt-5 divide-y divide-border border-y border-border">
          {(recentActivity ?? []).map((item) => {
            const labels: Record<string,string> = { gallery_open:"a deschis o galerie", event_view:"a deschis un eveniment", album_view:"a deschis un album", album_locked_view:"a încercat să deschidă un album protejat", favorite_added:"a adăugat o fotografie la selecție", favorite_removed:"a eliminat o fotografie din selecție", photo_download:"a descărcat o fotografie" };
            const client = item.clients as { name: string } | null;
            const event = item.events as { title: string } | null;
            const meta = item.metadata as { filename?: string } | null;
            return <div key={item.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"><p className="text-sm"><span className="font-medium">{client?.name ?? "Client"}</span> {labels[item.action] ?? item.action}{event?.title ? <span className="text-muted-foreground"> · {event.title}</span> : null}{meta?.filename ? <span className="text-muted-foreground"> · {meta.filename}</span> : null}</p><time className="text-xs text-muted-foreground">{new Date(item.created_at).toLocaleString()}</time></div>;
          })}
          {recentActivity?.length === 0 ? <p className="py-4 text-sm text-muted-foreground">Nicio activitate a clienților încă.</p> : null}
        </div>
      </section>

</AdminShell>
  );
}
