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
    const [contact,requests,history,notes,payments] = await Promise.all([
      db.from("crm_contacts").select("*").eq("id",data.contactId).maybeSingle(),
      db.from("crm_requests").select("*").eq("contact_id",data.contactId).order("requested_at",{ascending:false}),
      db.from("crm_history").select("*").eq("contact_id",data.contactId).order("occurred_at",{ascending:false}),
      db.from("crm_private_notes").select("*").eq("contact_id",data.contactId).order("created_at",{ascending:false}),
      db.from("financial_payments").select("id,request_id,amount,method,paid_at,reference,notes").eq("contact_id",data.contactId),
    ]);
    const paymentIds=(payments.data??[]).map((row:any)=>row.id);
    const refunds=paymentIds.length
      ? await db.from("financial_refunds").select("id,payment_id,amount,method,refunded_at,reason,status").in("payment_id",paymentIds)
      : {data:[],error:null};
    if (contact.error || !contact.data) throw new Error("Persoana nu a fost găsită.");
    if (requests.error || history.error || notes.error || payments.error || refunds.error) throw new Error("Nu am putut încărca istoricul CRM și situația financiară.");
    const requestIds=(requests.data??[]).map((item:any)=>item.id);
    const auditResult=requestIds.length
      ? await db.from("crm_request_financial_audit").select("id,request_id,actor_id,old_amount,new_amount,reason,occurred_at").in("request_id",requestIds).order("occurred_at",{ascending:false})
      : {data:[],error:null};
    if(auditResult.error)throw new Error("Nu am putut încărca istoricul modificărilor financiare.");
    const auditRows=auditResult.data??[];
    const actorIds=[...new Set(auditRows.map((row:any)=>row.actor_id).filter(Boolean))] as string[];
    const actorEntries=await Promise.all(actorIds.map(async(id)=>{const {data:user}=await db.auth.admin.getUserById(id);return [id,user?.user?.email??id] as const;}));
    const actorLabels=new Map(actorEntries);
    const requestsWithFinancialHistory=(requests.data??[]).map((item:any)=>({...item,financialHistory:auditRows.filter((row:any)=>row.request_id===item.id).map((row:any)=>({...row,actor_label:row.actor_id?actorLabels.get(row.actor_id)??row.actor_id:"Administrator necunoscut"}))}));
    const completed = (requests.data ?? []).filter((item: any) => item.status === "completed");
    const spent = completed.reduce((sum: number,item: any) => sum + Number(item.final_amount ?? 0),0);
    const refundedByPayment=new Map<string,number>();
    for(const refund of refunds.data??[])if(refund.status==="completed")refundedByPayment.set(refund.payment_id,(refundedByPayment.get(refund.payment_id)??0)+Number(refund.amount));
    const paidByRequest=new Map<string,number>();
    let grossReceived=0,refundedTotal=0,unallocatedReceived=0;
    for(const payment of payments.data??[]){
      const gross=Number(payment.amount);const refundedAmount=refundedByPayment.get(payment.id)??0;const net=Math.max(0,gross-refundedAmount);
      grossReceived+=gross;refundedTotal+=refundedAmount;
      if(payment.request_id)paidByRequest.set(payment.request_id,(paidByRequest.get(payment.request_id)??0)+net);else unallocatedReceived+=net;
    }
    const ordersWithFinancialStatus=(requests.data??[]).map((order:any)=>{
      const netPaid=paidByRequest.get(order.id)??0;const hasValue=order.final_amount!==null;const value=hasValue?Number(order.final_amount):0;
      return {...order,netPaid,financialStatus:!hasValue?"value_undefined":netPaid<=0?"unpaid":netPaid<value?"partially_paid":"paid",outstanding:hasValue?Math.max(0,value-netPaid):0,excess:hasValue?Math.max(0,netPaid-value):0};
    });
    const serviceValue=ordersWithFinancialStatus.reduce((sum:number,order:any)=>sum+(order.final_amount===null?0:Number(order.final_amount)),0);
    const outstanding=ordersWithFinancialStatus.reduce((sum:number,order:any)=>sum+order.outstanding,0);
    const excess=ordersWithFinancialStatus.reduce((sum:number,order:any)=>sum+order.excess,0);
    const score = Math.min(100,Math.min(completed.length,5)*10 + Math.min(Math.max(0,completed.length-1),3)*10 + Math.min(spent/100,20));
    const financialSummary={serviceValue,grossReceived,refunded:refundedTotal,netReceived:grossReceived-refundedTotal,allocatedReceived:grossReceived-refundedTotal-unallocatedReceived,unallocatedReceived,outstanding,excess};
    return {contact:contact.data,requests:ordersWithFinancialStatus.map((order:any)=>({...order,financialHistory:requestsWithFinancialHistory.find((row:any)=>row.id===order.id)?.financialHistory??[]})),financialPayments:payments.data??[],financialRefunds:refunds.data??[],history:history.data ?? [],privateNotes:notes.data ?? [],loyaltyScore:Math.round(score),completedCount:completed.length,lifetimeValue:serviceValue,financialSummary};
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
    finalAmount:z.number().min(0).nullable(),outcomeReason:z.string().max(1000).nullable().optional(),
    amountChangeReason:z.string().trim().max(1000).optional(),
  }).parse(input))
  .handler(async ({data,context}) => {
    const ctx=context as unknown as AuthContext,db=await getAdminDb(ctx);
    const {error}=await db.rpc("update_crm_request_financial",{
      p_request_id:data.requestId,p_status:data.status,p_final_amount:data.finalAmount,
      p_outcome_reason:data.outcomeReason??"",p_amount_change_reason:data.amountChangeReason??"",p_actor:ctx.userId,
    });
    if(error) throw new Error(error.message);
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
