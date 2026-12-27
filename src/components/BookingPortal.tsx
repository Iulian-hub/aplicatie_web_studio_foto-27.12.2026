import { useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { submitPublicBooking, validatePublicPromoCode } from "@/lib/promo.functions";

type PromoResult =
  | { valid: true; code: string; discountType: "percent" | "fixed"; discountValue: number; currency: "RON" | "EUR" | "USD" }
  | { valid: false; message: string };

function formatDiscount(promo: Extract<PromoResult, { valid: true }>) {
  return promo.discountType === "percent"
    ? `${promo.discountValue}% reducere`
    : `${promo.discountValue.toLocaleString("ro-RO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${promo.currency} reducere`;
}

const emptyForm = {
  name: "",
  email: "",
  phone: "",
  serviceType: "Ședință foto",
  preferredDate: "",
  preferredTime: "",
  message: "",
  promoCode: "",
};

export function BookingPortal() {
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [checkingPromo, setCheckingPromo] = useState(false);
  const [promoResult, setPromoResult] = useState<PromoResult | null>(null);
  const [sent, setSent] = useState(false);
  const submitBooking = useServerFn(submitPublicBooking);
  const validatePromo = useServerFn(validatePublicPromoCode);

  const update = (key: keyof typeof form, value: string) => {
    setForm((old) => ({ ...old, [key]: value }));
    if (key === "promoCode") setPromoResult(null);
  };

  async function checkPromo() {
    const code = form.promoCode.trim();
    if (!code) {
      setPromoResult({ valid: false, message: "Introdu codul promoțional." });
      return;
    }
    setCheckingPromo(true);
    try {
      setPromoResult(await validatePromo({ data: { code } }));
    } catch {
      setPromoResult({ valid: false, message: "Codul nu a putut fi verificat acum. Încearcă din nou." });
    } finally {
      setCheckingPromo(false);
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      await submitBooking({
        data: {
          ...form,
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          message: form.message.trim(),
          promoCode: form.promoCode.trim(),
          preferredDate: form.preferredDate || null,
        },
      });
      setSent(true);
      toast.success("Solicitarea a fost trimisă.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Solicitarea nu a putut fi trimisă. Încearcă din nou mai târziu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="programare" className="w-full max-w-2xl rounded-3xl border border-border/70 bg-card p-6 text-left shadow-sm sm:p-8">
      <p className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Tehno — Boot Studio</p>
      <h2 className="mt-2 font-serif text-3xl font-light">Solicită o programare</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">Trimite detaliile ședinței dorite. Data și ora sunt preferințe, iar programarea devine confirmată numai după răspunsul studioului.</p>
      {sent ? (
        <div className="mt-6 rounded-2xl border border-border bg-background p-5">
          <h3 className="font-medium">Solicitarea a fost înregistrată</h3>
          <p className="mt-2 text-sm text-muted-foreground">Mulțumim! Studioul va reveni pentru confirmarea disponibilității.</p>
          {form.promoCode.trim() ? <p className="mt-2 text-sm">Cod promoțional transmis: <strong>{form.promoCode.trim().toUpperCase()}</strong></p> : null}
          <Button className="mt-4" variant="outline" onClick={() => { setSent(false); setForm(emptyForm); setPromoResult(null); }}>Trimite altă solicitare</Button>
        </div>
      ) : (
        <form className="mt-6 grid gap-4 sm:grid-cols-2" onSubmit={submit}>
          <div className="space-y-2">
            <Label htmlFor="booking-name">Nume complet</Label>
            <Input id="booking-name" required minLength={2} maxLength={120} autoComplete="name" value={form.name} onChange={e => update("name", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="booking-email">E-mail</Label>
            <Input id="booking-email" required type="email" maxLength={254} autoComplete="email" value={form.email} onChange={e => update("email", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="booking-phone">Telefon (opțional)</Label>
            <Input id="booking-phone" type="tel" maxLength={40} autoComplete="tel" value={form.phone} onChange={e => update("phone", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="booking-service">Tipul serviciului</Label>
            <select id="booking-service" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.serviceType} onChange={e => update("serviceType", e.target.value)}>
              <option>Ședință foto</option><option>Fotografie de eveniment</option><option>Videografie de eveniment</option><option>Foto-video</option><option>Portret / familie</option><option>Alt serviciu</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="booking-date">Data preferată</Label>
            <Input id="booking-date" type="date" min={new Date().toISOString().slice(0, 10)} value={form.preferredDate} onChange={e => update("preferredDate", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="booking-time">Interval preferat</Label>
            <select id="booking-time" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.preferredTime} onChange={e => update("preferredTime", e.target.value)}>
              <option value="">Flexibil</option><option>09:00–12:00</option><option>12:00–15:00</option><option>15:00–18:00</option><option>18:00–21:00</option>
            </select>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="booking-promo">Cod promoțional (opțional)</Label>
            <div className="flex gap-2">
              <Input id="booking-promo" maxLength={40} autoCapitalize="characters" autoComplete="off" placeholder="Ex. BUNVENIT10" value={form.promoCode} onChange={e => update("promoCode", e.target.value)} />
              <Button type="button" variant="outline" disabled={checkingPromo || !form.promoCode.trim()} onClick={checkPromo} className="shrink-0">
                {checkingPromo ? "Se verifică…" : "Verifică"}
              </Button>
            </div>
            {promoResult ? (
              <p role="status" aria-live="polite" className={promoResult.valid ? "text-sm text-green-700 dark:text-green-400" : "text-sm text-destructive"}>
                {promoResult.valid ? `Cod valid: ${formatDiscount(promoResult)}. Reducerea va fi verificată din nou la trimiterea solicitării.` : promoResult.message}
              </p>
            ) : <p className="text-xs text-muted-foreground">Codurile valide sunt înregistrate împreună cu solicitarea și verificate din nou la trimitere.</p>}
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="booking-message">Detalii suplimentare</Label>
            <Textarea id="booking-message" maxLength={2000} rows={4} placeholder="Locație, durata, tipul evenimentului, cerințe…" value={form.message} onChange={e => update("message", e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={busy} className="w-full sm:w-auto">{busy ? "Se trimite…" : "Trimite solicitarea"}</Button>
          </div>
        </form>
      )}
    </section>
  );
}
