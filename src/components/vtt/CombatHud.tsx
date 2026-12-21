"use client";

import { useState } from "react";
import { Droplet, Plus, Swords, X } from "lucide-react";
import { entryName, type OrderEntry } from "@/src/lib/turnOrder";
import {
  actionsForSystem,
  CONDITION_PRESETS,
  conditionLabel,
  conditionTone,
  gameConditions,
  removeCondition,
  setCondition,
  toggleAction,
  usedActions,
} from "@/src/lib/combatConditions";

type CombatHudProps = {
  entry: OrderEntry | null;
  /** mestre ou dono do token da vez: pode marcar acoes */
  canAct: boolean;
  isMaster: boolean;
  /** token da vez esta sangrando e ainda nao recebeu o dano desta vez */
  bleeding: boolean;
  isMonster: boolean;
  onPatch: (tokenId: string, conditions: string[]) => void;
  onBleedDone: () => void;
  onOpenToken: (entry: OrderEntry) => void;
  onMonsterAttack: (entry: OrderEntry) => void;
};

/**
 * Faixa logo abaixo da ordem de turnos: quais acoes o personagem da vez ja
 * gastou (no padrao do sistema da ficha) e as condicoes que pesam sobre ele,
 * com quantas rodadas faltam.
 */
export default function CombatHud({ entry, canAct, isMaster, bleeding, isMonster, onPatch, onBleedDone, onOpenToken, onMonsterAttack }: CombatHudProps) {
  const [adding, setAdding] = useState(false);
  const [pick, setPick] = useState(CONDITION_PRESETS[0].key);
  const [rounds, setRounds] = useState("1");

  if (!entry) return null;
  const token = entry.token;
  const actions = actionsForSystem(entry.ficha?.sistema_preset);
  const used = usedActions(token.conditions);
  const conds = gameConditions(token.conditions);

  const addCondition = () => {
    const n = Number(rounds);
    onPatch(token.id, setCondition(token.conditions, pick, Number.isFinite(n) && n > 0 ? Math.min(99, Math.round(n)) : null));
    setAdding(false);
  };

  return (
    <div className="aq-turnhud" role="group" aria-label={`Turno de ${entryName(entry)}`}>
      <div className="aq-turnhud-actions">
        {actions.map((action) => {
          const spent = used.has(action.key);
          return (
            <button
              key={action.key}
              type="button"
              className="aq-turnhud-action"
              data-spent={spent || undefined}
              disabled={!canAct}
              aria-pressed={spent}
              title={spent ? `${action.label} usada; toque para devolver` : `Marcar ${action.label} como usada`}
              onClick={() => onPatch(token.id, toggleAction(token.conditions, action.key))}
            >
              {action.label}
            </button>
          );
        })}
        {isMaster && isMonster ? (
          <button type="button" className="aq-turnhud-attack" onClick={() => onMonsterAttack(entry)} title="Abrir os ataques da criatura mirando no alvo mais perto">
            <Swords size={13} /> Atacar
          </button>
        ) : null}
      </div>

      {conds.length > 0 || isMaster ? (
        <div className="aq-turnhud-conds">
          {conds.map((c) => (
            <span key={c.raw} className="aq-turnhud-cond" style={{ ["--tone" as string]: conditionTone(c.name) }}>
              {conditionLabel(c.name)}
              {c.rounds !== null ? <em>{c.rounds}</em> : null}
              {isMaster ? (
                <button type="button" aria-label={`Tirar ${conditionLabel(c.name)}`} onClick={() => onPatch(token.id, removeCondition(token.conditions, c.raw))}>
                  <X size={10} />
                </button>
              ) : null}
            </span>
          ))}
          {isMaster && !adding ? (
            <button type="button" className="aq-turnhud-add" onClick={() => setAdding(true)} aria-label="Pôr condição">
              <Plus size={12} />
            </button>
          ) : null}
          {isMaster && adding ? (
            <span className="aq-turnhud-form">
              <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Condição">
                {CONDITION_PRESETS.map((p) => (
                  <option key={p.key} value={p.key}>{p.label}</option>
                ))}
              </select>
              <input type="number" min={0} max={99} value={rounds} onChange={(e) => setRounds(e.target.value)} aria-label="Rodadas (0 = sem prazo)" title="Rodadas (0 = até tirar)" />
              <button type="button" onClick={addCondition}>Pôr</button>
              <button type="button" onClick={() => setAdding(false)} aria-label="Cancelar"><X size={11} /></button>
            </span>
          ) : null}
        </div>
      ) : null}

      {isMaster && bleeding ? (
        <div className="aq-turnhud-bleed" role="status">
          <Droplet size={13} />
          <span>{entryName(entry)} está sangrando</span>
          <button type="button" onClick={() => { onOpenToken(entry); onBleedDone(); }}>Aplicar dano</button>
          <button type="button" onClick={onBleedDone} aria-label="Ignorar"><X size={11} /></button>
        </div>
      ) : null}
    </div>
  );
}
