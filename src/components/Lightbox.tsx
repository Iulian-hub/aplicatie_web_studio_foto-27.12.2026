import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Download, Heart, X } from "lucide-react";
import { Watermark, type WatermarkPosition } from "@/components/Watermark";

export type LightboxItem = {
  id: string;
  filename: string;
  previewUrl: string | null;
  favorite: boolean;
};

type SlideDirection = "next" | "previous";

export function Lightbox({
  items,
  index,
  onClose,
  onIndex,
  onToggleFavorite,
  onDownload,
  allowDownloads,
  watermark,
}: {
  items: LightboxItem[];
  index: number;
  onClose: () => void;
  onIndex: (next: number) => void;
  onToggleFavorite: (item: LightboxItem) => void;
  onDownload: (item: LightboxItem) => void;
  allowDownloads: boolean;
  watermark: { enabled: boolean; text: string; opacity: number; position: WatermarkPosition };
}) {
  const item = items[index];
  const touchX = useRef<number | null>(null);
  const hideControlsTimer = useRef<number | null>(null);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [slideDirection, setSlideDirection] = useState<SlideDirection>("next");
  const photoRef = useRef<HTMLImageElement | null>(null);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (hideControlsTimer.current) window.clearTimeout(hideControlsTimer.current);

    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      hideControlsTimer.current = window.setTimeout(() => setControlsVisible(false), 2400);
    }
  }, []);

  const navigate = useCallback(
    (direction: SlideDirection) => {
      if (items.length < 2) return;
      setSlideDirection(direction);
      onIndex(direction === "next" ? (index + 1) % items.length : (index - 1 + items.length) % items.length);
      revealControls();
    },
    [index, items.length, onIndex, revealControls],
  );

  useLayoutEffect(() => {
    photoRef.current?.style.setProperty("view-transition-name", "album-photo");
  }, [item?.id]);

  useEffect(() => {
    revealControls();
    return () => {
      if (hideControlsTimer.current) window.clearTimeout(hideControlsTimer.current);
    };
  }, [index, revealControls]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") navigate("next");
      if (e.key === "ArrowLeft") navigate("previous");
      if (e.key === "Escape" || e.key.startsWith("Arrow")) revealControls();
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate, onClose, revealControls]);

  if (!item) return null;

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-[#080808] text-white"
      onPointerMove={revealControls}
      onTouchStart={(e) => {
        touchX.current = e.touches[0]?.clientX ?? null;
        revealControls();
      }}
      onTouchEnd={(e) => {
        const start = touchX.current;
        const end = e.changedTouches[0]?.clientX ?? null;
        touchX.current = null;
        if (start === null || end === null || Math.abs(end - start) < 50) return;
        navigate(end < start ? "next" : "previous");
      }}
    >
      <div
        className={`lightbox-controls absolute inset-x-0 top-0 z-30 flex h-16 items-center justify-between px-4 sm:px-7 ${controlsVisible ? "is-visible" : ""}`}
      >
        <div className="flex items-center gap-3">
          <span className="text-[10px] uppercase tracking-[0.2em] text-white/55">Foto-Video Studio</span>
          <span className="h-1 w-1 rounded-full bg-white/30" />
          <span className="text-xs tabular-nums text-white/75">{index + 1} / {items.length}</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onToggleFavorite(item)}
            aria-label={item.favorite ? "Elimină fotografia din selecție" : "Selectează fotografia"}
            aria-pressed={item.favorite}
            className="flex h-10 items-center gap-2 rounded-full px-3 text-xs transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <Heart className="h-4 w-4" fill={item.favorite ? "currentColor" : "none"} />
            <span className="hidden sm:inline">{item.favorite ? "Selectat" : "Selectează"}</span>
          </button>
          {allowDownloads ? (
            <button
              type="button"
              onClick={() => onDownload(item)}
              aria-label="Descarcă fotografia"
              className="flex h-10 items-center gap-2 rounded-full px-3 text-xs transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">Descarcă</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Închide vizualizatorul"
            className="ml-1 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="absolute inset-0 flex items-center justify-center px-12 py-20 sm:px-20 sm:py-16">
        {item.previewUrl ? (
          <img
            key={item.id}
            ref={photoRef}
            id="lightbox-photo"
            src={item.previewUrl}
            alt={item.filename}
            draggable={false}
            className={`lightbox-photo lightbox-photo--${slideDirection} select-none drop-shadow-2xl`}
          />
        ) : null}
        <Watermark {...watermark} />
      </div>

      <button
        type="button"
        aria-label="Fotografia anterioară"
        onClick={() => navigate("previous")}
        disabled={items.length < 2}
        className={`lightbox-controls absolute left-2 top-1/2 z-30 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/35 text-white backdrop-blur-sm transition hover:bg-white/15 disabled:hidden sm:left-5 ${controlsVisible ? "is-visible" : ""}`}
      >
        <ArrowLeft className="h-5 w-5" />
      </button>
      <button
        type="button"
        aria-label="Fotografia următoare"
        onClick={() => navigate("next")}
        disabled={items.length < 2}
        className={`lightbox-controls absolute right-2 top-1/2 z-30 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/35 text-white backdrop-blur-sm transition hover:bg-white/15 disabled:hidden sm:right-5 ${controlsVisible ? "is-visible" : ""}`}
      >
        <ArrowRight className="h-5 w-5" />
      </button>

      <div
        className={`lightbox-controls absolute inset-x-0 bottom-0 z-30 flex h-12 items-center justify-center text-[9px] uppercase tracking-[0.22em] text-white/35 ${controlsVisible ? "is-visible" : ""}`}
      >
        <span className="sm:hidden">Glisează pentru navigare</span>
        <span className="hidden sm:inline">← → pentru navigare · ESC pentru închidere</span>
      </div>
    </div>
  );
}
