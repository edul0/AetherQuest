"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import TapeDeck from "@/src/components/home/TapeDeck";
import { Sigil } from "@/src/components/ui/Sigil";

type Look = "tv" | "board";

type HomeSceneProps = {
  titleClass: string;
  osdClass: string;
  going: string | null;
  onGo: (path: string) => void;
};

type Rect = { left: number; top: number; width: number; height: number };

// areas clicaveis da sala (em % da imagem renderizada no Blender, public/home/tvroom.webp)
const HOTSPOTS: Array<{ key: string; label: string; rect: Rect; line?: string; action?: "board" }> = [
  { key: "board", label: "Quadro de investigação", rect: { left: 71.4, top: 14.2, width: 25.3, height: 31.4 }, action: "board" },
  { key: "photos", label: "Fotos na parede", rect: { left: 5.1, top: 6.9, width: 16.9, height: 36 }, line: "Rostos que ninguém lembra de ter fotografado." },
  { key: "lamp", label: "Abajur", rect: { left: 0, top: 44, width: 10.3, height: 24.5 }, line: "A lâmpada pisca quando ninguém está olhando." },
  { key: "mug", label: "Caneca", rect: { left: 17.3, top: 63.8, width: 4.8, height: 8.7 }, line: "Café frio. Alguém saiu daqui às pressas." },
  { key: "folders", label: "Pastas", rect: { left: 0, top: 66.9, width: 16, height: 13.2 }, line: "Casos arquivados. Nenhum foi resolvido." },
  { key: "evidence", label: "Caixa de evidências", rect: { left: 84.5, top: 54.4, width: 15.5, height: 18 }, line: "Lacrada. Melhor não abrir antes da sessão." },
];

// papeis presos no quadro: cada um abre a criacao de ficha num sistema
const PAPERS = [
  { key: "op1", path: "/fichas?novo=ordem_paranormal", title: "Ordem Paranormal", kind: "Ficha de agente", lines: ["NEX 5% a 99%", "Combatente, Especialista, Ocultista", "Vida, Sanidade e Esforço"], x: 6, y: 9, r: -4 },
  { key: "op2", path: "/fichas?novo=ordem_paranormal_2", title: "Ordem Paranormal 2", kind: "Playtest · sobrevivente", lines: ["3 perfis, nível 1 a 10", "Perícias em dados d4 a d12", "Vida e Determinação"], x: 38, y: 5, r: 3 },
  { key: "dnd", path: "/fichas?novo=dnd5e", title: "D&D 5e", kind: "Ficha de aventureiro", lines: ["Nível 1 a 20", "Classes, raças e antecedentes", "Pontos de vida e magias"], x: 70, y: 11, r: -2 },
  { key: "arquivo", path: "/fichas", title: "Arquivo", kind: "Fichas já criadas", lines: ["Abrir, editar e levar para a mesa"], x: 42, y: 56, r: -6 },
] as const;

// fio vermelho entre os alfinetes (em % do quadro)
const STRING = "M 17 10 L 50 6 L 81 12 M 50 6 L 53 57 M 17 10 L 53 57";

/** partes da sala que cabem na tela do celular em pe; at = meio da vista, em fracao da largura da sala */
const VIEWS = [
  { label: "Mesa", at: 0.19, line: "" },
  { label: "TV", at: 0.44, line: "" },
  { label: "Quadro", at: 0.86, line: "O quadro de fichas. Toque nele para chegar perto." },
];
const viewLeft = (cam: HTMLElement, i: number) =>
  Math.max(0, Math.min(cam.scrollWidth - cam.clientWidth, cam.scrollWidth * VIEWS[i].at - cam.clientWidth / 2));

export default function HomeScene({ titleClass, osdClass, going, onGo }: HomeSceneProps) {
  const [look, setLook] = useState<Look>("tv");
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState({ tc: "00:00:00:00", date: "" });
  const [hover, setHover] = useState<{ label: string; x: number; y: number } | null>(null);
  const [line, setLine] = useState<{ text: string; id: number } | null>(null);
  const camRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState(1);
  const timers = useRef<number[]>([]);

  const turnTo = (next: Look) => {
    if (next === look || busy) return;
    setBusy(true);
    setHover(null);
    setLook(next);
    timers.current.push(window.setTimeout(() => setBusy(false), 1100));
  };

  const say = (text: string) => {
    const id = Date.now();
    setLine({ text, id });
    timers.current.push(window.setTimeout(() => setLine((current) => (current?.id === id ? null : current)), 4200));
  };

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  // primeira dica do narrador
  useEffect(() => {
    const t = window.setTimeout(() => say("Toque nos objetos da sala. A fita está em cima da mesa."), 1400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // celular: a sala rola de lado; comeca com a TV no meio
  useEffect(() => {
    const cam = camRef.current;
    if (!cam || !window.matchMedia("(max-width: 640px)").matches) return;
    cam.scrollLeft = viewLeft(cam, 1);
    // arrastar com o dedo tambem vale: as setas acompanham a parte que esta na tela
    const onScroll = () => {
      const near = VIEWS.map((_, i) => Math.abs(viewLeft(cam, i) - cam.scrollLeft));
      setView(near.indexOf(Math.min(...near)));
    };
    cam.addEventListener("scroll", onScroll, { passive: true });
    return () => cam.removeEventListener("scroll", onScroll);
  }, []);

  // vira a camera ate a outra parte da sala: arranca, passa um pouco do ponto e assenta
  const panFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(panFrame.current), []);
  const pan = (next: number) => {
    const cam = camRef.current;
    if (!cam) return;
    cancelAnimationFrame(panFrame.current);
    const from = cam.scrollLeft;
    const to = viewLeft(cam, next);
    if (VIEWS[next].line) say(VIEWS[next].line);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      cam.scrollLeft = to;
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 760);
      const u = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      cam.scrollLeft = from + (to - from) * (u + Math.sin(t * Math.PI) * 0.035 * t);
      if (t < 1) panFrame.current = requestAnimationFrame(step);
    };
    panFrame.current = requestAnimationFrame(step);
  };

  // timecode da gravacao (horas:min:seg:quadros desde que a pagina abriu)
  useEffect(() => {
    const start = performance.now();
    const months = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
    const d = new Date();
    const date = `${months[d.getMonth()]} ${String(d.getDate()).padStart(2, "0")} ${d.getFullYear()}`;
    const p2 = (n: number) => String(n).padStart(2, "0");
    const timer = window.setInterval(() => {
      const ms = performance.now() - start;
      const total = Math.floor(ms / 1000);
      const frames = Math.floor((ms % 1000) / (1000 / 30));
      setClock({ tc: `${p2(Math.floor(total / 3600))}:${p2(Math.floor(total / 60) % 60)}:${p2(total % 60)}:${p2(frames)}`, date });
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  // Esc volta do quadro para a sala
  const turnRef = useRef(turnTo);
  turnRef.current = turnTo;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") turnRef.current("tv");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // etiqueta que acompanha o cursor: o nome do que esta embaixo dele
  const onPointerMove = (event: React.PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const el = (event.target as HTMLElement).closest<HTMLElement>("[data-label]");
    setHover(el ? { label: el.dataset.label ?? "", x: event.clientX, y: event.clientY } : null);
  };

  return (
    <>
      <div className="aq-footage" data-look={look} aria-hidden="true">
        <span className={`${osdClass} aq-footage-rec`}><i /> REC</span>
        <span className={`${osdClass} aq-footage-tc`}>{clock.tc}</span>
        <span className={`${osdClass} aq-footage-cam`}>{look === "tv" ? "CAM 02 · SALA" : "CAM 03 · QUADRO"}</span>
        <span className={`${osdClass} aq-footage-date`}>{clock.date}</span>
        <span className="aq-footage-track" />
        <span className="aq-footage-vignette" />
      </div>

      {/* celular em pe: a sala e maior que a tela; as setas viram a camera, como num jogo de apontar e clicar */}
      {look === "tv" ? (
        <div className={`${osdClass} aq-turns`}>
          {view > 0 ? (
            <button type="button" className="aq-turn" data-side="left" onClick={() => pan(view - 1)} aria-label={`Virar para a esquerda: ${VIEWS[view - 1].label}`}>
              <i aria-hidden="true" /><span>{VIEWS[view - 1].label}</span>
            </button>
          ) : null}
          {view < VIEWS.length - 1 ? (
            <button type="button" className="aq-turn" data-side="right" onClick={() => pan(view + 1)} aria-label={`Virar para a direita: ${VIEWS[view + 1].label}`}>
              <i aria-hidden="true" /><span>{VIEWS[view + 1].label}</span>
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="aq-room" data-look={look} onPointerMove={onPointerMove} onPointerDown={() => setHover(null)} onPointerLeave={() => setHover(null)}>
        <div className="aq-room-face aq-room-face-tv" aria-hidden={look !== "tv"} {...(look !== "tv" ? ({ inert: "" } as object) : {})}>
          <div ref={camRef} className="aq-scene-cam">
            <div className="aq-scene">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="aq-scene-bg" src="/home/tvroom.webp" alt="" draggable={false} />
              {HOTSPOTS.map((spot) => (
                <button
                  key={spot.key}
                  type="button"
                  className="aq-hotspot"
                  data-label={spot.label}
                  data-kind={spot.key}
                  aria-label={spot.label}
                  style={{ left: `${spot.rect.left}%`, top: `${spot.rect.top}%`, width: `${spot.rect.width}%`, height: `${spot.rect.height}%` }}
                  onClick={() => (spot.action === "board" ? turnTo("board") : spot.line ? say(spot.line) : undefined)}
                />
              ))}
              <TapeDeck titleClass={titleClass} osdClass={osdClass} going={going} onGo={onGo} />
            </div>
          </div>
        </div>

        <div className="aq-room-face aq-room-face-board" aria-hidden={look !== "board"} {...(look !== "board" ? ({ inert: "" } as object) : {})}>
          <section className="aq-board" aria-label="Quadro de investigação: escolha o sistema da nova ficha">
            <button type="button" className="aq-board-back" data-label="Voltar para a sala" aria-label="Voltar para a sala" onClick={() => turnTo("tv")} />
            <div className="aq-board-photo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="aq-board-bg" src="/home/board.webp" alt="" draggable={false} />
              <div className="aq-board-cork">
                <svg className="aq-board-string" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <path d={STRING} />
                </svg>
                {PAPERS.map((paper, index) => (
                  <button
                    key={paper.key}
                    type="button"
                    className="aq-paper"
                    data-kind={paper.key}
                    data-label={paper.key === "arquivo" ? "Abrir o arquivo" : `Criar ficha: ${paper.title}`}
                    style={{ "--x": `${paper.x}%`, "--y": `${paper.y}%`, "--r": `${paper.r}deg`, "--i": index } as React.CSSProperties}
                    disabled={Boolean(going)}
                    onClick={() => {
                      // registra a intencao nesta aba: a pagina de fichas so cria sozinha com ela
                      const preset = new URLSearchParams(paper.path.split("?")[1] ?? "").get("novo");
                      if (preset) {
                        try {
                          window.sessionStorage.setItem("aq:novo-ficha", JSON.stringify({ preset, at: Date.now() }));
                        } catch {
                          /* sem storage: a pessoa cria pelo botao da pagina */
                        }
                      }
                      onGo(paper.path);
                    }}
                  >
                    <span className="aq-paper-pin" aria-hidden="true" />
                    <span className={`${osdClass} aq-paper-kind`}>{paper.kind}</span>
                    <span className={`${titleClass} aq-paper-title`}>{going === paper.path ? "Abrindo..." : paper.title}</span>
                    <span className={`${osdClass} aq-paper-lines`}>
                      {paper.lines.map((l) => (
                        <span key={l}>{l}</span>
                      ))}
                    </span>
                    <span className={`${osdClass} aq-paper-stamp`}>{paper.key === "arquivo" ? "Abrir" : "Nova ficha"}</span>
                  </button>
                ))}
                <button type="button" className="aq-board-polaroid" data-label="Foto do caso" aria-label="Foto do caso" onClick={() => say("Caso nº 0417. O sigilo apareceu em todas as fotos.")}>
                  <Sigil detail="simple" className="aq-board-polaroid-sigil" />
                  <span className={osdClass}>caso nº 0417</span>
                </button>
              </div>
            </div>
            <button type="button" className={`${osdClass} aq-board-return`} onClick={() => turnTo("tv")}>
              <ChevronLeft size={16} /> Voltar
            </button>
          </section>
        </div>
      </div>

      {hover ? (
        <span className={`${osdClass} aq-cursor-label`} style={{ left: hover.x, top: hover.y }} aria-hidden="true">
          {hover.label}
        </span>
      ) : null}
      <p className={`${osdClass} aq-narration`} data-visible={Boolean(line)} role="status" aria-live="polite">
        {line?.text ?? ""}
      </p>
    </>
  );
}
