import type { CSSProperties } from "react";
export type GalleryTheme = "editorial" | "minimal" | "warm" | "noir";

export const GALLERY_THEMES: Array<{
  id: GalleryTheme;
  name: string;
  description: string;
  previewClass: string;
}> = [
  {
    id: "editorial",
    name: "Editorial",
    description: "Aspect cald de studio, cu tipografie elegantă.",
    previewClass: "bg-[#f4efe5] text-[#2e2b27]",
  },
  {
    id: "minimal",
    name: "Minimal",
    description: "Luminos, curat și aproape invizibil în jurul fotografiilor.",
    previewClass: "bg-white text-[#151515]",
  },
  {
    id: "warm",
    name: "Cald",
    description: "Tonuri crem delicate pentru o galerie intimă și primitoare.",
    previewClass: "bg-[#eadfce] text-[#3d3027]",
  },
  {
    id: "noir",
    name: "Noir",
    description: "Prezentare cinematică întunecată, care pune fotografiile în prim-plan.",
    previewClass: "bg-[#171615] text-[#f2eee7]",
  },
];

export const GALLERY_THEME_STYLES: Record<GalleryTheme, Record<string, string>> = {
  editorial: {
    "--background": "oklch(0.973 0.008 85)",
    "--foreground": "oklch(0.18 0.006 60)",
    "--card": "oklch(0.985 0.005 85)",
    "--card-foreground": "oklch(0.18 0.006 60)",
    "--popover": "oklch(0.985 0.005 85)",
    "--popover-foreground": "oklch(0.18 0.006 60)",
    "--primary": "oklch(0.19 0.006 60)",
    "--primary-foreground": "oklch(0.973 0.008 85)",
    "--secondary": "oklch(0.94 0.009 85)",
    "--secondary-foreground": "oklch(0.24 0.006 60)",
    "--muted": "oklch(0.94 0.009 85)",
    "--muted-foreground": "oklch(0.48 0.008 70)",
    "--accent": "oklch(0.92 0.012 80)",
    "--accent-foreground": "oklch(0.2 0.006 60)",
    "--border": "oklch(0.885 0.01 82)",
    "--input": "oklch(0.885 0.01 82)",
    "--ring": "oklch(0.42 0.008 70)",
  },
  minimal: {
    "--background": "oklch(0.995 0 0)",
    "--foreground": "oklch(0.16 0 0)",
    "--card": "oklch(1 0 0)",
    "--card-foreground": "oklch(0.16 0 0)",
    "--popover": "oklch(1 0 0)",
    "--popover-foreground": "oklch(0.16 0 0)",
    "--primary": "oklch(0.12 0 0)",
    "--primary-foreground": "oklch(0.98 0 0)",
    "--secondary": "oklch(0.96 0 0)",
    "--secondary-foreground": "oklch(0.2 0 0)",
    "--muted": "oklch(0.96 0 0)",
    "--muted-foreground": "oklch(0.48 0 0)",
    "--accent": "oklch(0.94 0 0)",
    "--accent-foreground": "oklch(0.15 0 0)",
    "--border": "oklch(0.9 0 0)",
    "--input": "oklch(0.9 0 0)",
    "--ring": "oklch(0.35 0 0)",
  },
  warm: {
    "--background": "oklch(0.925 0.035 75)",
    "--foreground": "oklch(0.27 0.025 45)",
    "--card": "oklch(0.955 0.025 75)",
    "--card-foreground": "oklch(0.27 0.025 45)",
    "--popover": "oklch(0.955 0.025 75)",
    "--popover-foreground": "oklch(0.27 0.025 45)",
    "--primary": "oklch(0.32 0.035 45)",
    "--primary-foreground": "oklch(0.96 0.025 75)",
    "--secondary": "oklch(0.88 0.035 75)",
    "--secondary-foreground": "oklch(0.3 0.03 45)",
    "--muted": "oklch(0.88 0.035 75)",
    "--muted-foreground": "oklch(0.5 0.035 55)",
    "--accent": "oklch(0.84 0.045 65)",
    "--accent-foreground": "oklch(0.27 0.025 45)",
    "--border": "oklch(0.82 0.035 65)",
    "--input": "oklch(0.82 0.035 65)",
    "--ring": "oklch(0.43 0.035 50)",
  },
  noir: {
    "--background": "oklch(0.145 0.006 60)",
    "--foreground": "oklch(0.94 0.008 85)",
    "--card": "oklch(0.19 0.006 60)",
    "--card-foreground": "oklch(0.94 0.008 85)",
    "--popover": "oklch(0.19 0.006 60)",
    "--popover-foreground": "oklch(0.94 0.008 85)",
    "--primary": "oklch(0.93 0.008 85)",
    "--primary-foreground": "oklch(0.16 0.006 60)",
    "--secondary": "oklch(0.25 0.008 65)",
    "--secondary-foreground": "oklch(0.92 0.008 85)",
    "--muted": "oklch(0.25 0.008 65)",
    "--muted-foreground": "oklch(0.7 0.01 78)",
    "--accent": "oklch(0.3 0.01 70)",
    "--accent-foreground": "oklch(0.94 0.008 85)",
    "--border": "oklch(0.34 0.009 72)",
    "--input": "oklch(0.34 0.009 72)",
    "--ring": "oklch(0.68 0.012 78)",
  },
};

export function galleryThemeStyle(theme: GalleryTheme | string | null | undefined) {
  const selected: GalleryTheme =
    theme === "minimal" || theme === "warm" || theme === "noir" ? theme : "editorial";
  return GALLERY_THEME_STYLES[selected] as CSSProperties;
}
