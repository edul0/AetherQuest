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
};

export type CombatApplyResult = {
  nextDados: Record<string, any>;
  entry: CombatLogEntry;
  resource: CombatResource;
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

export function getCombatResource(dados: Record<string, any> | null | undefined, key: CombatResourceKey): CombatResource {
  const resource = dados?.status?.[key] ?? DEFAULT_RESOURCE;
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
  const current = getCombatResource(baseDados, input.target);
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
  const nextVida = input.target === "vida" ? nextResource : getCombatResource({ ...baseDados, status: nextStatus }, "vida");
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

  return {
    nextDados: {
      ...baseDados,
      status: nextStatus,
      combat_state: state,
      combat_log: [entry, ...previousLog].slice(0, 25),
    },
    entry,
    resource: nextResource,
  };
}

