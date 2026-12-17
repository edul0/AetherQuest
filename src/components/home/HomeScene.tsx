"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import TapeDeck from "@/src/components/home/TapeDeck";
import { Sigil } from "@/src/components/ui/Sigil";

type Look = "tv" | "board";

type HomeSceneProps = {
  titleClass: string;
  osdClass: string;
  going: string | null;
  onGo: (path: string) => void;
};

// papeis presos no quadro: cada um abre a criacao de ficha num sistema
const PAPERS = [
  {
    key: "op1",
    path: "/fichas?novo=ordem_paranormal",
    title: "Ordem Paranormal",
    kind: "Ficha de agente",
    lines: ["NEX 5% a 99%", "Combatente, Especialista, Ocultista", "Vida, Sanidade e Esforço"],
    x: 6, y: 9, r: -4,
  },
  {
    key: "op2",
    path: "/fichas?novo=ordem_paranormal_2",
    title: "Ordem Paranormal 2",
    kind: "Playtest · sobrevivente",
    lines: ["3 perfis, nível 1 a 10", "Perícias em dados d4 a d12", "Vida e Determinação"],
    x: 38, y: 5, r: 3,
  },
  {
    key: "dnd",
    path: "/fichas?novo=dnd5e",
    title: "D&D 5e",
    kind: "Ficha de aventureiro",
    lines: ["Nível 1 a 20", "Classes, raças e antecedentes", "Pontos de vida e magias"],
    x: 70, y: 11, r: -2,
  },
  {
    key: "arquivo",
    path: "/fichas",
    title: "Arquivo",
    kind: "Fichas já criadas",
    lines: ["Abrir, editar e levar para a mesa"],
    x: 42, y: 56, r: -6,
  },
] as const;

// fio vermelho entre os alfinetes (em % do quadro)
const STRING = "M 17 10 L 50 6 L 81 12 M 50 6 L 53 57 M 17 10 L 53 57";

export default function HomeScene({ titleClass, osdClass, going, onGo }: HomeSceneProps) {
  const [look, setLook] = useState<Look>("tv");
  const [clock, setClock] = useState({ tc: "00:00:00:00", date: "" });
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);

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

  // setas do teclado viram a cabeca
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /input|textarea|select/i.test(target.tagName)) return;
      if (event.key === "ArrowRight") setLook("board");
      if (event.key === "ArrowLeft") setLook("tv");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // deslizar o dedo para o lado tambem vira (menos quando arrasta a fita)
  const onPointerDown = (event: React.PointerEvent) => {
    if ((event.target as HTMLElement).closest(".aq-tape")) return;
    swipe.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
  };
  const onPointerUp = (event: React.PointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || s.id !== event.pointerId) return;
    const dx = event.clientX - s.x;
    const dy = event.clientY - s.y;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    setLook(dx < 0 ? "board" : "tv");
  };

  return (
    <>
      <div className="aq-footage" data-look={look} aria-hidden="true">
        <span className={`${osdClass} aq-footage-rec`}><i /> REC</span>
        <span className={`${osdClass} aq-footage-tc`}>{clock.tc}</span>
        <span className={`${osdClass} aq-footage-cam`}>{look === "tv" ? "CAM 02 · SALA" : "CAM 03 · INVESTIGAÇÃO"}</span>
        <span className={`${osdClass} aq-footage-date`}>{clock.date}</span>
        <span className="aq-footage-track" />
        <span className="aq-footage-vignette" />
      </div>

      <div className="aq-room" data-look={look} onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
        <div className="aq-room-world">
          <div className="aq-room-face aq-room-face-tv" aria-hidden={look !== "tv"} {...(look !== "tv" ? ({ inert: "" } as object) : {})}>
            <TapeDeck titleClass={titleClass} osdClass={osdClass} going={going} onGo={onGo} />
          </div>

          <div className="aq-room-face aq-room-face-board" aria-hidden={look !== "board"} {...(look !== "board" ? ({ inert: "" } as object) : {})}>
            <section className="aq-board" aria-label="Quadro de investigação: escolha o sistema da nova ficha">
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
                        {paper.lines.map((line) => (
                          <span key={line}>{line}</span>
                        ))}
                      </span>
                      <span className={`${osdClass} aq-paper-stamp`}>{paper.key === "arquivo" ? "Abrir" : "Nova ficha"}</span>
                    </button>
                  ))}
                  <div className="aq-board-polaroid" aria-hidden="true">
                    <Sigil detail="simple" className="aq-board-polaroid-sigil" />
                    <span className={osdClass}>caso nº 0417</span>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>

      <button
        type="button"
        className={`${osdClass} aq-room-turn`}
        data-side={look === "tv" ? "right" : "left"}
        onClick={() => setLook(look === "tv" ? "board" : "tv")}
      >
        {look === "tv" ? (
          <>
            <span>Sala de investigação</span>
            <ChevronRight size={18} />
          </>
        ) : (
          <>
            <ChevronLeft size={18} />
            <span>Voltar para a TV</span>
          </>
        )}
      </button>
    </>
  );
}
