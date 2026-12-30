"use client";

import { useEffect, useRef } from "react";
import { playSfx } from "@/src/lib/sfx";
import type { Segredo } from "@/src/hooks/useSegredos";

/** O segredo chega na tela de um jogador so: papel dobrado, ou visao que toma tudo. */
export default function SussurroOverlay({ segredo, onRead }: { segredo: Segredo; onRead: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    playSfx(segredo.tipo === "visao" ? "reveal" : "ritual", { minGapMs: 600 });
    ref.current?.focus();
  }, [segredo.id, segredo.tipo]);
  return (
    <div className="aq-sussurro" data-tipo={segredo.tipo} role="alertdialog" aria-label={segredo.tipo === "visao" ? "Você tem uma visão" : "Segredo do mestre"}>
      <div className="aq-sussurro-card">
        <span>{segredo.tipo === "visao" ? "Só você vê isto" : "Só para você"}</span>
        <p>{segredo.texto}</p>
        <button ref={ref} type="button" className="aq-sussurro-ok" onClick={onRead}>{segredo.tipo === "visao" ? "Abrir os olhos" : "Guardar segredo"}</button>
      </div>
    </div>
  );
}
