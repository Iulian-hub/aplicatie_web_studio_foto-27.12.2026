import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createGalleryClient, debugEraseAllClientData } from "@/lib/admin.functions";
import { AdminShell, PageTitle } from "@/components/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PrivateLink } from "@/components/PrivateLink";
import { StudioOperationsPanels } from "@/components/StudioOperationsPanels";

export const Route = createFileRoute("/_authenticated/admin/clients/")({
  head: () => ({
    meta: [
      { title: "Clients — Foto-Video Studio" },
      { name: "description", content: "Gestionează clienții studioului și linkurile lor private către galerii." },
      { property: "og:title", content: "Clients — Foto-Video Studio" },
      { property: "og:description", content: "Gestionează clienții studioului și linkurile private către galerii." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Clients,
});

function Clients() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: "", eventType: "", phone: "", galleryAlias: "" });
  const [newGalleryLink, setNewGalleryLink] = useState<{ token: string; alias: string | null } | null>(null);
  const [debugConfirm, setDebugConfirm] = useState("");

  const { data: clients } = useQuery({
    queryKey: ["admin", "clients"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("id, name, event_type, phone, gallery_alias, created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const create = useMutation({
    mutationFn: async () =>
      createGalleryClient({
        data: { name: form.name, eventType: form.eventType, phone: form.phone || null, galleryAlias: form.galleryAlias || null },
      }),
    onSuccess: (result) => {
      setNewGalleryLink({ token: result.token, alias: result.alias ?? null });
      setForm({ name: "", eventType: "", phone: "", galleryAlias: "" });
      queryClient.invalidateQueries({ queryKey: ["admin", "clients"] });
      toast.success("Client creat. Copiază acum linkul privat — este afișat o singură dată.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Clientul nu a putut fi creat"),
  });

  return (
    <AdminShell>
      <PageTitle title="Clienți" subtitle="Fiecare client primește un link privat, imposibil de ghicit." />

      <section className="mb-10 rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.22)]"><div className="mb-5 flex items-end justify-between gap-4"><div><p className="text-[10px] font-medium uppercase tracking-[0.24em] text-muted-foreground">Client nou</p><h2 className="mt-1 font-serif text-2xl font-light">Creează o galerie privată</h2></div><span className="hidden text-xs text-muted-foreground sm:block">Linkul privat este generat o singură dată</span></div><form
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="name">Nume</Label>
          <Input
            id="name"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="event-type">Tipul evenimentului</Label>
          <Input
            id="event-type"
            required
            value={form.eventType}
            placeholder="Nuntă, Botez, Aniversare…"
            onChange={(e) => setForm({ ...form, eventType: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="phone">Telefon (opțional)</Label>
          <Input
            id="phone"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="gallery-alias">Alias URL galerie (opțional)</Label>
          <Input
            id="gallery-alias"
            value={form.galleryAlias}
            placeholder="maria-andrei"
            pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
            maxLength={80}
            onChange={(e) =>
              setForm({
                ...form,
                galleryAlias: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, ""),
              })
            }
          />
          <p className="text-xs text-muted-foreground">Example: /g/&lt;private-token&gt;/maria-andrei</p>
        </div>
        <div className="flex items-end">
          <Button type="submit" className="w-full" disabled={create.isPending}>
            {create.isPending ? "Se creează…" : "Adaugă client"}
          </Button>
        </div>
      </form></section>

      {newGalleryLink ? (
        <div className="mb-10 rounded-3xl border border-border/70 bg-secondary/60 p-6 shadow-sm">
          <p className="text-xs uppercase tracking-[0.15em] text-muted-foreground">
            Private link — shown once
          </p>
          <PrivateLink token={newGalleryLink.token} alias={newGalleryLink.alias} className="mt-3" />
        </div>
      ) : null}

      <div className="mb-4 flex items-end justify-between"><div><p className="text-[10px] font-medium uppercase tracking-[0.24em] text-muted-foreground">Studio archive</p><h2 className="mt-1 font-serif text-3xl font-light">Clienți</h2></div><span className="text-xs text-muted-foreground">{clients?.length ?? 0} total</span></div><ul className="overflow-hidden rounded-3xl border border-border/70 bg-card shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)]">
        {(clients ?? []).map((c) => (
          <li key={c.id} className="border-b border-border/60 last:border-0">
            <Link
              to="/admin/clients/$clientId"
              params={{ clientId: c.id }}
              className="flex flex-wrap items-center justify-between gap-4 px-5 py-5 transition-colors hover:bg-muted/40"
            >
              <span><span className="block font-serif text-xl font-light">{c.name}</span><span className="mt-1 block text-xs text-muted-foreground">{c.phone || "Client cu galerie privată"}</span></span>
              <span className="text-xs text-muted-foreground">{c.event_type || "Tipul evenimentului nu este specificat"}</span>
            </Link>
          </li>
        ))}
        {clients && clients.length === 0 ? (
          <li className="py-4 text-sm text-muted-foreground">No clients yet.</li>
        ) : null}
      </ul>
      <section className="mt-10 rounded-3xl border border-destructive/30 bg-destructive/5 p-6">
        <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-destructive">Debug tools</p>
        <h2 className="mt-1 font-serif text-2xl font-light">Erase all client data</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Permanently deletes all clients, events, albums, photos and files from the media storage bucket.
          This is intended for development/testing only and cannot be undone.
        </p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <Input
            value={debugConfirm}
            onChange={(e) => setDebugConfirm(e.target.value)}
            placeholder='Scrie ȘTERGE TOT pentru confirmare'
            aria-label="Scrie ȘTERGE TOT pentru confirmare"
          />
          <Button
            type="button"
            variant="destructive"
            disabled={debugConfirm !== "ȘTERGE TOT"}
            onClick={async () => {
              const confirmed = window.confirm(
                "Aceasta va șterge definitiv TOȚI clienții, toate evenimentele, albumele și fotografiile. Continui?"
              );
              if (!confirmed) return;
              try {
                const result = await debugEraseAllClientData();
                setDebugConfirm("");
                setNewGalleryLink(null);
                queryClient.invalidateQueries({ queryKey: ["admin", "clients"] });
                toast.success(`Curățarea de depanare s-a finalizat. Au fost eliminate ${result.mediaFiles} fișiere media.`);
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Datele clientului nu au putut fi șterse");
              }
            }}
          >
            Erase all data
          </Button>
        </div>
      </section>
      <StudioOperationsPanels />

    </AdminShell>
  );
}
