import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { runQueue, uploadPhoto } from "@/lib/media-upload";
import { AdminShell, PageTitle } from "@/components/AdminShell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Search = { albumId?: string | undefined };

export const Route = createFileRoute("/_authenticated/admin/upload")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    albumId: typeof search['albumId'] === "string" ? (search['albumId'] as string) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Încărcare fotografii — Foto-Video Studio" },
      { name: "description", content: "Trage și plasează fotografiile direct într-un album al clientului." },
      { property: "og:title", content: "Încărcare fotografii — Foto-Video Studio" },
      { property: "og:description", content: "Trage și plasează fotografiile direct într-un album al clientului." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: UploadPage,
});

type Item = { file: File; status: "queued" | "uploading" | "done" | "failed"; error?: string };

function UploadPage() {
  const { albumId: initialAlbum } = Route.useSearch();
  const [albumId, setAlbumId] = useState(initialAlbum ?? "");
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const cancelled = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const { data: albums } = useQuery({
    queryKey: ["admin", "album-options"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("albums")
        .select("id, title, event_id, events(id, title, client_id, clients(name))")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const selected = albums?.find((a) => a.id === albumId);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next = Array.from(list)
      .filter((f) => f.type.startsWith("image/"))
      .map((file) => ({ file, status: "queued" as const }));
    if (next.length === 0) toast.error("Momentan sunt acceptate doar fișiere imagine");
    setItems((prev) => [...prev, ...next]);
  }

  function patch(index: number, value: Partial<Item>) {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...value } : item)));
  }

  const start = useMutation({
    mutationFn: async () => {
      const event = selected?.events as
        | { id: string; client_id: string }
        | null;
      if (!selected || !event) throw new Error("Alege mai întâi un album");
      cancelled.current = false;
      const { count } = await supabase
        .from("media")
        .select("id", { count: "exact", head: true })
        .eq("album_id", selected.id);
      const offset = count ?? 0;
      const snapshot = items;
      await runQueue(
        snapshot,
        3,
        async (item, index) => {
          if (item.status === "done") return;
          patch(index, { status: "uploading" });
          try {
            await uploadPhoto(
              item.file,
              { clientId: event.client_id, eventId: event.id, albumId: selected.id },
              offset + index,
            );
            patch(index, { status: "done" });
          } catch (e) {
            patch(index, { status: "failed", error: (e as Error).message });
          }
        },
        () => cancelled.current,
      );
    },
    onSuccess: () => toast.success("Încărcarea s-a finalizat"),
    onError: (e) => toast.error((e as Error).message),
  });

  const done = items.filter((i) => i.status === "done").length;
  const failed = items.filter((i) => i.status === "failed").length;

  return (
    <AdminShell>
      <PageTitle title="Încărcare" subtitle="Fotografiile sunt redimensionate în browser înainte de încărcare." />

      <section className="rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)]"><div className="max-w-xl space-y-2">
        <Label>Album</Label>
        <Select value={albumId} onValueChange={setAlbumId}>
          <SelectTrigger>
            <SelectValue placeholder="Alege un album" />
          </SelectTrigger>
          <SelectContent>
            {(albums ?? []).map((a) => {
              const ev = a.events as { title: string; clients: { name: string } | null } | null;
              return (
                <SelectItem key={a.id} value={a.id}>
                  {ev?.clients?.name} — {ev?.title} — {a.title}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div></section>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          addFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={`mt-8 cursor-pointer rounded-3xl border border-dashed p-10 text-center shadow-[inset_0_0_0_1px_hsl(var(--border)/0.35)] transition sm:p-16 ${
          dragging ? "border-foreground bg-muted" : "border-border"
        }`}
      >
        <div className="mx-auto grid size-12 place-items-center rounded-full border border-border bg-card text-sm">↑</div><p className="mt-5 font-serif text-2xl font-light">Drop photos here</p>
        <p className="mt-2 text-sm text-muted-foreground">or click to choose files · JPG, PNG, WebP</p>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => addFiles(e.target.files)}
        />
      </div>

      {items.length > 0 ? (
        <>
          <div className="mt-7 flex flex-wrap items-center gap-3 rounded-2xl border border-border/70 bg-card p-4">
            <Button
              disabled={!albumId || start.isPending}
              onClick={() => start.mutate()}
            >
              {start.isPending ? "Se încarcă…" : `Încarcă ${items.length} fotografii`}
            </Button>
            {start.isPending ? (
              <Button variant="outline" onClick={() => (cancelled.current = true)}>
                Cancel
              </Button>
            ) : (
              <Button variant="ghost" onClick={() => setItems([])}>
                Clear list
              </Button>
            )}
            <span className="text-sm text-muted-foreground">
              {done} done · {failed} failed
            </span>
          </div>

          <ul className="mt-5 overflow-hidden rounded-2xl border border-border/70 bg-card">
            {items.map((item, i) => (
              <li key={`${item.file.name}-${i}`} className="flex items-center justify-between gap-4 border-b border-border/60 px-4 py-3 text-sm last:border-0">
                <span className="truncate">{item.file.name}</span>
                <span className="shrink-0 text-muted-foreground">
                  {item.status === "failed" ? (item.error ?? "failed") : item.status}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </AdminShell>
  );
}
