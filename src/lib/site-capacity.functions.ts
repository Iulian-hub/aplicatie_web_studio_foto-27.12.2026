import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type AdminContext = {
  supabase: { rpc: (fn: "has_role", args: { _user_id: string; _role: "admin" }) => Promise<{ data: unknown }> };
  userId: string;
};

async function assertAdmin(context: AdminContext) {
  const { data } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (data !== true) throw new Error("Forbidden");
}

const heartbeatInput = z.object({
  visitorId: z.string().uuid(),
  path: z.string().min(1).max(500),
  isGallery: z.boolean(),
});

export const heartbeatSiteSession = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => heartbeatInput.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { hashClientToken } = await import("./gallery-crypto.server");
    const safePath = data.path
      .split("?")[0]!
      .replace(/\/g\/[^/]+/i, "/g/[private-link]")
      .slice(0, 240);
    const db: any = supabaseAdmin as any;
    const { data: result, error } = await db.rpc("heartbeat_site_session", {
      p_visitor_hash: await hashClientToken(data.visitorId),
      p_page_path: safePath.startsWith("/") ? safePath : "/",
      p_is_gallery: data.isGallery,
    });
    if (error || !result) throw new Error("Session monitoring unavailable");
    return {
      accepted: Boolean(result.accepted),
      activeCount: Number(result.active_count ?? 0),
      maxSessions: Number(result.max_sessions ?? 20),
      scope: result.scope === "galleries" ? "galleries" as const : "global" as const,
      enforcementEnabled: Boolean(result.enforcement_enabled),
    };
  });

export const getSiteCapacityStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as unknown as AdminContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db: any = supabaseAdmin as any;
    const { data: settings, error: settingsError } = await db.from("site_capacity_settings").select("max_sessions,scope,enforcement_enabled,updated_at").eq("id", 1).maybeSingle();
    if (settingsError) throw new Error("Could not load site capacity settings. Apply the live-capacity migration first.");
    const activeSince = new Date(Date.now() - 90_000).toISOString();
    const sessionQuery = db.from("site_active_sessions").select("page_path,is_gallery,last_seen_at,created_at").gte("last_seen_at", activeSince).order("last_seen_at", { ascending: false }).limit(200);
    const countQuery = db.from("site_active_sessions").select("visitor_hash", { count: "exact", head: true }).gte("last_seen_at", activeSince);
    if (settings?.scope === "galleries") {
      sessionQuery.eq("is_gallery", true);
      countQuery.eq("is_gallery", true);
    }
    const [{ data: sessions, error: sessionsError }, { count, error: countError }] = await Promise.all([sessionQuery, countQuery]);
    if (sessionsError || countError) throw new Error("Could not load active sessions. Apply the live-capacity migration first.");
    return {
      settings: settings ?? { max_sessions: 20, scope: "global", enforcement_enabled: false, updated_at: null },
      sessions: sessions ?? [],
      activeCount: count ?? 0,
    };
  });

export const updateSiteCapacitySettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    maxSessions: z.number().int().min(1).max(10000),
    scope: z.enum(["global", "galleries"]),
    enforcementEnabled: z.boolean(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AdminContext);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db: any = supabaseAdmin as any;
    const { error } = await db.from("site_capacity_settings").upsert({
      id: 1,
      max_sessions: data.maxSessions,
      scope: data.scope,
      enforcement_enabled: data.enforcementEnabled,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error("Could not save site capacity settings. Apply the migration first.");
    return { ok: true as const };
  });
