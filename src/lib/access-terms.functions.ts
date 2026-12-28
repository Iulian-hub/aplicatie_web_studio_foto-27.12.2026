import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type AuthContext = {
  supabase: { rpc: (fn: "has_role", args: { _user_id: string; _role: "admin" }) => Promise<{ data: unknown }> };
  userId: string;
};

async function adminDb(context: AuthContext) {
  const { data } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (data !== true) throw new Error("Acces permis exclusiv administratorilor.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

const uuid = z.string().uuid();
const reason = z.string().trim().min(3).max(1000);
export const accessTermsAdminGet = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ albumId: uuid.optional() }).parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const db = await adminDb(context as unknown as AuthContext);
    const [settings, general, albumSettings, albumVersions, sessions, history] = await Promise.all([
      db.from("album_access_terms_settings").select("*").eq("id", true).maybeSingle(),
      db.from("album_access_terms_versions").select("id,scope,version_number,body,status,reason,content_sha256,created_by,created_at,published_by,published_at").eq("scope","general").order("version_number",{ascending:false}).limit(100),
      data.albumId ? db.from("album_access_terms_album_settings").select("*").eq("album_id",data.albumId).maybeSingle() : Promise.resolve({data:null,error:null}),
      data.albumId ? db.from("album_access_terms_versions").select("id,scope,album_id,version_number,body,status,reason,content_sha256,created_by,created_at,published_by,published_at").eq("album_id",data.albumId).order("version_number",{ascending:false}).limit(100) : Promise.resolve({data:[],error:null}),
      data.albumId ? db.from("album_access_sessions").select("id,client_id,accepted_at,revoked_at,general_version_id,album_version_id,revocation_reason").eq("album_id",data.albumId).order("accepted_at",{ascending:false}).limit(500) : Promise.resolve({data:[],error:null}),
      data.albumId ? db.from("album_access_history").select("*").eq("album_id",data.albumId).order("occurred_at",{ascending:false}).limit(500) : Promise.resolve({data:[],error:null}),
    ]);
    for (const result of [settings,general,albumSettings,albumVersions,sessions,history]) if (result.error) throw new Error("Nu am putut încărca administrarea condițiilor.");
    const drafts = [...(general.data ?? []), ...(albumVersions.data ?? [])].filter((v:any) => v.status === "draft");
    return { settings: settings.data, generalVersions: general.data ?? [], albumSettings: albumSettings.data, albumVersions: albumVersions.data ?? [], sessions: sessions.data ?? [], history: history.data ?? [], drafts };
  });

export const accessTermsSaveDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ scope:z.enum(["general","album"]), albumId:uuid.optional(), body:z.string().trim().min(1).max(20000) }).refine(v => (v.scope === "general" && !v.albumId) || (v.scope === "album" && !!v.albumId)).parse(input))
  .handler(async ({ data, context }) => {
    const db = await adminDb(context as unknown as AuthContext);
    const scope = data.scope;
    const albumId = data.albumId ?? null;
    const { data: existing, error: findError } = await db.from("album_access_terms_versions").select("id,version_number").eq("scope",scope).match(scope === "album" ? {album_id:albumId} : {}).eq("status","draft").order("version_number",{ascending:false}).limit(1).maybeSingle();
    if (findError) throw new Error("Nu am putut încărca ciorna.");
    const { createHash } = await import("node:crypto");
    const digest = createHash("sha256").update(data.body,"utf8").digest("hex");
    if (existing) {
      const { error } = await db.from("album_access_terms_versions").update({body:data.body,content_sha256:digest}).eq("id",existing.id);
      if (error) throw new Error("Nu am putut salva ciorna.");
      return {id:existing.id,versionNumber:existing.version_number};
    }
    const { data: latest, error: latestError } = await db.from("album_access_terms_versions").select("version_number").eq("scope",scope).match(scope === "album" ? {album_id:albumId} : {}).order("version_number",{ascending:false}).limit(1).maybeSingle();
    if (latestError) throw new Error("Nu am putut determina versiunea următoare.");
    const versionNumber = (latest?.version_number ?? 0) + 1;
    const { data: row,error } = await db.from("album_access_terms_versions").insert({scope,album_id:albumId,version_number:versionNumber,body:data.body,status:"draft",content_sha256:digest,created_by:(context as any).userId}).select("id").single();
    if (error || !row) throw new Error("Nu am putut crea ciorna.");
    return {id:row.id,versionNumber};
  });

export const accessTermsPublish = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ versionId:uuid, reason }).parse(input))
  .handler(async ({ data, context }) => {
    const db = await adminDb(context as unknown as AuthContext);
    const { data: version,error:readError } = await db.from("album_access_terms_versions").select("*").eq("id",data.versionId).maybeSingle();
    if (readError || !version || version.status !== "draft") throw new Error("Ciorna nu mai poate fi publicată.");
    const { error:updateError } = await db.from("album_access_terms_versions").update({status:"published",reason:data.reason,published_by:(context as any).userId,published_at:new Date().toISOString()}).eq("id",version.id);
    if (updateError) throw new Error("Publicarea condițiilor a eșuat.");
    if (version.scope === "general") {
      const { error } = await db.from("album_access_terms_settings").upsert({id:true,enabled:true,current_general_version_id:version.id,updated_by:(context as any).userId,updated_at:new Date().toISOString()});
      if (error) throw new Error("Versiunea a fost publicată, dar setarea globală nu a putut fi actualizată.");
    } else {
      const { error } = await db.from("album_access_terms_album_settings").upsert({album_id:version.album_id,enabled:true,current_version_id:version.id,updated_by:(context as any).userId,updated_at:new Date().toISOString()});
      if (error) throw new Error("Versiunea a fost publicată, dar setarea albumului nu a putut fi actualizată.");
    }
    await db.rpc("append_album_access_history",{p_album_id:version.album_id ?? "00000000-0000-0000-0000-000000000000",p_event_type:"terms_published",p_actor_user_id:(context as any).userId,p_reason:data.reason,p_payload:{scope:version.scope,version_id:version.id,version_number:version.version_number}});
    return {ok:true};
  });

export const accessTermsSetEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ scope:z.enum(["global","album"]), albumId:uuid.optional(), enabled:z.boolean(), reason }).refine(v => (v.scope === "global" && !v.albumId) || (v.scope === "album" && !!v.albumId)).parse(input))
  .handler(async ({ data, context }) => {
    const db = await adminDb(context as unknown as AuthContext);
    if (data.scope === "global") {
      const { error } = await db.from("album_access_terms_settings").upsert({id:true,enabled:data.enabled,updated_by:(context as any).userId,updated_at:new Date().toISOString()});
      if (error) throw new Error("Nu am putut actualiza setarea globală.");
    } else {
      const { error } = await db.from("album_access_terms_album_settings").upsert({album_id:data.albumId,enabled:data.enabled,updated_by:(context as any).userId,updated_at:new Date().toISOString()});
      if (error) throw new Error("Nu am putut actualiza setarea albumului.");
    }
    if (data.albumId) await db.rpc("append_album_access_history",{p_album_id:data.albumId,p_event_type:data.enabled?"feature_enabled":"feature_disabled",p_actor_user_id:(context as any).userId,p_reason:data.reason});
    return {ok:true};
  });

export const accessTermsRevokeSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ sessionId:uuid, reason }).parse(input))
  .handler(async ({ data, context }) => {
    const db = await adminDb(context as unknown as AuthContext);
    const { data: session,error } = await db.from("album_access_sessions").select("album_id").eq("id",data.sessionId).maybeSingle();
    if (error || !session) throw new Error("Sesiunea nu a fost găsită.");
    const { data: ok,error:rpcError } = await db.rpc("revoke_album_access_session",{p_session_id:data.sessionId,p_actor_user_id:(context as any).userId,p_reason:data.reason});
    if (rpcError || !ok) throw new Error("Sesiunea nu a putut fi revocată.");
    return {ok:true,albumId:session.album_id};
  });

export const accessTermsRevokeAlbumSessions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ albumId:uuid, reason }).parse(input))
  .handler(async ({ data, context }) => {
    const db = await adminDb(context as unknown as AuthContext);
    const { data: count,error } = await db.rpc("revoke_album_access_sessions",{p_album_id:data.albumId,p_actor_user_id:(context as any).userId,p_reason:data.reason});
    if (error) throw new Error("Sesiunile nu au putut fi revocate.");
    return {revokedCount:count ?? 0};
  });

export const accessTermsVerifyHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ albumId:uuid }).parse(input))
  .handler(async ({ data, context }) => {
    const db = await adminDb(context as unknown as AuthContext);
    const { data: result,error } = await db.rpc("verify_album_access_history",{p_album_id:data.albumId});
    if (error) throw new Error("Verificarea integrității a eșuat.");
    return result?.[0] ?? {is_valid:false,checked_count:0,first_invalid_id:null};
  });

export const getPublicAccessTerms = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({token:z.string().min(20).max(200),eventSlug:z.string().min(1).max(120),albumSlug:z.string().min(1).max(120)}).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { hashClientToken } = await import("./gallery-crypto.server");
    const tokenHash = await hashClientToken(data.token);
    const { data: client } = await supabaseAdmin.from("clients").select("id").eq("token_hash",tokenHash).maybeSingle();
    if (!client) throw new Error("Gallery not found");
    const { data: event } = await supabaseAdmin.from("events").select("id").eq("client_id",client.id).eq("slug",data.eventSlug).maybeSingle();
    if (!event) throw new Error("Gallery not found");
    const { data: album } = await supabaseAdmin.from("albums").select("id,title").eq("event_id",event.id).eq("slug",data.albumSlug).maybeSingle();
    if (!album) throw new Error("Gallery not found");
    const [{data:global},{data:albumSetting}] = await Promise.all([
      supabaseAdmin.from("album_access_terms_settings").select("enabled,current_general_version_id").eq("id",true).maybeSingle(),
      supabaseAdmin.from("album_access_terms_album_settings").select("enabled,current_version_id").eq("album_id",album.id).maybeSingle()
    ]);
    const globalOn = global?.enabled === true && !!global.current_general_version_id;
    const albumOn = albumSetting?.enabled === true && !!albumSetting.current_version_id;
    if (!globalOn && !albumOn) return {required:false,albumId:album.id,albumTitle:album.title,terms:[]};
    const ids = [globalOn ? global.current_general_version_id : null,albumOn ? albumSetting.current_version_id : null].filter(Boolean);
    const {data:versions,error} = await supabaseAdmin.from("album_access_terms_versions").select("id,scope,version_number,body,content_sha256").in("id",ids);
    if (error) throw new Error("Nu am putut încărca termenii de acces.");
    return {required:true,albumId:album.id,albumTitle:album.title,terms:(versions ?? []).sort((a:any,b:any)=>a.scope==="general"?-1:1).map((v:any)=>({id:v.id,scope:v.scope,versionNumber:v.version_number,body:v.body,sha256:v.content_sha256}))};
  });

export const submitPublicAccessTermsDecision = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({token:z.string().min(20).max(200),eventSlug:z.string().min(1).max(120),albumSlug:z.string().min(1).max(120),visitorSessionToken:z.string().min(32).max(200),decision:z.enum(["accepted","refused"]),generalVersionId:uuid.nullable(),albumVersionId:uuid.nullable()}).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { hashClientToken } = await import("./gallery-crypto.server");
    const tokenHash = await hashClientToken(data.token);
    const { createHash } = await import("node:crypto");
    const sessionHash = createHash("sha256").update(data.visitorSessionToken,"utf8").digest("hex");
    const { data: client } = await supabaseAdmin.from("clients").select("id").eq("token_hash",tokenHash).maybeSingle();
    if (!client) throw new Error("Gallery not found");
    const { data: event } = await supabaseAdmin.from("events").select("id").eq("client_id",client.id).eq("slug",data.eventSlug).maybeSingle();
    if (!event) throw new Error("Gallery not found");
    const { data: album } = await supabaseAdmin.from("albums").select("id").eq("event_id",event.id).eq("slug",data.albumSlug).maybeSingle();
    if (!album) throw new Error("Gallery not found");
    const [{data:global},{data:albumSetting}] = await Promise.all([
      supabaseAdmin.from("album_access_terms_settings").select("enabled,current_general_version_id").eq("id",true).maybeSingle(),
      supabaseAdmin.from("album_access_terms_album_settings").select("enabled,current_version_id").eq("album_id",album.id).maybeSingle()
    ]);
    const generalId = global?.enabled ? global.current_general_version_id : null;
    const albumId = albumSetting?.enabled ? albumSetting.current_version_id : null;
    if (data.generalVersionId !== generalId || data.albumVersionId !== albumId) throw new Error("Condițiile s-au modificat. Reîncarcă pagina și verifică versiunea actuală.");
    if (data.decision === "accepted") {
      const {data:session,error} = await supabaseAdmin.from("album_access_sessions").insert({album_id:album.id,client_id:client.id,session_token_hash:sessionHash,general_version_id:generalId,album_version_id:albumId,accepted_at:new Date().toISOString()}).select("id").single();
      if (error || !session) throw new Error("Acceptarea nu a putut fi înregistrată.");
      await supabaseAdmin.rpc("append_album_access_history",{p_album_id:album.id,p_event_type:"accepted",p_client_id:client.id,p_session_id:session.id,p_general_version_id:generalId,p_album_version_id:albumId,p_payload:{source:"public_gallery"}});
      return {accepted:true};
    }
    await supabaseAdmin.rpc("append_album_access_history",{p_album_id:album.id,p_event_type:"refused",p_client_id:client.id,p_general_version_id:generalId,p_album_version_id:albumId,p_payload:{source:"public_gallery"}});
    return {accepted:false};
  });


export const accessTermsWithdrawCurrent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({scope:z.enum(["global","album"]),albumId:uuid.optional(),reason}).refine(v=>(v.scope==="global"&&!v.albumId)||(v.scope==="album"&&!!v.albumId)).parse(input))
  .handler(async ({data,context}) => {
    const db=await adminDb(context as unknown as AuthContext);
    if(data.scope==="global"){
      const {error}=await db.from("album_access_terms_settings").update({enabled:false,updated_by:(context as any).userId,updated_at:new Date().toISOString()}).eq("id",true);
      if(error) throw new Error("Nu am putut retrage condițiile generale.");
      await db.rpc("append_album_access_history",{p_album_id:"00000000-0000-0000-0000-000000000000",p_event_type:"terms_withdrawn",p_actor_user_id:(context as any).userId,p_reason:data.reason,p_payload:{scope:"general"}});
    } else {
      const {error}=await db.from("album_access_terms_album_settings").update({enabled:false,updated_by:(context as any).userId,updated_at:new Date().toISOString()}).eq("album_id",data.albumId);
      if(error) throw new Error("Nu am putut retrage condițiile albumului.");
      await db.rpc("append_album_access_history",{p_album_id:data.albumId,p_event_type:"terms_withdrawn",p_actor_user_id:(context as any).userId,p_reason:data.reason,p_payload:{scope:"album"}});
    }
    return {ok:true};
  });

export const accessTermsReactivateVersion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({versionId:uuid,reason}).parse(input))
  .handler(async ({data,context}) => {
    const db=await adminDb(context as unknown as AuthContext);
    const {data:source,error:sourceError}=await db.from("album_access_terms_versions").select("*").eq("id",data.versionId).eq("status","published").maybeSingle();
    if(sourceError||!source) throw new Error("Versiunea selectată nu poate fi reactivată.");
    const {data:latest,error:latestError}=await db.from("album_access_terms_versions").select("version_number").eq("scope",source.scope).match(source.scope==="album"?{album_id:source.album_id}:{}).order("version_number",{ascending:false}).limit(1).maybeSingle();
    if(latestError) throw new Error("Nu am putut determina următorul număr de versiune.");
    const versionNumber=(latest?.version_number??0)+1;
    const {createHash}=await import("node:crypto");
    const digest=createHash("sha256").update(source.body,"utf8").digest("hex");
    const {data:copy,error:insertError}=await db.from("album_access_terms_versions").insert({
      scope:source.scope,album_id:source.album_id,version_number:versionNumber,body:source.body,status:"draft",
      reason:"",content_sha256:digest,created_by:(context as any).userId
    }).select("id").single();
    if(insertError||!copy) throw new Error("Nu am putut crea noua versiune.");
    const now=new Date().toISOString();
    const {error:publishError}=await db.from("album_access_terms_versions").update({status:"published",reason:data.reason,published_by:(context as any).userId,published_at:now}).eq("id",copy.id);
    if(publishError) throw new Error("Noua versiune nu a putut fi publicată.");
    if(source.scope==="general"){
      const {error}=await db.from("album_access_terms_settings").upsert({id:true,enabled:true,current_general_version_id:copy.id,updated_by:(context as any).userId,updated_at:now});
      if(error) throw new Error("Versiunea a fost creată, dar nu a putut deveni activă.");
    } else {
      const {error}=await db.from("album_access_terms_album_settings").upsert({album_id:source.album_id,enabled:true,current_version_id:copy.id,updated_by:(context as any).userId,updated_at:now});
      if(error) throw new Error("Versiunea a fost creată, dar nu a putut deveni activă.");
    }
    await db.rpc("append_album_access_history",{p_album_id:source.album_id??"00000000-0000-0000-0000-000000000000",p_event_type:"terms_reactivated",p_actor_user_id:(context as any).userId,p_reason:data.reason,p_payload:{scope:source.scope,source_version_id:source.id,new_version_id:copy.id,version_number:versionNumber}});
    return {ok:true,versionId:copy.id,versionNumber};
  });
