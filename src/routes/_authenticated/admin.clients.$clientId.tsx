import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  getClientResourceUsage,
  regenerateClientToken,
  updateClientResourceLimits,
} from "@/lib/admin.functions";
import { AdminShell, PageTitle } from "@/components/AdminShell";
import { PrivateLink } from "@/components/PrivateLink";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { slugify } from "@/lib/slug";
import { GALLERY_THEMES, type GalleryTheme } from "@/lib/gallery-theme";

export const Route = createFileRoute("/_authenticated/admin/clients/$clientId")({
  head: () => ({
    meta: [
      { title: "Client — Foto-Video Studio" },
      { name: "description", content: "Detaliile clientului, evenimentele și linkul privat către galerie." },
      { property: "og:title", content: "Client — Foto-Video Studio" },
      { property: "og:description", content: "Detaliile clientului, evenimentele și linkul privat către galerie." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ClientDetail,
});

function ClientDetail() {
  const { clientId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(null);
  const [event, setEvent] = useState({ title: "", date: "" });
  const [galleryTheme, setGalleryTheme] = useState<GalleryTheme>("editorial");
  const [resourceLimits, setResourceLimits] = useState({
    storageGb: "20",
    photoLimit: "2000",
    downloadGb: "50",
  });

  const { data: client } = useQuery({
    queryKey: ["admin", "client", clientId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("id, name, event_type, phone, gallery_alias, gallery_theme")
        .eq("id", clientId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: resourceUsage } = useQuery({
    queryKey: ["admin", "client-resource-usage", clientId],
    queryFn: () => getClientResourceUsage({ data: { clientId } }),
    retry: 2,
    retryDelay: 1000,
    throwOnError: false,
  });

  useEffect(() => {
    if (!client) return;
    setGalleryTheme((client.gallery_theme as GalleryTheme) || "editorial");
  }, [client]);

  useEffect(() => {
    if (!resourceUsage) return;
    setResourceLimits({
      storageGb: String((resourceUsage.limits.storageBytes / 1073741824).toFixed(2).replace(/\.?0+$/, "")),
      photoLimit: String(resourceUsage.limits.photos),
      downloadGb: String((resourceUsage.limits.downloadBytes / 1073741824).toFixed(2).replace(/\.?0+$/, "")),
    });
  }, [resourceUsage]);

  const updateGalleryTheme = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("clients")
        .update({ gallery_theme: galleryTheme })
        .eq("id", clientId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "client", clientId] });
      toast.success("Tema galeriei a fost actualizată");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Tema galeriei nu a putut fi actualizată"),
  });

  const updateLimits = useMutation({
    mutationFn: () =>
      updateClientResourceLimits({
        data: {
          clientId,
          storageLimitBytes: Math.round(Number(resourceLimits.storageGb) * 1073741824),
          photoLimit: Math.round(Number(resourceLimits.photoLimit)),
          downloadLimitBytes: Math.round(Number(resourceLimits.downloadGb) * 1073741824),
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "client-resource-usage", clientId] });
      toast.success("Limitele resurselor au fost actualizate");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Limitele resurselor nu au putut fi actualizate"),
  });

  const { data: events } = useQuery({
    queryKey: ["admin", "client-events", clientId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("events")
        .select("id, title, slug, event_date")
        .eq("client_id", clientId)
        .order("event_date", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const regen = useMutation({
    mutationFn: () => regenerateClientToken({ data: { clientId } }),
    onSuccess: (r) => {
      setToken(r.token);
      toast.success("A fost generat un nou link privat. Linkul anterior nu mai funcționează.");
    },
    onError: () => toast.error("Linkul privat nu a putut fi regenerat"),
  });

  const addEvent = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("events").insert({
        client_id: clientId,
        title: event.title,
        slug: slugify(event.title),
        event_date: event.date || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setEvent({ title: "", date: "" });
      queryClient.invalidateQueries({ queryKey: ["admin", "client-events", clientId] });
      toast.success("Eveniment creat");
    },
    onError: () => toast.error("Evenimentul nu a putut fi creat"),
  });

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("clients").delete().eq("id", clientId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Client șters");
      navigate({ to: "/admin/clients" });
    },
    onError: () => toast.error("Șterge mai întâi evenimentele acestuia"),
  });

  return (
    <AdminShell>
      <PageTitle title={client?.name ?? "Client"} subtitle={client?.event_type ?? "Tipul evenimentului nu este specificat"} />

      <section className="rounded border border-border bg-card p-6">
        <h2 className="text-xs uppercase tracking-[0.15em] text-muted-foreground">Private link</h2>
        {token ? (
          <PrivateLink token={token} alias={client?.gallery_alias ?? null} className="mt-3" />
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            The link is stored hashed and cannot be shown again. Generate a new one if it was lost.
          </p>
        )}
        <Button
          variant="outline"
          size="sm"
          className="mt-4"
          disabled={regen.isPending}
          onClick={() => regen.mutate()}
        >
          Generate new link
        </Button>
      </section>

      <section className="mt-10 rounded border border-border bg-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xs uppercase tracking-[0.15em] text-muted-foreground">Resource usage</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Server-side usage and quotas for this client.
            </p>
          </div>
          {resourceUsage ? (
            <p className="text-xs text-muted-foreground">
              Updated {new Date(resourceUsage.usage.updatedAt ?? Date.now()).toLocaleString()}
            </p>
          ) : null}
        </div>

        <div className="mt-6 grid gap-px overflow-hidden rounded border border-border bg-border sm:grid-cols-3">
          {[
            {
              label: "Storage",
              value: ((resourceUsage?.usage.storageBytes ?? 0) / 1073741824).toFixed(2) + " GB",
              limit: resourceUsage ? (resourceUsage.limits.storageBytes / 1073741824).toFixed(2) + " GB" : "—",
            },
            {
              label: "Fotografii",
              value: String(resourceUsage?.usage.photos ?? 0),
              limit: resourceUsage ? String(resourceUsage.limits.photos) : "—",
            },
            {
              label: "Descărcări autorizate",
              value: ((resourceUsage?.usage.downloadBytes ?? 0) / 1073741824).toFixed(2) + " GB",
              limit: resourceUsage ? (resourceUsage.limits.downloadBytes / 1073741824).toFixed(2) + " GB" : "—",
            },
          ].map((item) => (
            <div key={item.label} className="bg-background p-4">
              <p className="text-[10px] uppercase tracking-[0.15em] text-muted-foreground">{item.label}</p>
              <p className="mt-2 text-lg">{item.value}</p>
              <p className="mt-1 text-xs text-muted-foreground">of {item.limit}</p>
            </div>
          ))}
        </div>

        <div className="mt-5 grid gap-3 text-xs text-muted-foreground sm:grid-cols-3">
          <span>{resourceUsage?.usage.downloads ?? 0} download operations</span>
          <span>{resourceUsage?.usage.requests ?? 0} gallery requests</span>
          <span>{resourceUsage?.usage.signedUrls ?? 0} signed URLs issued</span>
        </div>

        <form
          className="mt-6 grid gap-4 border-t border-border pt-6 sm:grid-cols-4"
          onSubmit={(e) => {
            e.preventDefault();
            updateLimits.mutate();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="storage-limit">Storage limit (GB)</Label>
            <Input
              id="storage-limit"
              type="number"
              min="0.01"
              step="0.01"
              value={resourceLimits.storageGb}
              onChange={(e) => setResourceLimits({ ...resourceLimits, storageGb: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="photo-limit">Photo limit</Label>
            <Input
              id="photo-limit"
              type="number"
              min="1"
              step="1"
              value={resourceLimits.photoLimit}
              onChange={(e) => setResourceLimits({ ...resourceLimits, photoLimit: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="download-limit">Download allowance (GB)</Label>
            <Input
              id="download-limit"
              type="number"
              min="0.01"
              step="0.01"
              value={resourceLimits.downloadGb}
              onChange={(e) => setResourceLimits({ ...resourceLimits, downloadGb: e.target.value })}
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" className="w-full" disabled={updateLimits.isPending}>
              {updateLimits.isPending ? "Se salvează…" : "Salvează limitele"}
            </Button>
          </div>
        </form>
      </section>


      <section className="mt-10 rounded border border-border bg-card p-6">
        <div>
          <h2 className="text-xs uppercase tracking-[0.15em] text-muted-foreground">Gallery theme</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Choose the visual style clients see across their private gallery.
          </p>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {GALLERY_THEMES.map((theme) => {
            const selected = galleryTheme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => setGalleryTheme(theme.id)}
                className={`rounded-2xl border p-3 text-left transition ${selected ? "border-foreground ring-2 ring-foreground/10" : "border-border hover:border-foreground/40"}`}
                aria-pressed={selected}
              >
                <div className={`h-20 rounded-xl ${theme.previewClass}`}>
                  <div className="flex h-full items-end justify-between p-3">
                    <span className="font-serif text-lg">{theme.name}</span>
                    <span className="h-3 w-3 rounded-full border border-current/30" />
                  </div>
                </div>
                <p className="mt-3 text-sm font-medium">{theme.name}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{theme.description}</p>
              </button>
            );
          })}
        </div>
        <div className="mt-5 flex items-center justify-between gap-4 border-t border-border pt-5">
          <p className="text-xs text-muted-foreground">Selected: <span className="font-medium text-foreground">{GALLERY_THEMES.find((t) => t.id === galleryTheme)?.name ?? "Editorial"}</span></p>
          <Button type="button" onClick={() => updateGalleryTheme.mutate()} disabled={updateGalleryTheme.isPending}>
            {updateGalleryTheme.isPending ? "Se salvează…" : "Salvează tema"}
          </Button>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-xs uppercase tracking-[0.15em] text-muted-foreground">Evenimente</h2>
        <form
          className="mt-4 grid gap-4 rounded border border-border bg-card p-6 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            addEvent.mutate();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="title">Event title</Label>
            <Input
              id="title"
              required
              value={event.title}
              onChange={(e) => setEvent({ ...event, title: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="date">Data</Label>
            <Input
              id="date"
              type="date"
              value={event.date}
              onChange={(e) => setEvent({ ...event, date: e.target.value })}
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" className="w-full" disabled={addEvent.isPending}>
              Add event
            </Button>
          </div>
        </form>

        <ul className="mt-6 divide-y divide-border border-y border-border">
          {(events ?? []).map((e) => (
            <li key={e.id} className="py-4">
              <Link
                to="/admin/events/$eventId"
                params={{ eventId: e.id }}
                className="flex justify-between gap-4 text-sm hover:underline"
              >
                <span>{e.title}</span>
                <span className="text-muted-foreground">{e.event_date ?? "—"}</span>
              </Link>
            </li>
          ))}
          {events && events.length === 0 ? (
            <li className="py-4 text-sm text-muted-foreground">Niciun eveniment încă.</li>
          ) : null}
        </ul>
      </section>

      <Button
        variant="ghost"
        size="sm"
        className="mt-10 text-destructive"
        onClick={() => remove.mutate()}
      >
        Delete client
      </Button>
    </AdminShell>
  );
}
