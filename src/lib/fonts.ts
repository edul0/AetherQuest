import localFont from "next/font/local";

// Cinzel (SIL Open Font License), hospedada no projeto como as demais.
export const displayFont = localFont({
  src: "../fonts/Cinzel-latin.woff2",
  weight: "400 900",
  display: "swap",
  variable: "--font-cinzel",
});

// Demais fontes (todas SIL Open Font License) tambem ficam no projeto, para o
// build nao depender do Google Fonts responder no formato que o Next 14 entende.
export const bodyFont = localFont({
  src: "../fonts/Inter-latin.woff2",
  weight: "400 800",
  display: "swap",
});

export const osdFont = localFont({
  src: "../fonts/ShareTechMono-latin.woff2",
  weight: "400",
  display: "swap",
  variable: "--font-osd",
});

export const serifFont = localFont({
  src: [
    { path: "../fonts/Lora-latin.woff2", weight: "400 500", style: "normal" },
    { path: "../fonts/Lora-italic-latin.woff2", weight: "400 500", style: "italic" },
  ],
  display: "swap",
  variable: "--font-lora",
});
