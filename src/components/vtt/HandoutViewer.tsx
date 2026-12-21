"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw, Trash2, X } from "lucide-react";
import { Handout } from "@/src/lib/types";
import HandoutImg from "./HandoutImg";

type HandoutViewerProps = {
  handout: Handout | null;
  onClose: () => void;
  onDelete?: (handout: Handout) => void;
};

/**
 * Inspecao de item no estilo survival horror: o documento flutua no meio da
 * tela sobre a mesa de investigacao, gira com o arrasto e vira para o verso.
 */
export default function HandoutViewer({ handout, onClose, onDelete }: HandoutViewerProps) {
  const [rot, setRot] = useState({ x: -8, y: -14 });
  const [zoom, setZoom] = useState(1);
  const [ratio, setRatio] = useState(0.75);
  const drag = useRef<{ id: number; x: number; y: number; rx: number; ry: number } | null>(null);

  useEffect(() => {
    if (!handout) return;
    setRot({ x: -8, y: -14 });
    setZoom(1);
    setRatio(0.75);
  }, [handout]);

  useEffect(() => {
    if (!handout) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") setRot((r) => ({ ...r, y: r.y - 15 }));
      if (event.key === "ArrowRight") setRot((r) => ({ ...r, y: r.y + 15 }));
      if (event.key === "ArrowUp") setRot((r) => ({ ...r, x: Math.min(60, r.x + 10) }));
      if (event.key === "ArrowDown") setRot((r) => ({ ...r, x: Math.max(-60, r.x - 10) }));
      if (event.key.toLowerCase() === "f") setRot((r) => ({ ...r, y: r.y + 180 }));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handout, onClose]);

  if (!handout) return null;

  const front = handout.image_url || null;
  const back = handout.image_back_url || null;
  const text = handout.content?.trim() || "";
  // frente: a imagem (ou o texto); verso: a imagem de tras, ou o texto se a frente for imagem
  const frontIsText = !front;
  const backKind: "image" | "text" | "blank" = back ? "image" : front && text ? "text" : "blank";

  const TextFace = () => (
    <div className="aq-inspect-text">
      <h2>{handout.titulo}</h2>
      <p>{text || "…"}</p>
    </div>
  );

  return (
    <div className="aq-inspect" role="dialog" aria-label={`Arquivo: ${handout.titulo}`}>
      {/* mesa de investigacao ao fundo */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="aq-inspect-bg" src="/home/desk.webp" alt="" draggable={false} />
      <button type="button" className="aq-inspect-backdrop" onClick={onClose} aria-label="Fechar" />

      <div
        className="aq-inspect-stage"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, rx: rot.x, ry: rot.y };
        }}
        onPointerMove={(event) => {
          const d = drag.current;
          if (!d || d.id !== event.pointerId) return;
          setRot({ x: Math.max(-70, Math.min(70, d.rx - (event.clientY - d.y) * 0.4)), y: d.ry + (event.clientX - d.x) * 0.5 });
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
        onWheel={(event) => setZoom((z) => Math.max(0.6, Math.min(2.2, z - event.deltaY * 0.0012)))}
      >
        <div
          className="aq-inspect-item"
          style={{ transform: `scale(${zoom}) rotateX(${rot.x}deg) rotateY(${rot.y}deg)`, aspectRatio: String(ratio) }}
        >
          <div className="aq-inspect-face aq-inspect-front">
            {frontIsText ? (
              <TextFace />
            ) : (
              <HandoutImg
                src={front!}
                alt={handout.titulo}
                draggable={false}
                onLoad={(event) => {
                  const img = event.currentTarget;
                  if (img.naturalWidth && img.naturalHeight) setRatio(Math.max(0.4, Math.min(1.8, img.naturalWidth / img.naturalHeight)));
                }}
              />
            )}
          </div>
          <div className="aq-inspect-face aq-inspect-back">
            {backKind === "image" ? (
              <HandoutImg src={back!} alt={`${handout.titulo} (verso)`} draggable={false} />
            ) : backKind === "text" ? (
              <TextFace />
            ) : (
              <div className="aq-inspect-blank" />
            )}
          </div>
        </div>
      </div>

      <div className="aq-inspect-caption">
        <strong>{handout.titulo}</strong>
        <span>{handout.tipo || "documento"}</span>
      </div>

      <div className="aq-inspect-controls">
        <button type="button" onClick={() => setRot((r) => ({ ...r, y: r.y + 180 }))}>
          <RotateCcw size={14} /> Virar
        </button>
        {onDelete ? (
          <button type="button" className="aq-inspect-danger" onClick={() => onDelete(handout)} aria-label={`Excluir ${handout.titulo}`}>
            <Trash2 size={14} />
          </button>
        ) : null}
        <button type="button" onClick={onClose} aria-label="Fechar">
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
