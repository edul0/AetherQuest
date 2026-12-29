export type CombatResourceKey = "vida" | "sanidade" | "pe";
export type CombatOperation = "damage" | "heal";

export type CombatResource = {
  atual: number;
  max: number;
};

export type CombatLogEntry = {
  id: string;
  at: string;
  operation: CombatOperation;
  target: CombatResourceKey;
  amount: number;
  mitigation: number;
  applied: number;
  before: number;
  after: number;
  state: string;
};

export type CombatApplyInput = {
  target: CombatResourceKey;
  operation: CombatOperation;
  amount: number;
  mitigation?: number;
  /** sistema da ficha: so no Ordem 2 a vida mora em dados.op2 (que sobra na ficha depois de trocar de sistema) */
  sistema: string | null | undefined;
};

export type CombatApplyResult = {
  nextDados: Record<string, any>;
  entry: CombatLogEntry;
  resource: CombatResource;
};

export type DiceRollPart = {
  dice: string;
  rolls: number[];
  subtotal: number;
};

export type DiceRollResult = {
  formula: string;
  total: number;
  summary: string;
  parts: DiceRollPart[];
};

const DEFAULT_RESOURCE: CombatResource = { atual: 0, max: 0 };

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function clampNumber(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
}

export function normalizeCombatAmount(value: number) {
  return Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
}

export function rollDiceExpression(input: string): DiceRollResult {
  const formula = input.trim().toLowerCase().replace(/\s+/g, "") || "1d20";
  const chunks = formula.match(/[+-]?[^+-]+/g);

  if (!chunks) {
    return { formula, total: 0, summary: "formula invalida", parts: [] };
  }

  let total = 0;
  const details: string[] = [];
  const parts: DiceRollPart[] = [];

  for (const chunk of chunks) {
    const sign = chunk.startsWith("-") ? -1 : 1;
    const clean = chunk.replace(/^[+-]/, "");
    const diceMatch = clean.match(/^(\d*)d(\d+)$/);

    if (diceMatch) {
      const count = Math.min(60, Math.max(1, Number(diceMatch[1] || 1)));
      const sides = Math.min(1000, Math.max(2, Number(diceMatch[2])));
      const rolls = Array.from({ length: count }, () => Math.floor(Math.random() * sides) + 1);
      const subtotal = rolls.reduce((sum, value) => sum + value, 0) * sign;
      total += subtotal;
      parts.push({ dice: `${count}d${sides}`, rolls, subtotal });
      details.push(`${sign < 0 ? "-" : "+"}${count}d${sides} [${rolls.join(", ")}]`);
      continue;
    }

    const modifier = Number(clean);
    if (Number.isFinite(modifier)) {
      total += modifier * sign;
      details.push(`${sign < 0 ? "-" : "+"}${modifier}`);
    }
  }

  return { formula, total, summary: details.join(" ").replace(/^\+/, "") || "0", parts };
}

const OP2 = "ordem_paranormal_2";

export function getCombatResource(dados: Record<string, any> | null | undefined, key: CombatResourceKey, sistema: string | null | undefined): CombatResource {
  const op2Key = key === "vida" ? "pv" : key === "sanidade" ? "pd" : null;
  const op2Res = op2Key && sistema === OP2 ? dados?.op2?.[op2Key] : null;
  const resource = (op2Res && Number(op2Res.max) > 0 ? op2Res : null) ?? dados?.status?.[key] ?? DEFAULT_RESOURCE;
  const max = Math.max(0, Number(resource.max ?? 0));
  const atual = clampNumber(Number(resource.atual ?? max), 0, max);
  return { atual, max };
}

export function getVitalState(vida: CombatResource) {
  if (vida.max <= 0) return "sem-vida";
  if (vida.atual <= 0) return "inconsciente";
  const ratio = vida.atual / vida.max;
  if (ratio <= 0.25) return "critico";
  if (ratio <= 0.5) return "ferido";
  return "ativo";
}

export function applyCombatResourceChange(dados: Record<string, any> | null | undefined, input: CombatApplyInput): CombatApplyResult {
  const baseDados = dados ?? {};
  const amount = normalizeCombatAmount(input.amount);
  const mitigation = input.operation === "damage" ? normalizeCombatAmount(input.mitigation ?? 0) : 0;
  const applied = input.operation === "damage" ? Math.max(0, amount - mitigation) : amount;
  const current = getCombatResource(baseDados, input.target, input.sistema);
  const delta = input.operation === "damage" ? -applied : applied;
  const after = clampNumber(current.atual + delta, 0, current.max);
  const nextResource = { ...current, atual: after };
  const nextStatus = {
    ...(baseDados.status ?? {}),
    [input.target]: {
      ...(baseDados.status?.[input.target] ?? {}),
      ...nextResource,
    },
  };
  const nextVida = input.target === "vida" ? nextResource : getCombatResource({ ...baseDados, status: nextStatus }, "vida", input.sistema);
  const state = getVitalState(nextVida);
  const entry: CombatLogEntry = {
    id: uid(),
    at: new Date().toISOString(),
    operation: input.operation,
    target: input.target,
    amount,
    mitigation,
    applied,
    before: current.atual,
    after,
    state,
  };
  const previousLog = Array.isArray(baseDados.combat_log) ? baseDados.combat_log : [];

  // Ordem 2: a ficha le PV/PD de dados.op2 e reescreve status a partir dele;
  // sem isto o dano da mesa sumia no proximo salvamento da ficha
  const op2Key = input.target === "vida" ? "pv" : input.target === "sanidade" ? "pd" : null;
  const op2 = input.sistema === OP2 && baseDados.op2 && typeof baseDados.op2 === "object" ? (baseDados.op2 as Record<string, any>) : null;
  const nextOp2 = op2 && op2Key ? { ...op2, [op2Key]: { ...(op2[op2Key] ?? {}), atual: after, max: current.max } } : op2;

  return {
    nextDados: {
      ...baseDados,
      ...(nextOp2 ? { op2: nextOp2 } : {}),
      status: nextStatus,
      combat_state: state,
      combat_log: [entry, ...previousLog].slice(0, 25),
    },
    entry,
    resource: nextResource,
  };
}
