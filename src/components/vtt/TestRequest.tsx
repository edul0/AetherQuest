"use client";

import { useMemo, useState } from "react";
import { Dices, Send, X } from "lucide-react";
import type { SkillOption, TestRequest, TestResult } from "@/src/lib/skillTest";
import { useShake } from "@/src/hooks/useShake";

type Player = { fichaId: string; nome: string };

type ComposerProps = {
  skills: SkillOption[];
  players: Player[];
  active: TestRequest | null;
  results: TestResult[];
  onSend: (req: { skill: string; dt: number | null; fichaIds: string[] | null; note: string }) => void;
  onClose: () => void;
};

/** Mestre: escolhe pericia, DT e quem rola; acompanha quem passou. */
export function TestComposer({ skills, players, active, results, onSend, onClose }: ComposerProps) {
  const [skill, setSkill] = useState(skills[0]?.nome ?? "");
  const [dt, setDt] = useState("15");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const all = picked.size === 0;

  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const waiting = useMemo(() => {
    if (!active) return [] as Player[];
    const done = new Set(results.map((r) => r.fichaId));
    return players.filter((p) => (active.fichaIds ? active.fichaIds.includes(p.fichaId) : true) && !done.has(p.fichaId));
  }, [active, players, results]);

  return (
    <div className="aq-test-panel" role="dialog" aria-label="Pedir teste">
      <header>
        <span className="aq-kicker">Pedir teste</span>
        <button type="button" onClick={onClose} aria-label="Fechar"><X size={15} /></button>
      </header>

      <label>
        <span>Perícia</span>
        <select value={skill} onChange={(e) => setSkill(e.target.value)}>
          {skills.map((s) => (
            <option key={s.nome} value={s.nome}>{s.nome}</option>
          ))}
        </select>
      </label>
      <div className="aq-test-row">
        <label>
          <span>DT</span>
          <input type="number" min={0} max={99} value={dt} onChange={(e) => setDt(e.target.value)} placeholder="sem" />
        </label>
        <label className="aq-test-note">
          <span>Contexto (opcional)</span>
          <input value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} placeholder="Um rangido no andar de cima…" />
        </label>
      </div>

      <div className="aq-test-who" role="group" aria-label="Quem rola">
        <button type="button" data-on={all || undefined} onClick={() => setPicked(new Set())}>Todos</button>
        {players.map((p) => (
          <button key={p.fichaId} type="button" data-on={picked.has(p.fichaId) || undefined} onClick={() => toggle(p.fichaId)}>{p.nome}</button>
        ))}
      </div>

      <button
        type="button"
        className="aq-test-send"
        disabled={!skill || players.length === 0}
        onClick={() => {
          const n = dt.trim() === "" ? null : Number(dt);
          onSend({ skill, dt: n !== null && Number.isFinite(n) ? n : null, fichaIds: all ? null : Array.from(picked), note: note.trim() });
        }}
      >
        <Send size={14} /> Pedir {skill || "teste"}
      </button>
      {players.length === 0 ? <p className="aq-test-empty">Nenhum personagem de jogador no mapa.</p> : null}

      {active ? (
        <div className="aq-test-results" aria-live="polite">
          <span className="aq-kicker">{active.skill}{active.dt !== null ? ` · DT ${active.dt}` : ""}</span>
          <ul>
            {results.map((r) => (
              <li key={r.fichaId} data-ok={r.success === null ? undefined : String(r.success)}>
                <strong>{r.nome}</strong>
                <em>{r.total}</em>
                <span>{r.crit ? "crítico" : r.fumble ? "desastre" : r.success === null ? "" : r.success ? "passou" : "falhou"}</span>
              </li>
            ))}
            {waiting.map((p) => (
              <li key={p.fichaId} data-wait="true"><strong>{p.nome}</strong><span>rolando…</span></li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

type PromptProps = {
  request: TestRequest;
  onRoll: () => void;
  onDismiss: () => void;
};

/** Jogador: o pedido do mestre chega como um cartao com um botao de rolar. */
export function TestPrompt({ request, onRoll, onDismiss }: PromptProps) {
  const chacoalha = useShake(onRoll);
  return (
    <div className="aq-test-prompt" role="alertdialog" aria-label={`O mestre pede um teste de ${request.skill}`}>
      <span className="aq-kicker">O mestre pede um teste</span>
      <strong>{request.skill}{request.dt !== null ? <small>DT {request.dt}</small> : null}</strong>
      {request.note ? <p>{request.note}</p> : null}
      {chacoalha ? <p className="aq-test-shake">Chacoalhe o celular para rolar</p> : null}
      <div>
        <button type="button" className="aq-test-roll" onClick={onRoll}><Dices size={16} /> Rolar</button>
        <button type="button" onClick={onDismiss} aria-label="Dispensar"><X size={14} /></button>
      </div>
    </div>
  );
}
