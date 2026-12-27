import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type AuthContext = {
  supabase: { rpc: (fn: "has_role", args: { _user_id: string; _role: "admin" }) => Promise<{ data: unknown }> };
  userId: string;
};

async function getAdminDb(context: AuthContext) {
  const { data } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (data !== true) throw new Error("Forbidden: accesul CRM este disponibil doar administratorilor.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

const contactId = z.string().uuid();
const contactInput = z.object({
  fullName: z.string().trim().min(1).max(160),
  email: z.string().trim().email().max(254).or(z.literal("")).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  age: z.number().int().min(1).max(120).nullable().optional(),
  paymentCertificateSeries: z.string().trim().max(40).nullable().optional(),
  paymentCertificateNumber: z.string().trim().max(80).nullable().optional(),
  relationshipStatus: z.enum(["new","in_discussion","active_client","recurring_client","archived"]).optional(),
});

export const crmListContacts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    search: z.string().trim().max(120).optional(),
    status: z.enum(["all","new","in_discussion","active_client","recurring_client","archived"]).optional(),
  }).parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const db = await getAdminDb(context as unknown as AuthContext);
    let query = db.from("crm_contacts").select("id,full_name,email,phone,age,relationship_status,created_at,updated_at").order("updated_at",{ascending:false}).limit(500);
    if (data.status && data.status !== "all") query = query.eq("relationship_status",data.status);
    if (data.search) query = query.or(`full_name.ilike.%${data.search.replace(/[,%()]/g," ")}%,email.ilike.%${data.search.replace(/[,%()]/g," ")}%,phone.ilike.%${data.search.replace(/[,%()]/g," ")}%`);
    const { data: contacts, error } = await query;
    if (error) throw new Error("Nu am putut încărca persoanele din CRM.");
    const ids = (contacts ?? []).map((item: any) => item.id);
    if (!ids.length) return [];
    const { data: requests, error: requestError } = await db.from("crm_requests").select("contact_id,status,final_amount").in("contact_id",ids);
    if (requestError) throw new Error("Nu am putut calcula sumarul colaborărilor.");
    const summary = new Map<string,{completed:number;spent:number}>();
    for (const request of requests ?? []) {
      const current = summary.get(request.contact_id) ?? {completed:0,spent:0};
      if (request.status === "completed") { current.completed += 1; current.spent += Number(request.final_amount ?? 0); }
      summary.set(request.contact_id,current);
    }
    return (contacts ?? []).map((contact: any) => {
      const stats = summary.get(contact.id) ?? {completed:0,spent:0};
      const repeat = Math.max(0,stats.completed-1);
      const score = Math.min(100,Math.min(stats.completed,5)*10 + Math.min(repeat,3)*10 + Math.min(stats.spent/100,20));
      return {...contact, completedRequests:stats.completed,lifetimeValue:stats.spent,loyaltyScore:Math.round(score)};
    });
  });

export const crmGetContact = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ contactId }).parse(input))
  .handler(async ({ data, context }) => {
    const db = await getAdminDb(context as unknown as AuthContext);
    const [contact,requests,history,notes] = await Promise.all([
      db.from("crm_contacts").select("*").eq("id",data.contactId).maybeSingle(),
      db.from("crm_requests").select("*").eq("contact_id",data.contactId).order("requested_at",{ascending:false}),
      db.from("crm_history").select("*").eq("contact_id",data.contactId).order("occurred_at",{ascending:false}),
      db.from("crm_private_notes").select("*").eq("contact_id",data.contactId).order("created_at",{ascending:false}),
    ]);
    if (contact.error || !contact.data) throw new Error("Persoana nu a fost găsită.");
    if (requests.error || history.error || notes.error) throw new Error("Nu am putut încărca istoricul CRM.");
    const completed = (requests.data ?? []).filter((item: any) => item.status === "completed");
    const spent = completed.reduce((sum: number,item: any) => sum + Number(item.final_amount ?? 0),0);
    const score = Math.min(100,Math.min(completed.length,5)*10 + Math.min(Math.max(0,completed.length-1),3)*10 + Math.min(spent/100,20));
    return {contact:contact.data,requests:requests.data ?? [],history:history.data ?? [],privateNotes:notes.data ?? [],loyaltyScore:Math.round(score),completedCount:completed.length,lifetimeValue:spent};
  });

export const crmCreateContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => contactInput.parse(input))
  .handler(async ({ data, context }) => {
    const db = await getAdminDb(context as unknown as AuthContext);
    const email = (data.email || "").trim().toLowerCase();
    const phone = (data.phone || "").trim();
    if (email) {
      const { data: existingByEmail, error: emailError } = await db.from("crm_contacts").select("id").ilike("email", email).limit(1);
      if (emailError) throw new Error("Nu am putut verifica dacă e-mailul există deja.");
      if (existingByEmail?.length) throw new Error("Există deja un profil cu această adresă de e-mail. Caută persoana în registru pentru a evita duplicatele.");
    }
    if (phone) {
      const { data: existingByPhone, error: phoneError } = await db.from("crm_contacts").select("id").eq("phone", phone).limit(1);
      if (phoneError) throw new Error("Nu am putut verifica dacă numărul de telefon există deja.");
      if (existingByPhone?.length) throw new Error("Există deja un profil cu acest număr de telefon. Verifică registrul înainte de a crea altul.");
    }
    const { data: row,error } = await db.from("crm_contacts").insert({
      full_name:data.fullName,email:data.email || null,phone:data.phone || null,age:data.age ?? null,
      payment_certificate_series:data.paymentCertificateSeries || null,
      payment_certificate_number:data.paymentCertificateNumber || null,
      relationship_status:data.relationshipStatus ?? "new",created_by:(context as any).userId,
    }).select("id").single();
    if (error || !row) throw new Error("Nu am putut crea profilul CRM.");
    return {id:row.id};
  });

export const crmUpdateContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({contactId,...contactInput.shape}).parse(input))
  .handler(async ({ data, context }) => {
    const db = await getAdminDb(context as unknown as AuthContext);
    const {contactId: id,...values} = data;
    const {error} = await db.from("crm_contacts").update({
      full_name:values.fullName,email:values.email || null,phone:values.phone || null,age:values.age ?? null,
      payment_certificate_series:values.paymentCertificateSeries || null,
      payment_certificate_number:values.paymentCertificateNumber || null,
      ...(values.relationshipStatus ? {relationship_status:values.relationshipStatus} : {}),
    }).eq("id",id);
    if (error) throw new Error("Nu am putut actualiza profilul.");
    return {ok:true};
  });

export const crmAddRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    contactId,serviceType:z.string().trim().min(1).max(160),description:z.string().max(3000).default(""),
    estimatedAmount:z.number().min(0).nullable().optional(),
  }).parse(input))
  .handler(async ({data,context}) => {
    const db=await getAdminDb(context as unknown as AuthContext);
    const {data:row,error}=await db.from("crm_requests").insert({
      contact_id:data.contactId,service_type:data.serviceType,description:data.description,
      estimated_amount:data.estimatedAmount ?? null,created_by:(context as any).userId,
    }).select("id").single();
    if(error || !row) throw new Error("Nu am putut înregistra solicitarea.");
    return {id:row.id};
  });

export const crmUpdateRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    requestId:z.string().uuid(),status:z.enum(["new","in_discussion","waiting","completed","not_converted","cancelled"]),
    finalAmount:z.number().min(0).nullable().optional(),outcomeReason:z.string().max(1000).nullable().optional(),
  }).parse(input))
  .handler(async ({data,context}) => {
    const db=await getAdminDb(context as unknown as AuthContext);
    const patch:any={status:data.status,outcome_reason:data.outcomeReason || null};
    if(data.status==="completed") patch.completed_at=new Date().toISOString();
    else patch.completed_at=null;
    if(data.finalAmount !== undefined) patch.final_amount=data.finalAmount;
    const {error}=await db.from("crm_requests").update(patch).eq("id",data.requestId);
    if(error) throw new Error("Nu am putut actualiza solicitarea.");
    return {ok:true};
  });

export const crmAddHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    contactId,requestId:z.string().uuid().nullable().optional(),
    category:z.enum(["communication","feedback","payment","appointment","cancellation","service","other"]),
    sentiment:z.enum(["positive","neutral","negative"]),title:z.string().trim().min(1).max(160),
    description:z.string().max(5000).default(""),
  }).parse(input))
  .handler(async ({data,context}) => {
    const db=await getAdminDb(context as unknown as AuthContext);
    const {error}=await db.from("crm_history").insert({
      contact_id:data.contactId,request_id:data.requestId ?? null,category:data.category,
      sentiment:data.sentiment,title:data.title,description:data.description,created_by:(context as any).userId,
    });
    if(error) throw new Error("Nu am putut adăuga evenimentul în istoric.");
    return {ok:true};
  });

export const crmAddPrivateNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({contactId,body:z.string().trim().min(1).max(5000)}).parse(input))
  .handler(async ({data,context}) => {
    const db=await getAdminDb(context as unknown as AuthContext);
    const {error}=await db.from("crm_private_notes").insert({contact_id:data.contactId,body:data.body,created_by:(context as any).userId});
    if(error) throw new Error("Nu am putut salva nota confidențială.");
    return {ok:true};
  });
