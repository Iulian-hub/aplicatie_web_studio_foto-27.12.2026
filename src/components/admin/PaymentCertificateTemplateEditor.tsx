import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Grid3X3, Lock, Plus, QrCode, RotateCcw, Save, Trash2, Unlock } from "lucide-react";

type TemplateElement = {
  id: string;
  type: "brand" | "title" | "certificate-number" | "customer" | "services" | "qr" | "verification" | "signature" | "stamp" | "custom-text" | "line";
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  text?: string;
  locked?: boolean;
};

const STORAGE_KEY = "tehnobootstudio.payment-certificate-template.v1";
const defaults: TemplateElement[] = [
  { id: "brand", type: "brand", label: "Tehno-Boot Studio", x: 8, y: 5, width: 84, height: 7, fontSize: 18 },
  { id: "title", type: "title", label: "Titlu adeverință", x: 8, y: 15, width: 84, height: 7, fontSize: 17 },
  { id: "certificate-number", type: "certificate-number", label: "Număr și dată", x: 8, y: 25, width: 84, height: 6, fontSize: 10 },
  { id: "customer", type: "customer", label: "Date client și emitent", x: 8, y: 34, width: 84, height: 22, fontSize: 10 },
  { id: "services", type: "services", label: "Servicii și încasări", x: 8, y: 59, width: 84, height: 18, fontSize: 10 },
  { id: "verification", type: "verification", label: "Adresă verificare", x: 8, y: 81, width: 56, height: 8, fontSize: 8 },
  { id: "qr", type: "qr", label: "Cod QR", x: 75, y: 79, width: 17, height: 12, fontSize: 9 },
  { id: "signature", type: "signature", label: "Semnătură", x: 8, y: 92, width: 25, height: 5, fontSize: 8 },
  { id: "stamp", type: "stamp", label: "Ștampilă", x: 72, y: 90, width: 18, height: 7, fontSize: 8 },
];

const sampleText = (element: TemplateElement) => {
  switch (element.type) {
    case "brand": return "Tehno-Boot Studio";
    case "title": return "ADEVERINȚĂ DE PLATĂ";
    case "certificate-number": return "Număr: TH-0001 · Data: 02.01.2027";
    case "customer": return "EMITENT · CLIENT\nNume, adresă și date de contact";
    case "services": return "SERVICII ȘI ÎNCASĂRI\nDescriere serviciu · Valoare";
    case "verification": return "Verificare online: https://tehnobootstudio.com/verify-certificate/…";
    case "qr": return "QR";
    case "signature": return "Semnătura emitentului";
    case "stamp": return "ȘTAMPILĂ";
    case "line": return "────────────";
    default: return element.text || "Text personalizat";
  }
};

export type CertificateTemplate = { version: 1; elements: TemplateElement[]; snapToGrid: boolean };

export function PaymentCertificateTemplateEditor({ onTemplateChange }: { onTemplateChange?: (template: CertificateTemplate) => void }) {
  const [open, setOpen] = useState(false);
  const [elements, setElements] = useState<TemplateElement[]>(defaults);
  const [selectedId, setSelectedId] = useState("qr");
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const selected = elements.find((element) => element.id === selectedId) ?? null;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CertificateTemplate;
        if (parsed.version === 1 && Array.isArray(parsed.elements)) setElements(parsed.elements);
      }
    } catch { /* Păstrăm șablonul implicit dacă datele locale sunt invalide. */ }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) onTemplateChange?.({ version: 1, elements, snapToGrid });
  }, [elements, snapToGrid, loaded, onTemplateChange]);

  const update = (id: string, patch: Partial<TemplateElement>) => setElements((current) => current.map((element) => element.id === id ? { ...element, ...patch } : element));
  const addText = () => {
    const id = `custom-${Date.now()}`;
    setElements((current) => [...current, { id, type: "custom-text", label: "Text personalizat", text: "Text nou", x: 35, y: 45, width: 30, height: 6, fontSize: 10 }]);
    setSelectedId(id);
  };
  const save = () => {
    const template: CertificateTemplate = { version: 1, elements, snapToGrid };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(template));
    onTemplateChange?.(template);
  };
  const reset = () => {
    setElements(defaults);
    setSnapToGrid(true);
    setSelectedId("qr");
    localStorage.removeItem(STORAGE_KEY);
  };
  const moveLayer = (direction: -1 | 1) => {
    if (!selected) return;
    setElements((current) => {
      const index = current.findIndex((element) => element.id === selected.id);
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const currentElement = next[index];
      const targetElement = next[target];
      if (!currentElement || !targetElement) return current;
      next[index] = targetElement;
      next[target] = currentElement;
      return next;
    });
  };
  const stageElements = useMemo(() => elements, [elements]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button type="button" variant="outline" className="gap-2"><Grid3X3 className="size-4"/>Editor grafic șablon PDF</Button></DialogTrigger>
      <DialogContent className="max-h-[94vh] max-w-6xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editor grafic adeverință</DialogTitle>
          <DialogDescription>Mută elementele direct pe pagina A4. Coordonatele sunt relative la pagină, iar grila și ghidajele te ajută să păstrezi alinierea.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={addText}><Plus className="mr-1 size-4"/>Text</Button>
                <Button type="button" size="sm" variant={snapToGrid ? "default" : "outline"} onClick={() => setSnapToGrid((value) => !value)}><Grid3X3 className="mr-1 size-4"/>Grilă {snapToGrid ? "activă" : "oprită"}</Button>
              </div>
              <span className="text-xs text-muted-foreground">A4 · portret · 210 × 297 mm</span>
            </div>
            <div className="mx-auto w-full max-w-[560px] rounded-lg border bg-muted/40 p-3">
              <div className="relative mx-auto aspect-[210/297] w-full overflow-hidden border bg-white text-neutral-900 shadow-sm" style={{ backgroundImage: snapToGrid ? "linear-gradient(to right, #e5e7eb 1px, transparent 1px), linear-gradient(to bottom, #e5e7eb 1px, transparent 1px)" : undefined, backgroundSize: "5% 5%" }}>
                <div className="pointer-events-none absolute inset-[5%] border border-dashed border-amber-400/70"/>
                {stageElements.map((element) => {
                  const active = selectedId === element.id;
                  return <div key={element.id} role="button" tabIndex={0} aria-label={element.label} onClick={() => setSelectedId(element.id)}
                    onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") setSelectedId(element.id); }}
                    onPointerDown={(event) => {
                      if (element.locked) return;
                      event.preventDefault();
                      setSelectedId(element.id);
                      const target = event.currentTarget as HTMLDivElement;
                      target.setPointerCapture(event.pointerId);
                      const startX = event.clientX, startY = event.clientY, initialX = element.x, initialY = element.y;
                      const rect = target.parentElement!.getBoundingClientRect();
                      const move = (pointerEvent: PointerEvent) => {
                        let x = initialX + (pointerEvent.clientX - startX) / rect.width * 100;
                        let y = initialY + (pointerEvent.clientY - startY) / rect.height * 100;
                        if (snapToGrid) { x = Math.round(x / 2) * 2; y = Math.round(y / 2) * 2; }
                        update(element.id, { x: Math.max(0, Math.min(100 - element.width, x)), y: Math.max(0, Math.min(100 - element.height, y)) });
                      };
                      const stop = () => { target.removeEventListener("pointermove", move); target.removeEventListener("pointerup", stop); target.removeEventListener("pointercancel", stop); };
                      target.addEventListener("pointermove", move);
                      target.addEventListener("pointerup", stop);
                      target.addEventListener("pointercancel", stop);
                    }}
                    className={`absolute flex cursor-move select-none items-center justify-center overflow-hidden whitespace-pre-line border px-1 text-center leading-tight ${active ? "z-20 border-blue-600 bg-blue-50/90 ring-2 ring-blue-500" : "border-dashed border-neutral-400/80 bg-white/80"} ${element.type === "qr" ? "font-mono" : ""}`}
                    style={{ left: `${element.x}%`, top: `${element.y}%`, width: `${element.width}%`, height: `${element.height}%`, fontSize: `min(${element.fontSize}px, 2.4vw)` }}>
                    {element.type === "qr" ? <QrCode className="h-full max-h-full w-auto"/> : element.type === "line" ? "────────────" : sampleText(element)}
                  </div>;
                })}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Chenarul galben indică zona de siguranță. Selectează un element, apoi modifică proprietățile din panoul din dreapta. Elemente blocate nu pot fi mutate.</p>
          </div>
          <aside className="space-y-4">
            <div className="space-y-2 rounded-lg border p-3">
              <h3 className="text-sm font-semibold">Elemente și straturi</h3>
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {elements.map((element) => <button key={element.id} type="button" onClick={() => setSelectedId(element.id)} className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-xs ${selectedId === element.id ? "bg-accent font-medium" : "hover:bg-muted"}`}><span className="truncate">{element.label}</span>{element.locked ? <Lock className="size-3"/> : null}</button>)}
              </div>
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" className="flex-1" onClick={() => moveLayer(-1)} disabled={!selected}><ArrowUp className="mr-1 size-3"/>Față</Button>
                <Button type="button" size="sm" variant="outline" className="flex-1" onClick={() => moveLayer(1)} disabled={!selected}><ArrowDown className="mr-1 size-3"/>Spate</Button>
              </div>
            </div>
            {selected ? <div className="space-y-3 rounded-lg border p-3">
              <h3 className="text-sm font-semibold">Proprietăți element</h3>
              <p className="text-xs text-muted-foreground">{selected.label}</p>
              {selected.type === "custom-text" ? <div className="space-y-1"><Label>Conținut</Label><Input value={selected.text ?? ""} onChange={(event) => update(selected.id, { text: event.target.value })}/></div> : null}
              <div className="grid grid-cols-2 gap-2">
                {(["x", "y", "width", "height", "fontSize"] as const).map((key) => <div key={key} className="space-y-1"><Label>{({ x: "X (%)", y: "Y (%)", width: "Lățime (%)", height: "Înălțime (%)", fontSize: "Font (px)" })[key]}</Label><Input type="number" min={key === "fontSize" ? 5 : 0} max={key === "fontSize" ? 48 : 100} value={selected[key]} onChange={(event) => update(selected.id, { [key]: Number(event.target.value) })}/></div>)}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => update(selected.id, { locked: !selected.locked })}>{selected.locked ? <Unlock className="mr-1 size-3"/> : <Lock className="mr-1 size-3"/>}{selected.locked ? "Deblochează" : "Blochează"}</Button>
                {selected.type === "custom-text" || selected.type === "line" ? <Button type="button" size="sm" variant="destructive" onClick={() => { setElements((current) => current.filter((element) => element.id !== selected.id)); setSelectedId("qr"); }}><Trash2 className="mr-1 size-3"/>Șterge</Button> : null}
              </div>
            </div> : null}
            <div className="flex flex-col gap-2">
              <Button type="button" onClick={save}><Save className="mr-2 size-4"/>Salvează șablonul</Button>
              <Button type="button" variant="outline" onClick={reset}><RotateCcw className="mr-2 size-4"/>Revino la șablonul inițial</Button>
              <p className="text-xs text-muted-foreground">În această etapă, șablonul este salvat în browserul acestui dispozitiv. Sincronizarea securizată în contul administratorului și aplicarea tuturor pozițiilor în PDF urmează să fie conectate înainte de utilizarea pentru emitere.</p>
            </div>
          </aside>
        </div>
      </DialogContent>
    </Dialog>
  );
}
