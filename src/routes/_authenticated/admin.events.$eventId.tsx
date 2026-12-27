import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AdminShell, PageTitle } from "@/components/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { slugify } from "@/lib/slug";

export const Route = createFileRoute("/_authenticated/admin/events/$eventId")({
  head: () => ({
    meta: [
      { title: "Event — Foto-Video Studio" },
      { name: "description", content: "Detaliile evenimentului și albumele din acesta." },
      { property: "og:title", content: "Event — Foto-Video Studio" },
      { property: "og:description", content: "Detaliile evenimentului și albumele din acesta." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: EventDetail,
});

function EventDetail() {
  const { eventId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [album, setAlbum] = useState({ title: "", description: "" });
  const [photographer, setPhotographer] = useState("");

  const { data: event } = useQuery({
    queryKey: ["admin", "event", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("events")
        .select("id, title, description, event_date, client_id, photographer_name, clients(name)")
        .eq("id", eventId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: albums } = useQuery({
    queryKey: ["admin", "event-albums", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("albums")
        .select("id, title, slug, sort_order, password_hash, allow_downloads")
        .eq("event_id", eventId)
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (event) setPhotographer(event.photographer_name ?? "");
  }, [event?.photographer_name]);

  const save = useMutation({
    mutationFn: async (patch: { title?: string; description?: string; event_date?: string | null }) => {
      const { error } = await supabase.from("events").update(patch).eq("id", eventId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "event", eventId] });
      toast.success("Eveniment actualizat");
    },
    onError: () => toast.error("Evenimentul nu a putut fi actualizat"),
  });

  const savePhotographer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("events").update({ photographer_name: photographer.trim() || null }).eq("id", eventId);
      if (error) throw error;
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["admin", "event", eventId] }); toast.success("Alocarea fotografului a fost actualizată"); },
    onError: () => toast.error("Alocarea fotografului nu a putut fi actualizată"),
  });

  const addAlbum = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("albums").insert({
        event_id: eventId,
        title: album.title,
        description: album.description || null,
        slug: slugify(album.title),
        sort_order: albums?.length ?? 0,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setAlbum({ title: "", description: "" });
      queryClient.invalidateQueries({ queryKey: ["admin", "event-albums", eventId] });
      toast.success("Album creat");
    },
    onError: () => toast.error("Albumul nu a putut fi creat"),
  });

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("events").delete().eq("id", eventId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Eveniment șters");
      navigate({ to: "/admin/clients" });
    },
    onError: () => toast.error("Șterge mai întâi albumele acestuia"),
  });

  return (
    <AdminShell>
      <PageTitle
        title={event?.title ?? "Eveniment"}
        subtitle={(event?.clients as { name: string } | null)?.name ?? ""}
      />

      <section className="overflow-hidden rounded-3xl border border-border/70 bg-card shadow-[0_18px_60px_-40px_hsl(var(--foreground)/0.25)]"><div className="border-b border-border/60 bg-muted/20 px-6 py-5"><p className="text-[10px] font-medium uppercase tracking-[0.24em] text-muted-foreground">Detalii eveniment</p><p className="mt-1 text-sm text-muted-foreground">Păstrează identitatea și data colecției pregătite pentru galeria clientului.</p></div><div className="grid gap-5 p-6 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="etitle">Titlu</Label>
          <Input
            id="etitle"
            defaultValue={event?.title ?? ""}
            key={event?.title}
            onBlur={(e) => e.target.value !== event?.title && save.mutate({ title: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="edate">Data</Label>
          <Input
            id="edate"
            type="date"
            defaultValue={event?.event_date ?? ""}
            key={event?.event_date}
            onBlur={(e) => save.mutate({ event_date: e.target.value || null })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ephotographer">Fotograf alocat</Label>
          <div className="flex gap-2">
            <Input id="ephotographer" value={photographer} placeholder="Numele fotografului" onChange={(e) => setPhotographer(e.target.value)} />
            <Button type="button" variant="outline" onClick={() => savePhotographer.mutate()} disabled={savePhotographer.isPending}>Salvează</Button>
          </div>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="edesc">Descriere</Label>
          <Textarea
            id="edesc"
            defaultValue={event?.description ?? ""}
            key={event?.description}
            onBlur={(e) => save.mutate({ description: e.target.value })}
          />
        </div>
      </div></section>

      <section className="mt-12">
        <div className="flex items-end justify-between gap-4"><div><p className="text-[10px] font-medium uppercase tracking-[0.24em] text-muted-foreground">Conținutul evenimentului</p><h2 className="mt-1 font-serif text-3xl font-light tracking-tight">Albume</h2></div><span className="text-xs text-muted-foreground">{albums?.length ?? 0} {albums?.length === 1 ? "album" : "albums"}</span></div>
        <form
          className="mt-6 grid gap-4 rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)] sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            addAlbum.mutate();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="atitle">Titlul albumului</Label>
            <Input
              id="atitle"
              required
              value={album.title}
              onChange={(e) => setAlbum({ ...album, title: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="adesc">Descriere</Label>
            <Input
              id="adesc"
              value={album.description}
              onChange={(e) => setAlbum({ ...album, description: e.target.value })}
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" className="w-full" disabled={addAlbum.isPending}>
              Add album
            </Button>
          </div>
        </form>

        <ul className="mt-6 overflow-hidden rounded-3xl border border-border/70 bg-card">
          {(albums ?? []).map((a) => (
            <li key={a.id} className="group border-b border-border/60 last:border-0">
              <Link
                to="/admin/albums/$albumId"
                params={{ albumId: a.id }}
                className="flex items-center justify-between gap-4 px-5 py-5 transition-colors hover:bg-muted/40"
              >
                <span><span className="block font-serif text-xl font-light">{a.title}</span><span className="mt-1 block text-xs text-muted-foreground">{a.password_hash ? "Protejat cu parolă" : "Acces prin link privat"}</span></span>
                <span className="text-muted-foreground">
                  {a.password_hash ? "Parolă" : "Deschis"}
                </span>
              </Link>
            </li>
          ))}
          {albums && albums.length === 0 ? (
            <li className="py-4 text-sm text-muted-foreground">Niciun album încă.</li>
          ) : null}
        </ul>
      </section>

      <Button
        variant="ghost"
        size="sm"
        className="mt-10 text-destructive"
        onClick={() => remove.mutate()}
      >
        Delete event
      </Button>
    </AdminShell>
  );
}
