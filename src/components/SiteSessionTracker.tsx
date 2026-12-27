import { useEffect, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Activity, Users } from "lucide-react";
import { heartbeatSiteSession } from "@/lib/site-capacity.functions";

const SESSION_KEY = "tbs-live-visitor-id";
const HEARTBEAT_MS = 30_000;

function getVisitorId() {
  let id = window.sessionStorage.getItem(SESSION_KEY);
  if (!id) {
    id = window.crypto.randomUUID();
    window.sessionStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

export function SiteSessionTracker() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const heartbeat = useServerFn(heartbeatSiteSession);
  const [blocked, setBlocked] = useState(false);
  const [limit, setLimit] = useState(20);
  const [activeCount, setActiveCount] = useState(0);

  useEffect(() => {
    // Keep admin/auth/partner workflows reachable even when a public visitor cap is reached.
    if (pathname.startsWith("/admin") || pathname.startsWith("/auth") || pathname.startsWith("/partner")) {
      setBlocked(false);
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    const visitorId = getVisitorId();
    const isGallery = pathname.startsWith("/g/");

    const ping = async () => {
      try {
        const result = await heartbeat({ data: { visitorId, path: pathname, isGallery } });
        if (cancelled) return;
        setLimit(result.maxSessions);
        setActiveCount(result.activeCount);
        setBlocked(!result.accepted && result.enforcementEnabled && (result.scope === "global" || isGallery));
      } catch {
        // Monitoring must fail open: a telemetry/database outage must not take the public site down.
        if (!cancelled) setBlocked(false);
      }
    };

    void ping();
    timer = setInterval(() => { void ping(); }, HEARTBEAT_MS);
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [pathname, heartbeat]);

  if (!blocked) return null;

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-background/95 p-5 backdrop-blur-sm" role="alertdialog" aria-modal="true" aria-labelledby="capacity-limit-title">
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-7 text-center shadow-2xl">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-border bg-background">
          <Users className="size-6" />
        </div>
        <h1 id="capacity-limit-title" className="mt-5 font-serif text-3xl font-light">Galeria este momentan ocupată</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Au fost atinse limita de {limit} sesiuni simultane. Pagina va încerca din nou automat când se eliberează un loc. Nu trebuie să reîncarci pagina.
        </p>
        <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-xs text-muted-foreground">
          <Activity className="size-3.5" /> {activeCount} sesiuni active
        </div>
      </div>
    </div>
  );
}
