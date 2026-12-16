import localFont from "next/font/local";

// Big Shoulders (SIL Open Font License), hospedada no projeto: o Google
// renomeou a familia e o next/font do Next 14 nao a encontra mais.
export const displayFont = localFont({
  src: "../fonts/BigShoulders-latin.woff2",
  weight: "600 900",
  display: "swap",
  variable: "--font-cinzel",
});
