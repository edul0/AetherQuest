"use client";

import { useEffect, useRef, useState } from "react";
import { Flashlight, RotateCcw, Sun, Trash2, X, ZoomIn, ZoomOut } from "lucide-react";
import { Handout } from "@/src/lib/types";
import HandoutImg from "./HandoutImg";

const MAX_ZOOM = 4;
const TAP_ZOOM = 2.4;
/** perto de uma das faces, o papel endireita sozinho ao soltar */
const SNAP_DEG = 24;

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
  const [rot, setRot] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [ratio, setRatio] = useState(0.75);
  const [moving, setMoving] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; rx: number; ry: number; px: number; py: number; moved: boolean; text: HTMLElement | null; top: number } | null>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const lastTap = useRef(0);
  // ferramentas de investigacao: brilho (fotos escuras) e lanterna UV (tinta invisivel)
  const [brightness, setBrightness] = useState(1);
  const [uv, setUv] = useState(false);
  const [light, setLight] = useState({ x: 50, y: 40 });
  const itemRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!handout) return;
    setRot({ x: 0, y: 0 });
    setPan({ x: 0, y: 0 });
    setZoom(1);
    setRatio(0.75);
    setBrightness(1);
    setUv(false);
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

  // o documento ampliado anda com o dedo, mas nunca some da tela
  const clampPan = (next: { x: number; y: number }, z: number) => {
    const el = itemRef.current;
    if (!el || z <= 1) return { x: 0, y: 0 };
    const mx = (el.offsetWidth * (z - 1)) / 2;
    const my = (el.offsetHeight * (z - 1)) / 2;
    return { x: Math.max(-mx, Math.min(mx, next.x)), y: Math.max(-my, Math.min(my, next.y)) };
  };
  const zoomTo = (value: number) => {
    const z = Math.max(1, Math.min(MAX_ZOOM, value));
    setZoom(z);
    setPan((current) => clampPan(current, z));
  };
  const faceUp = (y: number) => Math.round(y / 180) * 180;
  const toggleZoom = () => {
    setRot((r) => ({ x: 0, y: faceUp(r.y) }));
    zoomTo(zoom > 1.05 ? 1 : TAP_ZOOM);
  };
  const textUnder = (event: React.PointerEvent) => {
    const faces = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(".aq-inspect-text"));
    const text = faces.find((el) => el.scrollHeight > el.clientHeight + 4 && (el.closest(".aq-inspect-back") ? 180 : 0) === Math.abs(faceUp(rot.y) % 360)) ?? null;
    return { text, top: text?.scrollTop ?? 0 };
  };
  const release = (event: React.PointerEvent) => {
    touches.current.delete(event.pointerId);
    if (touches.current.size < 2) pinch.current = null;
    const d = drag.current;
    if (d && d.id === event.pointerId) {
      drag.current = null;
      setMoving(false);
      if (!d.moved && event.type === "pointerup") {
        const now = performance.now();
        if (now - lastTap.current < 320) {
          lastTap.current = 0;
          toggleZoom();
        } else lastTap.current = now;
      }
      setRot((r) => (Math.abs(r.y - faceUp(r.y)) <= SNAP_DEG && Math.abs(r.x) <= SNAP_DEG ? { x: 0, y: faceUp(r.y) } : r));
    }
  };

  // com a lanterna o documento fica de frente para a luz; arrastar move o feixe em vez de girar
  const toggleUv = () => {
    setUv((on) => {
      if (!on) {
        const side = Math.round((((rot.y % 360) + 360) % 360) / 180) % 2;
        setRot({ x: 0, y: side ? 180 : 0 });
      }
      return !on;
    });
  };
  const moveLight = (clientX: number, clientY: number) => {
    const r = itemRef.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return;
    setLight({ x: Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)), y: Math.max(0, Math.min(100, ((clientY - r.top) / r.height) * 100)) });
  };
  const uvText = handout.uv_text?.trim() || "";
  const UvLayer = () =>
    uv ? (
      <div className="aq-uv" style={{ "--mx": `${light.x}%`, "--my": `${light.y}%` } as React.CSSProperties} aria-hidden="true">
        {uvText ? <p className="aq-uv-ink">{uvText}</p> : null}
      </div>
    ) : null;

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
        data-uv={uv}
        data-moving={moving}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          if (touches.current.size === 2) {
            const [a, b] = Array.from(touches.current.values());
            pinch.current = { dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), zoom };
            drag.current = null;
            setMoving(true);
            return;
          }
          if (uv) {
            moveLight(event.clientX, event.clientY);
            return;
          }
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, rx: rot.x, ry: rot.y, px: pan.x, py: pan.y, moved: false, ...textUnder(event) };
        }}
        onPointerMove={(event) => {
          if (touches.current.has(event.pointerId)) touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          if (pinch.current && touches.current.size >= 2) {
            const [a, b] = Array.from(touches.current.values());
            zoomTo((pinch.current.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current.dist);
            return;
          }
          if (uv) {
            moveLight(event.clientX, event.clientY);
            return;
          }
          const d = drag.current;
          if (!d || d.id !== event.pointerId) return;
          const dx = event.clientX - d.x;
          const dy = event.clientY - d.y;
          if (!d.moved && Math.hypot(dx, dy) < 6) return;
          d.moved = true;
          setMoving(true);
          // ampliado: arrastar passeia pela imagem; tamanho normal: arrastar gira o papel
          // texto maior que o papel: arrastar para cima e para baixo rola, para o lado gira
          if (d.text && zoom <= 1.05) {
            d.text.scrollTop = d.top - dy;
            if (Math.abs(dx) > Math.abs(dy)) setRot({ x: 0, y: d.ry + dx * 0.5 });
          } else if (zoom > 1.05) setPan(clampPan({ x: d.px + dx, y: d.py + dy }, zoom));
          else setRot({ x: Math.max(-70, Math.min(70, d.rx - dy * 0.4)), y: d.ry + dx * 0.5 });
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onWheel={(event) => {
          const { text } = textUnder(event as unknown as React.PointerEvent);
          if (text && zoom <= 1.05) text.scrollTop += event.deltaY;
          else zoomTo(zoom - event.deltaY * 0.0018);
        }}
      >
        <div
          ref={itemRef}
          className="aq-inspect-item"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotateX(${rot.x}deg) rotateY(${rot.y}deg)`, "--ratio": ratio, "--bright": brightness } as React.CSSProperties}
        >
          <div className="aq-inspect-face aq-inspect-front">
            {UvLayer()}
            {frontIsText ? (
              TextFace()
            ) : (
              <HandoutImg
                src={front!}
                alt={handout.titulo}
                draggable={false}
                onLoad={(event) => {
                  const img = event.currentTarget;
                  if (img.naturalWidth && img.naturalHeight) setRatio(Math.max(0.3, Math.min(3.2, img.naturalWidth / img.naturalHeight)));
                }}
              />
            )}
          </div>
          <div className="aq-inspect-face aq-inspect-back">
            {UvLayer()}
            {backKind === "image" ? (
              <HandoutImg src={back!} alt={`${handout.titulo} (verso)`} draggable={false} />
            ) : backKind === "text" ? (
              TextFace()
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

      <div className="aq-inspect-tools">
        <label className="aq-inspect-bright" title="Brilho">
          <Sun size={14} aria-hidden="true" />
          <input type="range" min={0.5} max={2.6} step={0.05} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} aria-label="Brilho" />
        </label>
        <button type="button" className="aq-inspect-uv" data-on={uv} onClick={toggleUv} aria-pressed={uv} aria-label="Lanterna UV" title="Lanterna UV">
          <Flashlight size={18} />
        </button>
      </div>

      <div className="aq-inspect-controls">
        <button type="button" onClick={toggleZoom} aria-label={zoom > 1.05 ? "Tamanho normal" : "Ampliar"} title={zoom > 1.05 ? "Tamanho normal" : "Ampliar"}>
          {zoom > 1.05 ? <ZoomOut size={16} /> : <ZoomIn size={16} />}
        </button>
        <button type="button" onClick={() => setRot((r) => ({ x: 0, y: faceUp(r.y) + 180 }))}>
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
