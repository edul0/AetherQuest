"use client";

import type React from "react";
import { ChevronLeft, ChevronRight, Hourglass, ListOrdered, Square } from "lucide-react";
import { entryName, type CombatState, type OrderEntry } from "@/src/lib/turnOrder";

interface TurnStripProps {
  combat: CombatState;
  order: OrderEntry[];
  isMaster: boolean;
  isMine: (entry: OrderEntry) => boolean;
  onNext: () => void;
  onPrev: () => void;
  onEnd: () => void;
  onOpenEditor: () => void;
  onEndMyTurn: () => void;
  onFocus: (tokenId: string) => void;
  /** faixa de acoes/condicoes do turno, presa logo abaixo da ordem */
  children?: React.ReactNode;
}

const MAX_CARDS = 6;

function portrait(entry: OrderEntry) {
  const images = entry.ficha?.dados?.token_images;
  return entry.token.avatar_url || entry.ficha?.dados?.sheet_art || images?.portrait || entry.ficha?.avatar_url || entry.ficha?.dados?.avatar_url || images?.side || "";
}

// faixa de turnos estilo jogo: quem esta agindo em destaque, os proximos em fila
export default function TurnStrip({ combat, order, isMaster, isMine, onNext, onPrev, onEnd, onOpenEditor, onEndMyTurn, onFocus, children }: TurnStripProps) {
  if (!combat.active) return null;

  const index = order.findIndex((entry) => entry.token.id === combat.turnTokenId);
  // vez de um token que este aparelho nao enxerga (oculto para jogadores)
  const unknownTurn = index < 0 && Boolean(combat.turnTokenId);
  const start = Math.max(0, index);
  const queue = order.length ? Array.from({ length: Math.min(MAX_CARDS, order.length) }, (_, i) => order[(start + i) % order.length]) : [];
  const current = index >= 0 ? order[index] : null;
  const myTurn = Boolean(current && !isMaster && isMine(current));

  return (
    <div className="aq-turnstrip" role="region" aria-label="Ordem de turnos">
      {children}
      <div className="aq-turnstrip-round">
        <span>Rodada</span>
        <strong key={combat.round}>{combat.round}</strong>
      </div>

      <ol className="aq-turnstrip-queue">
        {unknownTurn ? (
          <li className="aq-turn-card" data-current="true" data-unknown="true">
            <div className="aq-turn-face">?</div>
            <span className="aq-turn-name">Ameaça oculta</span>
          </li>
        ) : null}
        {queue.map((entry, i) => {
          const isCurrent = !unknownTurn && i === 0 && index >= 0;
          const img = portrait(entry);
          const name = entryName(entry);
          const vida = entry.ficha?.dados?.status?.vida;
          const hp = typeof entry.token.hp === "number" && typeof entry.token.max_hp === "number" && entry.token.max_hp > 0
            ? entry.token.hp / entry.token.max_hp
            : vida?.max ? vida.atual / vida.max : null;
          const hidden = entry.token.visible_to_players === false;
          const team = entry.token.ficha_id ? "pc" : "npc";
          return (
            <li
              key={`${entry.token.id}-${isCurrent ? "now" : i}`}
              className="aq-turn-card"
              data-current={isCurrent}
              data-team={team}
              data-hidden={hidden}
              data-mine={isMine(entry)}
              style={{ animationDelay: `${i * 45}ms` }}
            >
              <button type="button" className="aq-turn-face" onClick={() => onFocus(entry.token.id)} title={`${name} · iniciativa ${entry.initiative}`} aria-label={`Focar ${name}`}>
                {img ? <img src={img} alt="" /> : <span>{name.slice(0, 2).toUpperCase()}</span>}
                <em>{entry.initiative}</em>
              </button>
              {isCurrent ? <span className="aq-turn-name">{name}</span> : null}
              {hp !== null ? (
                <span className="aq-turn-hp"><i style={{ width: `${Math.max(0, Math.min(1, hp)) * 100}%` }} data-low={hp <= 0.25} /></span>
              ) : null}
            </li>
          );
        })}
      </ol>

      {isMaster ? (
        <div className="aq-turnstrip-ctrl">
          <button type="button" onClick={onPrev} aria-label="Turno anterior" title="Turno anterior"><ChevronLeft size={16} /></button>
          <button type="button" className="aq-turnstrip-next" onClick={onNext} title="Próximo turno">
            Próximo <ChevronRight size={15} />
          </button>
          <button type="button" onClick={onOpenEditor} aria-label="Editar iniciativa" title="Editar iniciativa"><ListOrdered size={15} /></button>
          <button type="button" onClick={onEnd} aria-label="Encerrar combate" title="Encerrar combate"><Square size={13} /></button>
        </div>
      ) : myTurn ? (
        <div className="aq-turnstrip-ctrl">
          <span className="aq-turnstrip-mine"><Hourglass size={13} /> Sua vez</span>
          <button type="button" className="aq-turnstrip-next" onClick={onEndMyTurn} title="Encerrar minha vez">
            Encerrar vez <ChevronRight size={15} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
