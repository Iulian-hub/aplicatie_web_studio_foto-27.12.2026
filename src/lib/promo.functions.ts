import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const promoCodeInput = z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9_-]+$/);

function normalizeCode(value: string) {
  return value.trim().toUpperCase();
}

/** Public validation returns only safe display fields; no admin metadata is exposed. */
export const validatePublicPromoCode = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ code: promoCodeInput }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const code = normalizeCode(data.code);
    const db: any = supabaseAdmin as any;
    const { data: promo, error } = await db
      .from("promo_codes")
      .select("code, discount_type, discount_value, currency, max_uses, usage_count, starts_at, expires_at, active")
      .eq("code", code)
      .maybeSingle();

    if (error || !promo) return { valid: false as const, message: "Cod promoțional invalid." };
    const now = Date.now();
    if (!promo.active ||
      (promo.starts_at && new Date(promo.starts_at).getTime() > now) ||
      (promo.expires_at && new Date(promo.expires_at).getTime() <= now) ||
      (promo.max_uses !== null && promo.usage_count >= promo.max_uses)) {
      return { valid: false as const, message: "Codul promoțional este expirat sau nu mai poate fi folosit." };
    }

    return {
      valid: true as const,
      code: promo.code,
      discountType: promo.discount_type as "percent" | "fixed",
      discountValue: Number(promo.discount_value),
      currency: promo.currency as "RON" | "EUR" | "USD",
    };
  });

const bookingInput = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(40).optional().default(""),
  serviceType: z.string().trim().min(2).max(120),
  preferredDate: z.string().nullable().optional(),
  preferredTime: z.string().trim().max(40).optional().default(""),
  message: z.string().max(2000).optional().default(""),
  promoCode: z.string().trim().max(40).optional().default(""),
});

/** Server-side booking submission revalidates and redeems a promo atomically in PostgreSQL. */
export const submitPublicBooking = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => bookingInput.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const code = normalizeCode(data.promoCode);
    // Keep ordinary booking submissions compatible with the existing schema.
    // Promo-code submissions use the transactional RPC introduced by the migration.
    if (!code) {
      const { data: booking, error } = await db.from("booking_requests").insert({
        name: data.name,
        email: data.email.trim().toLowerCase(),
        phone: data.phone || null,
        service_type: data.serviceType,
        preferred_date: data.preferredDate || null,
        preferred_time: data.preferredTime || null,
        message: data.message || "",
      }).select("id").single();
      if (error || !booking?.id) {
        throw new Error("Solicitarea nu a putut fi înregistrată. Verifică datele și încearcă din nou.");
      }
      return { ok: true as const, bookingId: booking.id };
    }

    const { data: bookingId, error } = await db.rpc("create_booking_request_with_promo", {
      p_name: data.name,
      p_email: data.email,
      p_phone: data.phone || null,
      p_service_type: data.serviceType,
      p_preferred_date: data.preferredDate || null,
      p_preferred_time: data.preferredTime || null,
      p_message: data.message || "",
      p_promo_code: code,
    });
    if (error || !bookingId) {
      const message = typeof error?.message === "string" ? error.message : "";
      if (message.includes("Codul promoțional")) {
        throw new Error("Codul promoțional nu mai este valabil. Verifică-l și încearcă din nou.");
      }
      throw new Error("Solicitarea nu a putut fi înregistrată. Verifică datele și încearcă din nou.");
    }
    return { ok: true as const, bookingId };
  });
