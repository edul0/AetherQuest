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
