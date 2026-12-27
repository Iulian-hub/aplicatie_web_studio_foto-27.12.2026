import { useEffect, useState } from "react";
import { useLocation, Link } from "@tanstack/react-router";
import { Check, Cookie, Settings2, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const CONSENT_KEY = "tbs-cookie-consent";
const POLICY_VERSION = 1;

type Consent = {
  necessary: true;
  preferences: boolean;
  analytics: boolean;
  marketing: boolean;
  policyVersion: number;
  updatedAt: string;
};

const defaultConsent: Consent = {
  necessary: true,
  preferences: false,
  analytics: false,
  marketing: false,
  policyVersion: POLICY_VERSION,
  updatedAt: "",
};

export function CookieConsentBanner() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const [ready, setReady] = useState(false);
  const [consent, setConsent] = useState<Consent | null>(null);
  const [customizing, setCustomizing] = useState(false);
  const [draft, setDraft] = useState(defaultConsent);

  const isAuthenticatedArea =
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    (pathname.startsWith("/partner") && pathname !== "/partner/login");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(CONSENT_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as Partial<Consent>;
        if (parsed.policyVersion === POLICY_VERSION && parsed.necessary === true) {
          const saved: Consent = {
            necessary: true,
            preferences: parsed.preferences === true,
            analytics: parsed.analytics === true,
            marketing: parsed.marketing === true,
            policyVersion: POLICY_VERSION,
            updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
          };
          setConsent(saved);
          setDraft(saved);
        }
      }
    } catch {
      // If storage is unavailable or malformed, ask for consent again.
    } finally {
      setReady(true);
    }
  }, []);

  function saveConsent(next: Consent) {
    const value: Consent = {
      ...next,
      necessary: true,
      policyVersion: POLICY_VERSION,
      updatedAt: new Date().toISOString(),
    };
    try {
      window.localStorage.setItem(CONSENT_KEY, JSON.stringify(value));
    } catch {
      // The choice remains active for this page view even if storage is blocked.
    }
    setConsent(value);
    setDraft(value);
    setCustomizing(false);
  }

  if (!ready || isAuthenticatedArea) return null;

  if (consent && !customizing) {
    return (
      <div className="fixed bottom-4 right-4 z-[9990]">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-full border-border/80 bg-background/95 shadow-lg backdrop-blur"
          onClick={() => {
            setDraft(consent);
            setCustomizing(true);
          }}
          aria-label="Deschide setările cookie"
        >
          <Settings2 className="mr-2 size-4" />
          Setări cookies
        </Button>
      </div>
    );
  }

  return (
    <aside
      className="fixed inset-x-3 bottom-3 z-[9990] mx-auto w-auto max-w-3xl rounded-2xl border border-border/80 bg-card/95 p-4 text-card-foreground shadow-2xl backdrop-blur-xl sm:inset-x-5 sm:bottom-5 sm:p-5"
      role="dialog"
      aria-modal="false"
      aria-labelledby="cookie-consent-title"
      aria-describedby="cookie-consent-description"
    >
      <div className="flex items-start gap-3">
        <div className="hidden size-10 shrink-0 place-items-center rounded-xl border border-border bg-background sm:grid">
          <Cookie className="size-5 text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h2 id="cookie-consent-title" className="font-serif text-xl font-medium">
              Confidențialitatea ta contează
            </h2>
            {consent && (
              <button
                type="button"
                onClick={() => setCustomizing(false)}
                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label="Închide setările"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
          <p id="cookie-consent-description" className="mt-1 text-sm leading-6 text-muted-foreground">
            Folosim tehnologii necesare pentru funcționarea site-ului. Cu acordul tău, putem activa și tehnologii opționale pentru preferințe, analiză și marketing. Poți modifica alegerea oricând.
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            <Link to="/politica-cookies" className="underline underline-offset-4 hover:text-foreground">
              Citește politica privind cookie-urile
            </Link>
          </p>

          {customizing && (
            <div className="mt-4 space-y-3 rounded-xl border border-border bg-background/70 p-3">
              <ConsentOption
                title="Strict necesare"
                description="Asigură funcționarea și securitatea site-ului. Sunt întotdeauna active."
                checked
                disabled
              />
              <ConsentOption
                title="Preferințe"
                description="Rețin alegeri precum setările de afișare."
                checked={draft.preferences}
                onChange={(value) => setDraft((current) => ({ ...current, preferences: value }))}
              />
              <ConsentOption
                title="Analiză"
                description="Ne ajută să înțelegem utilizarea site-ului și să îl îmbunătățim."
                checked={draft.analytics}
                onChange={(value) => setDraft((current) => ({ ...current, analytics: value }))}
              />
              <ConsentOption
                title="Marketing"
                description="Permit tehnologii folosite pentru măsurarea și personalizarea comunicărilor de marketing."
                checked={draft.marketing}
                onChange={(value) => setDraft((current) => ({ ...current, marketing: value }))}
              />
            </div>
          )}

          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            <Button type="button" variant="outline" className="sm:min-w-36" onClick={() => saveConsent(defaultConsent)}>
              Doar necesare
            </Button>
            {!customizing ? (
              <Button type="button" variant="outline" className="sm:min-w-36" onClick={() => setCustomizing(true)}>
                Personalizează
              </Button>
            ) : (
              <Button type="button" variant="outline" className="sm:min-w-36" onClick={() => saveConsent(draft)}>
                Salvează selecția
              </Button>
            )}
            <Button
              type="button"
              className="sm:min-w-36"
              onClick={() => saveConsent({ ...defaultConsent, preferences: true, analytics: true, marketing: true })}
            >
              <Check className="mr-2 size-4" />
              Acceptă toate
            </Button>
          </div>
        </div>
      </div>
    </aside>
  );
}

function ConsentOption({
  title,
  description,
  checked,
  disabled = false,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        className="mt-1 size-4 accent-current"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange?.(event.target.checked)}
      />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {title}
          {disabled && <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Activ permanent</span>}
        </span>
        <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{description}</span>
      </span>
    </label>
  );
}
