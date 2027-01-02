import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type AuthContext = {
  supabase: { rpc: (fn: "has_role", args: { _user_id: string; _role: "admin" }) => Promise<{ data: unknown }> };
  userId: string;
};

async function getPaymentAdminDb(context: AuthContext) {
  const { data } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (data !== true) throw new Error("Accesul la evidența financiară este disponibil exclusiv administratorilor.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

const uuid = z.string().uuid();
const money = z.number().finite().positive().max(999999999);

async function loadPrivateImageDataUrl(db: any, path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await db.storage.from("payment-certificate-assets").download(path);
  if (error || !data) return null;
  const extension = path.split(".").pop()?.toLowerCase();
  const mime = extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : extension === "jpg" || extension === "jpeg" ? "image/jpeg" : null;
  if (!mime) return null;
  const bytes = Buffer.from(await data.arrayBuffer());
  if (bytes.length > 1024 * 1024) return null;
  return `data:${mime};base64,${bytes.toString("base64")}`;
}

export const paymentDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ contactId: uuid.optional() }).parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const db = await getPaymentAdminDb(context as unknown as AuthContext);
    let paymentsQuery = db.from("financial_payments").select("id,contact_id,request_id,source_id,method,amount,paid_at,reconciliation_status,reference,notes").order("paid_at", { ascending: false }).limit(1000);
    let refundsQuery = db.from("financial_refunds").select("id,payment_id,amount,method,refunded_at,reason,status").order("refunded_at", { ascending: false }).limit(1000);
    let excessQuery = db.from("financial_excess_balances").select("id,payment_id,contact_id,request_id,amount,remaining_amount,status,created_at").order("created_at", { ascending: false }).limit(1000);
    if (data.contactId) {
      paymentsQuery = paymentsQuery.eq("contact_id", data.contactId);
      const { data: contactPayments } = await db.from("financial_payments").select("id").eq("contact_id", data.contactId);
      const ids = (contactPayments ?? []).map((p: any) => p.id);
      refundsQuery = ids.length ? refundsQuery.in("payment_id", ids) : refundsQuery.eq("payment_id", "00000000-0000-0000-0000-000000000000");
      excessQuery = excessQuery.eq("contact_id", data.contactId);
    }
    const [payments, refunds, sources, orders, adjustments, contacts, excessBalances] = await Promise.all([
      paymentsQuery, refundsQuery,
      db.from("payment_sources").select("*").order("created_at", { ascending: true }),
      data.contactId
        ? db.from("crm_requests").select("id,contact_id,service_type,description,status,estimated_amount,final_amount,requested_at,service_date,event_type,service_location,service_notes").eq("contact_id", data.contactId).order("requested_at", { ascending: false })
        : db.from("crm_requests").select("id,contact_id,service_type,description,status,estimated_amount,final_amount,requested_at,service_date,event_type,service_location,service_notes").order("requested_at", { ascending: false }).limit(1000),
      db.from("financial_adjustments").select("*").order("created_at", { ascending: false }).limit(1000),
      db.from("crm_contacts").select("id,full_name,email,phone").order("full_name", { ascending: true }).limit(1000),
      excessQuery,
    ]);
    if (payments.error || refunds.error || sources.error || orders.error || adjustments.error || contacts.error || excessBalances.error) throw new Error("Nu am putut încărca registrul financiar.");
    const paymentIds=(payments.data??[]).map((payment:any)=>payment.id);
    const paymentAudits=paymentIds.length
      ? await db.from("financial_payment_audit").select("id,payment_id,action,actor_id,reason,old_values,new_values,occurred_at").in("payment_id",paymentIds).order("occurred_at",{ascending:false})
      : {data:[],error:null};
    if(paymentAudits.error)throw new Error("Nu am putut încărca istoricul corectărilor de încasări.");
    const refundedByPayment = new Map<string, number>();
    for (const refund of refunds.data ?? []) if (refund.status === "completed") refundedByPayment.set(refund.payment_id, (refundedByPayment.get(refund.payment_id) ?? 0) + Number(refund.amount));
    const netPaidByRequest = new Map<string,number>();
    for (const payment of payments.data ?? []) {
      if (!payment.request_id) continue;
      const net= Math.max(0,Number(payment.amount)-(refundedByPayment.get(payment.id)??0));
      netPaidByRequest.set(payment.request_id,(netPaidByRequest.get(payment.request_id)??0)+net);
    }
    const received = (payments.data ?? []).reduce((s: number, p: any) => s + Number(p.amount), 0);
    const refunded = (refunds.data ?? []).filter((r: any) => r.status === "completed").reduce((s: number, r: any) => s + Number(r.amount), 0);
    const ordersWithFinancialStatus=(orders.data??[]).map((order:any)=>{
      const netPaid=netPaidByRequest.get(order.id)??0;
      const hasValue=order.final_amount!==null;
      const value=hasValue?Number(order.final_amount):0;
      const outstanding=hasValue?Math.max(0,value-netPaid):0;
      const excess=hasValue?Math.max(0,netPaid-value):0;
      const financialStatus=!hasValue?"value_undefined":netPaid<=0?"unpaid":netPaid<value?"partially_paid":"paid";
      return {...order,netPaid,outstanding,excess,financialStatus};
    });
    const serviceValue = ordersWithFinancialStatus.reduce((s: number, o: any) => s + (o.final_amount===null?0:Number(o.final_amount)), 0);
    const outstanding=ordersWithFinancialStatus.reduce((s:number,o:any)=>s+o.outstanding,0);
    const excess=ordersWithFinancialStatus.reduce((s:number,o:any)=>s+o.excess,0);
    const unallocatedReceived=(payments.data??[]).filter((p:any)=>!p.request_id).reduce((s:number,p:any)=>s+Math.max(0,Number(p.amount)-(refundedByPayment.get(p.id)??0)),0);
    return {
      contacts: contacts.data ?? [],
      payments: (payments.data ?? []).map((p: any) => ({ ...p, refundedAmount: refundedByPayment.get(p.id) ?? 0, refundableAmount: Math.max(0, Number(p.amount) - (refundedByPayment.get(p.id) ?? 0)) })),
      refunds: refunds.data ?? [], sources: sources.data ?? [], orders: ordersWithFinancialStatus, adjustments: adjustments.data ?? [], excessBalances: excessBalances.data ?? [], paymentAudits: paymentAudits.data ?? [],
      totals: { serviceValue, received, refunded, netReceived: received - refunded, outstanding, excess, pendingExcess: (excessBalances.data??[]).reduce((sum:number,row:any)=>sum+Number(row.remaining_amount),0), unallocatedReceived },
    };
  });

export const paymentCreateSource = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    label: z.string().trim().min(1).max(120),
    method: z.enum(["cash", "bank_transfer", "card", "revolut", "other"]),
    sourceType: z.enum(["cashbox", "bank_account", "pos", "wallet", "other"]),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as AuthContext, db = await getPaymentAdminDb(ctx);
    const { data: row, error } = await db.from("payment_sources").insert({ label: data.label, method: data.method, source_type: data.sourceType, created_by: ctx.userId }).select("id").single();
    if (error || !row) throw new Error("Sursa de încasare nu a putut fi creată.");
    return { id: row.id };
  });

export const paymentDeactivateSource = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ sourceId: uuid }).parse(input))
  .handler(async ({ data, context }) => {
    const db = await getPaymentAdminDb(context as unknown as AuthContext);
    const { error } = await db.from("payment_sources").update({ is_active: false, deactivated_at: new Date().toISOString() }).eq("id", data.sourceId);
    if (error) throw new Error("Sursa nu a putut fi dezactivată.");
    return { ok: true };
  });

export const paymentCreatePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    contactId: uuid, requestId: uuid.nullable().optional(), sourceId: uuid.nullable().optional(),
    method: z.enum(["cash", "bank_transfer", "card", "revolut", "other"]),
    amount: money, paidAt: z.string().datetime().optional(), reference: z.string().max(200).optional(), notes: z.string().max(2000).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as AuthContext, db = await getPaymentAdminDb(ctx);
    if (data.requestId) {
      const { data: order, error } = await db.from("crm_requests").select("id,contact_id").eq("id", data.requestId).maybeSingle();
      if (error || !order || order.contact_id !== data.contactId) throw new Error("Comanda selectată nu aparține clientului.");
    }
    if (data.sourceId) {
      const { data: source } = await db.from("payment_sources").select("id,method,is_active").eq("id", data.sourceId).maybeSingle();
      if (!source || !source.is_active || source.method !== data.method) throw new Error("Sursa de încasare nu este activă sau nu corespunde metodei selectate.");
    }
    const { data: result, error } = await db.rpc("record_financial_payment", {
      p_contact_id:data.contactId,p_request_id:data.requestId??null,p_source_id:data.sourceId??null,
      p_method:data.method,p_amount:data.amount,p_paid_at:data.paidAt??new Date().toISOString(),
      p_reference:data.reference??null,p_notes:data.notes??"",p_actor:ctx.userId,
    });
    if(error || !result?.id)throw new Error(error?.message??"Încasarea nu a putut fi înregistrată.");
    return { id:result.id as string, excessAmount:Number(result.excess_amount??0) };
  });

export const paymentCreateRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    paymentId: uuid, amount: money, method: z.enum(["cash", "bank_transfer", "card", "revolut", "other"]),
    reason: z.string().trim().min(1).max(1000),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as AuthContext, db = await getPaymentAdminDb(ctx);
    const { data: id, error } = await db.rpc("record_financial_refund", {
      p_payment_id: data.paymentId, p_amount: data.amount, p_method: data.method, p_reason: data.reason, p_actor: ctx.userId,
    });
    if (error || !id) throw new Error(error?.message ?? "Restituirea nu a putut fi înregistrată.");
    return { id };
  });

export const paymentCancelRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ refundId: uuid, reason: z.string().trim().min(1).max(1000) }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as AuthContext, db = await getPaymentAdminDb(ctx);
    const { error } = await db.rpc("cancel_financial_refund", { p_refund_id: data.refundId, p_reason: data.reason, p_actor: ctx.userId });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const paymentCashSummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ businessDate: z.string().date() }).parse(input))
  .handler(async ({ data, context }) => {
    const db=await getPaymentAdminDb(context as unknown as AuthContext);
    const {data:summary,error}=await db.rpc("get_payment_cash_summary",{p_business_date:data.businessDate});
    if(error||!summary)throw new Error(error?.message??"Registrul de numerar nu este disponibil.");
    const {data:corrections, error:correctionError}=await db.from("payment_cash_closing_adjustments")
      .select("id,direction,amount,reason,created_at,created_by").eq("business_date",data.businessDate).order("created_at",{ascending:false});
    if(correctionError)throw new Error("Nu am putut încărca istoricul corecțiilor de numerar.");
    return {...summary,corrections:corrections??[]} as {business_date:string;is_closed:boolean;opening_balance?:number;cash_received?:number;cash_refunded?:number;cash_adjustments?:number;theoretical_amount:number;counted_amount?:number;difference_amount?:number;difference_reason?:string;closed_at?:string;corrections:any[]};
  });

export const paymentCloseCashDay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    businessDate: z.string().date(), countedAmount: z.number().finite().min(0),
    differenceReason: z.string().max(1000).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx=context as unknown as AuthContext,db=await getPaymentAdminDb(ctx);
    const {data:result,error}=await db.rpc("close_payment_cash_day",{
      p_business_date:data.businessDate,p_counted_amount:data.countedAmount,
      p_difference_reason:data.differenceReason??"",p_actor:ctx.userId,
    });
    if(error||!result?.id)throw new Error(error?.message??"Închiderea zilei nu a putut fi salvată.");
    return result as {id:string;theoretical_amount:number;counted_amount:number;difference_amount:number};
  });

export const paymentCreateCashClosingAdjustment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    businessDate:z.string().date(),direction:z.enum(["cash_in","cash_out"]),amount:money,
    reason:z.string().trim().min(1).max(1000),
  }).parse(input))
  .handler(async ({data,context})=>{
    const ctx=context as unknown as AuthContext,db=await getPaymentAdminDb(ctx);
    const {data:id,error}=await db.rpc("create_payment_cash_closing_adjustment",{
      p_business_date:data.businessDate,p_direction:data.direction,p_amount:data.amount,p_reason:data.reason,p_actor:ctx.userId,
    });
    if(error||!id)throw new Error(error?.message??"Corecția distinctă nu a putut fi înregistrată.");
    return {id};
  });

export const paymentCertificateDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ contactId: uuid.optional() }).parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const db = await getPaymentAdminDb(context as unknown as AuthContext);
    let certificatesQuery = db.from("payment_certificates")
      .select("id,certificate_number,certificate_prefix,verification_code,contact_id,status,issued_at,total_received,original_pdf_path,pdf_status,cancelled_at,cancellation_reason,reissued_as_id,replaces_id,customer_snapshot,issuer_snapshot,service_snapshot,payment_methods_snapshot,include_client_signature_line,include_issuer_signature,include_issuer_stamp")
      .order("issued_at", { ascending: false }).limit(500);
    if (data.contactId) certificatesQuery = certificatesQuery.eq("contact_id", data.contactId);
    const [certificates, settings, contacts, payments, certificatePayments, certificateItems] = await Promise.all([
      certificatesQuery,
      db.from("payment_issuer_settings").select("issuer_snapshot,signature_storage_path,stamp_storage_path,logo_storage_path").eq("id", true).maybeSingle(),
      db.from("crm_contacts").select("id,full_name,email,phone").order("full_name", { ascending: true }).limit(1000),
      db.from("financial_payments").select("id,contact_id,method,amount,paid_at,reference").order("paid_at", { ascending: false }).limit(1000),
      db.from("payment_certificate_payments").select("payment_id,certificate_id,is_active,amount_applied"),
      db.from("payment_certificate_items").select("certificate_id,description,amount,sort_order").order("sort_order", { ascending: true }),
    ]);
    if (certificates.error || settings.error || contacts.error || payments.error || certificatePayments.error || certificateItems.error) throw new Error("Nu am putut încărca adeverințele și setările emitentului.");
    const [logoDataUrl,signatureDataUrl,stampDataUrl] = await Promise.all([
      loadPrivateImageDataUrl(db,settings.data?.logo_storage_path),
      loadPrivateImageDataUrl(db,settings.data?.signature_storage_path),
      loadPrivateImageDataUrl(db,settings.data?.stamp_storage_path),
    ]);
    return { certificates: certificates.data ?? [], issuerSettings: settings.data ?? null, contacts: contacts.data ?? [], payments: payments.data ?? [], activePaymentIds: (certificatePayments.data ?? []).filter((row: {is_active:boolean}) => row.is_active).map((row: {payment_id:string}) => row.payment_id), certificatePaymentLinks: certificatePayments.data ?? [], certificateItems: certificateItems.data ?? [], assetDataUrls:{logo:logoDataUrl,signature:signatureDataUrl,stamp:stampDataUrl} };
  });

export const paymentSaveIssuerSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    name: z.string().trim().min(1).max(200), address: z.string().trim().min(1).max(500),
    phone: z.string().max(80).optional(), email: z.string().email().or(z.literal("")).optional(),
    taxIdentifier: z.string().max(80).optional(), representative: z.string().max(200).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as AuthContext, db = await getPaymentAdminDb(ctx);
    const { error } = await db.rpc("save_payment_issuer_settings", {
      p_snapshot: { name: data.name, address: data.address, phone: data.phone ?? "", email: data.email ?? "", tax_identifier: data.taxIdentifier ?? "", representative: data.representative ?? "" },
      p_actor: ctx.userId,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const paymentIssueCertificate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    contactId: uuid, paymentIds: z.array(uuid).min(1).max(100).refine(ids => new Set(ids).size === ids.length, "Nu selecta aceeași încasare de mai multe ori."),
    items: z.array(z.object({ description: z.string().trim().min(1).max(240), amount: z.number().finite().min(0).max(999999999) })).min(1).max(30),
    includeSignature: z.boolean(), includeStamp: z.boolean(), clientSignatureLine: z.boolean(),
    replacesId: uuid.optional(),
    serviceContext: z.object({ serviceDate: z.string().date().nullable().optional(), eventType: z.string().max(160).optional(), location: z.string().max(240).optional(), notes: z.string().max(1000).optional() }).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as AuthContext, db = await getPaymentAdminDb(ctx);
    const { data: result, error } = await db.rpc("issue_payment_certificate", {
      p_contact_id: data.contactId, p_payment_ids: data.paymentIds, p_items: data.items,
      p_include_signature: data.includeSignature, p_include_stamp: data.includeStamp,
      p_client_signature_line: data.clientSignatureLine, p_actor: ctx.userId,
      p_replaces_id: data.replacesId ?? null, p_service_context: data.serviceContext ?? {},
    });
    if (error || !result) throw new Error(error?.message ?? "Adeverința nu a putut fi emisă.");
    return result as { id: string; number: string; verification_code: string; issued_at: string; total_received: number; issuer_snapshot: Record<string,string>; customer_snapshot: Record<string,string>; service_snapshot: Record<string,string>; payment_methods_snapshot: {method:string;amount:number}[]; include_issuer_signature: boolean; include_issuer_stamp: boolean; include_client_signature_line: boolean };
  });

export const paymentUploadCertificatePdf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    certificateId: uuid,
    pdfBase64: z.string().min(100).max(14000000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as AuthContext, db = await getPaymentAdminDb(ctx);
    const bytes = Buffer.from(data.pdfBase64, "base64");
    if (bytes.length < 100 || bytes.length > 10 * 1024 * 1024 || bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
      throw new Error("Fișierul transmis nu este un PDF valid sau depășește limita de 10 MB.");
    }
    const { data: certificate, error: lookupError } = await db.from("payment_certificates")
      .select("id,status,pdf_status,original_pdf_path").eq("id", data.certificateId).maybeSingle();
    if (lookupError || !certificate || certificate.status !== "issued" || certificate.pdf_status !== "pending" || certificate.original_pdf_path) {
      throw new Error("Adeverința nu poate primi un PDF nou. Verifică dacă nu a fost deja arhivată sau anulată.");
    }
    const path = `${data.certificateId}/original.pdf`;
    const { error: uploadError } = await db.storage.from("payment-certificates").upload(path, bytes, {
      contentType: "application/pdf", upsert: false, cacheControl: "0",
    });
    if (uploadError) throw new Error("PDF-ul nu a putut fi arhivat: " + uploadError.message);
    const { error: updateError } = await db.rpc("set_payment_certificate_pdf_stored", {
      p_certificate_id: data.certificateId, p_storage_path: path, p_actor: ctx.userId,
    });
    if (updateError) {
      await db.storage.from("payment-certificates").remove([path]);
      throw new Error(updateError.message);
    }
    return { ok: true, path };
  });

export const paymentDownloadCertificatePdf = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ certificateId: uuid }).parse(input))
  .handler(async ({ data, context }) => {
    const db = await getPaymentAdminDb(context as unknown as AuthContext);
    const { data: certificate, error } = await db.from("payment_certificates")
      .select("original_pdf_path,pdf_status").eq("id", data.certificateId).maybeSingle();
    if (error || !certificate || certificate.pdf_status !== "stored" || !certificate.original_pdf_path) throw new Error("PDF-ul original nu este disponibil.");
    const { data: signed, error: signedError } = await db.storage.from("payment-certificates").createSignedUrl(certificate.original_pdf_path, 60);
    if (signedError || !signed?.signedUrl) throw new Error("Nu am putut genera linkul temporar pentru PDF.");
    return { url: signed.signedUrl };
  });

export const publicVerifyPaymentCertificate = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ code: z.string().regex(/^[a-f0-9]{64}$/i) }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await (supabaseAdmin as any).rpc("verify_payment_certificate", { p_code: data.code.toLowerCase() });
    if (error) throw new Error("Verificarea nu este disponibilă momentan.");
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return { found: false as const };
    return { found: true as const, certificateNumber: row.certificate_number as string, issuedAt: row.issued_at as string, status: row.status as "issued"|"cancelled" };
  });

export const paymentCancelCertificate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ certificateId: uuid, reason: z.string().trim().min(1).max(1000) }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as AuthContext, db = await getPaymentAdminDb(ctx);
    const { error } = await db.rpc("cancel_payment_certificate", {
      p_certificate_id: data.certificateId, p_reason: data.reason, p_actor: ctx.userId, p_reissued_as: null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const paymentUploadIssuerAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    assetType: z.enum(["logo","signature","stamp"]),
    contentType: z.enum(["image/png","image/jpeg","image/webp"]),
    base64: z.string().min(100).max(1400000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as AuthContext, db = await getPaymentAdminDb(ctx);
    const bytes = Buffer.from(data.base64,"base64");
    if (!bytes.length || bytes.length > 1024*1024) throw new Error("Imaginea trebuie să aibă maximum 1 MB.");
    const valid = data.contentType==="image/png"
      ? bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
      : data.contentType==="image/jpeg"
        ? bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff
        : bytes.subarray(0,4).toString("ascii")==="RIFF" && bytes.subarray(8,12).toString("ascii")==="WEBP";
    if(!valid) throw new Error("Conținutul fișierului nu corespunde formatului imaginii.");
    const { data: settings, error: settingsError } = await db.from("payment_issuer_settings")
      .select("id").eq("id",true).maybeSingle();
    if(settingsError || !settings) throw new Error("Salvează mai întâi datele emitentului.");
    const extension=data.contentType==="image/png"?"png":data.contentType==="image/jpeg"?"jpg":"webp";
    const path=`issuer/${data.assetType}-${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await db.storage.from("payment-certificate-assets").upload(path,bytes,{
      contentType:data.contentType,upsert:false,cacheControl:"0",
    });
    if(uploadError) throw new Error("Imaginea nu a putut fi încărcată: "+uploadError.message);
    const column=data.assetType==="logo"?"logo_storage_path":data.assetType==="signature"?"signature_storage_path":"stamp_storage_path";
    const { error: updateError } = await db.from("payment_issuer_settings").update({[column]:path,updated_by:ctx.userId,updated_at:new Date().toISOString()}).eq("id",true);
    if(updateError){await db.storage.from("payment-certificate-assets").remove([path]);throw new Error("Imaginea a fost încărcată, dar setarea nu a putut fi actualizată.");}
    return {ok:true,assetType:data.assetType};
  });

export const paymentGetCertificateAssets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ certificateId: uuid }).parse(input))
  .handler(async ({ data, context }) => {
    const db = await getPaymentAdminDb(context as unknown as AuthContext);
    const { data: certificate, error } = await db.from("payment_certificates")
      .select("status,pdf_status,issuer_snapshot").eq("id",data.certificateId).maybeSingle();
    if(error || !certificate || certificate.status!=="issued" || certificate.pdf_status!=="pending") throw new Error("Adeverința nu mai necesită regenerarea PDF-ului.");
    const snapshot=certificate.issuer_snapshot??{};
    const [logo,signature,stamp]=await Promise.all([
      loadPrivateImageDataUrl(db,snapshot.logo_storage_path),
      loadPrivateImageDataUrl(db,snapshot.signature_storage_path),
      loadPrivateImageDataUrl(db,snapshot.stamp_storage_path),
    ]);
    return {logo,signature,stamp};
  });

export const paymentCorrectPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    paymentId:uuid,amount:money,method:z.enum(["cash","bank_transfer","card","revolut","other"]),
    paidAt:z.string().datetime(),reference:z.string().max(200).optional(),notes:z.string().max(2000).optional(),
    reason:z.string().trim().min(1).max(1000),
  }).parse(input))
  .handler(async({data,context})=>{
    const ctx=context as unknown as AuthContext,db=await getPaymentAdminDb(ctx);
    const {error}=await db.rpc("update_financial_payment",{
      p_payment_id:data.paymentId,p_amount:data.amount,p_method:data.method,p_paid_at:data.paidAt,
      p_reference:data.reference??null,p_notes:data.notes??"",p_reason:data.reason,p_actor:ctx.userId,
    });
    if(error)throw new Error(error.message);
    return {ok:true};
  });
