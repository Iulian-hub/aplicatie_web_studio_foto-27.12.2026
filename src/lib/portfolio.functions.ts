import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type AdminContext = {
  supabase: {
    rpc: (fn: "has_role", args: { _user_id: string; _role: "admin" }) => Promise<{ data: unknown }>;
  };
  userId: string;
};

async function assertAdmin(context: AdminContext) {
  const { data } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (data !== true) throw new Error("Forbidden");
}

async function signPaths(admin: any, paths: string[]) {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return {} as Record<string, string>;
  const { data, error } = await admin.storage.from("media").createSignedUrls(unique, 60 * 60);
  if (error) throw new Error("Nu s-au putut pregăti fotografiile portofoliului.");
  const result: Record<string, string> = {};
  for (const entry of data ?? []) {
    if (entry.path && entry.signedUrl) result[entry.path] = entry.signedUrl;
  }
  return result;
}

/** Admin view: choose from photos already uploaded into client albums. */
export const getPortfolioAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as unknown as AdminContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const [{ data: media, error: mediaError }, { data: items, error: itemError }] = await Promise.all([
      db.from("media")
        .select("id,filename,preview_file_path,thumbnail_file_path,type,album_id,albums(title,events(title,clients(name)))")
        .eq("type", "photo")
        .order("created_at", { ascending: false })
        .limit(300),
      db.from("portfolio_items")
        .select("id,media_id,title,category,description,sort_order,published,created_at")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false }),
    ]);
    if (mediaError || itemError) throw new Error("Nu s-au putut încărca datele portofoliului.");
    const paths = [
      ...(media ?? []).flatMap((m: any) => [m.thumbnail_file_path, m.preview_file_path]),
    ];
    const urls = await signPaths(db, paths);
    return {
      media: (media ?? []).map((m: any) => ({
        id: m.id,
        filename: m.filename,
        thumbnailUrl: urls[m.thumbnail_file_path] ?? urls[m.preview_file_path] ?? null,
        previewUrl: urls[m.preview_file_path] ?? null,
        source: [m.albums?.events?.clients?.name, m.albums?.events?.title, m.albums?.title]
          .filter(Boolean).join(" · "),
        alreadyAdded: (items ?? []).some((i: any) => i.media_id === m.id),
      })),
      items: items ?? [],
    };
  });

const addInput = z.object({ mediaId: z.string().uuid() });

export const addPortfolioItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => addInput.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AdminContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: media, error: mediaError } = await db.from("media")
      .select("id,filename,type").eq("id", data.mediaId).maybeSingle();
    if (mediaError || !media || media.type !== "photo") throw new Error("Fotografia nu a fost găsită.");
    const { data: category, error: categoryError } = await db.from("portfolio_categories")
      .select("id,name").eq("slug", "fotografie").maybeSingle();
    if (categoryError || !category) throw new Error("Creează mai întâi o categorie pentru fotografie.");
    const { data: lastItem } = await db.from("portfolio_items").select("sort_order")
      .eq("category_id", category.id).order("sort_order", { ascending: false }).limit(1).maybeSingle();
    const title = String(media.filename ?? "Fotografie").replace(/\.[^.]+$/, "").slice(0, 160);
    const { error } = await db.from("portfolio_items").insert({
      media_id: data.mediaId, title, category: category.name, category_id: category.id, description: "",
      sort_order: (lastItem?.sort_order ?? -1) + 1, published: false,
    });
    if (error) throw new Error(error.code === "23505" ? "Fotografia este deja în portofoliu." : "Fotografia nu a putut fi adăugată.");
    return { success: true };
  });

const updateInput = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(160),
  category: z.string().trim().min(1).max(80),
  description: z.string().max(500),
  published: z.boolean(),
  sortOrder: z.number().int().min(0).max(100000),
});

export const updatePortfolioItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => updateInput.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AdminContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("portfolio_items").update({
      title: data.title, category: data.category, description: data.description,
      published: data.published, sort_order: data.sortOrder, updated_at: new Date().toISOString(),
    }).eq("id", data.id);
    if (error) throw new Error("Modificările portofoliului nu au putut fi salvate.");
    return { success: true };
  });

export const deletePortfolioItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AdminContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("portfolio_items").delete().eq("id", data.id);
    if (error) throw new Error("Fotografia nu a putut fi scoasă din portofoliu.");
    return { success: true };
  });

/** Public endpoint returns published work only, with short-lived URLs for previews. */
export const getPublicPortfolio = createServerFn({ method: "GET" })
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data, error } = await db.from("portfolio_items")
      .select("id,media_id,title,category,description,sort_order,created_at")
      .eq("published", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) throw new Error("Portofoliul nu este disponibil momentan.");
    const entries = data ?? [];
    const mediaIds = [...new Set(entries.map((item: any) => item.media_id))];
    if (!mediaIds.length) return { items: [] };
    const { data: mediaRows, error: mediaError } = await db.from("media")
      .select("id,preview_file_path,thumbnail_file_path,type")
      .in("id", mediaIds);
    if (mediaError) throw new Error("Portofoliul nu este disponibil momentan.");
    const mediaById = new Map<string, any>((mediaRows ?? []).map((row: any) => [row.id, row]));
    const items = entries.filter((item: any) => mediaById.get(item.media_id)?.type === "photo");
    const urls = await signPaths(db, items.flatMap((item: any) => {
      const media = mediaById.get(item.media_id) as any;
      return [media?.preview_file_path, media?.thumbnail_file_path];
    }));
    return {
      items: items.map((item: any) => {
        const media = mediaById.get(item.media_id) as any;
        return {
          id: item.id, title: item.title, category: item.category,
          description: item.description,
          imageUrl: urls[media?.preview_file_path] ?? urls[media?.thumbnail_file_path] ?? null,
        };
      }).filter((item: any) => item.imageUrl),
    };
  });
