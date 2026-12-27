import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://tehnobootstudio.com",
  "Access-Control-Allow-Headers": "content-type, x-notification-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const escapeHtml = (value: unknown) => String(value ?? "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

const dateLabel = (value: unknown) => {
  if (!value) return "Data urmează să fie stabilită";
  const parsed = new Date(String(value) + "T12:00:00");
  return Number.isNaN(parsed.getTime()) ? String(value) : new Intl.DateTimeFormat("ro-RO", { dateStyle: "long" }).format(parsed);
};

function makeEmail(eventType: string, payload: Record<string, unknown>) {
  const name = escapeHtml(payload.name || "client");
  const service = escapeHtml(payload.service_type || "serviciu foto-video");
  const date = escapeHtml(dateLabel(payload.preferred_date));
  const time = escapeHtml(payload.preferred_time || "Interval flexibil");
  const copy: Record<string, { subject: string; heading: string; message: string }> = {
    booking_received: {
      subject: "Am primit solicitarea ta de programare",
      heading: "Solicitarea ta a fost înregistrată",
      message: "Îți mulțumim că ai ales studioul nostru. Am primit solicitarea și vom reveni pentru confirmarea disponibilității. Data și intervalul sunt preferințe până la confirmarea noastră.",
    },
    booking_confirmed: {
      subject: "Programarea ta a fost confirmată",
      heading: "Programarea este confirmată",
      message: "Am confirmat programarea ta. Te rugăm să păstrezi acest mesaj pentru detalii.",
    },
    booking_updated: {
      subject: "Actualizare privind programarea ta",
      heading: "Programarea ta a fost actualizată",
      message: "Au fost actualizate detaliile solicitării tale. Dacă ai întrebări, contactează studioul.",
    },
    booking_cancelled: {
      subject: "Programarea ta a fost anulată",
      heading: "Programarea a fost anulată",
      message: "Îți confirmăm că statusul programării a fost schimbat în anulată. Contactează studioul dacă dorești să discuți o altă dată.",
    },
    booking_completed: {
      subject: "Mulțumim că ai ales studioul nostru",
      heading: "Serviciul a fost marcat ca finalizat",
      message: "Îți mulțumim pentru încredere și pentru că ai ales serviciile noastre foto-video.",
    },
  };
  const template = copy[eventType] ?? copy.booking_updated;
  const details = `<div style="margin:24px 0;padding:18px 20px;background:#f7f7f5;border-radius:12px"><p style="margin:0 0 8px"><strong>Serviciu:</strong> ${service}</p><p style="margin:0 0 8px"><strong>Data preferată:</strong> ${date}</p><p style="margin:0"><strong>Interval:</strong> ${time}</p></div>`;
  const html = `<!doctype html><html lang="ro"><body style="margin:0;padding:28px 12px;background:#f2f2ef;font-family:Arial,sans-serif;color:#242424"><main style="max-width:560px;margin:0 auto;padding:32px;background:#fff;border-radius:16px"><p style="font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#777">Foto — Video Studio</p><h1 style="font-size:26px;font-weight:500">${template.heading}</h1><p style="font-size:15px;line-height:1.7">Bună, ${name}!</p><p style="font-size:15px;line-height:1.7">${template.message}</p>${details}<p style="font-size:13px;line-height:1.6;color:#666">Acesta este un mesaj automat. Dacă ai întrebări, răspunde la adresa de e-mail a studioului.</p></main></body></html>`;
  const text = `${template.heading}\n\nBună, ${String(payload.name || "client")}!\n\n${template.message}\n\nServiciu: ${String(payload.service_type || "serviciu foto-video")}\nData preferată: ${dateLabel(payload.preferred_date)}\nInterval: ${String(payload.preferred_time || "Interval flexibil")}\n`;
  return { subject: template.subject, html, text };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const expectedSecret = Deno.env.get("NOTIFICATION_WEBHOOK_SECRET");
  const suppliedSecret = req.headers.get("x-notification-webhook-secret");
  if (!expectedSecret || !suppliedSecret || suppliedSecret !== expectedSecret) {
    return json({ error: "Unauthorized" }, 401);
  }

  const resendKey = Deno.env.get("RESEND_API_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const fromEmail = Deno.env.get("NOTIFICATION_FROM_EMAIL");
  if (!resendKey || !supabaseUrl || !serviceRoleKey || !fromEmail) {
    return json({ error: "Email service is not configured" }, 500);
  }

  let webhook: { type?: string; table?: string; record?: { id?: string } };
  try { webhook = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
  const notificationId = webhook.record?.id;
  if (webhook.type !== "INSERT" || webhook.table !== "notification_outbox" || !notificationId) {
    return json({ error: "Unexpected webhook payload" }, 400);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const fetched = await admin.from("notification_outbox").select("*").eq("id", notificationId).maybeSingle();
  if (fetched.error) return json({ error: "Could not load notification" }, 500);
  const item = fetched.data;
  if (!item) return json({ error: "Notification not found" }, 404);
  if (item.status === "sent") return json({ ok: true, status: "already_sent" });
  if (item.status === "processing") return json({ ok: true, status: "already_processing" });
  if (!["pending", "failed"].includes(item.status)) return json({ error: "Invalid notification state" }, 409);

  const claimed = await admin.from("notification_outbox").update({
    status: "processing", attempts: item.attempts + 1, last_error: null, updated_at: new Date().toISOString(),
  }).eq("id", notificationId).in("status", ["pending", "failed"]).select("id").maybeSingle();
  if (claimed.error) return json({ error: "Could not claim notification" }, 500);
  if (!claimed.data) return json({ ok: true, status: "already_claimed" });

  const payload = (item.payload ?? {}) as Record<string, unknown>;
  const email = makeEmail(item.event_type, payload);
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${resendKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `studio-notification-${item.id}`,
      },
      body: JSON.stringify({ from: fromEmail, to: [item.recipient_email], subject: email.subject, html: email.html, text: email.text }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof result.message === "string" ? result.message : `Resend returned HTTP ${response.status}`);
    const saved = await admin.from("notification_outbox").update({
      status: "sent", provider_message_id: result.id ?? null, sent_at: new Date().toISOString(), last_error: null, updated_at: new Date().toISOString(),
    }).eq("id", notificationId);
    if (saved.error) return json({ error: "Email was accepted but delivery state could not be saved" }, 500);
    return json({ ok: true, status: "sent" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown email provider error";
    await admin.from("notification_outbox").update({
      status: "failed", last_error: message.slice(0, 1000), updated_at: new Date().toISOString(),
    }).eq("id", notificationId);
    return json({ error: "Email delivery failed", detail: message.slice(0, 300) }, 502);
  }
});
