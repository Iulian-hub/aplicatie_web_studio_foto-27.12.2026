import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { QRCodeCanvas } from "qrcode.react";
import { jsPDF } from "jspdf";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PaymentCertificateTemplateEditor } from "@/components/admin/PaymentCertificateTemplateEditor";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  paymentCancelCertificate, paymentCertificateDashboard, paymentDownloadCertificatePdf, paymentIssueCertificate,
  paymentGetCertificateAssets, paymentSaveIssuerSettings, paymentUploadCertificatePdf, paymentUploadIssuerAsset,
} from "@/lib/payments.functions";

const methodLabels: Record<string,string> = { cash:"Numerar", bank_transfer:"Transfer bancar", card:"Card bancar", revolut:"Revolut", other:"Altă modalitate" };
const money = (n:number) => Number(n || 0).toLocaleString("ro-RO",{minimumFractionDigits:2,maximumFractionDigits:2})+" lei";

type CertificateRecord = {
  id:string; number:string; verification_code:string; issued_at:string; total_received:number;
  issuer_snapshot:Record<string,string>; customer_snapshot:Record<string,string>;
  service_snapshot:Record<string,string>; payment_methods_snapshot:{method:string;amount:number}[]; include_client_signature_line:boolean; include_issuer_signature:boolean; include_issuer_stamp:boolean;
};

function wrapCanvasText(ctx:CanvasRenderingContext2D,text:string,x:number,y:number,maxWidth:number,lineHeight:number) {
  const words=text.split(/\s+/); let line="";
  for(const word of words){const test=line?line+" "+word:word;if(ctx.measureText(test).width>maxWidth&&line){ctx.fillText(line,x,y);line=word;y+=lineHeight;}else line=test;}
  if(line)ctx.fillText(line,x,y);
  return y+lineHeight;
}

function loadPdfImage(dataUrl:string|null|undefined):Promise<HTMLImageElement|null>{
  if(!dataUrl)return Promise.resolve(null);
  return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error("Imaginea de branding nu a putut fi încărcată pentru PDF."));image.src=dataUrl;});
}

async function buildCertificatePdf(certificate:CertificateRecord,items:{description:string;amount:number}[],verificationUrl:string,qrCanvas:HTMLCanvasElement|null,assets:{logo?:string|null;signature?:string|null;stamp?:string|null},includeSignature:boolean,includeStamp:boolean) {
  const [logoImage,signatureImage,stampImage]=await Promise.all([loadPdfImage(assets.logo),loadPdfImage(assets.signature),loadPdfImage(assets.stamp)]);
  const canvas=document.createElement("canvas");canvas.width=1240;canvas.height=1754;
  const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Nu am putut pregăti documentul PDF.");
  ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle="#171717";ctx.textBaseline="top";
  const left=105,right=1135,width=right-left;let y=100;
  if(logoImage)ctx.drawImage(logoImage,left,y-20,110,75);ctx.font="bold 34px Arial";ctx.fillText("Tehno-Boot Studio",left+(logoImage?130:0),y);y+=70;
  ctx.font="bold 48px Arial";ctx.textAlign="center";ctx.fillText("ADEVERINȚĂ DE PLATĂ",620,y);ctx.textAlign="left";y+=82;
  ctx.font="28px Arial";ctx.fillText("Număr: "+certificate.number,left,y);ctx.textAlign="right";ctx.fillText("Data: "+new Date(certificate.issued_at).toLocaleDateString("ro-RO"),right,y);ctx.textAlign="left";y+=70;
  ctx.strokeStyle="#777";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();y+=42;
  ctx.font="bold 27px Arial";ctx.fillText("EMITENT",left,y);y+=42;ctx.font="25px Arial";
  y=wrapCanvasText(ctx,certificate.issuer_snapshot["name"]||"",left,y,width,36);
  y=wrapCanvasText(ctx,certificate.issuer_snapshot["address"]||"",left,y,width,36);
  if(certificate.issuer_snapshot["representative"])y=wrapCanvasText(ctx,"Reprezentant: "+certificate.issuer_snapshot["representative"],left,y,width,36);
  if(certificate.issuer_snapshot["phone"])y=wrapCanvasText(ctx,"Telefon: "+certificate.issuer_snapshot["phone"],left,y,width,36);
  if(certificate.issuer_snapshot["email"])y=wrapCanvasText(ctx,"E-mail: "+certificate.issuer_snapshot["email"],left,y,width,36);
  if(certificate.issuer_snapshot["tax_identifier"])y=wrapCanvasText(ctx,"Identificator fiscal: "+certificate.issuer_snapshot["tax_identifier"],left,y,width,36);
  y+=25;ctx.font="bold 27px Arial";ctx.fillText("CLIENT",left,y);y+=42;ctx.font="25px Arial";
  y=wrapCanvasText(ctx,certificate.customer_snapshot["full_name"]||"",left,y,width,36);
  if(certificate.customer_snapshot["phone"])y=wrapCanvasText(ctx,"Telefon: "+certificate.customer_snapshot["phone"],left,y,width,36);
  if(certificate.customer_snapshot["email"])y=wrapCanvasText(ctx,"E-mail: "+certificate.customer_snapshot["email"],left,y,width,36);
  if(certificate.service_snapshot?.["service_date"])y=wrapCanvasText(ctx,"Data serviciului: "+new Date(certificate.service_snapshot["service_date"]).toLocaleDateString("ro-RO"),left,y,width,36);
  if(certificate.service_snapshot?.["event_type"])y=wrapCanvasText(ctx,"Tip eveniment: "+certificate.service_snapshot["event_type"],left,y,width,36);
  if(certificate.service_snapshot?.["location"])y=wrapCanvasText(ctx,"Locație: "+certificate.service_snapshot["location"],left,y,width,36);
  if(certificate.service_snapshot?.["notes"])y=wrapCanvasText(ctx,"Mențiuni: "+certificate.service_snapshot["notes"],left,y,width,36);
  y+=34;ctx.font="bold 27px Arial";ctx.fillText("SERVICII",left,y);y+=48;
  ctx.font="bold 22px Arial";ctx.fillText("Descriere",left,y);ctx.textAlign="right";ctx.fillText("Valoare",right,y);ctx.textAlign="left";y+=36;
  ctx.strokeStyle="#bbbbbb";ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();y+=22;
  ctx.font="23px Arial";
  for(const item of items){const startY=y;y=wrapCanvasText(ctx,item.description,left,y,720,32);ctx.textAlign="right";ctx.fillText(money(item.amount),right,startY);ctx.textAlign="left";y+=8;}
  y+=12;ctx.strokeStyle="#777";ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();y+=28;
  ctx.font="bold 27px Arial";ctx.fillText("ÎNCASĂRI",left,y);y+=44;ctx.font="24px Arial";
  for(const method of certificate.payment_methods_snapshot){ctx.fillText(methodLabels[method.method]||method.method,left,y);ctx.textAlign="right";ctx.fillText(money(Number(method.amount)),right,y);ctx.textAlign="left";y+=36;}
  y+=12;ctx.font="bold 32px Arial";ctx.fillText("TOTAL ÎNCASAT",left,y);ctx.textAlign="right";ctx.fillText(money(certificate.total_received),right,y);ctx.textAlign="left";y+=70;
  ctx.font="24px Arial";y=wrapCanvasText(ctx,"Prezenta adeverință confirmă încasarea sumei menționate mai sus, reprezentând contravaloarea serviciilor indicate în prezentul document.",left,y,width,36);y+=20;
  if(y>canvas.height-360)throw new Error("Documentul are prea multe servicii pentru o singură pagină. Redu numărul de poziții înainte de emitere.");
  // Zona de verificare are două coloane independente: URL în stânga, QR în dreapta.
  // URL-urile sunt împărțite inclusiv în interiorul unui token lung, ca să nu poată
  // depăși coloana și să intre sub codul QR.
  const qrSize=205;
  const footerTop=canvas.height-275;
  const verificationTop=Math.min(y+18,footerTop-qrSize-18);
  const qrX=right-qrSize;
  const qrY=verificationTop;
  const verificationTextWidth=width-qrSize-36;
  ctx.font="bold 19px Arial";
  ctx.fillText("Verificare online:",left,verificationTop+4);
  ctx.font="17px Arial";
  const urlText=verificationUrl;
  const urlWords=urlText.split(/\s+/);
  let urlLine="";
  let urlY=verificationTop+34;
  const urlLineHeight=25;
  const drawUrlLine=()=>{if(urlLine){ctx.fillText(urlLine,left,urlY);urlLine="";urlY+=urlLineHeight;}};
  for(const word of urlWords){
    let remaining=word;
    while(remaining.length){
      let candidate=urlLine?urlLine+" "+remaining:remaining;
      if(ctx.measureText(candidate).width<=verificationTextWidth){urlLine=candidate;remaining="";continue;}
      if(urlLine){drawUrlLine();continue;}
      let cut=remaining.length;
      while(cut>1&&ctx.measureText(remaining.slice(0,cut)).width>verificationTextWidth)cut--;
      ctx.fillText(remaining.slice(0,cut),left,urlY);
      urlY+=urlLineHeight;
      remaining=remaining.slice(cut);
    }
  }
  drawUrlLine();
  if(qrCanvas){ctx.drawImage(qrCanvas,qrX,qrY,qrSize,qrSize);}else{ctx.strokeStyle="#888";ctx.strokeRect(qrX,qrY,qrSize,qrSize);ctx.font="22px Arial";ctx.textAlign="center";ctx.fillText("QR la emitere",qrX+qrSize/2,qrY+qrSize/2);ctx.textAlign="left";}
  if(includeSignature&&signatureImage){ctx.drawImage(signatureImage,left,footerTop,230,100);ctx.font="20px Arial";ctx.fillText("Semnătura emitentului",left,footerTop+105);}
  if(includeStamp&&stampImage)ctx.drawImage(stampImage,right-155,footerTop-10,145,145);
  if(certificate.include_client_signature_line){ctx.font="22px Arial";ctx.fillText("Semnătura clientului: __________________________",left,canvas.height-125);}
  ctx.font="18px Arial";ctx.fillStyle="#555";ctx.textAlign="center";ctx.fillText("Document verificabil prin codul QR. Păstrați exemplarul original.",620,canvas.height-75);
  const pdf=new jsPDF({orientation:"portrait",unit:"mm",format:"a4",compress:true});
  pdf.addImage(canvas.toDataURL("image/png"),"PNG",0,0,210,297,undefined,"FAST");
  return pdf.output("datauristring").split(",")[1];
}

export function PaymentCertificatesPanel() {
  const qc=useQueryClient();
  const load=useServerFn(paymentCertificateDashboard),save=useServerFn(paymentSaveIssuerSettings),issue=useServerFn(paymentIssueCertificate),upload=useServerFn(paymentUploadCertificatePdf),download=useServerFn(paymentDownloadCertificatePdf),uploadAsset=useServerFn(paymentUploadIssuerAsset),getCertificateAssets=useServerFn(paymentGetCertificateAssets);
  const {data,isLoading,error}=useQuery({queryKey:["admin","payment-certificates"],queryFn:()=>load({data:{}})});
  const [issuer,setIssuer]=useState({name:"",address:"",representative:"",phone:"",email:"",taxIdentifier:""});const [includeIssuerSignature,setIncludeIssuerSignature]=useState(false);const [includeIssuerStamp,setIncludeIssuerStamp]=useState(false);
  const [contactId,setContactId]=useState("");const [paymentIds,setPaymentIds]=useState<string[]>([]);const [serviceContext,setServiceContext]=useState({serviceDate:"",eventType:"",location:"",notes:""});
  const [items,setItems]=useState([{description:"",amount:""}]);const [clientSignatureLine,setClientSignatureLine]=useState(false);const [previewOpen,setPreviewOpen]=useState(false);const [replacesId,setReplacesId]=useState("");const [cancelCertificateId,setCancelCertificateId]=useState("");const [cancelReason,setCancelReason]=useState("");
  const [issued,setIssued]=useState<CertificateRecord|null>(null);const [previewPdfUrl,setPreviewPdfUrl]=useState("");
  const [qrValue,setQrValue]=useState("https://tehnobootstudio.com");
  const [downloadUrl,setDownloadUrl]=useState("");
  const qrRef=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{const snapshot=data?.issuerSettings?.issuer_snapshot;if(snapshot){setIssuer({name:snapshot.name??"",address:snapshot.address??"",representative:snapshot.representative??"",phone:snapshot.phone??"",email:snapshot.email??"",taxIdentifier:snapshot.tax_identifier??""});}},[data?.issuerSettings]);
  useEffect(()=>()=>{if(previewPdfUrl)URL.revokeObjectURL(previewPdfUrl);},[previewPdfUrl]);
  const refresh=()=>Promise.all([qc.invalidateQueries({queryKey:["admin","payment-certificates"]}),qc.invalidateQueries({queryKey:["admin","payments"]})]);
  const saveSettings=useMutation({mutationFn:()=>save({data:issuer}),onSuccess:async()=>{await refresh();toast.success("Datele emitentului au fost salvate.");},onError:(e:Error)=>toast.error(e.message)});
  const uploadAssetMutation=useMutation({mutationFn:async(v:{assetType:"logo"|"signature"|"stamp";file:File})=>{
    if(v.file.size>1024*1024)throw new Error("Imaginea trebuie să aibă maximum 1 MB.");
    if(!["image/png","image/jpeg","image/webp"].includes(v.file.type))throw new Error("Sunt acceptate doar PNG, JPEG și WebP.");
    const base64=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]??"");reader.onerror=()=>reject(new Error("Fișierul nu a putut fi citit."));reader.readAsDataURL(v.file);});
    return uploadAsset({data:{assetType:v.assetType,contentType:v.file.type as "image/png"|"image/jpeg"|"image/webp",base64}});
  },onSuccess:async()=>{await refresh();toast.success("Imaginea emitentului a fost încărcată.");},onError:(e:Error)=>toast.error(e.message)});
  const issueCertificate=useMutation({mutationFn:async()=>{
    if(!data)throw new Error("Datele adeverinței nu sunt disponibile.");
    const selectedPayments=data.payments.filter((p:any)=>paymentIds.includes(p.id));
    const grouped=selectedPayments.reduce((acc:Record<string,number>,p:any)=>{acc[p.method]=(acc[p.method]??0)+Number(p.amount);return acc;},{});
    const draft:CertificateRecord={id:"preview",number:"TH-0000",verification_code:"0".repeat(64),issued_at:new Date().toISOString(),total_received:selectedPayments.reduce((s:number,p:any)=>s+Number(p.amount),0),issuer_snapshot:data.issuerSettings?.issuer_snapshot??{},customer_snapshot:data.contacts.find((c:any)=>c.id===contactId)??{},service_snapshot:{service_date:serviceContext.serviceDate,event_type:serviceContext.eventType,location:serviceContext.location,notes:serviceContext.notes},payment_methods_snapshot:Object.entries(grouped).map(([method,amount])=>({method,amount:Number(amount)})),include_client_signature_line:clientSignatureLine,include_issuer_signature:includeIssuerSignature,include_issuer_stamp:includeIssuerStamp};
    await buildCertificatePdf(draft,items.map(x=>({description:x.description,amount:Number(x.amount)})),window.location.origin+"/verify-certificate/"+draft.verification_code,qrRef.current,data.assetDataUrls,includeIssuerSignature,includeIssuerStamp);
    setIssued(null);
    const result=await issue({data:{contactId,paymentIds,items:items.map(x=>({description:x.description,amount:Number(x.amount)})),includeSignature:includeIssuerSignature,includeStamp:includeIssuerStamp,clientSignatureLine,replacesId:replacesId||undefined,serviceContext:{serviceDate:serviceContext.serviceDate||null,eventType:serviceContext.eventType,location:serviceContext.location,notes:serviceContext.notes}}});
    const certificate=result as CertificateRecord;
    const verificationUrl=window.location.origin+"/verify-certificate/"+certificate.verification_code;
    flushSync(()=>setQrValue(verificationUrl));
    const qr=qrRef.current;
    const pdfBase64=await buildCertificatePdf(certificate,items.map(x=>({description:x.description,amount:Number(x.amount)})),verificationUrl,qr,data.assetDataUrls,includeIssuerSignature,includeIssuerStamp);
    await upload({data:{certificateId:certificate.id,pdfBase64}});
    return certificate;
  },onSuccess:async(certificate)=>{setIssued(certificate);setPreviewOpen(false);setPaymentIds([]);setItems([{description:"",amount:""}]);setServiceContext({serviceDate:"",eventType:"",location:"",notes:""});setReplacesId("");await refresh();toast.success("Adeverința "+certificate.number+" a fost emisă și arhivată.");},onError:async(e:Error)=>{await refresh();toast.error(e.message+" Dacă numărul a fost deja alocat, verifică lista adeverințelor înainte de a reîncerca.");}});
  const cancelCertificate=useServerFn(paymentCancelCertificate);
  const cancelCertMutation=useMutation({mutationFn:()=>cancelCertificate({data:{certificateId:cancelCertificateId,reason:cancelReason}}),onSuccess:async()=>{setCancelCertificateId("");setCancelReason("");await refresh();toast.success("Adeverința a fost anulată; încasările au fost eliberate.");},onError:(e:Error)=>toast.error(e.message)});
  const downloadPdf=useMutation({mutationFn:async(id:string)=>download({data:{certificateId:id}}),onSuccess:r=>setDownloadUrl(r.url),onError:(e:Error)=>toast.error(e.message)});
  const retryPdf=useMutation({mutationFn:async(certificate:any)=>{
    const record:CertificateRecord={id:certificate.id,number:certificate.certificate_prefix+"-"+String(certificate.certificate_number).padStart(4,"0"),verification_code:certificate.verification_code,issued_at:certificate.issued_at,total_received:Number(certificate.total_received),issuer_snapshot:certificate.issuer_snapshot,customer_snapshot:certificate.customer_snapshot,payment_methods_snapshot:certificate.payment_methods_snapshot??[],include_client_signature_line:certificate.include_client_signature_line,include_issuer_signature:certificate.include_issuer_signature,include_issuer_stamp:certificate.include_issuer_stamp,service_snapshot:certificate.service_snapshot??{}};
    const verificationUrl=window.location.origin+"/verify-certificate/"+record.verification_code;
    flushSync(()=>setQrValue(verificationUrl));
    const certificateItems=(data?.certificateItems ?? []).filter((item:any)=>item.certificate_id===record.id).map((item:any)=>({description:item.description,amount:Number(item.amount)}));
    if(!certificateItems.length)throw new Error("Adeverința nu are poziții de servicii pentru reconstruirea PDF-ului.");
    const assets=await getCertificateAssets({data:{certificateId:record.id}});
    const pdfBase64=await buildCertificatePdf(record,certificateItems,verificationUrl,qrRef.current,assets,record.include_issuer_signature,record.include_issuer_stamp);
    await upload({data:{certificateId:record.id,pdfBase64}});
    return record;
  },onSuccess:async(record)=>{setIssued(record);await refresh();toast.success("PDF-ul original pentru "+record.number+" a fost arhivat.");},onError:(e:Error)=>toast.error(e.message)});
  if(isLoading)return <p className="text-sm text-muted-foreground">Se încarcă adeverințele…</p>;
  if(error||!data)return <p className="text-sm text-destructive">{error instanceof Error?error.message:"Nu am putut încărca adeverințele."}</p>;
  const selectedContact=data.contacts.find((c:any)=>c.id===contactId);
  const alreadyUsed=new Set(data.activePaymentIds??[]);
  const availablePayments=data.payments.filter((p:any)=>p.contact_id===contactId&&!alreadyUsed.has(p.id));
  const selectedTotal=data.payments.filter((p:any)=>paymentIds.includes(p.id)).reduce((sum:number,p:any)=>sum+Number(p.amount),0);
  const makePreview=async()=>{
    const selectedPayments=data.payments.filter((p:any)=>paymentIds.includes(p.id));
    const grouped=selectedPayments.reduce((acc:Record<string,number>,p:any)=>{acc[p.method]=(acc[p.method]??0)+Number(p.amount);return acc;},{});
    const draft:CertificateRecord={id:"preview",number:"TH-0000",verification_code:"0".repeat(64),issued_at:new Date().toISOString(),total_received:selectedPayments.reduce((s:number,p:any)=>s+Number(p.amount),0),issuer_snapshot:data.issuerSettings?.issuer_snapshot??{},customer_snapshot:data.contacts.find((c:any)=>c.id===contactId)??{},service_snapshot:{service_date:serviceContext.serviceDate,event_type:serviceContext.eventType,location:serviceContext.location,notes:serviceContext.notes},payment_methods_snapshot:Object.entries(grouped).map(([method,amount])=>({method,amount:Number(amount)})),include_client_signature_line:clientSignatureLine,include_issuer_signature:includeIssuerSignature,include_issuer_stamp:includeIssuerStamp};
    const base64=await buildCertificatePdf(draft,items.map(x=>({description:x.description,amount:Number(x.amount)})),window.location.origin+"/verify-certificate/COD-GENERAT-LA-EMITERE",null,data.assetDataUrls,includeIssuerSignature,includeIssuerStamp);
    if(!base64)throw new Error("Previzualizarea PDF nu a putut fi generată.");
    const bytes=Uint8Array.from(atob(base64),char=>char.charCodeAt(0));
    setPreviewPdfUrl(URL.createObjectURL(new Blob([bytes],{type:"application/pdf"})));
    setPreviewOpen(true);
  };
  return <div className="mt-8 space-y-6">
    <section className="rounded-2xl border border-border bg-card p-5">
      <h2 className="font-serif text-2xl">Datele emitentului</h2>
      <div className="mt-3"><PaymentCertificateTemplateEditor /></div>
      <p className="mt-1 text-sm text-muted-foreground">Aceste informații sunt copiate în fiecare adeverință la momentul emiterii.</p>
      <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();saveSettings.mutate();}}>
        <div className="space-y-1"><Label>Nume emitent *</Label><Input required value={issuer.name} onChange={e=>setIssuer({...issuer,name:e.target.value})}/></div>
        <div className="space-y-1"><Label>Reprezentant</Label><Input value={issuer.representative} onChange={e=>setIssuer({...issuer,representative:e.target.value})}/></div>
        <div className="space-y-1 sm:col-span-2"><Label>Adresă *</Label><Input required value={issuer.address} onChange={e=>setIssuer({...issuer,address:e.target.value})}/></div>
        <div className="space-y-1"><Label>Telefon</Label><Input value={issuer.phone} onChange={e=>setIssuer({...issuer,phone:e.target.value})}/></div>
        <div className="space-y-1"><Label>E-mail</Label><Input type="email" value={issuer.email} onChange={e=>setIssuer({...issuer,email:e.target.value})}/></div>
        <div className="space-y-1"><Label>Identificator fiscal (opțional)</Label><Input value={issuer.taxIdentifier} onChange={e=>setIssuer({...issuer,taxIdentifier:e.target.value})}/></div>
        <div className="flex items-end"><Button variant="outline" disabled={saveSettings.isPending}>{saveSettings.isPending?"Se salvează…":"Salvează datele emitentului"}</Button></div>
        <div className="space-y-2 sm:col-span-2">
          <Label>Logo emitent (PNG, JPEG sau WebP, maximum 1 MB)</Label>
          <Input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)uploadAssetMutation.mutate({assetType:"logo",file});e.currentTarget.value="";}}/>
          {data.assetDataUrls?.logo?<img src={data.assetDataUrls.logo} alt="Logo emitent" className="h-16 max-w-48 rounded border border-border object-contain p-1"/>:<p className="text-xs text-muted-foreground">Nu este încărcat un logo.</p>}
        </div>
        <div className="space-y-2">
          <Label>Imagine semnătură (PNG, JPEG sau WebP, maximum 1 MB)</Label>
          <Input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)uploadAssetMutation.mutate({assetType:"signature",file});e.currentTarget.value="";}}/>
          {data.assetDataUrls?.signature?<img src={data.assetDataUrls.signature} alt="Semnătură emitent" className="h-16 max-w-48 rounded border border-border object-contain p-1"/>:<p className="text-xs text-muted-foreground">Nu este încărcată o semnătură.</p>}
        </div>
        <div className="space-y-2">
          <Label>Imagine ștampilă (PNG, JPEG sau WebP, maximum 1 MB)</Label>
          <Input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)uploadAssetMutation.mutate({assetType:"stamp",file});e.currentTarget.value="";}}/>
          {data.assetDataUrls?.stamp?<img src={data.assetDataUrls.stamp} alt="Ștampilă emitent" className="h-16 max-w-48 rounded border border-border object-contain p-1"/>:<p className="text-xs text-muted-foreground">Nu este încărcată o ștampilă.</p>}
        </div>

      </form>
    </section>
    <section className="rounded-2xl border border-border bg-card p-5">
      <h2 className="font-serif text-2xl">Emitere adeverință</h2>
      <p className="mt-1 text-sm text-muted-foreground">Numărul TH și codul de verificare sunt alocate numai după confirmarea emiterii. Adeverința include doar încasări reale, selectate integral.</p>
      <div className="mt-4 grid gap-4">
        <div className="space-y-1"><Label>Client *</Label><select value={contactId} onChange={e=>{setContactId(e.target.value);setPaymentIds([]);}} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Selectează clientul</option>{data.contacts.map((c:any)=><option key={c.id} value={c.id}>{c.full_name}</option>)}</select></div>
        {selectedContact?<div className="rounded-lg bg-muted/40 p-3 text-sm">{selectedContact.phone||"Fără telefon"} · {selectedContact.email||"Fără e-mail"}</div>:null}
        <div className="space-y-2"><Label>Încasări incluse *</Label>{availablePayments.length===0?<p className="text-sm text-muted-foreground">Nu există încasări disponibile pentru acest client.</p>:availablePayments.map((p:any)=><label key={p.id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-border p-3 text-sm"><input type="checkbox" checked={paymentIds.includes(p.id)} onChange={e=>setPaymentIds(e.target.checked?[...paymentIds,p.id]:paymentIds.filter(id=>id!==p.id))}/><span className="flex-1">{new Date(p.paid_at).toLocaleString("ro-RO")} · {methodLabels[p.method]} {p.reference?"· "+p.reference:""}</span><strong>{money(Number(p.amount))}</strong></label>)}</div>
        {paymentIds.length>0?<p className="text-sm font-medium">Totalul încasărilor selectate: {money(selectedTotal)}</p>:null}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label>Data serviciului (opțional)</Label><Input type="date" value={serviceContext.serviceDate} onChange={e=>setServiceContext({...serviceContext,serviceDate:e.target.value})}/></div>
          <div className="space-y-1"><Label>Tip eveniment (opțional)</Label><Input value={serviceContext.eventType} onChange={e=>setServiceContext({...serviceContext,eventType:e.target.value})} placeholder="Eveniment privat, ședință foto…"/></div>
          <div className="space-y-1 sm:col-span-2"><Label>Locație (opțional)</Label><Input value={serviceContext.location} onChange={e=>setServiceContext({...serviceContext,location:e.target.value})}/></div>
          <div className="space-y-1 sm:col-span-2"><Label>Mențiuni (opțional)</Label><Input value={serviceContext.notes} onChange={e=>setServiceContext({...serviceContext,notes:e.target.value})}/></div>
        </div>
        <div className="space-y-2"><div className="flex items-center justify-between"><Label>Servicii și valori</Label><Button type="button" size="sm" variant="outline" onClick={()=>setItems([...items,{description:"",amount:""}])}>Adaugă serviciu</Button></div>
          {items.map((item,index)=><div key={index} className="grid gap-2 sm:grid-cols-[1fr_180px_auto]"><Input placeholder="Denumirea serviciului" value={item.description} onChange={e=>setItems(items.map((x,i)=>i===index?{...x,description:e.target.value}:x))}/><Input type="number" min="0" step="0.01" placeholder="Valoare (RON)" value={item.amount} onChange={e=>setItems(items.map((x,i)=>i===index?{...x,amount:e.target.value}:x))}/>{items.length>1?<Button type="button" variant="ghost" onClick={()=>setItems(items.filter((_,i)=>i!==index))}>Elimină</Button>:null}</div>)}
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={includeIssuerSignature} disabled={!data.assetDataUrls?.signature} onChange={e=>setIncludeIssuerSignature(e.target.checked)}/>Include semnătura emitentului în PDF</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={includeIssuerStamp} disabled={!data.assetDataUrls?.stamp} onChange={e=>setIncludeIssuerStamp(e.target.checked)}/>Include ștampila emitentului în PDF</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={clientSignatureLine} onChange={e=>setClientSignatureLine(e.target.checked)}/>Include linie pentru semnătura clientului</label>
        <div><Button type="button" disabled={!data.issuerSettings||!contactId||paymentIds.length===0||items.some(x=>!x.description.trim()||x.amount===""||!Number.isFinite(Number(x.amount))||Number(x.amount)<0)} onClick={async()=>{try{await makePreview();}catch(e){toast.error(e instanceof Error?e.message:"Previzualizarea nu a putut fi generată.");}}}>Previzualizează adeverința</Button></div>
        {previewOpen?<div className="space-y-4 rounded-xl border border-primary/30 bg-muted/20 p-4">
          <h3 className="font-serif text-xl">Previzualizare înainte de emitere</h3>
          {previewPdfUrl?<iframe title="Previzualizare PDF adeverință" src={previewPdfUrl} className="h-[70vh] w-full rounded-lg border border-border bg-white"/>:null}
          <div className="grid gap-3 text-sm sm:grid-cols-2"><div><p className="text-xs text-muted-foreground">Emitent</p><p className="font-medium">{data.issuerSettings?.issuer_snapshot?.name}</p><p>{data.issuerSettings?.issuer_snapshot?.address}</p></div><div><p className="text-xs text-muted-foreground">Client</p><p className="font-medium">{selectedContact?.full_name}</p><p>{selectedContact?.phone||"—"} · {selectedContact?.email||"—"}</p></div></div>
          <div><p className="mb-2 text-xs text-muted-foreground">Servicii incluse</p>{items.map((item,i)=><div key={i} className="flex justify-between gap-3 border-b border-border/60 py-2 text-sm"><span>{item.description}</span><strong>{money(Number(item.amount))}</strong></div>)}</div>
          <div><p className="mb-2 text-xs text-muted-foreground">Încasări selectate</p>{data.payments.filter((p:any)=>paymentIds.includes(p.id)).map((p:any)=><div key={p.id} className="flex justify-between gap-3 py-1 text-sm"><span>{methodLabels[p.method]} · {new Date(p.paid_at).toLocaleDateString("ro-RO")}</span><strong>{money(Number(p.amount))}</strong></div>)}</div>
          <div className="flex items-center justify-between border-t border-border pt-3"><span className="font-semibold">Total încasat</span><strong className="text-lg">{money(selectedTotal)}</strong></div>
          <p className="text-xs text-muted-foreground">Numărul TH și codul QR vor fi alocate după confirmare. După emitere, documentul original nu va putea fi modificat; corectarea se va face prin anulare și reemitere.</p>
          <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={()=>setPreviewOpen(false)}>Înapoi la editare</Button><Button type="button" variant="outline" onClick={async()=>{try{await makePreview();}catch(e){toast.error(e instanceof Error?e.message:"Previzualizarea nu a putut fi actualizată.");}}}>Actualizează previzualizarea</Button><Button type="button" disabled={issueCertificate.isPending} onClick={()=>issueCertificate.mutate()}>{issueCertificate.isPending?"Se emite și se arhivează…":"Confirmă și emite adeverința"}</Button></div>
        </div>:null}
        {issued?<p className="text-sm text-emerald-700">Adeverința {issued.number} a fost emisă și arhivată cu succes.</p>:null}
        {downloadUrl?<a className="text-sm underline" href={downloadUrl} target="_blank" rel="noreferrer">Deschide PDF-ul original</a>:null}
        <div className="sr-only" aria-hidden="true"><QRCodeCanvas ref={qrRef} value={qrValue} size={256} level="H" includeMargin/></div>
      </div>
    </section>
    <section className="rounded-2xl border border-border bg-card p-5">
      <h2 className="mb-4 font-serif text-2xl">Arhiva adeverințelor</h2>
      <div className="space-y-3">{data.certificates.map((c:any)=><div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3"><div><p className="font-medium">{c.certificate_prefix}-{String(c.certificate_number).padStart(4,"0")} · {c.customer_snapshot?.full_name||"Client"}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(c.issued_at).toLocaleString("ro-RO")} · {money(Number(c.total_received))}</p><p className="mt-1 text-xs">{c.status==="issued"?"Validă":"Anulată"} · PDF: {c.pdf_status==="stored"?"Arhivat":"În așteptare"}</p></div><div className="flex flex-wrap gap-2">{c.pdf_status==="stored"?<Button size="sm" variant="outline" onClick={()=>downloadPdf.mutate(c.id)} disabled={downloadPdf.isPending}>Descarcă PDF original</Button>:c.status==="issued"?<Button size="sm" variant="outline" onClick={()=>retryPdf.mutate(c)} disabled={retryPdf.isPending}>Generează / reia PDF</Button>:<span className="text-xs text-amber-700">PDF ne-arhivat</span>}{c.status==="issued"?<Button size="sm" variant="outline" onClick={()=>{setCancelCertificateId(c.id);setCancelReason("");}}>Anulează</Button>:null}{c.status==="cancelled"&&!c.reissued_as_id?<Button size="sm" variant="outline" onClick={()=>{setContactId(c.contact_id);setPaymentIds(data.certificatePaymentLinks.filter((x:any)=>x.certificate_id===c.id).map((x:any)=>x.payment_id));setItems(data.certificateItems.filter((x:any)=>x.certificate_id===c.id).map((x:any)=>({description:x.description,amount:String(x.amount)})));setServiceContext({serviceDate:c.service_snapshot?.service_date??"",eventType:c.service_snapshot?.event_type??"",location:c.service_snapshot?.location??"",notes:c.service_snapshot?.notes??""});setIncludeIssuerSignature(Boolean(c.include_issuer_signature));setIncludeIssuerStamp(Boolean(c.include_issuer_stamp));setReplacesId(c.id);setPreviewOpen(false);window.scrollTo({top:0,behavior:"smooth"});}}>Pregătește reemiterea</Button>:null}</div></div>)}</div>
      {cancelCertificateId?<form className="mt-5 space-y-3 rounded-xl border border-destructive/30 p-4" onSubmit={e=>{e.preventDefault();cancelCertMutation.mutate();}}><h3 className="font-medium">Anulare adeverință</h3><div className="space-y-1"><Label>Motivul anulării este obligatoriu</Label><Input required value={cancelReason} onChange={e=>setCancelReason(e.target.value)} placeholder="Descrie motivul anulării"/></div><div className="flex gap-2"><Button disabled={cancelCertMutation.isPending||!cancelReason.trim()}>{cancelCertMutation.isPending?"Se anulează…":"Confirmă anularea"}</Button><Button type="button" variant="outline" onClick={()=>setCancelCertificateId("")}>Renunță</Button></div></form>:null}
      {data.certificates.length===0?<p className="text-sm text-muted-foreground">Nu există încă adeverințe emise.</p>:null}
    </section>
  </div>;
}
