import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Users, BookOpen } from "lucide-react";
import { AdminShell, PageTitle } from "@/components/AdminShell";
import { adminGetPublicInquiries, adminUpdatePublicInquiry } from "@/lib/collaboration.functions";

export const Route = createFileRoute("/_authenticated/admin/inquiries")({
  head: () => ({ meta: [{ title: "Solicitări — TehnoBootStudio" }, { name: "robots", content: "noindex" }] }),
  component: InquiryManagement,
});
function InquiryManagement() {
  const qc = useQueryClient();
  const fetch = useServerFn(adminGetPublicInquiries);
  const update = useServerFn(adminUpdatePublicInquiry);
  const { data, isLoading, error } = useQuery({ queryKey: ["admin", "public-inquiries"], queryFn: () => fetch() });
  const mutation = useMutation({
    mutationFn: (input: { kind: "application" | "album"; inquiryId: string; status: string }) => update({ data: input }),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["admin", "public-inquiries"] }); toast.success("Status actualizat."); },
    onError: (e: Error) => toast.error(e.message),
  });
  return <AdminShell><PageTitle title="Solicitări primite" subtitle="Cereri de colaborare și solicitări de ofertă pentru albume foto."/>
    {isLoading ? <p className="text-sm text-muted-foreground">Se încarcă solicitările…</p> : null}
    {error ? <p className="text-sm text-destructive">{error instanceof Error ? error.message : "Solicitările nu sunt disponibile."}</p> : null}
    <section className="mb-8 rounded-3xl border border-border/70 bg-card p-5 sm:p-7"><div className="mb-5 flex items-center gap-3"><Users className="size-5"/><h2 className="font-serif text-2xl font-light">Cereri de colaborare</h2><span className="ml-auto rounded-full bg-muted px-3 py-1 text-xs">{data?.applications.length ?? 0}</span></div>
      <div className="space-y-4">{(data?.applications ?? []).map((item: any) => <article key={item.id} className="rounded-2xl border border-border/70 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-medium">{item.full_name}</h3><p className="mt-1 text-sm"><a className="underline underline-offset-4" href={"mailto:" + item.email}>{item.email}</a>{item.phone ? " · " + item.phone : ""}</p><p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{item.experience || "Nu a fost completată experiența."}</p>{item.motivation ? <p className="mt-2 whitespace-pre-wrap text-sm">{item.motivation}</p> : null}<p className="mt-3 text-xs text-muted-foreground">{new Date(item.created_at).toLocaleString("ro-RO")}</p></div><select aria-label="Status cerere colaborare" value={item.status} onChange={e => mutation.mutate({ kind: "application", inquiryId: item.id, status: e.target.value })} className="h-9 rounded-md border border-input bg-background px-2 text-xs"><option value="new">Nouă</option><option value="reviewing">În analiză</option><option value="accepted">Acceptată</option><option value="declined">Respinsă</option></select></div></article>)}</div>
      {!isLoading && (data?.applications ?? []).length === 0 ? <p className="rounded-2xl border border-dashed p-7 text-center text-sm text-muted-foreground">Nu există cereri de colaborare.</p> : null}
    </section>
    <section className="rounded-3xl border border-border/70 bg-card p-5 sm:p-7"><div className="mb-5 flex items-center gap-3"><BookOpen className="size-5"/><h2 className="font-serif text-2xl font-light">Solicitări pentru albume fizice</h2><span className="ml-auto rounded-full bg-muted px-3 py-1 text-xs">{data?.albums.length ?? 0}</span></div>
      <div className="space-y-4">{(data?.albums ?? []).map((item: any) => <article key={item.id} className="rounded-2xl border border-border/70 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-medium">{item.full_name} · {item.album_type}</h3><p className="mt-1 text-sm"><a className="underline underline-offset-4" href={"mailto:" + item.email}>{item.email}</a>{item.phone ? " · " + item.phone : ""} · {item.quantity} exemplare</p>{item.customization ? <p className="mt-3 whitespace-pre-wrap text-sm">{item.customization}</p> : null}{item.notes ? <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{item.notes}</p> : null}<p className="mt-3 text-xs text-muted-foreground">{new Date(item.created_at).toLocaleString("ro-RO")}</p></div><select aria-label="Status solicitare album" value={item.status} onChange={e => mutation.mutate({ kind: "album", inquiryId: item.id, status: e.target.value })} className="h-9 rounded-md border border-input bg-background px-2 text-xs"><option value="new">Nouă</option><option value="quoted">Ofertă trimisă</option><option value="accepted">Acceptată</option><option value="closed">Închisă</option></select></div></article>)}</div>
      {!isLoading && (data?.albums ?? []).length === 0 ? <p className="rounded-2xl border border-dashed p-7 text-center text-sm text-muted-foreground">Nu există solicitări pentru albume.</p> : null}
    </section>
  </AdminShell>;
}
