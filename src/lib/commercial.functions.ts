import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type AdminCtx = {
  supabase: Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];
  userId: string;
};

async function assertAdmin(context: AdminCtx) {
  const { data } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (data !== true) throw new Error("Forbidden");
}

const adminInput = z.object({ quoteId: z.string().uuid() });

export const createQuotePublicLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => adminInput.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as unknown as AdminCtx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { randomBytes, createHash } = await import("node:crypto");
    const token = randomBytes(32).toString("base64url");
    const hash = createHash("sha256").update(token).digest("hex");
    const { error } = await supabaseAdmin
      .from("studio_quotes")
      .update({ public_token_hash: hash, public_token_created_at: new Date().toISOString() })
      .eq("id", data.quoteId);
    if (error) throw new Error("Nu s-a putut genera linkul ofertei.");
    return { token };
  });

export const getPublicQuote = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: z.string().min(20).max(200) }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createHash } = await import("node:crypto");
    const hash = createHash("sha256").update(data.token).digest("hex");
    const { data: quote } = await supabaseAdmin
      .from("studio_quotes")
      .select("id,quote_number,title,status,currency,subtotal,discount_type,discount_value,vat_enabled,vat_rate,vat_amount,total,deposit_amount,paid_amount,payment_status,valid_until,notes,items,package_name_snapshot,client_id,event_id")
      .eq("public_token_hash", hash)
      .maybeSingle();
    if (!quote) throw new Error("Oferta nu există sau linkul nu mai este valabil.");

    let clientName: string | null = null;
    let eventTitle: string | null = null;
    if (quote.client_id) {
      const { data: client } = await supabaseAdmin.from("clients").select("name").eq("id", quote.client_id).maybeSingle();
      clientName = client?.name ?? null;
    }
    if (quote.event_id) {
      const { data: event } = await supabaseAdmin.from("events").select("title").eq("id", quote.event_id).maybeSingle();
      eventTitle = event?.title ?? null;
    }
    return { ...quote, clientName, eventTitle };
  });

export const respondToPublicQuote = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ token: z.string().min(20).max(200), action: z.enum(["accepted", "rejected"]) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createHash } = await import("node:crypto");
    const hash = createHash("sha256").update(data.token).digest("hex");
    const { data: quote } = await supabaseAdmin
      .from("studio_quotes")
      .select("id,status,valid_until")
      .eq("public_token_hash", hash)
      .maybeSingle();
    if (!quote) throw new Error("Oferta nu există sau linkul nu mai este valabil.");
    if (quote.valid_until && quote.valid_until < new Date().toISOString().slice(0, 10)) {
      await supabaseAdmin.from("studio_quotes").update({ status: "expired" }).eq("id", quote.id);
      throw new Error("Oferta a expirat.");
    }
    if (!["sent", "accepted"].includes(quote.status)) throw new Error("Oferta nu poate fi modificată în acest moment.");
    const now = new Date().toISOString();
    const update = data.action === "accepted"
      ? { status: "accepted", accepted_at: now }
      : { status: "rejected", rejected_at: now };
    const { error } = await supabaseAdmin.from("studio_quotes").update(update).eq("id", quote.id);
    if (error) throw new Error("Nu s-a putut salva răspunsul.");
    return { status: data.action };
  });
