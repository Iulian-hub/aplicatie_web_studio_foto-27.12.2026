import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, ShieldX, Search } from "lucide-react";
import { publicVerifyPaymentCertificate } from "@/lib/payments.functions";

export const Route=createFileRoute("/verify-certificate/$code")({
  head:()=>({meta:[{title:"Verificare adeverință — TehnoBootStudio"},{name:"robots",content:"noindex,nofollow"}]}),
  component:VerifyPaymentCertificate,
});

function VerifyPaymentCertificate(){
  const {code}=Route.useParams();const verify=useServerFn(publicVerifyPaymentCertificate);
  const {data,isLoading,error}=useQuery({queryKey:["public-certificate-verification",code],queryFn:()=>verify({data:{code}}),retry:false,staleTime:30_000});
  return <main className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-12">
    <section className="w-full max-w-xl rounded-2xl border border-border bg-card p-7 text-center shadow-sm">
      <div className="mb-5 text-xs font-semibold tracking-[0.25em] text-muted-foreground">TEHNOBOOTSTUDIO</div>
      {isLoading?<><Search className="mx-auto mb-4 size-10 text-muted-foreground"/><h1 className="font-serif text-2xl">Se verifică documentul…</h1></>:null}
      {error?<><ShieldX className="mx-auto mb-4 size-12 text-destructive"/><h1 className="font-serif text-2xl">Verificare indisponibilă</h1><p className="mt-3 text-sm text-muted-foreground">Nu am putut verifica documentul în acest moment. Încearcă din nou mai târziu.</p></>:null}
      {data&&!data.found?<><ShieldX className="mx-auto mb-4 size-12 text-destructive"/><h1 className="font-serif text-2xl">Document neverificat</h1><p className="mt-3 text-sm text-muted-foreground">Codul de verificare nu corespunde unei adeverințe înregistrate.</p></>:null}
      {data?.found?<><div className="mb-4 flex justify-center"><div className={data.status==="issued"?"rounded-full bg-emerald-100 p-3 text-emerald-700":"rounded-full bg-red-100 p-3 text-red-700"}>{data.status==="issued"?<ShieldCheck className="size-9"/>:<ShieldX className="size-9"/>}</div></div><h1 className="font-serif text-2xl">{data.status==="issued"?"Adeverință validă":"Adeverință anulată"}</h1><p className="mt-5 text-sm text-muted-foreground">Număr document</p><p className="mt-1 text-2xl font-semibold">{data.certificateNumber}</p><p className="mt-4 text-sm text-muted-foreground">Data emiterii</p><p className="mt-1">{new Date(data.issuedAt).toLocaleDateString("ro-RO")}</p><p className="mt-6 text-xs text-muted-foreground">Această pagină confirmă doar numărul, data emiterii și starea documentului. Nu afișează date despre client, plăți sau servicii.</p></>:null}
    </section>
  </main>;
}
