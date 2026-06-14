"use client";

import { useEffect, useRef, useState } from "react";
import type { CinematicCombatPayload } from "@/src/components/vtt/Tokenpanel";

type Phase = "idle" | "enter" | "strike" | "result";

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

function Fighter({
  img,
  name,
  initials,
  side,
}: {
  img?: string;
  name: string;
  initials: string;
  side: "ally" | "foe";
}) {
  return (
    <div className={`aq-battle-fighter aq-battle-${side}`}>
      {img ? (
        <img src={img} alt={name} className="aq-battle-portrait" />
      ) : (
        <div className="aq-battle-portrait aq-battle-portrait-fallback">{initials}</div>
      )}
      <div className="aq-battle-shadow" />
    </div>
  );
}

function HealthBar({ ratio, label, hp, max }: { ratio: number; label: string; hp?: number; max?: number }) {
  const pct = clamp01(ratio) * 100;
  const color = pct > 50 ? "#22c55e" : pct > 22 ? "#f59e0b" : "#ef4444";
  return (
    <div className="aq-battle-hud">
      <div className="aq-battle-name">{label}</div>
      <div className="aq-battle-hpbar">
        <div className="aq-battle-hpfill" style={{ width: `${pct}%`, background: color }} />
      </div>
      {typeof hp === "number" && typeof max === "number" ? (
        <div className="aq-battle-hptext">{Math.max(0, hp)} / {max}</div>
      ) : null}
    </div>
  );
}

export default function BattleScene({ event }: { event: CinematicCombatPayload | null }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [foeRatio, setFoeRatio] = useState(1);
  const [foeHp, setFoeHp] = useState<number | undefined>(undefined);
  const idRef = useRef<string | null>(null);

  useEffect(() => {
    if (!event) {
      setPhase("idle");
      idRef.current = null;
      return;
    }
    if (idRef.current === event.id) return;
    idRef.current = event.id;

    const max = event.targetMaxHp || Math.max(1, event.beforeHp ?? 1);
    setFoeRatio(clamp01((event.beforeHp ?? max) / max));
    setFoeHp(event.beforeHp ?? max);
    setPhase("enter");

    const t1 = window.setTimeout(() => setPhase("strike"), 720);
    const t2 = window.setTimeout(() => {
      setPhase("result");
      if (event.hit && event.afterHp !== undefined) {
        setFoeRatio(clamp01(event.afterHp / max));
        setFoeHp(event.afterHp);
      }
    }, 1280);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [event]);

  if (!event || phase === "idle") return null;

  const allyMax = event.attackerMaxHp;
  const allyRatio = allyMax ? clamp01((event.attackerHp ?? allyMax) / allyMax) : 1;
  const initials = (s: string) => s.slice(0, 2).toUpperCase();
  const hit = event.hit;

  return (
    <div className="aq-battle-scene" data-phase={phase}>
      <div className="aq-battle-bg" />
      <div className="aq-battle-vignette" />

      {/* inimigo (alvo) — topo direito */}
      <div className="aq-battle-slot aq-battle-slot-foe" data-shake={phase === "result" && hit}>
        <HealthBar ratio={foeRatio} label={event.targetName} hp={foeHp} max={event.targetMaxHp} />
        <Fighter img={event.targetImg} name={event.targetName} initials={initials(event.targetName)} side="foe" />
        {phase === "result" && hit ? <div className="aq-battle-hitflash" /> : null}
        {phase === "result" && hit ? <div className="aq-battle-dmg">-{event.appliedDamage}</div> : null}
        {phase === "result" && !hit ? <div className="aq-battle-miss">ERROU</div> : null}
      </div>

      {/* aliado (atacante) — base esquerda */}
      <div className="aq-battle-slot aq-battle-slot-ally" data-lunge={phase === "strike"}>
        <Fighter img={event.attackerImg} name={event.attackerName} initials={initials(event.attackerName)} side="ally" />
        <HealthBar ratio={allyRatio} label={event.attackerName} hp={event.attackerHp} max={event.attackerMaxHp} />
      </div>

      {/* faixa de acao central */}
      <div className="aq-battle-action">
        {phase === "enter" ? <span className="aq-battle-kicker">{event.attackerName} ataca {event.targetName}</span> : null}
        {phase === "strike" ? (
          <span className="aq-battle-roll">
            {event.attackFormula} = <b>{event.attackTotal}</b> vs DEF {event.defense}
          </span>
        ) : null}
        {phase === "result" ? (
          <span className={`aq-battle-verdict ${hit ? "aq-battle-verdict-hit" : "aq-battle-verdict-miss"}`}>
            {hit ? `IMPACTO · ${event.damageFormula} = ${event.damageTotal}` : "ESQUIVOU"}
          </span>
        ) : null}
      </div>
    </div>
  );
}
