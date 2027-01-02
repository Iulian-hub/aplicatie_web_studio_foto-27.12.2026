import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { setAlbumPassword, setAlbumAccessCode } from "@/lib/admin.functions";
import { accessTermsAdminGet, accessTermsSaveDraft, accessTermsPublish, accessTermsSetEnabled, accessTermsRevokeSession, accessTermsRevokeAlbumSessions, accessTermsVerifyHistory, accessTermsWithdrawCurrent, accessTermsReactivateVersion } from "@/lib/access-terms.functions";
import { AdminShell, PageTitle } from "@/components/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export const Route = createFileRoute("/_authenticated/admin/albums/$albumId")({
  head: () => ({
    meta: [
      { title: "Album — Foto-Video Studio" },
      { name: "description", content: "Setările albumului, fotografiile și selecțiile clientului." },
      { property: "og:title", content: "Album — Foto-Video Studio" },
      { property: "og:description", content: "Setările albumului, fotografiile și selecțiile clientului." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AlbumDetail,
});

function AlbumDetail() {
  const { albumId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [newAccessCode, setNewAccessCode] = useState<string | null>(null);
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);

  const { data: album } = useQuery({
    queryKey: ["admin", "album", albumId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("albums")
        .select("id, title, description, slug, status, allow_downloads, password_hash, access_code_enabled, selection_enabled, selection_limit, physical_album_enabled, watermark_enabled, watermark_text, watermark_opacity, watermark_position, event_id, events(id, title)")
        .eq("id", albumId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: photos } = useQuery({
    queryKey: ["admin", "album-media", albumId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("media")
        .select("id, filename, thumbnail_file_path, sort_order")
        .eq("album_id", albumId)
        .order("sort_order", { ascending: true });
      if (error) throw error;
      const paths = (data ?? []).map((m) => m.thumbnail_file_path);
      const urls: Record<string, string> = {};
      if (paths.length) {
        const { data: signed } = await supabase.storage.from("media").createSignedUrls(paths, 3600);
        for (const s of signed ?? []) if (s.path && s.signedUrl) urls[s.path] = s.signedUrl;
      }
      const { data: favorites } = await supabase
        .from("favorites")
        .select("media_id")
        .in("media_id", (data ?? []).map((m) => m.id));
      const favoriteIds = new Set((favorites ?? []).map((f) => f.media_id));
      return (data ?? []).map((m) => ({
        ...m,
        url: urls[m.thumbnail_file_path] ?? null,
        favorite: favoriteIds.has(m.id),
      }));
    },
  });


  const { data: feedback } = useQuery({
    queryKey: ["admin", "album-feedback", albumId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("album_feedback")
        .select("id, rating, message, status, created_at, updated_at")
        .eq("album_id", albumId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const feedbackStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "new" | "read" | "archived" }) => {
      const { error } = await supabase.from("album_feedback").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "album-feedback", albumId] }),
    onError: () => toast.error("Feedback-ul nu a putut fi actualizat."),
  });

  const update = useMutation({
    mutationFn: async (patch: {
      title?: string;
      description?: string | null;
      status?: string;
      allow_downloads?: boolean;
      watermark_enabled?: boolean;
      watermark_text?: string;
      watermark_opacity?: number;
      watermark_position?: string;
      selection_enabled?: boolean;
      selection_limit?: number | null;
      physical_album_enabled?: boolean;
    }) => {
      const { error } = await supabase.from("albums").update(patch).eq("id", albumId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "album", albumId] });
      toast.success("Album actualizat");
    },
    onError: () => toast.error("Albumul nu a putut fi actualizat"),
  });

  const accessCodeMutation = useMutation({
    mutationFn: (enabled: boolean) => setAlbumAccessCode({ data: { albumId, enabled } }),
    onSuccess: (result) => {
      setNewAccessCode(result.code);
      queryClient.invalidateQueries({ queryKey: ["admin", "album", albumId] });
      toast.success(result.enabled ? "Codul de acces a fost generat. Copiază-l acum." : "Solicitarea codului de acces a fost dezactivată.");
    },
    onError: () => toast.error("Setarea codului de acces nu a putut fi actualizată."),
  });

  const savePassword = useMutation({
    mutationFn: (value: string | null) =>
      setAlbumPassword({ data: { albumId, password: value } }),
    onSuccess: () => {
      setPassword("");
      queryClient.invalidateQueries({ queryKey: ["admin", "album", albumId] });
      toast.success("Accesul la album a fost actualizat");
    },
    onError: () => toast.error("Parola trebuie să aibă cel puțin 4 caractere"),
  });

  const removePhoto = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("media").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "album-media", albumId] });
      toast.success("Fotografia a fost eliminată");
    },
    onError: () => toast.error("Fotografia nu a putut fi eliminată"),
  });

  const removeAlbum = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("albums").delete().eq("id", albumId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Album șters");
      if (album?.event_id) navigate({ to: "/admin/events/$eventId", params: { eventId: album.event_id } });
      else navigate({ to: "/admin" });
    },
    onError: () => toast.error("Șterge mai întâi fotografiile acestuia"),
  });

  const visiblePhotos = showSelectedOnly ? (photos ?? []).filter((p) => p.favorite) : (photos ?? []);

  const fetchAccessTerms = useServerFn(accessTermsAdminGet);
  const saveAccessDraft = useServerFn(accessTermsSaveDraft);
  const publishAccessTerms = useServerFn(accessTermsPublish);
  const setAccessTermsEnabled = useServerFn(accessTermsSetEnabled);
  const revokeAccessSession = useServerFn(accessTermsRevokeSession);
  const revokeAlbumSessions = useServerFn(accessTermsRevokeAlbumSessions);
  const verifyAccessHistory = useServerFn(accessTermsVerifyHistory);
  const withdrawAccessTerms = useServerFn(accessTermsWithdrawCurrent);
  const reactivateAccessTerms = useServerFn(accessTermsReactivateVersion);
  const [generalTermsBody, setGeneralTermsBody] = useState("");
  const [albumTermsBody, setAlbumTermsBody] = useState("");
  const [termsReason, setTermsReason] = useState("");
  const [integrityResult, setIntegrityResult] = useState<{is_valid:boolean;checked_count:number;first_invalid_id:number|null}|null>(null);
  const [previewTerm, setPreviewTerm] = useState<{body:string;scope:string;version:number}|null>(null);
  const [historyFilter, setHistoryFilter] = useState("all");
  const { data: accessTerms } = useQuery({ queryKey:["admin","album-access-terms",albumId], queryFn:()=>fetchAccessTerms({data:{albumId}}) });
  const refreshAccessTerms = () => { void queryClient.invalidateQueries({queryKey:["admin","album-access-terms",albumId]}); };
  const saveTermsMutation = useMutation({
    mutationFn:(v:{scope:"general"|"album";body:string})=>saveAccessDraft({data:{...v,...(v.scope==="album"?{albumId}:{})}}),
    onSuccess:(_r,v)=>{toast.success("Ciorna a fost salvată.");if(v.scope==="general")setGeneralTermsBody("");else setAlbumTermsBody("");refreshAccessTerms();},
    onError:(e)=>toast.error(e instanceof Error?e.message:"Nu am putut salva ciorna."),
  });
  const publishTermsMutation = useMutation({
    mutationFn:(versionId:string)=>publishAccessTerms({data:{versionId,reason:termsReason}}),
    onSuccess:()=>{setTermsReason("");toast.success("Versiunea a fost publicată.");refreshAccessTerms();},
    onError:(e)=>toast.error(e instanceof Error?e.message:"Publicarea a eșuat."),
  });
  const setTermsEnabledMutation = useMutation({
    mutationFn:(v:{scope:"global"|"album";enabled:boolean})=>setAccessTermsEnabled({data:{...v,...(v.scope==="album"?{albumId}:{}),reason:termsReason}}),
    onSuccess:()=>{setTermsReason("");toast.success("Setarea condițiilor a fost actualizată.");refreshAccessTerms();},
    onError:(e)=>toast.error(e instanceof Error?e.message:"Setarea nu a putut fi actualizată."),
  });
  const withdrawTermsMutation = useMutation({
    mutationFn:(v:{scope:"global"|"album"})=>withdrawAccessTerms({data:{...v,...(v.scope==="album"?{albumId}:{}),reason:termsReason}}),
    onSuccess:()=>{setTermsReason("");toast.success("Versiunea activă a fost retrasă.");refreshAccessTerms();},
    onError:(e)=>toast.error(e instanceof Error?e.message:"Retragerea a eșuat."),
  });
  const reactivateTermsMutation = useMutation({
    mutationFn:(versionId:string)=>reactivateAccessTerms({data:{versionId,reason:termsReason}}),
    onSuccess:()=>{setTermsReason("");toast.success("Versiunea a fost reactivată ca versiune nouă.");refreshAccessTerms();},
    onError:(e)=>toast.error(e instanceof Error?e.message:"Reactivarea a eșuat."),
  });
  const verifyHistoryMutation = useMutation({
    mutationFn:()=>verifyAccessHistory({data:{albumId}}),
    onSuccess:(result)=>{setIntegrityResult(result);toast[result.is_valid?"success":"error"](result.is_valid?"Integritatea istoricului este validă.":"A fost detectată o anomalie în istoric.");},
    onError:(e)=>toast.error(e instanceof Error?e.message:"Verificarea a eșuat."),
  });
  const revokeOneMutation = useMutation({
    mutationFn:(sessionId:string)=>revokeAccessSession({data:{sessionId,reason:termsReason}}),
    onSuccess:()=>{setTermsReason("");toast.success("Sesiunea a fost revocată.");refreshAccessTerms();},
    onError:(e)=>toast.error(e instanceof Error?e.message:"Revocarea a eșuat."),
  });
  const revokeAllMutation = useMutation({
    mutationFn:()=>revokeAlbumSessions({data:{albumId,reason:termsReason}}),
    onSuccess:(result)=>{setTermsReason("");toast.success("Sesiuni revocate: "+result.revokedCount);refreshAccessTerms();},
    onError:(e)=>toast.error(e instanceof Error?e.message:"Revocarea a eșuat."),
  });


  return (
    <AdminShell>
      <PageTitle
        title={album?.title ?? "Album"}
        subtitle={(album?.events as { title: string } | null)?.title ?? ""}
      />


      <section className="mt-6 space-y-6 rounded-3xl border border-border/70 bg-card p-6 shadow-sm">
        <div><p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Control acces</p><h2 className="mt-1 font-serif text-2xl font-light">Condiții de acces</h2><p className="mt-2 text-sm text-muted-foreground">Condițiile generale se aplică global; condițiile albumului sunt suplimentare. Publicarea solicită reconfirmare pentru versiunile noi.</p></div>
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-3 rounded-2xl border border-border/70 p-4"><h3 className="text-sm font-semibold">Condiții generale</h3><textarea value={generalTermsBody} onChange={(e)=>setGeneralTermsBody(e.target.value)} rows={7} maxLength={20000} placeholder="Scrie condițiile generale aplicabile albumelor…" className="w-full rounded-xl border border-input bg-background p-3 text-sm"/><Button disabled={!generalTermsBody.trim()||saveTermsMutation.isPending} onClick={()=>saveTermsMutation.mutate({scope:"general",body:generalTermsBody})}>Salvează ca ciornă</Button><p className="text-xs text-muted-foreground">Versiune activă: {accessTerms?.settings?.current_general_version_id ? accessTerms.generalVersions.find((v:any)=>v.id===accessTerms.settings.current_general_version_id)?.version_number ?? "—" : "Niciuna"}</p></div>
          <div className="space-y-3 rounded-2xl border border-border/70 p-4"><h3 className="text-sm font-semibold">Condiții suplimentare pentru acest album</h3><textarea value={albumTermsBody} onChange={(e)=>setAlbumTermsBody(e.target.value)} rows={7} maxLength={20000} placeholder="Condiții specifice acestui album (opțional)…" className="w-full rounded-xl border border-input bg-background p-3 text-sm"/><Button disabled={!albumTermsBody.trim()||saveTermsMutation.isPending} onClick={()=>saveTermsMutation.mutate({scope:"album",body:albumTermsBody})}>Salvează ca ciornă</Button><p className="text-xs text-muted-foreground">Versiune activă: {accessTerms?.albumSettings?.current_version_id ? accessTerms.albumVersions.find((v:any)=>v.id===accessTerms.albumSettings.current_version_id)?.version_number ?? "—" : "Niciuna"}</p></div>
        </div>
        <div className="space-y-2"><Label htmlFor="access-reason">Motiv obligatoriu pentru publicare, dezactivare sau revocare</Label><Input id="access-reason" value={termsReason} onChange={(e)=>setTermsReason(e.target.value)} placeholder="Ex.: actualizare condiții de descărcare" maxLength={1000}/><Button type="button" variant="outline" onClick={()=>{const general=accessTerms?.generalVersions?.find((v:any)=>v.id===accessTerms?.settings?.current_general_version_id);const specific=accessTerms?.albumVersions?.find((v:any)=>v.id===accessTerms?.albumSettings?.current_version_id);const body=[general?.body,specific?.body].filter(Boolean).join("\n\n");setPreviewTerm({body,scope:"combined",version:0});}}>Previzualizează pagina completă ca vizitator</Button></div>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" disabled={!termsReason.trim()||setTermsEnabledMutation.isPending||(!(accessTerms?.settings?.enabled??false)&&!accessTerms?.settings?.current_general_version_id)} onClick={()=>{const enabled=!(accessTerms?.settings?.enabled??false);if(!enabled&& !window.confirm("Dezactivezi condițiile generale pentru toate albumele?"))return;setTermsEnabledMutation.mutate({scope:"global",enabled});}}>{accessTerms?.settings?.enabled?"Dezactivează global":"Activează global"}</Button>
          <Button variant="outline" disabled={!termsReason.trim()||withdrawTermsMutation.isPending||!accessTerms?.settings?.enabled} onClick={()=>{if(window.confirm("Retragi versiunea generală activă?"))withdrawTermsMutation.mutate({scope:"global"});}}>Retrage versiunea generală</Button>
          <Button variant="outline" disabled={!termsReason.trim()||setTermsEnabledMutation.isPending||(!(accessTerms?.albumSettings?.enabled??false)&&!accessTerms?.albumSettings?.current_version_id)} onClick={()=>{const enabled=!(accessTerms?.albumSettings?.enabled??false);if(!enabled&&!window.confirm("Dezactivezi condițiile acestui album?"))return;setTermsEnabledMutation.mutate({scope:"album",enabled});}}>{accessTerms?.albumSettings?.enabled?"Dezactivează pentru album":"Activează pentru album"}</Button>
          <Button variant="outline" disabled={!termsReason.trim()||withdrawTermsMutation.isPending||!accessTerms?.albumSettings?.enabled} onClick={()=>{if(window.confirm("Retragi versiunea activă a albumului?"))withdrawTermsMutation.mutate({scope:"album"});}}>Retrage versiunea albumului</Button>
          <Button variant="outline" disabled={verifyHistoryMutation.isPending} onClick={()=>verifyHistoryMutation.mutate()}>Verifică integritatea istoricului</Button>
          <Button variant="destructive" disabled={!termsReason.trim()||revokeAllMutation.isPending} onClick={()=>{if(window.confirm("Revoci toate sesiunile active pentru acest album? Vizitatorii vor trebui să accepte din nou condițiile."))revokeAllMutation.mutate();}}>Revocă toate sesiunile</Button>
        </div>
        {integrityResult?<p className={integrityResult.is_valid?"text-sm text-emerald-600":"text-sm text-destructive"}>{integrityResult.is_valid?"Integritate validă · "+integrityResult.checked_count+" înregistrări verificate":"Integritate compromisă · prima anomalie: "+(integrityResult.first_invalid_id??"necunoscută")}</p>:null}
        <div className="grid gap-6 lg:grid-cols-2">
          <div><h3 className="mb-3 text-sm font-semibold">Versiuni generale</h3><div className="space-y-3">{(accessTerms?.generalVersions??[]).map((v:any)=><article key={v.id} className="rounded-xl border border-border/70 p-3"><div className="flex items-center justify-between gap-2"><strong className="text-sm">Versiunea {v.version_number}</strong><span className="text-xs text-muted-foreground">{v.status==="draft"?"Ciornă":v.id===accessTerms?.settings?.current_general_version_id?"Activă":"Publicată"}</span></div><p className="mt-1 text-xs text-muted-foreground">{v.reason||"Fără motiv"} · {v.published_at?new Date(v.published_at).toLocaleString():"Nepublicată"} · Admin: {v.published_by??v.created_by??"—"} · Acceptări: {(accessTerms?.generalSessions??[]).filter((s:any)=>s.general_version_id===v.id).length}</p><details className="mt-2"><summary className="cursor-pointer text-xs underline">Citește textul integral</summary><p className="mt-2 whitespace-pre-wrap text-sm">{v.body}</p></details><Button className="mt-2" size="sm" variant="outline" onClick={()=>setPreviewTerm({body:v.body,scope:v.scope,version:v.version_number})}>Previzualizează ca vizitator</Button>{v.status==="draft"?<Button className="mt-2" size="sm" disabled={!termsReason.trim()||publishTermsMutation.isPending} onClick={()=>publishTermsMutation.mutate(v.id)}>Publică versiunea</Button>:v.id!==accessTerms?.settings?.current_general_version_id?<Button className="mt-2" size="sm" variant="outline" disabled={!termsReason.trim()||reactivateTermsMutation.isPending} onClick={()=>reactivateTermsMutation.mutate(v.id)}>Reactivează ca versiune nouă</Button>:null}</article>)}</div></div>
          <div><h3 className="mb-3 text-sm font-semibold">Versiuni album</h3><div className="space-y-3">{(accessTerms?.albumVersions??[]).map((v:any)=><article key={v.id} className="rounded-xl border border-border/70 p-3"><div className="flex items-center justify-between gap-2"><strong className="text-sm">Versiunea {v.version_number}</strong><span className="text-xs text-muted-foreground">{v.status==="draft"?"Ciornă":v.id===accessTerms?.albumSettings?.current_version_id?"Activă":"Publicată"}</span></div><p className="mt-1 text-xs text-muted-foreground">{v.reason||"Fără motiv"} · {v.published_at?new Date(v.published_at).toLocaleString():"Nepublicată"} · Admin: {v.published_by??v.created_by??"—"} · Acceptări: {(accessTerms?.sessions??[]).filter((s:any)=>s.album_version_id===v.id).length}</p><details className="mt-2"><summary className="cursor-pointer text-xs underline">Citește textul integral</summary><p className="mt-2 whitespace-pre-wrap text-sm">{v.body}</p></details><Button className="mt-2" size="sm" variant="outline" onClick={()=>setPreviewTerm({body:v.body,scope:v.scope,version:v.version_number})}>Previzualizează ca vizitator</Button>{v.status==="draft"?<Button className="mt-2" size="sm" disabled={!termsReason.trim()||publishTermsMutation.isPending} onClick={()=>publishTermsMutation.mutate(v.id)}>Publică versiunea</Button>:v.id!==accessTerms?.albumSettings?.current_version_id?<Button className="mt-2" size="sm" variant="outline" disabled={!termsReason.trim()||reactivateTermsMutation.isPending} onClick={()=>reactivateTermsMutation.mutate(v.id)}>Reactivează ca versiune nouă</Button>:null}</article>)}</div></div>
        </div>
        <div className="mt-6"><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h3 className="text-sm font-semibold">Istoric acceptări și acțiuni administrative</h3><select value={historyFilter} onChange={(e)=>setHistoryFilter(e.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-xs"><option value="all">Toate evenimentele</option><option value="accepted">Acceptări</option><option value="refused">Refuzuri</option><option value="session_revoked">Revocări individuale</option><option value="album_sessions_revoked">Revocări globale</option><option value="terms_published">Publicări</option><option value="terms_withdrawn">Retrageri</option><option value="terms_reactivated">Reactivări</option><option value="feature_enabled">Activări</option><option value="feature_disabled">Dezactivări</option></select></div><div className="space-y-2">{(accessTerms?.history??[]).filter((entry:any)=>historyFilter==="all"||entry.event_type===historyFilter).map((entry:any)=><article key={entry.id} className="rounded-xl border border-border/70 p-3"><div className="flex items-center justify-between gap-3"><strong className="text-xs">{entry.event_type}</strong><span className="text-xs text-muted-foreground">{new Date(entry.occurred_at).toLocaleString()}</span></div><p className="mt-1 text-xs text-muted-foreground">{entry.reason||"Fără motiv"} · Actor: {entry.actor_user_id??"vizitator"}</p><p className="mt-1 break-all font-mono text-[10px] text-muted-foreground">SHA-256: {entry.record_hash}</p></article>)}</div></div>
        <div><div className="mb-3 flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">Sesiuni vizitatori</h3><span className="text-xs text-muted-foreground">{(accessTerms?.sessions??[]).filter((s:any)=>!s.revoked_at).length} active</span></div><div className="space-y-2">{(accessTerms?.sessions??[]).map((s:any)=><div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 p-3"><div><p className="font-mono text-xs">{s.id}</p><p className="text-xs text-muted-foreground">Acceptat: {new Date(s.accepted_at).toLocaleString()} · {s.revoked_at?"Revocată":"Activă"}</p><p className="text-xs text-muted-foreground">Versiuni: {s.general_version_id??"—"} / {s.album_version_id??"—"}</p>{s.revoked_at?<p className="text-xs text-muted-foreground">Revocată de: {s.revoked_by??"—"} · Motiv: {s.revocation_reason??"—"}</p>:null}</div>{!s.revoked_at?<Button size="sm" variant="destructive" disabled={!termsReason.trim()||revokeOneMutation.isPending} onClick={()=>{if(window.confirm("Revoci această sesiune?"))revokeOneMutation.mutate(s.id);}}>Revocă</Button>:null}</div>)}</div></div>
      </section>


      {previewTerm ? <div role="dialog" aria-modal="true" aria-label="Previzualizare condiții" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={()=>setPreviewTerm(null)}><div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-border bg-background p-6 shadow-2xl sm:p-9" onClick={(e)=>e.stopPropagation()}><p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Previzualizare vizitator · {previewTerm.scope==="combined"?"Condiții generale și suplimentare":previewTerm.scope==="general"?"Condiții generale":"Condiții album"} · v{previewTerm.version}</p><h2 className="mt-3 font-serif text-3xl font-light">Condiții de acces</h2><p className="mt-2 text-sm text-muted-foreground">Aceasta este o previzualizare. Nicio decizie și nicio sesiune nu vor fi înregistrate.</p><div className="mt-6 whitespace-pre-wrap text-sm leading-7">{previewTerm.body}</div><div className="mt-7 flex flex-wrap gap-3"><Button disabled>Accept condițiile</Button><Button disabled variant="outline">Refuz</Button><Button variant="ghost" onClick={()=>setPreviewTerm(null)}>Închide previzualizarea</Button></div></div></div>:null}

      <section className="overflow-hidden rounded-3xl border border-border/70 bg-card shadow-[0_18px_60px_-40px_hsl(var(--foreground)/0.25)]"><div className="border-b border-border/60 bg-muted/20 px-6 py-5"><p className="text-[10px] font-medium uppercase tracking-[0.24em] text-muted-foreground">Spațiul albumului</p><p className="mt-1 text-sm text-muted-foreground">Controlează livrarea, selecția, accesul și verificarea dintr-un singur loc.</p></div><div className="grid gap-6 p-6 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="status">Starea albumului</Label>
          <select
            id="status"
            value={album?.status ?? "draft"}
            onChange={(e) => update.mutate({ status: e.target.value })}
            className="flex h-10 w-full max-w-sm rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="draft">Ciornă</option>
            <option value="proofing">Verificare</option>
            <option value="approved">Aprobat</option>
            <option value="delivered">Livrat</option>
          </select>
          <p className="text-xs text-muted-foreground">
            Draft → Proofing → Approved → Delivered. You can change the status at any time.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="title">Titlu</Label>
          <Input
            id="title"
            key={album?.title}
            defaultValue={album?.title ?? ""}
            onBlur={(e) => e.target.value !== album?.title && update.mutate({ title: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="desc">Descriere</Label>
          <Input
            id="desc"
            key={album?.description}
            defaultValue={album?.description ?? ""}
            onBlur={(e) => update.mutate({ description: e.target.value })}
          />
        </div>
        <div className="flex items-center justify-between gap-4 sm:col-span-2">
          <div>
            <p className="text-sm">Permite descărcările</p>
            <p className="text-xs text-muted-foreground">
              Clients can save original files from this album.
            </p>
          </div>
          <Switch
            checked={album?.allow_downloads ?? false}
            onCheckedChange={(v) => update.mutate({ allow_downloads: v })}
          />
        </div>
      </div></section>

      <section className="mt-6 rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)]">
        <h2 className="text-xs uppercase tracking-[0.15em] text-muted-foreground">Cod de acces</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Când este activat, clientul trebuie să introducă acest cod înainte de a vedea fotografiile. Codul este generat o singură dată și nu poate fi recuperat din admin.
        </p>
        <div className="mt-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm">Solicită cod de acces</p>
            <p className="text-xs text-muted-foreground">Dezactivarea păstrează restul setărilor albumului.</p>
          </div>
          <Switch
            checked={album?.access_code_enabled ?? false}
            disabled={accessCodeMutation.isPending}
            onCheckedChange={(v) => { setNewAccessCode(null); accessCodeMutation.mutate(v); }}
          />
        </div>
        {newAccessCode ? (
          <div className="mt-4 rounded-xl border border-border bg-muted/30 p-4">
            <p className="text-xs text-muted-foreground">Cod nou — copiază-l și trimite-l clientului acum</p>
            <p className="mt-2 select-all font-mono text-xl tracking-[0.18em]">{newAccessCode}</p>
            <Button className="mt-3" type="button" variant="outline" onClick={() => {
              void navigator.clipboard.writeText(newAccessCode).then(() => toast.success("Cod copiat")).catch(() => toast.error("Nu am putut copia codul."));
            }}>Copiază codul</Button>
          </div>
        ) : null}
      </section>

      <section className="mt-6 rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)]">
        <h2 className="text-xs uppercase tracking-[0.15em] text-muted-foreground">Album fizic</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Activează previzualizarea și formularul de comandă numai pentru albumele în care dorești să oferi acest serviciu.
        </p>
        <div className="mt-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm">Permite previzualizarea albumului fizic</p>
            <p className="text-xs text-muted-foreground">Când este dezactivată, clientul nu vede butonul în galeria privată.</p>
          </div>
          <Switch
            checked={album?.physical_album_enabled ?? false}
            disabled={update.isPending}
            onCheckedChange={(v) => update.mutate({ physical_album_enabled: v })}
          />
        </div>
      </section>

      <section className="mt-10 rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)]">
        <h2 className="text-xs uppercase tracking-[0.15em] text-muted-foreground">Selecția clientului</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Let the client mark the photos they want you to deliver or retouch.
        </p>

        <div className="mt-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm">Permite selecția fotografiilor</p>
            <p className="text-xs text-muted-foreground">
              Selected photos are stored privately for this client and album.
            </p>
          </div>
          <Switch
            checked={album?.selection_enabled ?? true}
            onCheckedChange={(v) => update.mutate({ selection_enabled: v })}
          />
        </div>

        <div className="mt-5 max-w-sm space-y-2">
          <Label htmlFor="selection-limit">Limita selecției</Label>
          <Input
            id="selection-limit"
            type="number"
            min="1"
            placeholder="Nelimitat"
            value={album?.selection_limit ?? ""}
            onChange={(e) => {
              const value = e.target.value === "" ? null : Math.max(1, Number(e.target.value));
              update.mutate({ selection_limit: value });
            }}
            disabled={!(album?.selection_enabled ?? true)}
          />
          <p className="text-xs text-muted-foreground">Lasă gol pentru selecții nelimitate.</p>
        </div>
      </section>

      <section className="mt-10 rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)]">
        <h2 className="text-xs uppercase tracking-[0.15em] text-muted-foreground">Watermark</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Adds a visible studio mark over the client gallery and fullscreen preview. Originals and downloads stay clean.
        </p>

        <div className="mt-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm">Show watermark</p>
            <p className="text-xs text-muted-foreground">Useful for proofing before the final delivery.</p>
          </div>
          <Switch
            checked={album?.watermark_enabled ?? false}
            onCheckedChange={(v) => update.mutate({ watermark_enabled: v })}
          />
        </div>

        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="watermark-text">Watermark text</Label>
            <Input
              id="watermark-text"
              key={album?.watermark_text}
              defaultValue={album?.watermark_text ?? "Foto-Video Studio"}
              maxLength={80}
              onBlur={(e) => {
                const value = e.target.value.trim();
                if (value && value !== album?.watermark_text) update.mutate({ watermark_text: value });
              }}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="watermark-position">Position</Label>
            <select
              id="watermark-position"
              value={album?.watermark_position ?? "center"}
              onChange={(e) => update.mutate({ watermark_position: e.target.value })}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="top-left">Top left</option>
              <option value="top-right">Top right</option>
              <option value="center">Center</option>
              <option value="bottom-left">Bottom left</option>
              <option value="bottom-right">Bottom right</option>
            </select>
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="watermark-opacity">
              Opacity — {Math.round((album?.watermark_opacity ?? 0.28) * 100)}%
            </Label>
            <input
              id="watermark-opacity"
              type="range"
              min="5"
              max="80"
              step="1"
              value={Math.round((album?.watermark_opacity ?? 0.28) * 100)}
              onChange={(e) => update.mutate({ watermark_opacity: Number(e.target.value) / 100 })}
              className="w-full"
            />
            <p className="text-xs text-muted-foreground">5% is subtle; 80% is strong proofing.</p>
          </div>
        </div>
      </section>

      <section className="mt-10 rounded border border-border bg-card p-6">
        <h2 className="text-xs uppercase tracking-[0.15em] text-muted-foreground">Album password</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {album?.password_hash
            ? "Acest album solicită o parolă înainte de încărcarea fotografiilor."
            : "Acest album se deschide direct din linkul privat."}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Input
            className="max-w-xs"
            type="password"
            placeholder="Parolă nouă"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button
            size="sm"
            disabled={password.length < 4 || savePassword.isPending}
            onClick={() => savePassword.mutate(password)}
          >
            Set password
          </Button>
          {album?.password_hash ? (
            <Button size="sm" variant="outline" onClick={() => savePassword.mutate(null)}>
              Remove password
            </Button>
          ) : null}
        </div>
      </section>


      <section className="mt-10 rounded-3xl border border-border/70 bg-card p-6 shadow-[0_18px_60px_-45px_hsl(var(--foreground)/0.2)]">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Client feedback</p>
            <h2 className="mt-1 font-serif text-2xl font-light">Album reviews</h2>
          </div>
          <span className="text-xs text-muted-foreground">{feedback?.length ?? 0} review{feedback?.length === 1 ? "" : "s"}</span>
        </div>

        <div className="mt-6 space-y-4">
          {(feedback ?? []).map((item) => (
            <article key={item.id} className="rounded-2xl border border-border/60 bg-background/40 p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-1" aria-label={`${item.rating} out of 5 stars`}>
                    {Array.from({ length: 5 }, (_, i) => (
                      <span key={i} className="text-sm">{i < item.rating ? "★" : "☆"}</span>
                    ))}
                  </div>
                  {item.message ? <p className="mt-3 whitespace-pre-wrap text-sm leading-6">{item.message}</p> : <p className="mt-3 text-sm italic text-muted-foreground">No written comment.</p>}
                  <p className="mt-3 text-[11px] text-muted-foreground">
                    {new Date(item.updated_at ?? item.created_at).toLocaleString()}
                  </p>
                </div>
                <select
                  value={item.status}
                  onChange={(e) => feedbackStatus.mutate({ id: item.id, status: e.target.value as "new" | "read" | "archived" })}
                  className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                >
                  <option value="new">Nou</option>
                  <option value="read">Citit</option>
                  <option value="archived">Arhivat</option>
                </select>
              </div>
            </article>
          ))}
          {feedback?.length === 0 ? <p className="py-3 text-sm text-muted-foreground">No client feedback for this album yet.</p> : null}
        </div>
      </section>

      <section className="mt-12">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xs uppercase tracking-[0.15em] text-muted-foreground">
              Photos ({photos?.length ?? 0})
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {photos?.filter((p) => p.favorite).length ?? 0} selected by client
              {album?.selection_limit ? ` · limit ${album.selection_limit}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-4">
            {photos?.some((p) => p.favorite) ? (
              <button
                type="button"
                onClick={() => setShowSelectedOnly((v) => !v)}
                className="text-xs uppercase tracking-[0.15em] hover:underline"
              >
                {showSelectedOnly ? "Afișează toate" : "Afișează selecția"}
              </button>
            ) : null}
            <Link
              to="/admin/upload"
              search={{ albumId }}
              className="text-xs uppercase tracking-[0.15em] hover:underline"
            >
              Upload photos
            </Link>
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {visiblePhotos.map((p) => (
            <figure key={p.id} className="group relative overflow-hidden rounded-2xl bg-muted shadow-sm ring-1 ring-border/60">
              {p.url ? (
                <img
                  src={p.url}
                  alt={p.filename}
                  loading="lazy"
                  className="aspect-square w-full object-cover transition duration-700 group-hover:scale-[1.04]"
                />
              ) : (
                <div className="aspect-square w-full" />
              )}
              {p.favorite ? (
                <span className="absolute left-2 top-2 rounded bg-background/85 px-1.5 py-0.5 text-[10px] uppercase tracking-wider">
                  Selected
                </span>
              ) : null}
              <button
                onClick={() => removePhoto.mutate(p.id)}
                className="absolute right-2 top-2 rounded bg-background/85 px-2 py-0.5 text-[10px] uppercase tracking-wider opacity-0 transition group-hover:opacity-100"
              >
                Remove
              </button>
            </figure>
          ))}
        </div>
        {visiblePhotos.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            {showSelectedOnly ? "Nu a fost selectată nicio fotografie încă." : "Nicio fotografie în acest album încă."}
          </p>
        ) : null}
      </section>

      <Button
        variant="ghost"
        size="sm"
        className="mt-10 text-destructive"
        onClick={() => removeAlbum.mutate()}
      >
        Delete album
      </Button>
    </AdminShell>
  );
}
