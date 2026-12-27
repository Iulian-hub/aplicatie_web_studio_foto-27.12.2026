import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowUpRight, Camera, CheckCircle2, Handshake } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { submitPartnerApplication } from "@/lib/collaboration.functions";

export const Route = createFileRoute("/cariere")({
  head: () => ({ meta: [
    { title: "Cariere și colaborări — Tehno-Boot Studio" },
    { name: "description", content: "Devino colaborator Tehno-Boot Studio și primește comision pentru recomandările eligibile." },
    { name: "robots", content: "index,follow" },
  ] }),
  component: CareersPage,
});

function CareersPage() {
  const submit = useServerFn(submitPartnerApplication);
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", experience: "", motivation: "" });
  const mutation = useMutation({
    mutationFn: () => submit({ data: form }),
    onSuccess: () => { setForm({ fullName: "", email: "", phone: "", experience: "", motivation: "" }); toast.success("Cererea a fost trimisă. Îți vom răspunde după analiză."); },
    onError: (error: Error) => toast.error(error.message),
  });
  return <main className="min-h-screen bg-background text-foreground">
    <header className="border-b border-border/70 px-5 py-5 sm:px-8"><div className="mx-auto flex max-w-7xl items-center justify-between"><a href="/" className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-full border border-border"><Camera className="size-4"/></span><span className="wordmark text-sm">Tehno-Boot Studio</span></a><a href="/" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5"/> Înapoi</a></div></header>
    <section className="mx-auto grid max-w-7xl gap-12 px-5 py-14 sm:px-8 sm:py-24 lg:grid-cols-[1fr_0.8fr]">
      <div><p className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">Cariere · Colaborări independente</p><h1 className="mt-5 max-w-2xl font-serif text-5xl font-light leading-[1.03] tracking-tight sm:text-7xl">Recomandă povești. Câștigă împreună cu noi.</h1><p className="mt-6 max-w-xl text-base leading-7 text-muted-foreground">Căutăm persoane și profesioniști care pot recomanda clienți pentru ședințe foto, evenimente și produse foto-video. Pentru recomandările eligibile, comisionul se stabilește în scris și se înregistrează după confirmarea plății clientului.</p>
      <div className="mt-9 grid gap-4 sm:grid-cols-2"><article className="rounded-2xl border border-border/70 bg-card p-5"><Handshake className="size-5"/><h2 className="mt-4 font-serif text-2xl font-light">Colaborare flexibilă</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Colaborezi independent, fără program fix, cu termeni agreați înainte de începerea activității.</p></article><article className="rounded-2xl border border-border/70 bg-card p-5"><CheckCircle2 className="size-5"/><h2 className="mt-4 font-serif text-2xl font-light">Comisioane transparente</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Urmărești în portal comisioanele înregistrate, aprobate și achitate.</p></article></div>
      <p className="mt-7 text-xs leading-5 text-muted-foreground">Trimiterea formularului nu garantează acceptarea colaborării sau un venit. Comisionul, criteriile de eligibilitate și termenul de plată se confirmă separat, în scris.</p></div>
      <section className="rounded-3xl border border-border/70 bg-card p-6 sm:p-8"><p className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Aplică pentru colaborare</p><h2 className="mt-3 font-serif text-3xl font-light">Hai să discutăm.</h2><form className="mt-7 space-y-4" onSubmit={e=>{e.preventDefault();mutation.mutate();}}><div className="space-y-1.5"><Label>Nume complet</Label><Input required autoComplete="name" maxLength={160} value={form.fullName} onChange={e=>setForm({...form,fullName:e.target.value})}/></div><div className="space-y-1.5"><Label>E-mail</Label><Input required type="email" autoComplete="email" maxLength={254} value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></div><div className="space-y-1.5"><Label>Telefon (opțional)</Label><Input type="tel" autoComplete="tel" maxLength={40} value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></div><div className="space-y-1.5"><Label>Experiență / domeniu de activitate</Label><Textarea rows={3} maxLength={2000} value={form.experience} onChange={e=>setForm({...form,experience:e.target.value})} placeholder="Ex.: organizare evenimente, servicii pentru nunți, recomandări locale…"/></div><div className="space-y-1.5"><Label>De ce vrei să colaborăm?</Label><Textarea rows={3} maxLength={2000} value={form.motivation} onChange={e=>setForm({...form,motivation:e.target.value})}/></div><Button className="w-full" type="submit" disabled={mutation.isPending}>{mutation.isPending?"Se trimite…":"Trimite cererea"} <ArrowUpRight className="ml-2 size-4"/></Button><p className="text-xs leading-5 text-muted-foreground">Datele sunt folosite pentru a evalua cererea și a lua legătura cu tine.</p></form></section>
    </section><footer className="border-t border-border/70 px-5 py-8 text-center text-xs text-muted-foreground">Tehno-Boot Studio · Colaborări independente</footer>
  </main>;
}
