// Admin-only server functions. Everything here re-verifies the caller's admin
// role server-side; the route guard is UX only.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type AuthedContext = {
  supabase: {
    rpc: (fn: "has_role", args: { _user_id: string; _role: "admin" }) => Promise<{ data: unknown }>;
  };
  userId: string;
};

async function assertAdmin(context: AuthedContext) {
  const { data } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (data !== true) throw new Error("Forbidden");
}

/** Creates a client and returns the raw private-link token exactly once. */
export const createGalleryClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        name: z.string().min(1).max(120),
        eventType: z.string().min(1).max(120),
        phone: z.string().max(40).nullish(),
        galleryAlias: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).min(3).max(80).nullish(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { generateClientToken, hashClientToken } = await import("./gallery-crypto.server");
    const token = generateClientToken();
    const { data: row, error } = await supabaseAdmin
      .from("clients")
      .insert({
        name: data.name,
        email: "",
        event_type: data.eventType,
        phone: data.phone ?? null,
        gallery_alias: data.galleryAlias || null,
        token_hash: await hashClientToken(token),
      })
      .select("id")
      .single();
    if (error || !row) throw new Error("Could not create the client");
    return { id: row.id, token, alias: data.galleryAlias || null };
  });

export const regenerateClientToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ clientId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { generateClientToken, hashClientToken } = await import("./gallery-crypto.server");
    const token = generateClientToken();
    const { error } = await supabaseAdmin
      .from("clients")
      .update({ token_hash: await hashClientToken(token) })
      .eq("id", data.clientId);
    if (error) throw new Error("Could not refresh the private link");
    return { token };
  });

export const setAlbumPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ albumId: z.string().uuid(), password: z.string().min(4).max(200).nullable() })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { hashPassword } = await import("./gallery-crypto.server");
    const password_hash = data.password === null ? null : await hashPassword(data.password);
    const { error } = await supabaseAdmin
      .from("albums")
      .update({ password_hash })
      .eq("id", data.albumId);
    if (error) throw new Error("Could not update the album password");
    return { protected: password_hash !== null };
  });


export const setAlbumAccessCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ albumId: z.string().uuid(), enabled: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!data.enabled) {
      const { error } = await supabaseAdmin.from("albums").update({ access_code_enabled: false }).eq("id", data.albumId);
      if (error) throw new Error("Could not disable access code");
      return { enabled: false as const, code: null };
    }
    const { generateAlbumAccessCode, hashPassword } = await import("./gallery-crypto.server");
    const code = generateAlbumAccessCode();
    const { error } = await supabaseAdmin.from("albums").update({ access_code_enabled: true, access_code_hash: await hashPassword(code) }).eq("id", data.albumId);
    if (error) throw new Error("Could not enable access code");
    return { enabled: true as const, code };
  });

const resourceLimitInput = z.object({
  clientId: z.string().uuid(),
  storageLimitBytes: z.number().int().min(1).max(1099511627776),
  photoLimit: z.number().int().min(1).max(1000000),
  downloadLimitBytes: z.number().int().min(1).max(1099511627776),
});

export const getClientResourceUsage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ clientId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const supabase = context.supabase;

    const [{ data: client, error: clientError }, { data: usage, error: usageError }] = await Promise.all([
      supabase
        .from("clients")
        .select("storage_limit_bytes, photo_limit, download_limit_bytes")
        .eq("id", data.clientId)
        .maybeSingle(),
      supabase
        .from("client_usage")
        .select("storage_bytes, photo_count, download_bytes, download_count, request_count, signed_url_count, last_activity_at, updated_at")
        .eq("client_id", data.clientId)
        .maybeSingle(),
    ]);

    if (clientError || usageError || !client) throw new Error("Could not load client resource usage");

    return {
      limits: {
        storageBytes: client.storage_limit_bytes,
        photos: client.photo_limit,
        downloadBytes: client.download_limit_bytes,
      },
      usage: {
        storageBytes: usage?.storage_bytes ?? 0,
        photos: usage?.photo_count ?? 0,
        downloadBytes: usage?.download_bytes ?? 0,
        downloads: usage?.download_count ?? 0,
        requests: usage?.request_count ?? 0,
        signedUrls: usage?.signed_url_count ?? 0,
        lastActivityAt: usage?.last_activity_at ?? null,
        updatedAt: usage?.updated_at ?? null,
      },
    };
  });

export const updateClientResourceLimits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => resourceLimitInput.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("clients")
      .update({
        storage_limit_bytes: data.storageLimitBytes,
        photo_limit: data.photoLimit,
        download_limit_bytes: data.downloadLimitBytes,
      })
      .eq("id", data.clientId);
    if (error) throw new Error("Could not update client resource limits");
    return { ok: true };
  });

export const reserveClientUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      clientId: z.string().uuid(),
      bytes: z.number().int().positive(),
      photos: z.number().int().positive().max(100),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: reservationId, error } = await supabaseAdmin.rpc("reserve_client_upload", {
      p_client_id: data.clientId,
      p_bytes: data.bytes,
      p_photos: data.photos,
    });
    if (error || !reservationId) {
      throw new Error(error?.message === "Storage quota exceeded"
        ? "This client has reached their storage limit."
        : error?.message === "Photo quota exceeded"
          ? "This client has reached their photo limit."
          : error?.message ?? "Could not authorize this upload");
    }
    return { reservationId };
  });

export const releaseClientUploadReservation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ reservationId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("release_client_upload_reservation", {
      p_reservation_id: data.reservationId,
    });
    if (error) throw new Error("Could not release upload reservation");
    return { ok: true };
  });


export const getStudioBranding = createServerFn({ method: "GET" })
  .handler(async () => {
    const fallback = {
      studioName: "Foto-Video Studio",
      logoPath: null,
      logoUrl: null,
      updatedAt: null,
    };
    const supabaseUrl = process.env["SUPABASE_URL"];
    const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"];

    // Branding is public presentation data. Read it with the publishable key so
    // a temporarily unavailable privileged binding cannot blank public/admin UI.
    if (!supabaseUrl || !publishableKey) return fallback;

    let rows: Array<{
      studio_name: string;
      logo_path: string | null;
      updated_at: string | null;
    }>;
    try {
      const response = await fetch(
        `${supabaseUrl}/rest/v1/studio_branding?id=eq.1&select=studio_name,logo_path,updated_at`,
        { headers: { apikey: publishableKey } },
      );
      if (!response.ok) return fallback;
      rows = await response.json() as typeof rows;
    } catch {
      return fallback;
    }
    const data = rows[0];
    if (!data) return fallback;

    let logoUrl: string | null = null;
    if (data.logo_path && process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: signed } = await supabaseAdmin.storage
        .from("branding")
        .createSignedUrl(data.logo_path, 60 * 60 * 24);
      logoUrl = signed?.signedUrl ?? null;
    }

    return {
      studioName: data.studio_name,
      logoPath: data.logo_path,
      logoUrl,
      updatedAt: data.updated_at,
    };
  });

export const saveStudioBranding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      studioName: z.string().trim().min(1).max(120),
      logoPath: z.string().trim().max(500).nullable(),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: current, error: currentError } = await supabaseAdmin
      .from("studio_branding")
      .select("logo_path")
      .eq("id", 1)
      .maybeSingle();

    if (currentError) throw new Error("Could not load current studio branding");

    const { error } = await supabaseAdmin
      .from("studio_branding")
      .update({
        studio_name: data.studioName,
        logo_path: data.logoPath,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1);

    if (error) throw new Error("Could not save studio branding");

    if (current?.logo_path && current.logo_path !== data.logoPath) {
      await supabaseAdmin.storage.from("branding").remove([current.logo_path]);
    }

    let logoUrl: string | null = null;
    if (data.logoPath) {
      const { data: signed } = await supabaseAdmin.storage
        .from("branding")
        .createSignedUrl(data.logoPath, 60 * 60 * 24);
      logoUrl = signed?.signedUrl ?? null;
    }

    return { studioName: data.studioName, logoPath: data.logoPath, logoUrl };
  });


/** DEBUG ONLY: permanently removes all client galleries, clients and media. */
export const debugEraseAllClientData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as unknown as AuthedContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Storage metadata tables cannot be deleted directly. Use the official
    // Storage API with the service-role client instead.
    const listAllMediaPaths = async (prefix = ""): Promise<string[]> => {
      const { data, error } = await supabaseAdmin.storage.from("media").list(prefix, {
        limit: 1000,
        offset: 0,
      });
      if (error) throw new Error(`Could not inspect media storage: ${error.message}`);

      const paths: string[] = [];
      for (const item of data ?? []) {
        const path = prefix ? `${prefix}/${item.name}` : item.name;
        // Storage folders have no id; actual files have an id.
        if (item.id) {
          paths.push(path);
        } else {
          paths.push(...await listAllMediaPaths(path));
        }
      }
      return paths;
    };

    const mediaPaths = await listAllMediaPaths();
    for (let i = 0; i < mediaPaths.length; i += 100) {
      const { error } = await supabaseAdmin.storage
        .from("media")
        .remove(mediaPaths.slice(i, i + 100));
      if (error) {
        throw new Error(`Could not erase media storage: ${error.message}`);
      }
    }
    const removedCount = mediaPaths.length;

    const steps: Array<[string, () => Promise<{ error: unknown }>, string]> = [
      ["media", async () => ({ error: (await supabaseAdmin.from("media").delete().not("id", "is", null)).error }), "Could not erase media records"],
      ["albums", async () => ({ error: (await supabaseAdmin.from("albums").delete().not("id", "is", null)).error }), "Could not erase albums"],
      ["events", async () => ({ error: (await supabaseAdmin.from("events").delete().not("id", "is", null)).error }), "Could not erase events"],
      ["client usage", async () => ({ error: (await supabaseAdmin.from("client_usage").delete().not("client_id", "is", null)).error }), "Could not erase client usage records"],
      ["clients", async () => ({ error: (await supabaseAdmin.from("clients").delete().not("id", "is", null)).error }), "Could not erase clients"],
    ];

    for (const [, action, message] of steps) {
      const { error } = await action();
      if (error) throw new Error(`${message}: ${JSON.stringify(error)}`);
    }

    return { erased: true, mediaFiles: removedCount ?? 0 };
  });
