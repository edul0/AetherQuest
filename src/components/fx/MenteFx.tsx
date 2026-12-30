"use client";

import { useEffect, useRef, useState } from "react";

const FRASES = [
  "Tem alguém contando os seus passos.",
  "Você já esteve aqui. Eles não.",
  "Não olhe para o canto.",
  "O seu nome soou errado agora.",
  "Conte quantos vocês são. Conte de novo.",
  "A porta estava aberta?",
  "Ele aprendeu a sua voz.",
  "Fique quieto. Está ouvindo?",
];

/**
 * A tela do jogador acompanha a mente do personagem. Cada um ve so a sua.
 *   ate 50%: bordas escuras; ate 25%: falhas de imagem e frases que ninguem mais ve; 0: mais perto e mais vezes
 * As falhas sao curtas e espacadas, para a mesa continuar jogavel.
 */
export default function MenteFx({ atual, max }: { atual: number; max: number }) {
  const ratio = max > 0 ? atual / max : 1;
  const nivel = max <= 0 || ratio > 0.5 ? 0 : ratio > 0.25 ? 1 : atual > 0 ? 2 : 3;
  const [falha, setFalha] = useState<{ id: number; frase: string | null; x: number; y: number } | null>(null);
  const antes = useRef(atual);

  const falhar = (comFrase: boolean) =>
    setFalha({ id: Date.now(), frase: comFrase ? FRASES[Math.floor(Math.random() * FRASES.length)] : null, x: 12 + Math.random() * 46, y: 22 + Math.random() * 44 });

  // perdeu sanidade agora: a imagem falha na hora
  useEffect(() => {
    if (atual < antes.current) falhar(nivel >= 2);
    antes.current = atual;
  }, [atual, nivel]);

  useEffect(() => {
    if (nivel < 2) return;
    let timer = 0;
    const [min, extra] = nivel === 3 ? [14, 16] : [35, 35];
    const agendar = () => {
      timer = window.setTimeout(() => {
        if (document.visibilityState === "visible") falhar(true);
        agendar();
      }, (min + Math.random() * extra) * 1000);
    };
    agendar();
    return () => window.clearTimeout(timer);
  }, [nivel]);

  useEffect(() => {
    if (!falha) return;
    const timer = window.setTimeout(() => setFalha(null), falha.frase ? 2600 : 900);
    return () => window.clearTimeout(timer);
  }, [falha]);

  if (!nivel && !falha) return null;
  return (
    <div className="aq-mente" data-nivel={nivel} aria-hidden="true">
      {falha ? (
        <div key={falha.id} className="aq-mente-falha">
          {falha.frase ? <p style={{ left: `${falha.x}%`, top: `${falha.y}%` }}>{falha.frase}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
