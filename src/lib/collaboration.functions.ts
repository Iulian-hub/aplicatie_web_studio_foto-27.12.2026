import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type Context = { userId: string; supabase: any };
async function adminDb() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}
async function assertRole(c: Context, role: "admin" | "partner") {
  const { data, error } = await c.supabase.rpc("has_role", { _user_id: c.userId, _role: role });
  if (error || data !== true) throw new Error("Nu ai permisiunea necesară.");
}
async function assertActivePartner(c: Context) {
  await assertRole(c, "partner");
  const { data, error } = await c.supabase.from("partner_profiles").select("status").eq("user_id", c.userId).maybeSingle();
  if (error || data?.status !== "active") throw new Error("Contul de partener nu este activ.");
}

export const getPartnerEarnings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const c = context as unknown as Context;
    await assertActivePartner(c);
    const { data, error } = await c.supabase.from("partner_commissions")
      .select("id,description,amount,currency,status,earned_at,paid_at")
      .eq("partner_id", c.userId).order("earned_at", { ascending: false });
    if (error) throw new Error("Veniturile nu au putut fi încărcate.");
    const commissions = data ?? [];
    const sum = (statuses: string[]) => commissions
      .filter((item: any) => statuses.includes(item.status))
      .reduce((total: number, item: any) => total + Number(item.amount), 0);
    const monthly = new Map<string, number>();
    for (const item of commissions) {
      const month = String(item.earned_at).slice(0, 7);
      monthly.set(month, (monthly.get(month) ?? 0) + Number(item.amount));
    }
    const trend = Array.from({ length: 6 }, (_, index) => {
      const date = new Date();
      date.setDate(1);
      date.setMonth(date.getMonth() - (5 - index));
      const key = date.toISOString().slice(0, 7);
      return { month: key, amount: monthly.get(key) ?? 0 };
    });
    return {
      commissions,
      totals: { pending: sum(["pending"]), approved: sum(["approved"]), paid: sum(["paid"]), all: sum(["pending", "approved", "paid"]), currency: commissions[0]?.currency ?? "RON" },
      trend,
    };
  });

export const submitPartnerApplication = createServerFn({ method: "POST" })
  .inputValidator((value: unknown) => z.object({
    fullName: z.string().trim().min(2).max(160), email: z.string().trim().email().max(254),
    phone: z.string().trim().max(40).default(""), experience: z.string().trim().max(2000).default(""),
    motivation: z.string().trim().max(2000).default(""),
  }).parse(value))
  .handler(async ({ data }) => {
    const db = await adminDb();
    const { error } = await db.from("partner_applications").insert({
      full_name: data.fullName, email: data.email, phone: data.phone, experience: data.experience, motivation: data.motivation,
    });
    if (error) throw new Error("Cererea nu a putut fi trimisă. Încearcă din nou.");
    return { success: true };
  });

export const submitAlbumProductInquiry = createServerFn({ method: "POST" })
  .inputValidator((value: unknown) => z.object({
    fullName: z.string().trim().min(2).max(160), email: z.string().trim().email().max(254),
    phone: z.string().trim().max(40).default(""), albumType: z.string().trim().min(1).max(120),
    quantity: z.coerce.number().int().min(1).max(100), customization: z.string().trim().max(2000).default(""),
    notes: z.string().trim().max(2000).default(""),
  }).parse(value))
  .handler(async ({ data }) => {
    const db = await adminDb();
    const { error } = await db.from("album_product_inquiries").insert({
      full_name: data.fullName, email: data.email, phone: data.phone, album_type: data.albumType,
      quantity: data.quantity, customization: data.customization, notes: data.notes,
    });
    if (error) throw new Error("Solicitarea nu a putut fi trimisă. Încearcă din nou.");
    return { success: true };
  });

export const adminGetCommissions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const c = context as unknown as Context;
    await assertRole(c, "admin");
    const db = await adminDb();
    const { data, error } = await db.from("partner_commissions")
      .select("id,partner_id,description,amount,currency,status,earned_at,paid_at,partner_profiles(company_name,contact_name,email)")
      .order("earned_at", { ascending: false });
    if (error) throw new Error("Comisioanele nu au putut fi încărcate.");
    return data ?? [];
  });

export const adminCreateCommission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({
    partnerId: z.string().uuid(), referralId: z.string().uuid().nullable().default(null),
    description: z.string().trim().min(1).max(240), amount: z.coerce.number().positive().max(10000000),
    currency: z.literal("RON"), status: z.enum(["pending", "approved"]).default("pending"),
  }).parse(value))
  .handler(async ({ data, context }) => {
    const c = context as unknown as Context;
    await assertRole(c, "admin");
    const db = await adminDb();
    const { data: partner, error: partnerError } = await db.from("partner_profiles").select("user_id,status").eq("user_id", data.partnerId).maybeSingle();
    if (partnerError || partner?.status !== "active") throw new Error("Partenerul nu este activ.");
    if (data.referralId) {
      const { data: referral, error: referralError } = await db.from("partner_referrals")
        .select("id,partner_id,status").eq("id", data.referralId).maybeSingle();
      if (referralError || !referral || referral.partner_id !== data.partnerId) {
        throw new Error("Recomandarea nu aparține partenerului selectat.");
      }
      if (referral.status !== "converted") {
        throw new Error("Marchează recomandarea drept convertită numai după confirmarea plății clientului.");
      }
    }
    const { error } = await db.from("partner_commissions").insert({
      partner_id: data.partnerId, referral_id: data.referralId, description: data.description,
      amount: data.amount, currency: data.currency, status: data.status, created_by: c.userId,
    });
    if (error) throw new Error("Comisionul nu a putut fi creat.");
    return { success: true };
  });

export const adminUpdateCommission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({
    commissionId: z.string().uuid(), status: z.enum(["pending", "approved", "paid", "cancelled"]),
  }).parse(value))
  .handler(async ({ data, context }) => {
    const c = context as unknown as Context;
    await assertRole(c, "admin");
    const db = await adminDb();
    const { error } = await db.from("partner_commissions").update({
      status: data.status, paid_at: data.status === "paid" ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    }).eq("id", data.commissionId);
    if (error) throw new Error("Statusul comisionului nu a putut fi actualizat.");
    return { success: true };
  });


export const adminGetPublicInquiries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const c = context as unknown as Context;
    await assertRole(c, "admin");
    const db = await adminDb();
    const [applications, albums] = await Promise.all([
      db.from("partner_applications").select("id,full_name,email,phone,experience,motivation,status,created_at").order("created_at", { ascending: false }),
      db.from("album_product_inquiries").select("id,full_name,email,phone,album_type,quantity,customization,notes,status,created_at").order("created_at", { ascending: false }),
    ]);
    if (applications.error || albums.error) throw new Error("Solicitările nu au putut fi încărcate.");
    return { applications: applications.data ?? [], albums: albums.data ?? [] };
  });

export const adminUpdatePublicInquiry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({
    kind: z.enum(["application", "album"]), inquiryId: z.string().uuid(), status: z.string().min(1).max(24),
  }).parse(value))
  .handler(async ({ data, context }) => {
    const c = context as unknown as Context;
    await assertRole(c, "admin");
    const allowed = data.kind === "application" ? ["new", "reviewing", "accepted", "declined"] : ["new", "quoted", "accepted", "closed"];
    if (!allowed.includes(data.status)) throw new Error("Statusul selectat nu este valid.");
    const db = await adminDb();
    const table = data.kind === "application" ? "partner_applications" : "album_product_inquiries";
    const { error } = await db.from(table).update({ status: data.status }).eq("id", data.inquiryId);
    if (error) throw new Error("Statusul solicitării nu a putut fi actualizat.");
    return { success: true };
  });
