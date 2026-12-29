import type { CombatResourceKey } from "@/src/lib/combat";

/** Item do inventario. `cura` e a formula ("2d8+2" ou "5"); sem ela, vale o que a nota disser. */
export type CarriedItem = {
  id: string;
  nome: string;
  qtd: number;
  desc: string;
  cura?: string;
  recurso?: CombatResourceKey;
};

const FORMULA = /^(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/i;
const HEAL_IN_TEXT = /(?:cura\w*|recuper\w*|restaur\w*|regener\w*|devolv\w*)[^\d\n]{0,30}?(\d*d\d+(?:\s*[+-]\s*\d+)?|\d+)/i;

export function parseHealFormula(raw: string | undefined): string | null {
  const clean = String(raw ?? "").replace(/\s+/g, "").toLowerCase();
  return clean && clean.length <= 24 && FORMULA.test(clean) ? clean : null;
}

function resourceInText(text: string): CombatResourceKey {
  if (/sanidade|\bsan\b|\bpd\b|determina[cç][aã]o|mental/i.test(text)) return "sanidade";
  if (/\bpe\b|esfor[cç]o/i.test(text)) return "pe";
  return "vida";
}

/** O que o item cura, ou null se nao for item de cura. formula null = falta dizer quanto. */
export function healOf(item: CarriedItem): { formula: string | null; recurso: CombatResourceKey } | null {
  const text = `${item.nome} ${item.desc}`;
  const recurso = item.recurso ?? resourceInText(text);
  if (item.cura !== undefined) return { formula: parseHealFormula(item.cura), recurso };
  const found = text.match(HEAL_IN_TEXT)?.[1];
  return found ? { formula: parseHealFormula(found), recurso } : null;
}

const HEAL_ABILITY = /(?:cura\w*|recuper\w*|restaur\w*|regener\w*)[^\d\n.]{0,30}?(\d*d\d+(?:\s*[+-]\s*\d+)?|\d+(?=\s*(?:pv|pd|pe|san|pontos?|de vida|de sanidade)\b))[^.\n]{0,24}/i;

/** Magia, ritual ou habilidade de cura. `trecho` e o pedaco do texto que fala da cura (nao e custo). */
export function healOfAbility(nome: string, desc: string): { formula: string | null; recurso: CombatResourceKey; trecho: string } | null {
  // "sempre que cura, soma 1d10" melhora outra cura; nao cura sozinho
  if (/sempre que|toda vez que/i.test(desc)) return null;
  const found = desc.match(HEAL_ABILITY);
  if (found) return { formula: parseHealFormula(found[1]), recurso: resourceInText(found[0]), trecho: found[0] };
  const text = `${nome}. ${desc}`;
  return /(?:\bcura\w*|recuper\w*|restaur\w*)[^.]{0,40}(?:vida|\bpv\b|ferimento|sanidade)/i.test(text) ? { formula: null, recurso: resourceInText(desc), trecho: "" } : null;
}

export function normalizeItems(raw: unknown): CarriedItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 60).map((it: any, i) => ({
    id: typeof it?.id === "string" ? it.id : `it-${Date.now().toString(36)}-${i}`,
    nome: String(it?.nome ?? "").slice(0, 60),
    qtd: Math.max(0, Math.min(999, Number(it?.qtd ?? 1) || 0)),
    desc: String(it?.desc ?? "").slice(0, 300),
    ...(typeof it?.cura === "string" ? { cura: it.cura.slice(0, 24) } : {}),
    ...(["vida", "sanidade", "pe"].includes(it?.recurso) ? { recurso: it.recurso as CombatResourceKey } : {}),
  }));
}
