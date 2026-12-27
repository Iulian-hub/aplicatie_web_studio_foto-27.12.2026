import { useRef } from "react";
import { Download, Printer, QrCode } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export function QrCodeDialog({ url }: { url: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  function downloadPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = "studio-private-gallery-qr.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
    toast.success("Codul QR a fost descărcat");
  }

  function printQr() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const image = canvas.toDataURL("image/png");
    const printWindow = window.open("", "_blank", "width=600,height=700");
    if (!printWindow) { toast.error("Permite ferestrele pop-up pentru a imprima codul QR"); return; }
    printWindow.document.write(`<!doctype html><html><head><title>Foto-Video Studio — Private Gallery</title><style>@page{margin:20mm}body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:Arial,sans-serif}.sheet{text-align:center}img{width:360px;height:360px;image-rendering:pixelated}h1{margin:0 0 8px;font-size:22px;font-weight:500}p{margin:0 0 24px;color:#555;font-size:13px}</style></head><body><div class="sheet"><h1>Private Gallery</h1><p>Scanează pentru a deschide galeria ta Foto-Video Studio</p><img src="${image}" alt="Cod QR pentru galeria privată" /></div><script>window.onload=()=>{window.print();window.close()};</script></body></html>`);
    printWindow.document.close();
  }

  return (
    <Dialog>
      <DialogTrigger asChild><Button type="button" variant="outline" size="sm"><QrCode />Cod QR</Button></DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Cod QR pentru galeria privată</DialogTitle><DialogDescription>Oricine scanează acest cod poate deschide linkul privat al acestui client.</DialogDescription></DialogHeader>
        <div className="flex justify-center py-4"><div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-border">
          <QRCodeCanvas ref={canvasRef} value={url} size={320} level="H" includeMargin bgColor="#ffffff" fgColor="#111111" />
        </div></div>
        <p className="break-all rounded border border-border bg-muted/40 px-3 py-2 text-center text-xs text-muted-foreground">{url}</p>
        <DialogFooter className="sm:justify-center">
          <Button type="button" variant="outline" onClick={downloadPng}><Download />Descarcă PNG</Button>
          <Button type="button" onClick={printQr}><Printer />Printează</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
