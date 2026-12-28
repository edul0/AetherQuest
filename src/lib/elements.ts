// Elementos do Ordem Paranormal e as cores usadas nas animacoes de ritual.

export type ElementKey = "sangue" | "morte" | "conhecimento" | "energia" | "medo";

export type ElementStyle = { key: ElementKey; label: string; color: string; glow: string };

export const ELEMENTS: Record<ElementKey, ElementStyle> = {
  sangue: { key: "sangue", label: "Sangue", color: "#c4162a", glow: "rgba(220, 30, 50, 0.75)" },
  morte: { key: "morte", label: "Morte", color: "#9a9a9a", glow: "rgba(40, 40, 40, 0.9)" },
  conhecimento: { key: "conhecimento", label: "Conhecimento", color: "#e8b830", glow: "rgba(240, 190, 50, 0.75)" },
  energia: { key: "energia", label: "Energia", color: "#a24dff", glow: "rgba(170, 80, 255, 0.8)" },
  medo: { key: "medo", label: "Medo", color: "#f4f4f4", glow: "rgba(255, 255, 255, 0.85)" },
};

const ORDER: ElementKey[] = ["sangue", "morte", "conhecimento", "energia", "medo"];

/** Acha o elemento citado no texto (nome, categoria, descricao); null se nenhum. */
export function detectElement(text: string | null | undefined): ElementKey | null {
  const t = String(text ?? "").toLowerCase();
  let best: { key: ElementKey; at: number } | null = null;
  for (const key of ORDER) {
    const at = t.search(new RegExp(`\\b${key}\\b`));
    if (at >= 0 && (!best || at < best.at)) best = { key, at };
  }
  return best?.key ?? null;
}

export function isElementKey(v: unknown): v is ElementKey {
  return typeof v === "string" && (ORDER as string[]).includes(v);
}

export type SpellCast = { id: string; element: ElementKey | null; name: string; caster: string; tokenId?: string };

export function sanitizeSpellCast(raw: unknown): SpellCast | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const name = typeof r.name === "string" ? r.name.slice(0, 60).trim() : "";
  if (!name) return null;
  return {
    id: typeof r.id === "string" ? r.id.slice(0, 64) : `s${Date.now()}`,
    element: isElementKey(r.element) ? r.element : null,
    name,
    caster: typeof r.caster === "string" ? r.caster.slice(0, 60) : "",
    tokenId: typeof r.tokenId === "string" && r.tokenId.length <= 80 ? r.tokenId : undefined,
  };
}
