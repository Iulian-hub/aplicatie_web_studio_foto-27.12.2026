import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { QrCodeDialog } from "@/components/QrCodeDialog";

export function PrivateLink({ token, alias, className }: { token: string; alias?: string | null; className?: string }) {
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const safeAlias = alias?.trim().replace(/[^a-zA-Z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  const url = `${origin}/g/${token}${safeAlias ? `/${safeAlias}` : ""}`;

  return (
    <div className={`flex flex-wrap items-center gap-3 ${className ?? ""}`}>
      <code className="min-w-0 flex-1 truncate rounded border border-border bg-background px-3 py-2 text-xs">{url}</code>
      <Button type="button" variant="outline" size="sm" onClick={async () => {
        await navigator.clipboard.writeText(url);
        toast.success("Linkul privat a fost copiat");
      }}>Copiază</Button>
      {origin ? <QrCodeDialog url={url} /> : null}
    </div>
  );
}
