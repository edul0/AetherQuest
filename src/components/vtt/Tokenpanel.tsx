"use client";
import { rangeMeters, tokenDistanceMeters } from "@/src/lib/combatConditions";
import { stepTowards } from "@/src/lib/visibility";
import { detectElement, type ElementKey } from "@/src/lib/elements";
import React, { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { supabase, withFreshSession } from "@/src/lib/supabase";
import { applyCombatResourceChange, rollDiceExpression, type CombatOperation, type CombatResourceKey } from "@/src/lib/combat";
import { ORDEM1_PRESET_KEY, rollOrdem1Skill } from "@/src/lib/ordem1";
import { applyDamageType, multiplyDice, parseCritical, splitDamage } from "@/src/lib/attack";
import { OP2_PRESET_KEY, normalizeOp2, rollOp2Test, survivalDt, type Die } from "@/src/lib/op2";
import { Token, FichaVTTSnapshot } from "@/src/lib/types";
import {
  X,
  Link2,
  Swords,
  Heart,
  Dice5,
  ChevronLeft,
  ChevronRight,
  User,
  Skull,
  Sparkles,
  ScrollText,
  AlertTriangle,
  Trash2,
  Image as ImageIcon,
} from "lucide-react";

export type CombatTargetOption = {
  token: Token;
  ficha: FichaVTTSnapshot;
};

// dano que o jogador causou numa ficha que nao e dele: o mestre aprova
export type DamageRequest = {
  id: string;
  targetFichaId: string;
  targetTokenId: string;
  amount: number;
  mitigation: number;
  attackerName: string;
  targetName: string;
  note: string;
  /** recurso atingido: vida, ou sanidade (PD no Ordem 2) no dano mental */
  resource?: "vida" | "sanidade";
};

export type CinematicCombatPayload = {
  id: string;
  attackerTokenId: string;
  targetTokenId: string;
  attackerName: string;
  targetName: string;
  attackFormula: string;
  attackTotal: number;
  attackSummary: string;
  defense: number;
  hit: boolean;
  damageFormula: string;
  damageTotal: number;
  damageSummary: string;
  appliedDamage: number;
  beforeHp?: number;
  afterHp?: number;
  // enriquecimento para a tela de batalha
  attackerImg?: string;
  targetImg?: string;
  attackerHp?: number;
  attackerMaxHp?: number;
  targetMaxHp?: number;
  crit?: boolean;
  damageNote?: string;
  /** elemento do golpe (cor do aviso de combate) */
  element?: ElementKey;
  at: string;
};

function battlePortrait(ficha: FichaVTTSnapshot | null | undefined, token?: { avatar_url?: string | null }) {
  const img = ficha?.dados?.token_images;
  return (
    img?.side ||
    img?.portrait ||
    token?.avatar_url ||
    ficha?.avatar_url ||
    ficha?.dados?.avatar_url ||
    img?.top ||
    ""
  );
}

function HPBar({ current, max, label, color }: { current: number; max: number; label: string; color: string }) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, current / max)) : 0;
  const hpColor = ratio > 0.5 ? "#22c55e" : ratio > 0.25 ? "#f59e0b" : "#ef4444";

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[9px] font-black uppercase tracking-widest" style={{ color }}>{label}</span>
        <span className="font-mono text-[10px] font-black tabular-nums text-white">{current} / {max}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full" style={{ background: "#110c13", border: "1px solid #35223c" }}>
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${ratio * 100}%`, backgroundColor: hpColor }} />
      </div>
    </div>
  );
}

function DamageControl({
  value,
  onChange,
  reduction,
  onReductionChange,
  target,
  onTargetChange,
  onApply,
  disabled,
}: {
  value: number;
  onChange: (v: number) => void;
  reduction: number;
  onReductionChange: (v: number) => void;
  target: CombatResourceKey;
  onTargetChange: (v: CombatResourceKey) => void;
  onApply: (operation: CombatOperation) => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-1.5">
        {(["vida", "sanidade", "pe"] as CombatResourceKey[]).map((entry) => (
          <button
            key={entry}
            type="button"
            onClick={() => onTargetChange(entry)}
            className={`rounded-lg border px-2 py-2 text-[9px] font-black uppercase tracking-[0.16em] transition-all ${
              target === entry
                ? "border-[rgba(224,177,90,0.55)] bg-[rgba(224,177,90,0.16)] text-[var(--aq-accent)]"
                : "border-[#35223c] bg-[#110c13] text-[#bfa880] hover:border-[rgba(224,177,90,0.3)]"
            }`}
          >
            {entry === "pe" ? "PE" : entry}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-[1fr_86px] gap-2">
        <div className="flex items-center overflow-hidden rounded-lg" style={{ background: "#110c13", border: "1px solid #35223c" }}>
          <button onClick={() => onChange(Math.max(1, value - 1))} className="px-2 py-2 text-[#a3895c] transition-colors hover:text-[#e0b15a]">
            <ChevronLeft size={12} />
          </button>
          <input
            type="number"
            value={value}
            min={1}
            onChange={(e) => onChange(Math.max(1, parseInt(e.target.value, 10) || 1))}
            className="w-0 flex-1 bg-transparent text-center text-sm font-black text-white outline-none"
            style={{ fontFamily: "monospace" }}
            aria-label="Quantidade"
          />
          <button onClick={() => onChange(value + 1)} className="px-2 py-2 text-[#a3895c] transition-colors hover:text-[#e0b15a]">
            <ChevronRight size={12} />
          </button>
        </div>

        <input
          type="number"
          min={0}
          value={reduction}
          onChange={(e) => onReductionChange(Math.max(0, parseInt(e.target.value, 10) || 0))}
          className="rounded-lg bg-[#110c13] px-2 text-center text-xs font-black text-amber-100 outline-none"
          style={{ border: "1px solid rgba(245,158,11,0.28)", fontFamily: "monospace" }}
          aria-label="Reducao"
          title="Reducao/resistencia contra dano"
        />
      </div>
      <div className="grid grid-cols-[1fr_86px] gap-2 px-1 text-[8px] font-black uppercase tracking-[0.16em] text-[#a3895c]">
        <span>Valor</span>
        <span className="text-center">Reducao</span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => onApply("damage")}
          disabled={disabled}
          className="flex items-center justify-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[10px] font-black uppercase tracking-[0.16em] text-red-300 transition-all hover:bg-red-500/20 disabled:opacity-40"
          title="Aplicar dano"
        >
          <Skull size={11} />
          Dano
        </button>

        <button
          onClick={() => onApply("heal")}
          disabled={disabled}
          className="flex items-center justify-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[10px] font-black uppercase tracking-[0.16em] text-emerald-300 transition-all hover:bg-emerald-500/20 disabled:opacity-40"
          title="Curar"
        >
          <Heart size={11} />
          Curar
        </button>
      </div>
    </div>
  );
}

interface TokenPanelProps {
  token: Token | null;
  fichaData: FichaVTTSnapshot | null;
  salaId?: string | null;
  combatTargets?: CombatTargetOption[];
  /** tamanho do quadrado da cena, para medir a distancia ate o alvo */
  gridSize?: number;
  onClose: () => void;
  onTokenUpdate: (updated: Token) => void;
  onCinematicCombat?: (event: CinematicCombatPayload) => void;
  onDamageRequest?: (request: DamageRequest) => void;
  /** mestre pode atacar fora do alcance (decide na mesa); jogador precisa avancar */
  isMaster?: boolean;
}

function getFichaDefense(ficha: FichaVTTSnapshot | null | undefined) {
  const defense = ficha?.dados?.defesa;
  const value = defense?.passiva ?? defense?.defesa ?? defense?.base ?? 10;
  return Math.max(1, Number(value) || 10);
}

export default function TokenPanel({ token, fichaData, salaId, combatTargets = [], gridSize = 80, onClose, onTokenUpdate, onCinematicCombat, onDamageRequest, isMaster = false }: TokenPanelProps) {
  const router = useRouter();
  const [fichasList, setFichasList] = useState<any[]>([]);
  const [showVincular, setShowVincular] = useState(false);
  const [danoValor, setDanoValor] = useState(5);
  const [combatTarget, setCombatTarget] = useState<CombatResourceKey>("vida");
  const [damageReduction, setDamageReduction] = useState(0);
  const [lastCombatResult, setLastCombatResult] = useState("");
  const [cinematicTargetId, setCinematicTargetId] = useState("");
  const [attackFormula, setAttackFormula] = useState("1d20");
  const [attackBonus, setAttackBonus] = useState(0);
  // Ordem 1: ataque e teste de Luta (Forca) ou Pontaria (Agilidade)
  const [attackSkill, setAttackSkill] = useState<"Luta" | "Pontaria">("Luta");
  // margem e multiplicador de critico da arma escolhida (ex.: "19/x2")
  const [attackCrit, setAttackCrit] = useState("20/x2");
  // dano fisico tira Vida; dano mental (Medo, presenca perturbadora) tira Sanidade/PD
  const [damageResource, setDamageResource] = useState<"vida" | "sanidade">("vida");
  const [selectedWeapon, setSelectedWeapon] = useState<string | null>(null);
  const [op2Dt, setOp2Dt] = useState(7);
  const [damageFormula, setDamageFormula] = useState("");
  const [showAttackBuilder, setShowAttackBuilder] = useState(false);
  // abas do painel: acoes de jogo primeiro; gestao do token separada
  const [panelTab, setPanelTab] = useState<"acoes" | "gerenciar">("acoes");

  // alvo escolhido pelo menu circular de outro token no mapa
  useEffect(() => {
    const onTarget = (event: Event) => {
      const detail = (event as CustomEvent<{ tokenId?: string; attackerId?: string }>).detail;
      const tokenId = detail?.tokenId;
      if (typeof tokenId !== "string" || tokenId === token?.id) return;
      // pedido feito para outro atacante (ex.: a vez mudou no meio): ignora
      if (detail?.attackerId && detail.attackerId !== token?.id) return;
      setCinematicTargetId(tokenId);
      setPanelTab("acoes");
      setShowAttackBuilder(true);
    };
    window.addEventListener("aq:combat-target", onTarget);
    return () => window.removeEventListener("aq:combat-target", onTarget);
  }, [token?.id]);
  // avisa a mesa: com os ataques abertos, tocar num token no mapa vira mira
  useEffect(() => {
    const open = Boolean(token && showAttackBuilder);
    window.dispatchEvent(new CustomEvent("aq:attack-builder", { detail: { open } }));
    return () => {
      if (open) window.dispatchEvent(new CustomEvent("aq:attack-builder", { detail: { open: false } }));
    };
  }, [token, showAttackBuilder]);
  const [loading, setLoading] = useState(false);
  const [fallbackFicha, setFallbackFicha] = useState<FichaVTTSnapshot | null>(null);
  const [fichaLoadError, setFichaLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const fichaEfetiva = fichaData ?? fallbackFicha;
  // distancia ate o alvo e se a arma escolhida alcanca
  const rangeInfo = useMemo(() => {
    if (!token || !cinematicTargetId) return null;
    const target = combatTargets.find((entry) => entry.token.id === cinematicTargetId);
    if (!target) return null;
    const dist = tokenDistanceMeters(token, target.token, gridSize);
    const armas = Array.isArray(fichaEfetiva?.dados?.armas) ? (fichaEfetiva!.dados.armas as Array<Record<string, any>>) : [];
    const arma = armas.find((a, i) => String(a.id ?? i) === selectedWeapon);
    const reach = arma ? rangeMeters(arma.alcance) : attackSkill === "Luta" ? 1.5 : null;
    const fmt = (m: number) => `${String(m).replace(".", ",")} m`;
    if (reach === null) return { text: `Distância ${fmt(dist)}`, out: false, dist, reach: null as number | null };
    const out = dist > reach;
    return { text: out ? `Fora do alcance: ${fmt(dist)} (alcança ${fmt(reach)})` : `${fmt(dist)} · no alcance (${fmt(reach)})`, out, dist, reach: reach as number | null };
  }, [attackSkill, cinematicTargetId, combatTargets, fichaEfetiva, gridSize, selectedWeapon, token]);

  const pickWeapon = useCallback((arma: Record<string, any>, key: string) => {
    setSelectedWeapon(key);
    const skill = String(arma.habilidade ?? "");
    // pericia da arma; sem ela, o alcance decide (adjacente = Luta)
    setAttackSkill(/luta|for/i.test(skill) ? "Luta" : /pontaria|agi/i.test(skill) ? "Pontaria" : /adjacente/i.test(String(arma.alcance ?? "")) ? "Luta" : "Pontaria");
    if (arma.dano) setDamageFormula(String(arma.dano));
    setAttackCrit(String(arma.critico ?? "20/x2"));
    setDamageResource(/mental|sanidade|medo/i.test(`${arma.nome ?? ""} ${arma.dano ?? ""} ${arma.notas ?? ""}`) ? "sanidade" : "vida");
  }, []);

  // ao abrir o ataque sem arma escolhida, ja pega a primeira da ficha:
  // sem isso o campo de dano vinha vazio e o golpe era recusado
  useEffect(() => {
    if (!showAttackBuilder || selectedWeapon || damageFormula.trim()) return;
    const armas = Array.isArray(fichaEfetiva?.dados?.armas) ? (fichaEfetiva!.dados.armas as Array<Record<string, any>>) : [];
    if (armas.length) pickWeapon(armas[0], String(armas[0].id ?? 0));
  }, [damageFormula, fichaEfetiva, pickWeapon, selectedWeapon, showAttackBuilder]);

  // deslocamento da ficha ("9m", 9 ou "6 quadrados"); sem dado, 9 m
  const moveMeters = useMemo(() => {
    const raw = fichaEfetiva?.dados?.deslocamento ?? (fichaEfetiva?.dados?.status as Record<string, unknown> | undefined)?.deslocamento;
    const text = String(raw ?? "").trim();
    const cells = text.match(/(\d+)\s*(q|quadrad)/i);
    if (cells) return Number(cells[1]) * 1.5;
    const m = Number(text.replace(",", ".").replace(/[^\d.]/g, ""));
    return Number.isFinite(m) && m > 0 ? m : 9;
  }, [fichaEfetiva]);

  // anda em direcao ao alvo ate o alcance da arma, no maximo o deslocamento; gasta o Movimento
  const movementSpent = Array.isArray(token?.conditions) && token!.conditions!.includes("usou:movimento");
  const advanceToTarget = async () => {
    if (!token || !rangeInfo?.out || rangeInfo.reach === null) return;
    // uma vez por vez: o Movimento ja gasto nao avanca de novo (o mestre pode)
    if (movementSpent && !isMaster) {
      setActionError("Movimento já usado nesta vez.");
      return;
    }
    const target = combatTargets.find((entry) => entry.token.id === cinematicTargetId);
    if (!target) return;
    const g = gridSize > 0 ? gridSize : 80;
    const reachCells = Math.max(1, Math.round(rangeInfo.reach / 1.5));
    const others = combatTargets.filter((entry) => entry.token.id !== target.token.id).map((entry) => entry.token);
    const occupied = (p: { x: number; y: number }) => others.some((o) => Math.abs((o.x ?? 0) - p.x) < g / 2 && Math.abs((o.y ?? 0) - p.y) < g / 2);
    const path = stepTowards(
      { x: token.x ?? 0, y: token.y ?? 0 },
      { x: target.token.x ?? 0, y: target.token.y ?? 0 },
      g,
      Math.max(1, Math.floor(moveMeters / 1.5)),
      reachCells,
      [],
      occupied,
    );
    if (!path) {
      setActionError("Não há para onde avançar: o caminho está ocupado.");
      return;
    }
    const nx = path.point.x;
    const ny = path.point.y;
    const tags = Array.isArray(token.conditions) ? token.conditions : [];
    const conditions = tags.includes("usou:movimento") ? tags : [...tags, "usou:movimento"];
    setLoading(true);
    const { error } = await withFreshSession(() => supabase.from("tokens").update({ x: nx, y: ny, conditions }).eq("id", token.id));
    setLoading(false);
    if (error) {
      setActionError(`Não foi possível avançar: ${error.message}`);
      return;
    }
    onTokenUpdate({ ...token, x: nx, y: ny, conditions });
    const detail = { cenaId: token.cena_id, tokenId: token.id };
    window.dispatchEvent(new CustomEvent("aq:remote-token-move", { detail }));
    window.dispatchEvent(new CustomEvent("aq:token-moved", { detail }));
  };

  const mesaQuery = salaId ? `?mesa=${encodeURIComponent(salaId)}&from=mesa` : "";
  const tokenImagesHref = (fichaId: string) => `/fichas/${fichaId}/tokens${mesaQuery}`;

  useEffect(() => {
    setShowVincular(false);
    setFallbackFicha(null);
    setFichaLoadError("");
    setActionError("");
    setLastCombatResult("");
    setCinematicTargetId("");
    setShowAttackBuilder(false);
    // arma e dano sao do atacante: trocar de token comeca do zero
    setSelectedWeapon(null);
    setDamageFormula("");
    setDamageResource("vida");
  }, [token?.id]);

  useEffect(() => {
    if (!token?.ficha_id || fichaData) {
      setFallbackFicha(null);
      setFichaLoadError("");
      return;
    }

    let active = true;

    const carregarFichaVinculada = async () => {
      setFichaLoadError("");
      const { data, error } = await withFreshSession<FichaVTTSnapshot>(() =>
        supabase
          .from("fichas")
          .select("id, nome_personagem, sistema_preset, avatar_url, dados")
          .eq("id", token.ficha_id)
          .maybeSingle(),
      );

      if (!active) return;

      if (error) {
        console.error("[TokenPanel] Erro ao puxar ficha vinculada:", error);
        setFallbackFicha(null);
        setFichaLoadError(error.message);
        return;
      }

      if (!data) {
        setFallbackFicha(null);
        setFichaLoadError("Ficha vinculada não encontrada ou sem permissão para leitura.");
        return;
      }

      setFallbackFicha(data as FichaVTTSnapshot);
    };

    void carregarFichaVinculada();

    return () => {
      active = false;
    };
  }, [fichaData, token?.ficha_id]);

  const carregarFichas = useCallback(async () => {
    const { data, error } = await withFreshSession<any[]>(() => supabase.from("fichas").select("id, nome_personagem, sistema_preset").order("nome_personagem"));
    if (error) {
      console.error("[TokenPanel] Erro ao carregar fichas:", error);
      setFichasList([]);
      return;
    }
    setFichasList(data ?? []);
  }, []);

  useEffect(() => {
    if (showVincular) carregarFichas();
  }, [showVincular, carregarFichas]);

  const vincularFicha = async (fichaId: string) => {
    if (!token) return;
    setLoading(true);
    setActionError("");
    const { data, error } = await withFreshSession<Token>(() => supabase.from("tokens").update({ ficha_id: fichaId }).eq("id", token.id).select().single());

    if (error) {
      console.error("[TokenPanel] Erro ao vincular ficha:", error);
      setActionError(`Não foi possível vincular ficha: ${error.message}`);
    }

    if (!error && data) {
      onTokenUpdate(data as Token);
      setFallbackFicha(null);
      setFichaLoadError("");
    }
    setShowVincular(false);
    setLoading(false);
  };

  const desvincularFicha = async () => {
    if (!token) return;
    setLoading(true);
    setActionError("");
    const { error } = await withFreshSession(() => supabase.from("tokens").update({ ficha_id: null }).eq("id", token.id));
    if (error) {
      setActionError(`Não foi possível desvincular ficha: ${error.message}`);
      setLoading(false);
      return;
    }
    onTokenUpdate({ ...token, ficha_id: null });
    setFallbackFicha(null);
    setFichaLoadError("");
    setLoading(false);
  };

  // luz que o token carrega na escuridao (condicao "luz:N", N em casas)
  const lightTag = (Array.isArray(token?.conditions) ? token!.conditions! : []).find((c) => c.startsWith("luz:"));
  const lightValue = lightTag ? Number(lightTag.slice(4)) : null;
  const definirLuz = async (cells: number | null) => {
    if (!token) return;
    const base = (Array.isArray(token.conditions) ? token.conditions : []).filter((c) => !c.startsWith("luz:"));
    const conditions = cells === null ? base : [...base, `luz:${cells}`];
    setActionError("");
    const { error } = await withFreshSession(() => supabase.from("tokens").update({ conditions }).eq("id", token.id));
    if (error) {
      setActionError(`Não foi possível ajustar a luz: ${error.message}`);
      return;
    }
    onTokenUpdate({ ...token, conditions });
  };

  const removerToken = async () => {
    if (!token) return;
    const shouldDelete = window.confirm(`Remover o token "${token.nome}" do mapa?`);
    if (!shouldDelete) return;

    setLoading(true);
    setActionError("");
    const { error } = await withFreshSession(() => supabase.from("tokens").delete().eq("id", token.id));

    if (error) {
      console.error("[TokenPanel] Erro ao remover token:", error);
      setActionError(`Não foi possível remover token: ${error.message}`);
      setLoading(false);
      return;
    }

    setLoading(false);
    onClose();
  };

  const aplicandoRef = useRef(false);
  const tokenIdRef = useRef(token?.id);
  tokenIdRef.current = token?.id;
  const aplicarCombate = async (operation: CombatOperation, target: CombatResourceKey = combatTarget, amount = danoValor, reduction = damageReduction) => {
    if (!token?.ficha_id || !fichaEfetiva || aplicandoRef.current) return;
    aplicandoRef.current = true;
    const alvo = token;
    const fichaId = token.ficha_id;
    const cura = operation === "heal";
    setLoading(true);
    setActionError("");
    setLastCombatResult("");
    try {
      // parte do valor que esta no banco agora: o da tela pode estar atrasado
      const { data: atual, error: readError } = await withFreshSession(() => supabase.from("fichas").select("dados, sistema_preset").eq("id", fichaId).maybeSingle());
      if (readError || !atual) {
        setActionError(`Não foi possível ler a ficha: ${readError?.message ?? "ficha não encontrada"}.`);
        return;
      }
      const { dados, sistema_preset: sistema } = atual as { dados: Record<string, any>; sistema_preset: string | null };
      const nomeRecurso = target === "pe" ? "PE" : sistema === OP2_PRESET_KEY ? (target === "vida" ? "PV" : "PD") : target === "vida" ? "Vida" : "Sanidade";
      const result = applyCombatResourceChange(dados, { sistema, target, operation, amount, mitigation: reduction });
      const { before, after } = result.entry;
      if (result.resource.max <= 0) {
        setActionError(`Esta ficha não tem ${nomeRecurso} (máximo 0). Ajuste o máximo na ficha.`);
        return;
      }
      if (cura && before >= result.resource.max) {
        setLastCombatResult(`${nomeRecurso} já está no máximo (${before}/${result.resource.max}).`);
        return;
      }
      let nextDados = result.nextDados;
      // Ordem 2: saiu do zero, zera a contagem dos testes de ferimento/trauma
      if (cura && sistema === OP2_PRESET_KEY && nextDados.op2 && before === 0 && after > 0 && target !== "pe") {
        nextDados = { ...nextDados, op2: { ...nextDados.op2, [target === "vida" ? "testesFerimento" : "testesTrauma"]: 0 } };
      }

      const { data: salvas, error } = await withFreshSession(() => supabase.from("fichas").update({ dados: nextDados }).eq("id", fichaId).select("id"));
      if (error || !salvas?.length) {
        if (error) console.error("[TokenPanel] Erro ao aplicar combate:", error.message);
        setActionError(
          error
            ? `Não foi possível aplicar: ${error.message}`
            : isMaster
              ? "O banco não deixou mudar esta ficha: ela não está ligada a esta mesa. Peça ao jogador para levar a ficha para a mesa."
              : "Só o dono da ficha ou o mestre pode mudar a vida deste personagem.",
        );
        return;
      }

      window.dispatchEvent(new CustomEvent("aq:ficha-local", { detail: { id: fichaId, dados: nextDados } }));
      setFallbackFicha((current) => (current && current.id === fichaId ? { ...current, dados: nextDados as FichaVTTSnapshot["dados"] } : current));
      setLastCombatResult(`${cura ? "Cura" : "Dano"}: ${nomeRecurso} ${before} → ${after}`);
      window.dispatchEvent(new CustomEvent("aq-combat-float", { detail: { tokenId: alvo.id, text: `${cura ? "+" : "-"}${Math.abs(after - before)}`, tone: cura ? "heal" : "damage" } }));

      // vida saiu do zero: levanta; chegou a zero: cai
      if (target === "vida" && (before === 0) !== (after === 0)) {
        const tags = Array.isArray(alvo.conditions) ? alvo.conditions : [];
        const semCaido = tags.filter((c) => !/^caido(@\d+)?$/i.test(c));
        const conditions = after === 0 ? [...semCaido, "caido"] : semCaido;
        if (conditions.length !== tags.length) {
          const { error: tokenError } = await supabase.from("tokens").update({ conditions }).eq("id", alvo.id);
          if (tokenError) setActionError(`A vida mudou, mas a condição no mapa não: ${tokenError.message}`);
          else {
            if (tokenIdRef.current === alvo.id) onTokenUpdate({ ...alvo, conditions });
            window.dispatchEvent(new CustomEvent("aq:remote-token-move", { detail: { cenaId: alvo.cena_id, tokenId: alvo.id } }));
          }
        }
      }
    } finally {
      aplicandoRef.current = false;
      setLoading(false);
    }
  };

  const executarAtaqueCinematico = async () => {
    if (!token || !fichaEfetiva) return;
    const target = combatTargets.find((entry) => entry.token.id === cinematicTargetId);
    if (!target?.token.ficha_id) {
      setActionError("Escolha um alvo com ficha vinculada para o ataque cinematico.");
      return;
    }
    const cleanDamageFormula = damageFormula.trim();
    if (!cleanDamageFormula) {
      setActionError("Digite o dano deste ataque. Ex: 4d6, 2d8+3 ou 12.");
      return;
    }

    setLoading(true);
    setActionError("");
    setLastCombatResult("");

    // cada sistema rola o acerto pela propria regra
    const op1 = fichaEfetiva.sistema_preset === ORDEM1_PRESET_KEY;
    // Ordem 2 (regra da casa: o playtest nao tem combate): dado de Fisico + dado da pericia contra a DT do mestre
    const op2 = fichaEfetiva.sistema_preset === OP2_PRESET_KEY;
    const op2Data = op2 ? normalizeOp2(fichaEfetiva.dados?.op2) : null;
    const op2Roll = op2Data ? rollOp2Test({ dice: [{ sides: op2Data.atributos.fisico, source: "Físico" }, { sides: (op2Data.pericias[attackSkill] ?? 4) as Die, source: attackSkill }], dt: op2Dt }) : null;
    const op1Roll = op1 ? rollOrdem1Skill(fichaEfetiva, attackSkill, attackSkill === "Luta" ? "forca" : "agilidade", attackBonus) : null;
    const attackRoll = op2Roll
      ? { formula: `${attackSkill} (Ordem 2, DT ${op2Dt})`, total: op2Roll.total, summary: op2Roll.dice.map((d) => `d${d.sides}:${d.value}${d.counted ? "" : "×"}`).join(" "), parts: [] }
      : op1Roll
      ? { formula: `${attackSkill} (${attackSkill === "Luta" ? "FOR" : "AGI"})`, total: op1Roll.total, summary: op1Roll.summary, parts: [] }
      : rollDiceExpression(attackFormula);
    const attackTotal = op2Roll ? op2Roll.total : op1Roll ? op1Roll.total : attackRoll.total + attackBonus;
    const defense = op2Roll ? op2Dt : getFichaDefense(target.ficha);
    const hit = op2Roll ? op2Roll.success : attackTotal >= defense;
    // dado natural do acerto: o d20 escolhido no Ordem 1, ou o d20 unico da formula livre
    const firstPart = attackRoll.parts?.[0];
    const natural = op1Roll ? op1Roll.chosen : attackRoll.parts?.length === 1 && firstPart?.dice === "1d20" ? firstPart.rolls[0] : null;
    const crit = parseCritical(attackCrit);
    const isCrit = op2Roll ? op2Roll.crit : hit && natural !== null && natural >= crit.threshold;
    // "2d10+4 (Sangue)": formula + tipo; no critico so os dados multiplicam
    const { formula: damageBase, tipo: damageType } = splitDamage(cleanDamageFormula);
    const rolledFormula = isCrit ? multiplyDice(damageBase, crit.mult) : damageBase;
    const damageRoll = hit ? rollDiceExpression(rolledFormula) : { formula: rolledFormula, total: 0, summary: "erro", parts: [] };
    const typed = hit ? applyDamageType(damageRoll.total, damageType, target.ficha.dados) : { amount: 0, note: "" };
    let appliedDamage = 0;
    let damageRequested = false;
    let beforeHp: number | undefined;
    let afterHp: number | undefined;

    if (hit) {
      // le a vida atual no banco: a copia da mesa pode estar atras (golpes seguidos)
      const { data: fresh } = await supabase.from("fichas").select("dados").eq("id", target.token.ficha_id).maybeSingle();
      const targetDados = (fresh as { dados?: Record<string, any> } | null)?.dados ?? target.ficha.dados;
      const result = applyCombatResourceChange(targetDados, {
        sistema: target.ficha.sistema_preset,
        target: damageResource,
        operation: "damage",
        amount: typed.amount,
        mitigation: damageReduction,
      });
      appliedDamage = result.entry.applied;
      beforeHp = result.entry.before;
      afterHp = result.entry.after;

      // .select() devolve as linhas alteradas: sem linha, a RLS barrou (ficha de outro dono)
      const { data: changed, error } = await withFreshSession(() => supabase.from("fichas").update({ dados: result.nextDados }).eq("id", target.token.ficha_id).select("id"));
      if (error) {
        console.error("[TokenPanel] Erro no ataque cinematico:", error.message);
        setActionError(`Não foi possível aplicar dano no alvo: ${error.message}`);
        setLoading(false);
        return;
      }
      if (changed?.length) window.dispatchEvent(new CustomEvent("aq:ficha-local", { detail: { id: target.token.ficha_id, dados: result.nextDados } }));
      if (!Array.isArray(changed) || changed.length === 0) {
        // jogador atacando ficha do mestre: o dano vira pedido para o mestre aprovar
        damageRequested = true;
        onDamageRequest?.({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          targetFichaId: target.token.ficha_id!,
          targetTokenId: target.token.id,
          amount: typed.amount,
          mitigation: damageReduction,
          attackerName: fichaEfetiva.nome_personagem || token.nome || "Atacante",
          targetName: target.ficha.nome_personagem || target.token.nome || "Alvo",
          note: [isCrit ? "crítico" : "", typed.note].filter(Boolean).join(", "),
          resource: damageResource,
        });
      }
    }

    // golpe que zera a vida: o alvo cai no mapa e o chat lembra o teste de sobrevivencia
    let downNote = "";
    // so quando o dano entrou de fato: pedido ao mestre ainda nao mudou a vida
    if (hit && !damageRequested && damageResource === "vida" && typeof beforeHp === "number" && beforeHp > 0 && afterHp === 0) {
      const tags = Array.isArray(target.token.conditions) ? target.token.conditions : [];
      if (!tags.some((c) => c.toLowerCase().startsWith("caido"))) {
        void supabase.from("tokens").update({ conditions: [...tags, "caido"] }).eq("id", target.token.id).then(({ error }) => {
          if (!error) window.dispatchEvent(new CustomEvent("aq:remote-token-move", { detail: { cenaId: target.token.cena_id, tokenId: target.token.id } }));
        });
      }
      const alvo = target.ficha.nome_personagem || target.token.nome || "O alvo";
      downNote = target.ficha.sistema_preset === OP2_PRESET_KEY
        ? ` ${alvo} caiu a 0 PV: teste de Ferimento (Vigor) DT ${survivalDt(Number(target.ficha.dados?.op2?.testesFerimento) || 0)}.`
        : ` ${alvo} caiu a 0 de vida.`;
    }
    // mente a zero: Ordem 2 pede o teste de Trauma; nos outros sistemas, so o aviso
    if (hit && !damageRequested && damageResource === "sanidade" && typeof beforeHp === "number" && beforeHp > 0 && afterHp === 0) {
      const alvo = target.ficha.nome_personagem || target.token.nome || "O alvo";
      downNote = target.ficha.sistema_preset === OP2_PRESET_KEY
        ? ` ${alvo} chegou a 0 PD: teste de Trauma (Disciplina) DT ${survivalDt(Number(target.ficha.dados?.op2?.testesTrauma) || 0)}.`
        : ` ${alvo} chegou a 0 de Sanidade.`;
    }

    // cor do golpe: tipo do dano, senao o elemento da criatura, senao a arma
    const armaAtual = (Array.isArray(fichaEfetiva.dados?.armas) ? (fichaEfetiva.dados.armas as Array<Record<string, any>>) : []).find((x, i) => String(x.id ?? i) === selectedWeapon);
    const attackElement =
      detectElement(damageType) ??
      detectElement(String(fichaEfetiva.dados?.elemento ?? "")) ??
      detectElement(`${armaAtual?.nome ?? ""} ${armaAtual?.notas ?? ""}`);

    const payload: CinematicCombatPayload = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      attackerTokenId: token.id,
      targetTokenId: target.token.id,
      attackerName: fichaEfetiva.nome_personagem || token.nome,
      targetName: target.ficha.nome_personagem || target.token.nome,
      attackFormula: attackRoll.formula,
      attackTotal,
      // no Ordem 1 o bonus ja vem somado no resumo do teste
      attackSummary: !op1Roll && attackBonus ? `${attackRoll.summary} ${attackBonus >= 0 ? "+" : ""}${attackBonus}` : attackRoll.summary,
      defense,
      hit,
      damageFormula: rolledFormula + (damageType ? ` (${damageType})` : ""),
      damageTotal: damageRoll.total,
      damageSummary: damageRoll.summary,
      appliedDamage,
      beforeHp,
      afterHp,
      attackerImg: battlePortrait(fichaEfetiva, token),
      targetImg: battlePortrait(target.ficha, target.token),
      attackerHp: fichaEfetiva.dados?.status?.vida?.atual,
      attackerMaxHp: fichaEfetiva.dados?.status?.vida?.max,
      targetMaxHp: target.ficha.dados?.status?.vida?.max,
      crit: isCrit,
      damageNote: typed.note || undefined,
      element: attackElement ?? undefined,
      at: new Date().toISOString(),
    };

    const extra = [isCrit ? "CRÍTICO" : "", typed.note].filter(Boolean).join(", ");
    setLastCombatResult(
      hit
        ? `Acertou ${target.ficha.nome_personagem}: ${appliedDamage} dano${extra ? ` (${extra})` : ""}${damageRequested ? " · aguardando o mestre aplicar" : ""}`
        : `Errou ${target.ficha.nome_personagem}: ${attackTotal} vs ${defense}`,
    );
    onCinematicCombat?.(payload);
    await withFreshSession(() =>
      supabase.from("messages").insert([
        {
          sala_id: salaId,
          content: hit
            ? `${payload.attackerName} atacou ${payload.targetName}: ${payload.attackFormula}=${payload.attackTotal} vs ${op2Roll ? "DT" : "DEF"} ${defense}.${isCrit ? " CRÍTICO!" : ""} Dano ${payload.damageFormula}=${payload.damageTotal}, aplicado ${appliedDamage}${damageResource === "sanidade" ? (target.ficha.sistema_preset === OP2_PRESET_KEY ? " em PD" : " na Sanidade") : ""}${typed.note ? ` (${typed.note})` : ""}.${downNote}`
            : `${payload.attackerName} atacou ${payload.targetName}: ${payload.attackFormula}=${payload.attackTotal} vs ${op2Roll ? "DT" : "DEF"} ${defense}. Errou.`,
        },
      ]),
    );
    setLoading(false);
  };

  if (!token) return null;

  const vida = fichaEfetiva?.dados?.status?.vida;
  const pe = fichaEfetiva?.dados?.status?.pe;
  const sanidade = fichaEfetiva?.dados?.status?.sanidade;

  return (
    <div
      className="aq-tp-panel fixed inset-x-3 bottom-[86px] z-50 flex max-h-[58svh] flex-col overflow-hidden rounded-[0.9rem] lg:inset-x-auto lg:bottom-auto lg:right-4 lg:top-1/2 lg:max-h-[calc(100svh-140px)] lg:w-80 lg:-translate-y-1/2"
      style={{
        background: "rgba(17,12,19,0.97)",
        backdropFilter: "blur(16px)",
        border: "1px solid #35223c",
        boxShadow: "0 0 40px rgba(224,177,90,0.06), 0 24px 64px rgba(0,0,0,0.6)",
      }}
    >
      <div className="flex shrink-0 items-center justify-between px-4 py-3" style={{ borderBottom: "1px solid #35223c", background: "rgba(11,7,12,0.72)" }}>
        <div className="flex items-center gap-2">
          <div className="h-3 w-3 rounded-full ring-1 ring-white/20" style={{ backgroundColor: token.cor || "#ef4444" }} />
          <span className="truncate text-[12px] font-black uppercase tracking-[0.14em]" style={{ color: "#f3dfb2" }}>{fichaEfetiva?.nome_personagem || token.nome}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {token.ficha_id ? (
            <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("aq:open-ficha", { detail: { fichaId: token.ficha_id } }))} className="aq-tp-iconbtn" aria-label="Abrir ficha" title="Abrir ficha">
              <ScrollText size={15} />
            </button>
          ) : null}
          <button onClick={onClose} className="aq-tp-iconbtn" aria-label="Fechar painel">
            <X size={15} />
          </button>
        </div>
      </div>
      <div className="aq-tp-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={panelTab === "acoes"} data-active={panelTab === "acoes"} onClick={() => setPanelTab("acoes")}>Ações</button>
        <button type="button" role="tab" aria-selected={panelTab === "gerenciar"} data-active={panelTab === "gerenciar"} onClick={() => setPanelTab("gerenciar")}>Gerenciar</button>
      </div>

      <div className="aq-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain p-4">
        {actionError ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] leading-relaxed text-red-100">{actionError}</div>
        ) : null}

        {fichaEfetiva ? (
          <div className="space-y-3">
            {panelTab === "gerenciar" ? (
            <div className="rounded-xl border border-[rgba(224,177,90,0.15)] bg-[rgba(224,177,90,0.04)] px-3 py-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border border-[rgba(224,177,90,0.2)] bg-[rgba(224,177,90,0.1)]">
                    <User size={13} style={{ color: "#e0b15a" }} />
                  </div>
                  <div>
                    <p className="text-[9px] uppercase tracking-wider" style={{ color: "#bfa880" }}>Ficha vinculada</p>
                    <p className="text-[12px] font-bold leading-tight text-white">{fichaEfetiva.nome_personagem}</p>
                    <p className="text-[9px] uppercase tracking-wider" style={{ color: "#a3895c" }}>{fichaEfetiva.sistema_preset?.replace("_", " ")}</p>
                  </div>
                </div>
                <button onClick={desvincularFicha} disabled={loading} title="Desvincular ficha" className="text-[#a3895c] transition-colors hover:text-red-300 disabled:opacity-40">
                  <X size={14} />
                </button>
              </div>

              {token.ficha_id ? (
                <div className="mt-3 grid gap-2">
                  <button
                    onClick={() => window.dispatchEvent(new CustomEvent("aq:open-ficha", { detail: { fichaId: token.ficha_id } }))}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-[rgba(224,177,90,0.24)] bg-[rgba(224,177,90,0.08)] px-3 py-2 text-[10px] font-black uppercase tracking-[0.18em] text-[var(--aq-accent)] transition-all hover:bg-[rgba(224,177,90,0.14)]"
                  >
                    <ScrollText size={12} />
                    Abrir ficha vinculada
                  </button>
                  <button
                    onClick={() => router.push(tokenImagesHref(token.ficha_id!))}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-[rgba(224,177,90,0.24)] bg-[rgba(224,177,90,0.05)] px-3 py-2 text-[10px] font-black uppercase tracking-[0.18em] text-[var(--aq-text)] transition-all hover:bg-[rgba(224,177,90,0.12)] hover:text-[var(--aq-accent)]"
                  >
                    <ImageIcon size={12} />
                    Imagens do token
                  </button>
                  <button
                    onClick={desvincularFicha}
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/28 bg-amber-400/8 px-3 py-2 text-[10px] font-black uppercase tracking-[0.18em] text-amber-100 transition-all hover:bg-amber-400/14 disabled:opacity-40"
                  >
                    <Link2 size={12} />
                    Remover ficha do token
                  </button>
                </div>
              ) : null}
            </div>
            ) : null}

            <div className="space-y-2.5">
              {vida && <HPBar current={vida.atual} max={vida.max} label="Vida" color="#f87171" />}
              {pe && pe.max > 0 && <HPBar current={pe.atual} max={pe.max} label="PE" color="#e0b15a" />}
              {sanidade && sanidade.max > 0 && <HPBar current={sanidade.atual} max={sanidade.max} label="Sanidade" color="#c084fc" />}
            </div>

            {panelTab === "acoes" ? (
            <>
            <div style={{ borderTop: "1px solid #35223c" }} />

            <div className="rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3">
              <p className="mb-3 text-[9px] font-black uppercase tracking-widest" style={{ color: "#c0aa84" }}>
                <Swords size={9} className="mr-1 inline" />
                Combate
              </p>
              <div className="space-y-3">
                {!showAttackBuilder ? (
                <DamageControl
                  value={danoValor}
                  onChange={setDanoValor}
                  reduction={damageReduction}
                  onReductionChange={setDamageReduction}
                  target={combatTarget}
                  onTargetChange={setCombatTarget}
                  onApply={aplicarCombate}
                  disabled={loading || !fichaEfetiva}
                />
                ) : null}
                {lastCombatResult ? (
                  <div role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/10 px-3 py-2 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-100">
                    {lastCombatResult}
                  </div>
                ) : null}
                <div className="rounded-xl border border-amber-300/14 bg-amber-300/[0.035] p-2.5">
                  <button
                    type="button"
                    onClick={() => setShowAttackBuilder((current) => !current)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-amber-200/20 bg-gradient-to-r from-amber-300/12 to-amber-300/8 px-3 py-2.5 text-left transition-all hover:border-amber-200/35 hover:from-amber-300/18"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="grid h-8 w-8 place-items-center rounded-xl border border-amber-200/20 bg-black/20 text-amber-100">
                        <Swords size={14} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[10px] font-black uppercase tracking-[0.18em] text-amber-50">Ataque</span>
                        <span className="block truncate text-[9px] uppercase tracking-[0.14em] text-[var(--aq-text-muted)]">Acerto, alvo e dano do golpe</span>
                      </span>
                    </span>
                    <span className="text-[10px] font-black uppercase tracking-[0.12em] text-amber-100">{showAttackBuilder ? "Fechar" : "Abrir"}</span>
                  </button>

                  {showAttackBuilder ? (
                  <div className="aq-atk mt-2.5 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
                    <label className="aq-atk-alvo grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
                      <span className="text-[8px] font-black uppercase tracking-[0.16em] text-[#c0aa84]">Alvo</span>
                      <select
                        value={cinematicTargetId}
                        onChange={(event) => setCinematicTargetId(event.target.value)}
                        className="w-full min-w-0 rounded-lg border border-[#35223c] bg-[#110c13] px-3 py-2 text-xs font-bold text-white outline-none"
                      >
                        <option value="">Toque no alvo no mapa</option>
                        {combatTargets.map((entry) => (
                          <option key={entry.token.id} value={entry.token.id}>
                            {entry.ficha.nome_personagem || entry.token.nome} - DEF {getFichaDefense(entry.ficha)}
                          </option>
                        ))}
                      </select>
                      {rangeInfo ? (
                        <span className="aq-atk-range" data-out={rangeInfo.out || undefined}>
                          {rangeInfo.text}
                          {rangeInfo.out ? (
                            <button type="button" className="aq-atk-advance" onClick={() => void advanceToTarget()} disabled={loading || (movementSpent && !isMaster)} title={movementSpent && !isMaster ? "Movimento já usado nesta vez" : undefined}>
                              Avançar {String(moveMeters).replace(".", ",")} m
                            </button>
                          ) : null}
                        </span>
                      ) : null}
                    </label>

                    {Array.isArray(fichaEfetiva?.dados?.armas) && fichaEfetiva.dados.armas.length ? (
                      <div className="aq-atk-weapons flex flex-wrap gap-1.5" role="group" aria-label="Armas da ficha">
                        {(fichaEfetiva.dados.armas as Array<Record<string, any>>).slice(0, 8).map((arma, i) => {
                          const key = String(arma.id ?? i);
                          return (
                            <button
                              key={key}
                              type="button"
                              className="aq-weapon-chip"
                              data-active={selectedWeapon === key}
                              title={`${arma.nome}: ${arma.dano ?? "?"} · crítico ${arma.critico ?? "20"}`}
                              onClick={() => pickWeapon(arma, key)}
                            >
                              <span>{arma.nome}</span>
                              <em>{arma.dano}</em>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                    <div className="aq-atk-resource" role="group" aria-label="O dano tira">
                      <span>Dano em</span>
                      <button type="button" data-on={damageResource === "vida" || undefined} onClick={() => setDamageResource("vida")}>Vida</button>
                      <button type="button" data-on={damageResource === "sanidade" || undefined} onClick={() => setDamageResource("sanidade")} title="Dano mental: tira Sanidade (PD no Ordem 2)">Mente</button>
                    </div>
                    <div className="aq-atk-row grid grid-cols-[64px_minmax(0,1fr)] gap-2">
                      {fichaEfetiva?.sistema_preset === ORDEM1_PRESET_KEY || fichaEfetiva?.sistema_preset === OP2_PRESET_KEY ? (
                        <label className="aq-atk-teste col-span-2 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
                          <span className="text-[8px] font-black uppercase tracking-[0.16em] text-[#c0aa84]">Teste</span>
                          <select
                            value={attackSkill}
                            onChange={(event) => setAttackSkill(event.target.value === "Pontaria" ? "Pontaria" : "Luta")}
                            className="w-full min-w-0 rounded-lg border border-[#35223c] bg-[#110c13] px-2 py-2 text-center text-xs font-black text-white outline-none"
                            aria-label="Perícia de ataque"
                            title="d20 igual ao atributo, fica com o maior, mais o treino da perícia"
                          >
                            <option value="Luta">{fichaEfetiva?.sistema_preset === OP2_PRESET_KEY ? "Luta (Físico)" : "Luta (FOR)"}</option>
                            <option value="Pontaria">{fichaEfetiva?.sistema_preset === OP2_PRESET_KEY ? "Pontaria (Físico)" : "Pontaria (AGI)"}</option>
                          </select>
                        </label>
                      ) : (
                        <label className="aq-atk-teste col-span-2 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
                          <span className="text-[8px] font-black uppercase tracking-[0.16em] text-[#c0aa84]">Acerto</span>
                          <input
                            value={attackFormula}
                            onChange={(event) => setAttackFormula(event.target.value)}
                            className="w-full min-w-0 rounded-lg border border-[#35223c] bg-[#110c13] px-2 py-2 text-center text-xs font-black text-white outline-none"
                            placeholder="1d20"
                            aria-label="Dado de acerto"
                          />
                        </label>
                      )}
                      <label className="aq-atk-bonus grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
                        <span className="text-center text-[8px] font-black uppercase tracking-[0.16em] text-[#c0aa84]">{fichaEfetiva?.sistema_preset === OP2_PRESET_KEY ? "DT" : "Bonus"}</span>
                        <input
                          type="number"
                          value={fichaEfetiva?.sistema_preset === OP2_PRESET_KEY ? op2Dt : attackBonus}
                          onChange={(event) => (fichaEfetiva?.sistema_preset === OP2_PRESET_KEY ? setOp2Dt(Math.max(1, parseInt(event.target.value, 10) || 7)) : setAttackBonus(parseInt(event.target.value, 10) || 0))}
                          className="w-full min-w-0 rounded-lg border border-[#35223c] bg-[#110c13] px-2 py-2 text-center text-xs font-black text-amber-100 outline-none"
                          aria-label="Bonus de ataque"
                          title="Bonus de ataque"
                        />
                      </label>
                      <label className="aq-atk-dano grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
                        <span className="text-[8px] font-black uppercase tracking-[0.16em] text-[#c0aa84]">Dano</span>
                        <input
                          value={damageFormula}
                          onChange={(event) => setDamageFormula(event.target.value)}
                          className="w-full min-w-0 rounded-lg border border-[#35223c] bg-[#110c13] px-2 py-2 text-center text-xs font-black text-white outline-none"
                          placeholder="4d6 ou 12"
                          aria-label="Dado de dano"
                        />
                      </label>
                    </div>

                    <label className="aq-atk-crit flex items-center justify-between gap-2 text-[8px] font-black uppercase tracking-[0.16em] text-[#c0aa84]">
                      <span title="Margem de crítico / multiplicador">Crítico</span>
                      <input
                        value={attackCrit}
                        onChange={(event) => setAttackCrit(event.target.value)}
                        className="w-20 rounded-lg border border-[#35223c] bg-[#110c13] px-2 py-1.5 text-center text-xs font-black text-amber-100 outline-none"
                        aria-label="Margem de crítico"
                        placeholder="19/x2"
                      />
                    </label>
                    <button
                      onClick={executarAtaqueCinematico}
                      data-aq-atk-roll
                      disabled={loading || !cinematicTargetId || combatTargets.length === 0 || (!isMaster && Boolean(rangeInfo?.out))}
                      title={!isMaster && rangeInfo?.out ? "Fora do alcance: avance antes de atacar" : undefined}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-300/30 bg-gradient-to-r from-amber-400/18 to-red-500/12 px-3 py-2.5 text-[10px] font-black uppercase tracking-[0.18em] text-amber-100 transition-all hover:border-amber-200/50 hover:from-amber-300/24 hover:to-red-400/18 disabled:opacity-40"
                    >
                      <Swords size={12} />
                      Rolar ataque + dano
                    </button>
                  </div>
                  ) : null}
                </div>
              </div>
            </div>
            </>
            ) : null}
          </div>
        ) : token.ficha_id ? (
          <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 px-3 py-4 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-400/10 text-amber-200 ring-1 ring-amber-400/20">
              <AlertTriangle size={20} />
            </div>
            <p className="mb-1 text-[10px] font-black uppercase tracking-widest text-amber-100">Ficha não carregou</p>
            <p className="mb-4 text-[10px] leading-relaxed text-amber-100/70">
              O token tem ficha vinculada, mas a mesa não conseguiu ler essa ficha agora.
              {fichaLoadError ? ` Erro: ${fichaLoadError}` : " Tentando sincronizar..."}
            </p>
            <div className="grid gap-2">
              <button onClick={() => window.dispatchEvent(new CustomEvent("aq:open-ficha", { detail: { fichaId: token.ficha_id } }))} className="rounded-lg border border-amber-300/30 bg-amber-300/10 px-4 py-2 text-[10px] font-black uppercase tracking-widest text-amber-100">Abrir ficha vinculada</button>
              <button onClick={desvincularFicha} disabled={loading} className="rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-2 text-[10px] font-black uppercase tracking-widest text-red-200 disabled:opacity-40">Desvincular ficha</button>
            </div>
          </div>
        ) : (
          <div className="py-5 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[#35223c] bg-[rgba(53,34,60,0.34)]">
              <Link2 size={20} style={{ color: "#a3895c" }} />
            </div>
            <p className="mb-1 text-[10px] font-black uppercase tracking-widest" style={{ color: "#bfa880" }}>Token sem ficha</p>
            <p className="mb-4 text-[10px]" style={{ color: "#a3895c" }}>
              Vincule uma ficha para ativar
              <br />
              HP bar e sincronizacao Realtime.
            </p>
            <button onClick={() => setShowVincular((v) => !v)} className="rounded-lg border border-[rgba(224,177,90,0.25)] bg-[rgba(224,177,90,0.08)] px-5 py-2 text-[10px] font-black uppercase tracking-widest text-[#e0b15a] transition-all hover:bg-[rgba(224,177,90,0.15)]">
              <Sparkles size={11} className="mr-1 inline" />
              Vincular Ficha
            </button>
          </div>
        )}

        {showVincular ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between pb-2" style={{ borderBottom: "1px solid #35223c" }}>
              <span className="text-[9px] font-black uppercase tracking-widest" style={{ color: "#e0b15a" }}>Selecionar Ficha</span>
              <button onClick={() => setShowVincular(false)} className="text-[#a3895c] hover:text-white"><X size={12} /></button>
            </div>

            <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5" style={{ scrollbarWidth: "thin", scrollbarColor: "#35223c transparent" }}>
              {fichasList.length === 0 ? (
                <p className="py-4 text-center text-[10px] uppercase tracking-widest" style={{ color: "#a3895c" }}>Nenhuma ficha encontrada</p>
              ) : (
                fichasList.map((f) => (
                  <button key={f.id} onClick={() => vincularFicha(f.id)} disabled={loading} className="group w-full rounded-lg border border-[#35223c] bg-[rgba(11,7,12,0.8)] px-3 py-2.5 text-left transition-all hover:border-[rgba(224,177,90,0.25)] hover:bg-[rgba(224,177,90,0.06)] disabled:opacity-40">
                    <p className="text-[11px] font-bold text-white">{f.nome_personagem}</p>
                    <p className="mt-0.5 text-[9px] uppercase tracking-wider" style={{ color: "#a3895c" }}>{f.sistema_preset?.replace("_", " ")}</p>
                  </button>
                ))
              )}
            </div>
          </div>
        ) : null}

        {panelTab === "gerenciar" ? (
        <>
        <div>
          <p className="mb-1.5 text-[9px] font-black uppercase tracking-[0.2em] text-[#a3895c]">Luz na escuridão</p>
          <div className="grid grid-cols-5 gap-1.5">
            {([
              { label: "Padrão", value: null },
              { label: "Apagada", value: 0 },
              { label: "Vela", value: 2 },
              { label: "Lanterna", value: 4 },
              { label: "Holofote", value: 7 },
            ] as const).map((option) => {
              const active = lightValue === option.value;
              return (
                <button
                  key={option.label}
                  type="button"
                  onClick={() => void definirLuz(option.value)}
                  aria-pressed={active}
                  title={option.value === null ? "Jogador: lanterna; NPC: sem luz" : `${option.value} casas de luz`}
                  className={`rounded-lg border px-1 py-2 text-[9px] font-black uppercase tracking-[0.06em] transition-all active:scale-95 ${active ? "border-[rgba(224,177,90,0.6)] bg-[rgba(224,177,90,0.16)] text-[#f3d9a0]" : "border-[#35223c] bg-[rgba(11,7,12,0.6)] text-white/70 hover:border-[rgba(224,177,90,0.3)]"}`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          onClick={removerToken}
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-[10px] font-black uppercase tracking-[0.18em] text-red-200 transition-all hover:bg-red-500/18 disabled:opacity-40"
        >
          <Trash2 size={13} />
          {loading ? "Processando" : "Remover token do mapa"}
        </button>
        </>
        ) : null}
      </div>

    </div>
  );
}
