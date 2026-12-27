import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type AdminContext = {
  supabase: {
    rpc: (fn: "has_role", args: { _user_id: string; _role: "admin" }) => Promise<{ data: unknown }>;
  };
  userId: string;
};

async function adminDb(context: unknown) {
  const ctx = context as AdminContext;
  const { data } = await ctx.supabase.rpc("has_role", {
    _user_id: ctx.userId,
    _role: "admin",
  });
  if (data !== true) throw new Error("Forbidden");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return { db: supabaseAdmin as any, userId: ctx.userId };
}

async function signedMediaUrls(db: any, paths: Array<string | null | undefined>) {
  const unique = [...new Set(paths.filter((path): path is string => Boolean(path)))];
  if (!unique.length) return {} as Record<string, string>;
  const { data, error } = await db.storage.from("media").createSignedUrls(unique, 60 * 60);
  if (error) throw new Error("Nu s-au putut pregăti fotografiile.");
  return Object.fromEntries((data ?? []).filter((row: any) => row.path && row.signedUrl)
    .map((row: any) => [row.path, row.signedUrl]));
}

export const getPortfolioWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { db, userId } = await adminDb(context);
    const [{ data: categories, error: categoryError }, { data: batches, error: batchError },
      { data: media, error: mediaError }, { data: portfolioItems, error: itemError }] = await Promise.all([
      db.from("portfolio_categories").select("*").order("sort_order").order("name"),
      db.from("portfolio_batches").select("id,name,notes,target_category_id,status,created_at,updated_at,portfolio_batch_items(media_id,sort_order)")
        .eq("created_by", userId).order("updated_at", { ascending: false }),
      db.from("media").select("id,filename,preview_file_path,thumbnail_file_path,type,album_id,albums(title,events(title,clients(name)))")
        .eq("type", "photo").order("created_at", { ascending: false }).limit(300),
      db.from("portfolio_items").select("id,media_id,title,description,category_id,category,published,sort_order"),
    ]);
    if (categoryError || batchError || mediaError || itemError) {
      throw new Error("Nu s-au putut încărca datele spațiului de lucru.");
    }
    let workspaceMedia = media ?? [];
    const loadedMediaIds = new Set(workspaceMedia.map((row: any) => row.id));
    const linkedIds = [
      ...(portfolioItems ?? []).map((item: any) => item.media_id),
      ...(batches ?? []).flatMap((batch: any) => (batch.portfolio_batch_items ?? []).map((item: any) => item.media_id)),
    ];
    const missingMediaIds = [...new Set(linkedIds)].filter((id) => !loadedMediaIds.has(id));
    if (missingMediaIds.length) {
      const { data: linkedMedia, error: linkedMediaError } = await db.from("media")
        .select("id,filename,preview_file_path,thumbnail_file_path,type,album_id,albums(title,events(title,clients(name)))")
        .in("id", missingMediaIds).eq("type", "photo");
      if (linkedMediaError) throw new Error("Nu s-au putut încărca toate fotografiile din portofoliu.");
      workspaceMedia = [...workspaceMedia, ...(linkedMedia ?? [])];
    }
    const urls = await signedMediaUrls(db, workspaceMedia.flatMap((row: any) =>
      [row.thumbnail_file_path, row.preview_file_path]));
    const existingByMedia = new Map((portfolioItems ?? []).map((item: any) => [item.media_id, item]));
    const categoryNameById = new Map<string, string>((categories ?? []).map((category: any): [string, string] => [category.id, category.name]));
    return {
      categories: categories ?? [],
      batches: (batches ?? []).map((batch: any) => ({
        ...batch,
        itemCount: batch.portfolio_batch_items?.length ?? 0,
        items: (batch.portfolio_batch_items ?? []).sort((a: any, b: any) => a.sort_order - b.sort_order),
      })),
      media: workspaceMedia.map((row: any) => {
        const existing = existingByMedia.get(row.id) as any;
        return {
          id: row.id,
          filename: row.filename,
          thumbnailUrl: urls[row.thumbnail_file_path] ?? urls[row.preview_file_path] ?? null,
          previewUrl: urls[row.preview_file_path] ?? null,
          source: [row.albums?.events?.clients?.name, row.albums?.events?.title, row.albums?.title]
            .filter(Boolean).join(" · "),
          existingPortfolioItem: existing ? {
            id: existing.id, title: existing.title, description: existing.description, categoryId: existing.category_id, category: categoryNameById.get(existing.category_id) ?? existing.category,
            published: existing.published, sortOrder: existing.sort_order,
          } : null,
        };
      }),
    };
  });


const searchPortfolioMediaInput = z.object({
  query: z.string().trim().min(2).max(120),
});
export const searchPortfolioMedia = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => searchPortfolioMediaInput.parse(input))
  .handler(async ({ data, context }) => {
    const { db } = await adminDb(context);
    const term = data.query.replace(/[,%()]/g, " ").replace(/\\s+/g, " ").trim();
    if (term.length < 2) return [];
    const pattern = `%${term}%`;
    const select = "id,filename,preview_file_path,thumbnail_file_path,type,album_id,created_at,albums(title,events(title,clients(name)))";
    const base = (selection = select) => db.from("media").select(selection).eq("type", "photo").order("created_at", { ascending: false });
    const fetchAllMatches = async (buildQuery: () => any) => {
      const matches: any[] = [];
      let offset = 0;
      while (true) {
        const { data: page, error } = await buildQuery().range(offset, offset + 499);
        if (error) throw new Error("Căutarea în biblioteca media nu a putut fi finalizată.");
        matches.push(...(page ?? []));
        if (!page || page.length < 500) break;
        offset += 500;
      }
      return matches;
    };
    const [byFilename, byAlbum, byEvent, byClient] = await Promise.all([
      fetchAllMatches(() => base().ilike("filename", pattern)),
      fetchAllMatches(() => base("id,filename,preview_file_path,thumbnail_file_path,type,album_id,created_at,albums!inner(title,events(title,clients(name)))").ilike("albums.title", pattern)),
      fetchAllMatches(() => base("id,filename,preview_file_path,thumbnail_file_path,type,album_id,created_at,albums!inner(title,events!inner(title,clients(name)))").ilike("albums.events.title", pattern)),
      fetchAllMatches(() => base("id,filename,preview_file_path,thumbnail_file_path,type,album_id,created_at,albums!inner(title,events!inner(title,clients!inner(name)))").ilike("albums.events.clients.name", pattern)),
    ]);
    const uniqueRows = new Map<string, any>();
    for (const rows of [byFilename, byAlbum, byEvent, byClient]) {
      for (const row of rows) uniqueRows.set(row.id, row);
    }
    const rows = [...uniqueRows.values()].sort((a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    if (!rows.length) return [];
    const [{ data: portfolioItems, error: itemError }, urls] = await Promise.all([
      db.from("portfolio_items").select("id,media_id,title,description,category_id,category,published,sort_order")
        .in("media_id", rows.map((row) => row.id)),
      signedMediaUrls(db, rows.flatMap((row) => [row.thumbnail_file_path, row.preview_file_path])),
    ]);
    if (itemError) throw new Error("Nu s-au putut verifica fotografiile deja publicate.");
    const categoriesResult = await db.from("portfolio_categories").select("id,name");
    if (categoriesResult.error) throw new Error("Nu s-au putut încărca categoriile portofoliului.");
    const existingByMedia = new Map((portfolioItems ?? []).map((item: any) => [item.media_id, item]));
    const categoryNames = new Map((categoriesResult.data ?? []).map((category: any) => [category.id, category.name]));
    return rows.map((row: any) => {
      const existing = existingByMedia.get(row.id) as any;
      return {
        id: row.id,
        filename: row.filename,
        thumbnailUrl: urls[row.thumbnail_file_path] ?? urls[row.preview_file_path] ?? null,
        previewUrl: urls[row.preview_file_path] ?? null,
        source: [row.albums?.events?.clients?.name, row.albums?.events?.title, row.albums?.title]
          .filter(Boolean).join(" · "),
        existingPortfolioItem: existing ? {
          id: existing.id, title: existing.title, description: existing.description,
          categoryId: existing.category_id,
          category: categoryNames.get(existing.category_id) ?? existing.category,
          published: existing.published, sortOrder: existing.sort_order,
        } : null,
      };
    });
  });

const createBatchInput = z.object({
  name: z.string().trim().min(1).max(120),
  notes: z.string().max(1000).default(""),
});
export const createPortfolioBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => createBatchInput.parse(input))
  .handler(async ({ data, context }) => {
    const { db, userId } = await adminDb(context);
    const { data: batch, error } = await db.from("portfolio_batches")
      .insert({ name: data.name, notes: data.notes, created_by: userId })
      .select("id,name,notes,status,created_at,updated_at").single();
    if (error) throw new Error("Colecția nu a putut fi creată.");
    return batch;
  });

const updateBatchInput = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  notes: z.string().max(1000),
  targetCategoryId: z.string().uuid().nullable(),
});
export const updatePortfolioBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => updateBatchInput.parse(input))
  .handler(async ({ data, context }) => {
    const { db, userId } = await adminDb(context);
    const { error } = await db.from("portfolio_batches")
      .update({ name: data.name, notes: data.notes, target_category_id: data.targetCategoryId, updated_at: new Date().toISOString() })
      .eq("id", data.id).eq("created_by", userId);
    if (error) throw new Error("Colecția nu a putut fi actualizată.");
    return { success: true };
  });

const addBatchMediaInput = z.object({
  batchId: z.string().uuid(),
  mediaIds: z.array(z.string().uuid()).min(1).max(300),
});
export const addPortfolioBatchMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => addBatchMediaInput.parse(input))
  .handler(async ({ data, context }) => {
    const { db, userId } = await adminDb(context);
    const { data: batch } = await db.from("portfolio_batches").select("id")
      .eq("id", data.batchId).eq("created_by", userId).maybeSingle();
    if (!batch) throw new Error("Colecția nu a fost găsită.");
    const uniqueIds = [...new Set(data.mediaIds)];
    const { data: photos, error: photoError } = await db.from("media").select("id,type").in("id", uniqueIds);
    if (photoError || (photos ?? []).length !== uniqueIds.length || (photos ?? []).some((row: any) => row.type !== "photo")) {
      throw new Error("Una sau mai multe fotografii nu mai sunt disponibile.");
    }
    const { data: currentItems, error: currentError } = await db.from("portfolio_batch_items")
      .select("media_id,sort_order").eq("batch_id", data.batchId);
    if (currentError) throw new Error("Nu s-a putut verifica selecția existentă.");
    const existingIds = new Set((currentItems ?? []).map((row: any) => row.media_id));
    const nextOrder = Math.max(-1, ...(currentItems ?? []).map((row: any) => row.sort_order)) + 1;
    const newIds = uniqueIds.filter((id) => !existingIds.has(id));
    if ((currentItems ?? []).length + newIds.length > 300) {
      throw new Error("O colecție poate conține maximum 300 de fotografii. Creează o colecție separată pentru restul.");
    }
    const { error } = newIds.length ? await db.from("portfolio_batch_items").insert(
      newIds.map((mediaId, index) => ({ batch_id: data.batchId, media_id: mediaId, sort_order: nextOrder + index })),
    ) : { error: null };
    if (error) throw new Error("Fotografiile nu au putut fi adăugate în colecție.");
    await db.from("portfolio_batches").update({ status: "draft", updated_at: new Date().toISOString() })
      .eq("id", data.batchId).eq("created_by", userId);
    return { success: true, added: uniqueIds.length };
  });

const removeBatchMediaInput = z.object({ batchId: z.string().uuid(), mediaId: z.string().uuid() });
export const removePortfolioBatchMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => removeBatchMediaInput.parse(input))
  .handler(async ({ data, context }) => {
    const { db, userId } = await adminDb(context);
    const { data: batch } = await db.from("portfolio_batches").select("id")
      .eq("id", data.batchId).eq("created_by", userId).maybeSingle();
    if (!batch) throw new Error("Colecția nu a fost găsită.");
    const { error } = await db.from("portfolio_batch_items").delete()
      .eq("batch_id", data.batchId).eq("media_id", data.mediaId);
    if (error) throw new Error("Fotografia nu a putut fi eliminată din colecție.");
    await db.from("portfolio_batches").update({ updated_at: new Date().toISOString() })
      .eq("id", data.batchId).eq("created_by", userId);
    return { success: true };
  });

const importInput = z.object({
  batchId: z.string().uuid(),
  categoryId: z.string().uuid(),
  decisions: z.array(z.object({
    mediaId: z.string().uuid(),
    action: z.enum(["add", "keep", "move", "skip"]),
  })).min(1).max(300),
});
export const importPortfolioBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => importInput.parse(input))
  .handler(async ({ data, context }) => {
    const { db, userId } = await adminDb(context);
    if (new Set(data.decisions.map((row) => row.mediaId)).size !== data.decisions.length) {
      throw new Error("Lista conține fotografii duplicate.");
    }
    const { data: result, error } = await db.rpc("portfolio_import_batch", {
      p_batch_id: data.batchId,
      p_owner_id: userId,
      p_target_category_id: data.categoryId,
      p_decisions: data.decisions.map((row) => ({ media_id: row.mediaId, action: row.action })),
    });
    if (error) throw new Error(error.message || "Importul nu a putut fi finalizat.");
    return result;
  });

const categoryInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(100),
  slug: z.string().trim().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  description: z.string().max(1000).default(""),
  coverPortfolioItemId: z.string().uuid().nullable().default(null),
  seoTitle: z.string().max(160).default(""),
  seoDescription: z.string().max(320).default(""),
  sortOrder: z.number().int().min(0).max(100000).default(0),
  isActive: z.boolean().default(false),
});
export const savePortfolioCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => categoryInput.parse(input))
  .handler(async ({ data, context }) => {
    const { db } = await adminDb(context);
    const categoryId = data.id;
    if (data.isActive) {
      if (!categoryId) throw new Error("Salvează categoria înainte de activare.");
      const [{ count, error: countError }, { data: cover, error: coverError }] = await Promise.all([
        db.from("portfolio_items").select("id", { count: "exact", head: true })
          .eq("category_id", categoryId).eq("published", true),
        data.coverPortfolioItemId
          ? db.from("portfolio_items").select("id").eq("id", data.coverPortfolioItemId)
              .eq("category_id", categoryId).eq("published", true).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);
      if (countError || coverError) throw new Error("Nu s-a putut valida categoria.");
      if (!count) throw new Error("Categoria trebuie să conțină cel puțin o fotografie publicată.");
      if (!cover) throw new Error("Alege o copertă dintre fotografiile publicate din această categorie.");
    }
    const payload = {
      name: data.name, slug: data.slug, description: data.description,
      cover_portfolio_item_id: data.coverPortfolioItemId,
      seo_title: data.seoTitle, seo_description: data.seoDescription,
      sort_order: data.sortOrder, is_active: data.isActive, updated_at: new Date().toISOString(),
    };
    const query = data.id
      ? db.from("portfolio_categories").update(payload).eq("id", data.id)
      : db.from("portfolio_categories").insert(payload);
    const { data: saved, error } = await query.select("id").single();
    if (error) throw new Error(error.code === "23505" ? "Acest URL este deja folosit." : error.message);
    return { success: true, id: saved.id };
  });


export const getPublicPortfolioIndex = createServerFn({ method: "GET" })
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const [{ data: categories, error: categoryError }, { data: entries, error: itemError }] = await Promise.all([
      db.from("portfolio_categories").select("id,name,slug,description,cover_portfolio_item_id,seo_title,seo_description,sort_order")
        .eq("is_active", true).order("sort_order").order("name"),
      db.from("portfolio_items").select("id,media_id,category_id,sort_order,created_at")
        .eq("published", true).order("sort_order").order("created_at", { ascending: false }),
    ]);
    if (categoryError || itemError) throw new Error("Portofoliul nu este disponibil momentan.");
    const rows = entries ?? [];
    const mediaIds = [...new Set(rows.map((item: any) => item.media_id))];
    const { data: mediaRows, error: mediaError } = mediaIds.length
      ? await db.from("media").select("id,preview_file_path,thumbnail_file_path,type").in("id", mediaIds)
      : { data: [], error: null };
    if (mediaError) throw new Error("Portofoliul nu este disponibil momentan.");
    const mediaById = new Map<string, any>((mediaRows ?? []).map((row: any): [string, any] => [row.id, row]));
    const validEntries = rows.filter((item: any) => mediaById.get(item.media_id)?.type === "photo");
    const coverItems = (categories ?? []).map((category: any) => {
      const categoryItems = validEntries.filter((item: any) => item.category_id === category.id);
      const coverItem = categoryItems.find((item: any) => item.id === category.cover_portfolio_item_id) ?? categoryItems[0];
      return { category, categoryItems, coverItem, coverMedia: coverItem ? mediaById.get(coverItem.media_id) : null };
    }).filter((row: any) => row.categoryItems.length > 0 && row.coverMedia);
    const urls = await signedMediaUrls(db, coverItems.flatMap((row: any) =>
      [row.coverMedia.preview_file_path, row.coverMedia.thumbnail_file_path]));
    return {
      categories: coverItems.map((row: any) => ({
        id: row.category.id, name: row.category.name, slug: row.category.slug,
        description: row.category.description, seoTitle: row.category.seo_title,
        seoDescription: row.category.seo_description, photoCount: row.categoryItems.length,
        coverUrl: urls[row.coverMedia.preview_file_path] ?? urls[row.coverMedia.thumbnail_file_path] ?? null,
      })).filter((category: any) => category.coverUrl),
    };
  });

const publicCategoryInput = z.object({ slug: z.string().min(1).max(120) });
export const getPublicPortfolioCategory = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => publicCategoryInput.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: category, error: categoryError } = await db.from("portfolio_categories")
      .select("id,name,slug,description,cover_portfolio_item_id,seo_title,seo_description")
      .eq("slug", data.slug).eq("is_active", true).maybeSingle();
    if (categoryError) throw new Error("Categoria indisponibilă.");
    if (!category) return { category: null, items: [] };
    const { data: entries, error } = await db.from("portfolio_items")
      .select("id,media_id,title,description,sort_order,created_at")
      .eq("category_id", category.id).eq("published", true)
      .order("sort_order").order("created_at", { ascending: false });
    if (error) throw new Error("Categoria nu este disponibilă momentan.");
    const rows = entries ?? [];
    const mediaIds = [...new Set(rows.map((item: any) => item.media_id))];
    const { data: mediaRows, error: mediaError } = mediaIds.length
      ? await db.from("media").select("id,preview_file_path,thumbnail_file_path,type").in("id", mediaIds)
      : { data: [], error: null };
    if (mediaError) throw new Error("Fotografiile nu sunt disponibile momentan.");
    const mediaById = new Map<string, any>((mediaRows ?? []).map((row: any): [string, any] => [row.id, row]));
    const valid = rows.filter((item: any) => mediaById.get(item.media_id)?.type === "photo");
    const urls = await signedMediaUrls(db, valid.flatMap((item: any) => {
      const row = mediaById.get(item.media_id) as any;
      return [row?.preview_file_path, row?.thumbnail_file_path];
    }));
    const previewFor = (item: any) => {
      const row = mediaById.get(item.media_id) as any;
      return urls[row?.preview_file_path] ?? urls[row?.thumbnail_file_path] ?? null;
    };
    const thumbnailFor = (item: any) => {
      const row = mediaById.get(item.media_id) as any;
      return urls[row?.thumbnail_file_path] ?? urls[row?.preview_file_path] ?? null;
    };
    const coverItem = valid.find((item: any) => item.id === category.cover_portfolio_item_id) ?? valid[0];
    return {
      category: {
        id: category.id, name: category.name, slug: category.slug,
        description: category.description, seoTitle: category.seo_title,
        seoDescription: category.seo_description, coverUrl: coverItem ? previewFor(coverItem) : null,
      },
      items: valid.map((item: any) => ({
        id: item.id, title: item.title, description: item.description,
        imageUrl: thumbnailFor(item), previewUrl: previewFor(item),
      })).filter((item: any) => item.imageUrl && item.previewUrl),
    };
  });

const previewCategoryInput = z.object({ categoryId: z.string().uuid() });
export const getPrivatePortfolioCategoryPreview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => previewCategoryInput.parse(input))
  .handler(async ({ data, context }) => {
    const { db } = await adminDb(context);
    const { data: category, error: categoryError } = await db.from("portfolio_categories")
      .select("*").eq("id", data.categoryId).maybeSingle();
    if (categoryError || !category) throw new Error("Categoria nu a fost găsită.");
    const { data: entries, error } = await db.from("portfolio_items")
      .select("id,media_id,title,description,sort_order,published")
      .eq("category_id", data.categoryId).order("sort_order").order("created_at");
    if (error) throw new Error("Previzualizarea nu este disponibilă.");
    const rows = entries ?? [];
    const mediaIds = [...new Set(rows.map((item: any) => item.media_id))];
    const { data: mediaRows } = mediaIds.length
      ? await db.from("media").select("id,preview_file_path,thumbnail_file_path,type").in("id", mediaIds)
      : { data: [] };
    const mediaById = new Map<string, any>((mediaRows ?? []).map((row: any): [string, any] => [row.id, row]));
    const valid = rows.filter((item: any) => mediaById.get(item.media_id)?.type === "photo");
    const urls = await signedMediaUrls(db, valid.flatMap((item: any) => {
      const row = mediaById.get(item.media_id) as any;
      return [row?.preview_file_path, row?.thumbnail_file_path];
    }));
    return {
      category,
      items: valid.map((item: any) => {
        const row = mediaById.get(item.media_id) as any;
        return { ...item, imageUrl: urls[row?.preview_file_path] ?? urls[row?.thumbnail_file_path] ?? null };
      }),
    };
  });


const reorderCategoryInput = z.object({
  categoryId: z.string().uuid(),
  itemIds: z.array(z.string().uuid()).max(1000),
});
export const reorderPortfolioCategoryItems = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => reorderCategoryInput.parse(input))
  .handler(async ({ data, context }) => {
    const { db } = await adminDb(context);
    const { error } = await db.rpc("portfolio_reorder_category_items", {
      p_category_id: data.categoryId,
      p_item_ids: data.itemIds,
    });
    if (error) throw new Error(error.message || "Ordinea fotografiilor nu a putut fi salvată.");
    return { success: true };
  });
