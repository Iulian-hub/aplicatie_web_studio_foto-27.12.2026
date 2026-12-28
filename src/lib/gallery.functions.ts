// Public, token-authenticated server functions powering the private client gallery.
// The client browser NEVER queries the database directly: every call here
// validates the access token server-side and returns only that client's data.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const SIGNED_URL_TTL = 60 * 60; // 1 hour

const tokenInput = z.object({ token: z.string().min(20).max(200) });

type Ctx = {
  admin: Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];
  clientRow: { id: string; name: string; gallery_alias: string | null; gallery_theme: string | null };
  tokenHash: string;
};

async function recordClientActivity(
  admin: Ctx["admin"],
  clientId: string,
  requests = 0,
  signedUrls = 0,
  event?: {
    action: string;
    eventId?: string;
    albumId?: string;
    mediaId?: string;
    metadata?: Record<string, unknown>;
  },
) {
  try {
    await admin.rpc("record_client_activity", {
      p_client_id: clientId,
      p_requests: requests,
      p_signed_urls: signedUrls,
    });
    if (event) {
      const args: Record<string, unknown> = {
        p_client_id: clientId,
        p_action: event.action,
        p_metadata: event.metadata ?? {},
      };
      if (event.eventId) args["p_event_id"] = event.eventId;
      if (event.albumId) args["p_album_id"] = event.albumId;
      if (event.mediaId) args["p_media_id"] = event.mediaId;
      await admin.rpc("record_client_activity_event", args as never);
    }
  } catch {
    // Usage telemetry must never prevent an otherwise authorized gallery request.
  }
}


async function checkAlbumAccessTerms(
  admin: Ctx["admin"],
  albumId: string,
  clientId: string,
  visitorSessionToken?: string | null,
 ) {
  const accessDb = admin as any;
  const [globalResult, albumSettingResult] = await Promise.all([
    accessDb.from("album_access_terms_settings").select("enabled,current_general_version_id").eq("id", true).maybeSingle(),
    accessDb.from("album_access_terms_album_settings").select("enabled,current_version_id").eq("album_id", albumId).maybeSingle(),
  ]);
  if (globalResult.error || albumSettingResult.error) throw new Error("Nu am putut verifica regulile de acces. Accesul la album a fost blocat preventiv.");
  const global = globalResult.data;
  const albumSetting = albumSettingResult.data;
  if (global?.enabled && !global.current_general_version_id) throw new Error("Configurația condițiilor generale este incompletă. Accesul este blocat preventiv.");
  if (albumSetting?.enabled && !albumSetting.current_version_id) throw new Error("Configurația condițiilor albumului este incompletă. Accesul este blocat preventiv.");
  const generalVersionId = global?.enabled ? global.current_general_version_id : null;
  const albumVersionId = albumSetting?.enabled ? albumSetting.current_version_id : null;
  if (!generalVersionId && !albumVersionId) return { required: false as const, accepted: true as const, terms: [] as any[] };

  if (visitorSessionToken && visitorSessionToken.length >= 32) {
    const { createHash } = await import("node:crypto");
    const sessionHash = createHash("sha256").update(visitorSessionToken, "utf8").digest("hex");
    const { data: session } = await accessDb.from("album_access_sessions")
      .select("id,general_version_id,album_version_id")
      .eq("album_id", albumId).eq("client_id", clientId)
      .eq("session_token_hash", sessionHash).is("revoked_at", null).maybeSingle();
    if (session && session.general_version_id === generalVersionId && session.album_version_id === albumVersionId) {
      return { required: true as const, accepted: true as const, terms: [] as any[] };
    }
  }

  const ids = [generalVersionId, albumVersionId].filter(Boolean);
  const { data: versions, error } = await accessDb.from("album_access_terms_versions")
    .select("id,scope,version_number,body,content_sha256").in("id", ids);
  if (error) throw new Error("Nu am putut verifica termenii de acces.");
  return {
    required: true as const,
    accepted: false as const,
    terms: (versions ?? []).sort((a: any, b: any) => a.scope === "general" ? -1 : b.scope === "general" ? 1 : 0)
      .map((v: any) => ({ id: v.id, scope: v.scope, versionNumber: v.version_number, body: v.body, sha256: v.content_sha256 })),
    generalVersionId,
    albumVersionId,
  };
}

async function resolveClient(token: string): Promise<Ctx> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { hashClientToken } = await import("./gallery-crypto.server");
  const tokenHash = await hashClientToken(token);
  const { data } = await supabaseAdmin
    .from("clients")
    .select("id, name, gallery_alias, gallery_theme")
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (!data) throw new Error("Gallery not found");
  const ctx = { admin: supabaseAdmin, clientRow: data, tokenHash };
  await recordClientActivity(supabaseAdmin, data.id, 1, 0, { action: "gallery_open" });
  return ctx;
}

async function signed(
  admin: Ctx["admin"],
  clientId: string,
  paths: (string | null | undefined)[],
): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => !!p))];
  if (unique.length === 0) return {};
  const { data } = await admin.storage.from("media").createSignedUrls(unique, SIGNED_URL_TTL);
  await recordClientActivity(admin, clientId, 0, unique.length);
  const map: Record<string, string> = {};
  for (const entry of data ?? []) {
    if (entry.path && entry.signedUrl) map[entry.path] = entry.signedUrl;
  }
  return map;
}

export const getClientGallery = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => tokenInput.parse(input))
  .handler(async ({ data }) => {
    const { admin, clientRow } = await resolveClient(data.token);
    const { data: events } = await admin
      .from("events")
      .select("id, slug, title, description, event_date, cover_image")
      .eq("client_id", clientRow.id)
      .order("event_date", { ascending: false });

    const accessDb = admin as any;
    const { data: globalTermsForGallery, error: globalTermsError } = await accessDb.from("album_access_terms_settings").select("enabled").eq("id", true).maybeSingle();
    if (globalTermsError) throw new Error("Nu am putut verifica regulile de acces.");
    const { data: albumIdsForGallery } = (events ?? []).length
      ? await admin.from("albums").select("id,event_id").in("event_id", (events ?? []).map((e:any)=>e.id))
      : { data: [] };
    const { data: albumTermsForGallery } = (albumIdsForGallery ?? []).length
      ? await accessDb.from("album_access_terms_album_settings").select("album_id").in("album_id", (albumIdsForGallery ?? []).map((a:any)=>a.id)).eq("enabled",true)
      : {data:[]};
    const gatedEventIds = new Set<string>();
    if (globalTermsForGallery?.enabled === true) {
      for (const event of events ?? []) gatedEventIds.add(event.id);
    } else {
      const gatedAlbumIds = new Set((albumTermsForGallery ?? []).map((item:any)=>item.album_id));
      for (const album of albumIdsForGallery ?? []) if (gatedAlbumIds.has(album.id)) gatedEventIds.add(album.event_id);
    }
    const explicitCoverPaths = (events ?? []).map((event) => gatedEventIds.has(event.id) ? null : event.cover_image);

    const fallbackMedia = await Promise.all(
      (events ?? []).map(async (event) => {
        if (event.cover_image) return null;

        // Search albums in order, skipping empty albums, so an event with
        // multiple albums still gets a useful cover even when album #1 is empty.
        const { data: albums } = await admin
          .from("albums")
          .select("id, cover_image")
          .eq("event_id", event.id)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true });

        for (const album of albums ?? []) {
          if (album.cover_image) return album.cover_image;

          const { data: firstPhoto } = await admin
            .from("media")
            .select("thumbnail_file_path")
            .eq("album_id", album.id)
            .order("sort_order", { ascending: true })
            .order("created_at", { ascending: true })
            .limit(1)
            .maybeSingle();

          if (firstPhoto?.thumbnail_file_path) return firstPhoto.thumbnail_file_path;
        }

        return null;
      }),
    );

    const urls = await signed(admin, clientRow.id, [...explicitCoverPaths, ...fallbackMedia]);

    return {
      clientName: clientRow.name,
      galleryAlias: clientRow.gallery_alias,
      galleryTheme: clientRow.gallery_theme ?? "editorial",
      events: (events ?? []).map((e, i) => {
        const path = e.cover_image ?? fallbackMedia[i];
        return {
          slug: e.slug,
          title: e.title,
          description: e.description,
          eventDate: e.event_date,
          coverUrl: path ? (urls[path] ?? null) : null,
        };
      }),
    };
  });

export const getEventGallery = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => tokenInput.extend({ eventSlug: z.string() }).parse(input))
  .handler(async ({ data }) => {
    const { admin, clientRow } = await resolveClient(data.token);
    const { data: event } = await admin
      .from("events")
      .select("id, slug, title, description, event_date")
      .eq("client_id", clientRow.id)
      .eq("slug", data.eventSlug)
      .maybeSingle();
    if (!event) throw new Error("Gallery not found");
    await recordClientActivity(admin, clientRow.id, 0, 0, { action: "event_view", eventId: event.id });

    const { data: albums } = await admin
      .from("albums")
      .select("id, slug, title, description, cover_image, password_hash, access_code_enabled, allow_downloads, status")
      .eq("event_id", event.id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    const gatedAlbumIds = new Set<string>();
    const accessDb = admin as any;
    const { data: globalTerms, error: globalTermsError } = await accessDb.from("album_access_terms_settings").select("enabled").eq("id", true).maybeSingle();
    if (globalTermsError) throw new Error("Nu am putut verifica regulile de acces.");
    if (globalTerms?.enabled) for (const album of albums ?? []) gatedAlbumIds.add(album.id);
    else if ((albums ?? []).length) {
      const { data: albumTerms, error: albumTermsError } = await accessDb.from("album_access_terms_album_settings").select("album_id").in("album_id", (albums ?? []).map((a)=>a.id)).eq("enabled", true);
      if (albumTermsError) throw new Error("Nu am putut verifica regulile de acces.");
      for (const setting of albumTerms ?? []) gatedAlbumIds.add(setting.album_id);
    }
    const coverPaths = (albums ?? []).map((a) => (a.password_hash || a.access_code_enabled || gatedAlbumIds.has(a.id)) ? null : a.cover_image);

    // If an album has no explicit cover, use its first photo thumbnail.
    const fallbackMedia = await Promise.all(
      (albums ?? []).map(async (a) => {
        if (a.password_hash || a.access_code_enabled || gatedAlbumIds.has(a.id) || a.cover_image) return null;
        const { data: first } = await admin
          .from("media")
          .select("thumbnail_file_path")
          .eq("album_id", a.id)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();
        return first?.thumbnail_file_path ?? null;
      }),
    );

    const allCoverPaths = [...coverPaths, ...fallbackMedia];
    const urls = await signed(admin, clientRow.id, allCoverPaths);

    const counts = await Promise.all(
      (albums ?? []).map(async (a) => {
        const { count } = await admin
          .from("media")
          .select("id", { count: "exact", head: true })
          .eq("album_id", a.id);
        return count ?? 0;
      }),
    );

    return {
      clientName: clientRow.name,
      galleryTheme: clientRow.gallery_theme ?? "editorial",
      event: {
        slug: event.slug,
        title: event.title,
        description: event.description,
        eventDate: event.event_date,
      },
      albums: (albums ?? []).map((a, i) => ({
        slug: a.slug,
        title: a.title,
        description: a.description,
        locked: !!a.password_hash || !!a.access_code_enabled,
        count: counts[i] ?? 0,
        status: a.status ?? "draft",
        coverUrl: a.cover_image
          ? (urls[a.cover_image] ?? null)
          : fallbackMedia[i]
            ? (urls[fallbackMedia[i]!] ?? null)
            : null,
      })),
    };
  });

export const unlockAlbum = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenInput
      .extend({ eventSlug: z.string(), albumSlug: z.string(), password: z.string().max(200).optional(), accessCode: z.string().max(40).optional() })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { admin, clientRow, tokenHash } = await resolveClient(data.token);
    const { verifyPassword, issueAlbumGrant } = await import("./gallery-crypto.server");
    const { data: event } = await admin
      .from("events")
      .select("id")
      .eq("client_id", clientRow.id)
      .eq("slug", data.eventSlug)
      .maybeSingle();
    if (!event) throw new Error("Gallery not found");
    const { data: album } = await admin
      .from("albums")
      .select("id, password_hash, access_code_enabled, access_code_hash")
      .eq("event_id", event.id)
      .eq("slug", data.albumSlug)
      .maybeSingle();
    if (!album) throw new Error("Gallery not found");
    const passwordOk = !album.password_hash || (!!data.password && await verifyPassword(data.password, album.password_hash));
    const codeOk = !album.access_code_enabled || (!!data.accessCode && !!album.access_code_hash && await verifyPassword(data.accessCode.trim().toUpperCase(), album.access_code_hash));
    if (!passwordOk || !codeOk) return { ok: false, grant: null };
    if (!album.password_hash && !album.access_code_enabled) return { ok: true, grant: null };
    return { ok: true, grant: await issueAlbumGrant(album.id, tokenHash) };
  });

export const getAlbumMedia = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenInput
      .extend({
        eventSlug: z.string(),
        albumSlug: z.string(),
        grant: z.string().nullish(),
        visitorSessionToken: z.string().min(32).max(200).nullish(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { admin, clientRow, tokenHash } = await resolveClient(data.token);
    const { verifyAlbumGrant } = await import("./gallery-crypto.server");

    const { data: event } = await admin
      .from("events")
      .select("id, slug, title, event_date")
      .eq("client_id", clientRow.id)
      .eq("slug", data.eventSlug)
      .maybeSingle();
    if (!event) throw new Error("Gallery not found");

    const { data: album } = await admin
      .from("albums")
      .select("id, slug, title, description, password_hash, access_code_enabled, allow_downloads, status, selection_enabled, selection_limit, physical_album_enabled, watermark_enabled, watermark_text, watermark_opacity, watermark_position")
      .eq("event_id", event.id)
      .eq("slug", data.albumSlug)
      .maybeSingle();
    if (!album) throw new Error("Gallery not found");

    const accessTerms = await checkAlbumAccessTerms(admin, album.id, clientRow.id, data.visitorSessionToken);

    const base = {
      album: {
        slug: album.slug,
        title: album.title,
        description: album.description,
        allowDownloads: album.allow_downloads,
        status: album.status ?? "draft",
        selectionEnabled: album.selection_enabled,
        physicalAlbumEnabled: album.physical_album_enabled ?? false,
        accessCodeRequired: album.access_code_enabled ?? false,
        passwordRequired: !!album.password_hash,
        selectionLimit: album.selection_limit,
        watermark: {
          enabled: album.watermark_enabled,
          text: album.watermark_text,
          opacity: album.watermark_opacity,
          position: album.watermark_position,
        },
      },
      event: { slug: event.slug, title: event.title, eventDate: event.event_date },
      clientName: clientRow.name,
      galleryTheme: clientRow.gallery_theme ?? "editorial",
      accessRequired: accessTerms.required && !accessTerms.accepted,
      accessTerms: accessTerms.terms,
      accessGeneralVersionId: accessTerms.required && !accessTerms.accepted ? accessTerms.generalVersionId : null,
      accessAlbumVersionId: accessTerms.required && !accessTerms.accepted ? accessTerms.albumVersionId : null,
    };

    if (accessTerms.required && !accessTerms.accepted) {
      return { ...base, locked: false as const, media: [] };
    }

    if ((album.password_hash || album.access_code_enabled) && !(await verifyAlbumGrant(data.grant, album.id, tokenHash))) {
      await recordClientActivity(admin, clientRow.id, 0, 0, { action: "album_locked_view", eventId: event.id, albumId: album.id });
      return { ...base, locked: true as const, media: [] };
    }
    await recordClientActivity(admin, clientRow.id, 0, 0, { action: "album_view", eventId: event.id, albumId: album.id });

    const { data: media } = await admin
      .from("media")
      .select("id, type, filename, width, height, duration, thumbnail_file_path, preview_file_path")
      .eq("album_id", album.id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    const { data: favorites } = await admin
      .from("favorites")
      .select("media_id")
      .eq("client_id", clientRow.id);
    const favoriteIds = new Set((favorites ?? []).map((f) => f.media_id));

    const urls = await signed(
      admin,
      clientRow.id,
      (media ?? []).flatMap((m) => [m.thumbnail_file_path, m.preview_file_path]),
    );

    return {
      ...base,
      locked: false as const,
      media: (media ?? []).map((m) => ({
        id: m.id,
        type: m.type,
        filename: m.filename,
        width: m.width,
        height: m.height,
        duration: m.duration,
        thumbUrl: urls[m.thumbnail_file_path] ?? null,
        previewUrl: urls[m.preview_file_path] ?? null,
        favorite: favoriteIds.has(m.id),
      })),
    };
  });

export const getOriginalDownloadUrl = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenInput.extend({ mediaId: z.string().uuid(), grant: z.string().nullish(), visitorSessionToken: z.string().min(32).max(200).nullish() }).parse(input),
  )
  .handler(async ({ data }) => {
    const { admin, clientRow, tokenHash } = await resolveClient(data.token);
    const { verifyAlbumGrant } = await import("./gallery-crypto.server");

    const { data: media } = await admin
      .from("media")
      .select(
        "id, filename, original_file_path, original_size_bytes, album_id, albums!inner(id, allow_downloads, password_hash, access_code_enabled, event_id, events!inner(client_id))",
      )
      .eq("id", data.mediaId)
      .maybeSingle();

    const album = media?.albums as
      | {
          id: string;
          allow_downloads: boolean;
          password_hash: string | null;
          access_code_enabled: boolean;
          events: { client_id: string };
        }
      | undefined;

    if (!media || !album || album.events.client_id !== clientRow.id) {
      throw new Error("Not found");
    }
    const access = await checkAlbumAccessTerms(admin, album.id, clientRow.id, data.visitorSessionToken);
    if (access.required && !access.accepted) throw new Error("Trebuie să accepți condițiile de acces înainte de descărcare.");
    if (!album.allow_downloads) throw new Error("Downloads are disabled for this album");
    if ((album.password_hash || album.access_code_enabled) && !(await verifyAlbumGrant(data.grant, album.id, tokenHash))) {
      throw new Error("Album is locked");
    }

    const { error: downloadUsageError } = await admin.rpc("record_client_download", {
      p_client_id: clientRow.id,
      p_bytes: media.original_size_bytes ?? 0,
      p_downloads: 1,
    });
    if (downloadUsageError) {
      if (downloadUsageError.message === "Download quota exceeded") {
        throw new Error("This client has reached their download allowance.");
      }
      throw new Error("Could not record download usage");
    }

    const { data: signedUrl } = await admin.storage
      .from("media")
      .createSignedUrl(media.original_file_path, 60 * 5, { download: media.filename });
    if (!signedUrl?.signedUrl) throw new Error("Could not prepare download");
    await recordClientActivity(admin, clientRow.id, 0, 1, { action: "photo_download", mediaId: media.id, metadata: { filename: media.filename } });
    return { url: signedUrl.signedUrl, filename: media.filename };
  });

export const getAlbumDownloadUrls = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenInput
      .extend({
        eventSlug: z.string(),
        albumSlug: z.string(),
        grant: z.string().nullish(),
        mediaIds: z.array(z.string().uuid()).max(2000).optional(),
        visitorSessionToken: z.string().min(32).max(200).nullish(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { admin, clientRow, tokenHash } = await resolveClient(data.token);
    const { verifyAlbumGrant } = await import("./gallery-crypto.server");

    const { data: event } = await admin
      .from("events")
      .select("id")
      .eq("client_id", clientRow.id)
      .eq("slug", data.eventSlug)
      .maybeSingle();
    if (!event) throw new Error("Gallery not found");

    const { data: album } = await admin
      .from("albums")
      .select("id, title, password_hash, access_code_enabled, allow_downloads")
      .eq("event_id", event.id)
      .eq("slug", data.albumSlug)
      .maybeSingle();
    if (!album) throw new Error("Gallery not found");
    if (!album.allow_downloads) throw new Error("Downloads are disabled for this album");
    if ((album.password_hash || album.access_code_enabled) && !(await verifyAlbumGrant(data.grant, album.id, tokenHash))) {
      throw new Error("Album is locked");
    }

    const { data: media } = await admin
      .from("media")
      .select("id, filename, original_file_path, original_size_bytes")
      .eq("album_id", album.id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    const selectedMediaIds = data.mediaIds;
    const filteredMedia =
      selectedMediaIds && selectedMediaIds.length > 0
        ? (media ?? []).filter((m) => selectedMediaIds.includes(m.id))
        : (media ?? []);

    const paths = filteredMedia.map((m) => m.original_file_path);
    if (paths.length === 0) return { albumTitle: album.title, files: [] };

    const authorizedBytes = filteredMedia.reduce(
      (sum, m) => sum + (m.original_size_bytes ?? 0),
      0,
    );
    const { error: downloadUsageError } = await admin.rpc("record_client_download", {
      p_client_id: clientRow.id,
      p_bytes: authorizedBytes,
      p_downloads: filteredMedia.length,
    });
    if (downloadUsageError) {
      if (downloadUsageError.message === "Download quota exceeded") {
        throw new Error("This client has reached their download allowance.");
      }
      throw new Error("Could not record download usage");
    }

    const { data: signedUrls } = await admin.storage
      .from("media")
      .createSignedUrls(paths, 60 * 10);
    await recordClientActivity(admin, clientRow.id, 0, paths.length);

    const files = filteredMedia.flatMap((m) => {
      const entry = (signedUrls ?? []).find((item) => item.path === m.original_file_path);
      return entry?.signedUrl
        ? [{ id: m.id, filename: m.filename, url: entry.signedUrl }]
        : [];
    });

    return { albumTitle: album.title, files };
  });

export const getAlbumFeedback = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenInput.extend({ eventSlug: z.string(), albumSlug: z.string(), grant: z.string().nullish(), visitorSessionToken: z.string().min(32).max(200).nullish() }).parse(input),
  )
  .handler(async ({ data }) => {
    const { admin, clientRow, tokenHash } = await resolveClient(data.token);
    const { verifyAlbumGrant } = await import("./gallery-crypto.server");
    const { data: event } = await admin
      .from("events")
      .select("id")
      .eq("client_id", clientRow.id)
      .eq("slug", data.eventSlug)
      .maybeSingle();
    if (!event) throw new Error("Gallery not found");

    const { data: album } = await admin
      .from("albums")
      .select("id, password_hash, access_code_enabled")
      .eq("event_id", event.id)
      .eq("slug", data.albumSlug)
      .maybeSingle();
    if (!album) throw new Error("Gallery not found");
    const access = await checkAlbumAccessTerms(admin, album.id, clientRow.id, data.visitorSessionToken);
    if (access.required && !access.accepted) throw new Error("Trebuie să accepți condițiile de acces.");
    if ((album.password_hash || album.access_code_enabled) && !(await verifyAlbumGrant(data.grant, album.id, tokenHash))) {
      throw new Error("Album is locked");
    }

    const { data: feedback } = await admin
      .from("album_feedback")
      .select("rating, message, status, created_at, updated_at")
      .eq("client_id", clientRow.id)
      .eq("album_id", album.id)
      .maybeSingle();

    return feedback ?? null;
  });

export const saveAlbumFeedback = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenInput.extend({
      eventSlug: z.string(),
      albumSlug: z.string(),
      grant: z.string().nullish(),
      visitorSessionToken: z.string().min(32).max(200).nullish(),
      rating: z.number().int().min(1).max(5),
      message: z.string().trim().max(2000),
    }).parse(input),
  )
  .handler(async ({ data }) => {
    const { admin, clientRow, tokenHash } = await resolveClient(data.token);
    const { verifyAlbumGrant } = await import("./gallery-crypto.server");
    const { data: event } = await admin
      .from("events")
      .select("id")
      .eq("client_id", clientRow.id)
      .eq("slug", data.eventSlug)
      .maybeSingle();
    if (!event) throw new Error("Gallery not found");

    const { data: album } = await admin
      .from("albums")
      .select("id, password_hash, access_code_enabled")
      .eq("event_id", event.id)
      .eq("slug", data.albumSlug)
      .maybeSingle();
    if (!album) throw new Error("Gallery not found");
    const access = await checkAlbumAccessTerms(admin, album.id, clientRow.id, data.visitorSessionToken);
    if (access.required && !access.accepted) throw new Error("Trebuie să accepți condițiile de acces.");
    if ((album.password_hash || album.access_code_enabled) && !(await verifyAlbumGrant(data.grant, album.id, tokenHash))) {
      throw new Error("Album is locked");
    }

    const { data: feedback, error } = await admin.rpc("record_album_feedback", {
      p_client_id: clientRow.id,
      p_event_id: event.id,
      p_album_id: album.id,
      p_rating: data.rating,
      p_message: data.message,
    });
    if (error || !feedback) throw new Error("Could not save your feedback.");
    return feedback;
  });

export const toggleFavorite = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenInput.extend({ mediaId: z.string().uuid(), favorite: z.boolean(), grant: z.string().nullish(), visitorSessionToken: z.string().min(32).max(200).nullish() }).parse(input),
  )
  .handler(async ({ data }) => {
    const { admin, clientRow, tokenHash } = await resolveClient(data.token);
    const { verifyAlbumGrant } = await import("./gallery-crypto.server");
    const { data: media } = await admin
      .from("media")
      .select("id, albums!inner(id, password_hash, access_code_enabled, selection_enabled, selection_limit, events!inner(client_id))")
      .eq("id", data.mediaId)
      .maybeSingle();
    const owner = (media?.albums as { events: { client_id: string } } | undefined)?.events
      .client_id;
    if (!media || owner !== clientRow.id) throw new Error("Not found");

    const album = media?.albums as { id: string; password_hash: string | null; access_code_enabled: boolean; selection_enabled: boolean; selection_limit: number | null; events: { client_id: string } } | undefined;
    if (!album) throw new Error("Not found");
    const access = await checkAlbumAccessTerms(admin, album.id, clientRow.id, data.visitorSessionToken);
    if (access.required && !access.accepted) throw new Error("Trebuie să accepți condițiile de acces.");
    if ((album.password_hash || album.access_code_enabled) && !(await verifyAlbumGrant(data.grant, album.id, tokenHash))) throw new Error("Album is locked");

    if (data.favorite) {
      if (album && !album.selection_enabled) throw new Error("Selection is disabled");

      if (album?.selection_limit) {
        const { count } = await admin
          .from("favorites")
          .select("id", { count: "exact", head: true })
          .eq("client_id", clientRow.id)
          .eq("media_id", data.mediaId);
        if (!count) {
          const { count: selectedCount } = await admin
            .from("favorites")
            .select("id", { count: "exact", head: true })
            .eq("client_id", clientRow.id)
            .in("media_id", (await admin
              .from("media")
              .select("id")
              .eq("album_id", (media?.albums as { id?: string } | undefined)?.id ?? "")
            ).data?.map((m) => m.id) ?? []);
          if ((selectedCount ?? 0) >= album.selection_limit) {
            throw new Error("Selection limit reached");
          }
        }
      }

      await admin
        .from("favorites")
        .upsert({ client_id: clientRow.id, media_id: data.mediaId }, { onConflict: "client_id,media_id" });
    } else {
      await admin
        .from("favorites")
        .delete()
        .eq("client_id", clientRow.id)
        .eq("media_id", data.mediaId);
    }
    await recordClientActivity(admin, clientRow.id, 0, 0, {
      action: data.favorite ? "favorite_added" : "favorite_removed",
      mediaId: data.mediaId,
      metadata: { filename: media ? (media as any).filename ?? null : null },
    });
    return { favorite: data.favorite };
  });


/**
 * A physical album request is accepted only through the client's private gallery link.
 * The token and optional password grant are revalidated on the server; selected photo IDs
 * must belong to the same album. No direct browser access to the inquiry table is granted.
 */
export const submitPhysicalAlbumOrder = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => tokenInput.extend({
    eventSlug: z.string().min(1).max(200),
    albumSlug: z.string().min(1).max(200),
    grant: z.string().nullish(),
    visitorSessionToken: z.string().min(32).max(200).nullish(),
    fullName: z.string().trim().min(2).max(160),
    email: z.string().trim().email().max(254),
    phone: z.string().trim().max(40).default(""),
    quantity: z.coerce.number().int().min(1).max(100),
    notes: z.string().trim().max(2000).default(""),
    mediaIds: z.array(z.string().uuid()).min(1).max(500),
  }).parse(input))
  .handler(async ({ data }) => {
    const { admin, clientRow, tokenHash } = await resolveClient(data.token);
    const { verifyAlbumGrant } = await import("./gallery-crypto.server");
    const { data: event, error: eventError } = await admin.from("events")
      .select("id,slug,title").eq("client_id", clientRow.id).eq("slug", data.eventSlug).maybeSingle();
    if (eventError || !event) throw new Error("Albumul privat nu a fost găsit.");
    const { data: album, error: albumError } = await admin.from("albums")
      .select("id,slug,title,password_hash,access_code_enabled")
      .eq("event_id", event.id).eq("slug", data.albumSlug).maybeSingle();
    if (albumError || !album) throw new Error("Albumul privat nu a fost găsit.");
    const access = await checkAlbumAccessTerms(admin, album.id, clientRow.id, data.visitorSessionToken);
    if (access.required && !access.accepted) throw new Error("Trebuie să accepți condițiile de acces.");
    if ((album.password_hash || album.access_code_enabled) && !(await verifyAlbumGrant(data.grant, album.id, tokenHash))) {
      throw new Error("Introdu parola albumului înainte de a trimite comanda.");
    }
    const { data: media, error: mediaError } = await admin.from("media")
      .select("id").eq("album_id", album.id).in("id", data.mediaIds);
    if (mediaError || !media || media.length !== new Set(data.mediaIds).size) {
      throw new Error("Selecția conține fotografii care nu aparțin acestui album.");
    }
    const { error: insertError } = await (admin as any).from("album_product_inquiries").insert({
      full_name: data.fullName,
      email: data.email,
      phone: data.phone,
      album_type: "Album fizic personalizat",
      quantity: data.quantity,
      customization: data.notes,
      notes: "Solicitare din galeria privată. Eveniment: " + event.title + "; album: " + album.title,
      client_id: clientRow.id,
      event_id: event.id,
      album_id: album.id,
      event_title: event.title,
      album_title: album.title,
      selected_media_ids: [...new Set(data.mediaIds)],
    });
    if (insertError) throw new Error("Comanda nu a putut fi înregistrată. Încearcă din nou.");
    await recordClientActivity(admin, clientRow.id, 0, 0, {
      action: "physical_album_order_request", eventId: event.id, albumId: album.id,
      metadata: { quantity: data.quantity, selectedPhotos: new Set(data.mediaIds).size },
    });
    return { success: true };
  });
