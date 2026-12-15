// Regras de ataque da mesa: critico, tipo de dano, resistencia e vulnerabilidade.

/** "19/x2" -> margem 19, multiplicador 2; "x3" -> 20, 3; "18" -> 18, 2. */
export function parseCritical(raw: string | null | undefined): { threshold: number; mult: number } {
  const text = String(raw ?? "").toLowerCase();
  // tira o multiplicador ("x3") antes de ler a margem
  const threshold = Number(text.replace(/x\s*\d/g, "").match(/(\d{1,2})/)?.[1] ?? NaN);
  const mult = Number(text.match(/x\s*(\d)/)?.[1] ?? NaN);
  return {
    threshold: Number.isFinite(threshold) && threshold >= 2 && threshold <= 20 ? threshold : 20,
    mult: Number.isFinite(mult) && mult >= 2 && mult <= 5 ? mult : 2,
  };
}

/** separa "2d10+4 (Sangue)" em formula e tipo de dano normalizado */
export function splitDamage(raw: string): { formula: string; tipo: string | null } {
  const match = raw.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (!match) return { formula: raw.trim(), tipo: null };
  return { formula: match[1].trim(), tipo: normalizeDamageType(match[2]) };
}

export function normalizeDamageType(tipo: string): string {
  return tipo
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]/g, "");
}

/** critico do Ordem multiplica so os dados: "2d8+6" x2 -> "4d8+6" */
export function multiplyDice(formula: string, mult: number): string {
  return formula.replace(/(\d*)d(\d+)/gi, (_, count, sides) => `${(Number(count || 1) || 1) * mult}d${sides}`);
}

/**
 * Aplica resistencia (reducao fixa por tipo) e vulnerabilidade (dano em dobro)
 * guardadas na ficha do alvo: dados.resistencias { sangue: 5, ... } e
 * dados.vulnerabilidades ["morte"].
 */
export function applyDamageType(
  amount: number,
  tipo: string | null,
  dados: Record<string, any> | null | undefined,
): { amount: number; note: string } {
  if (!tipo || amount <= 0) return { amount, note: "" };
  const resist = Object.entries((dados?.resistencias ?? {}) as Record<string, unknown>).find(([key]) => normalizeDamageType(key) === tipo);
  const rd = resist ? Math.max(0, Number(resist[1]) || 0) : 0;
  const vulneravel = Array.isArray(dados?.vulnerabilidades) && dados.vulnerabilidades.some((v: unknown) => normalizeDamageType(String(v)) === tipo);
  let final = Math.max(0, amount - rd);
  if (vulneravel) final *= 2;
  const parts = [rd ? `resistiu ${Math.min(rd, amount)}` : "", vulneravel ? "vulnerável (x2)" : ""].filter(Boolean);
  return { amount: final, note: parts.join(", ") };
}
