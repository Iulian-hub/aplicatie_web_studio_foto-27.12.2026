import type { CSSProperties } from "react";

export type WatermarkPosition =
  | "top-left"
  | "top-right"
  | "center"
  | "bottom-left"
  | "bottom-right";

const positionClasses: Record<WatermarkPosition, string> = {
  "top-left": "left-4 top-4",
  "top-right": "right-4 top-4",
  center: "left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2",
  "bottom-left": "bottom-4 left-4",
  "bottom-right": "bottom-4 right-4",
};

export function Watermark({
  enabled,
  text,
  opacity,
  position,
}: {
  enabled: boolean;
  text: string;
  opacity: number;
  position: WatermarkPosition;
}) {
  if (!enabled || !text.trim()) return null;

  const style = {
    opacity: Math.min(0.8, Math.max(0.05, opacity)),
    textShadow: "0 1px 3px rgba(0,0,0,.7)",
  } satisfies CSSProperties;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute z-10 ${positionClasses[position]} max-w-[80%] select-none whitespace-nowrap rounded px-3 py-1.5 text-center text-[clamp(10px,1.5vw,18px)] font-medium uppercase tracking-[0.18em] text-white`}
      style={style}
    >
      {text}
    </div>
  );
}
