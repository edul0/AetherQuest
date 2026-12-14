"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Cinzel, Inter } from "next/font/google";
import { BookOpen, CloudFog, Dices, Map, Play, Swords } from "lucide-react";
import { getSessionWithTimeout } from "@/src/lib/supabase";
import { Sigil } from "@/src/components/ui/Sigil";

const cinzel = Cinzel({ subsets: ["latin"], weight: ["400", "700", "900"] });
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });

const FEATURES = [
  {
    icon: Map,
    title: "Mesa em perspectiva",
    text: "Tabuleiro inclinado com personagens em pé que respiram. Toque para selecionar e arraste para mover.",
  },
  {
    icon: Dices,
    title: "Dados na tela",
    text: "Rolagens cinematográficas para a mesa inteira, do d4 ao d100, com fórmulas livres.",
  },
  {
    icon: Swords,
    title: "Combate no tabuleiro",
    text: "O atacante avança, o alvo sente o golpe e o dano sobe na hora para todo mundo ver.",
  },
  {
    icon: CloudFog,
    title: "Névoa e escuridão",
    text: "Esconda o mapa, revele conforme o grupo anda e deixe só a luz dos personagens acesa.",
  },
];

const PINS = [
  { x: "22%", y: "38%", c: "#e0b15a", d: "0s" },
  { x: "58%", y: "62%", c: "#a78bfa", d: "0.8s" },
  { x: "74%", y: "30%", c: "#f0c27a", d: "1.6s" },
];

export default function HomePage() {
  const router = useRouter();
  const [going, setGoing] = useState<string | null>(null);

  const go = async (path: string) => {
    if (going) return;
    setGoing(path);
    // nunca prende o botao: se o Supabase demorar, segue para a pagina (ela cuida do login)
    const fallback = window.setTimeout(() => setGoing(null), 8000);
    try {
      const { session, timedOut } = await getSessionWithTimeout(3500);
      router.push(session || timedOut ? path : `/login?next=${encodeURIComponent(path)}`);
    } catch (error) {
      console.error("[home] erro ao verificar sessão", error);
      router.push(`/login?next=${encodeURIComponent(path)}`);
    } finally {
      window.clearTimeout(fallback);
      setGoing(null);
    }
  };

  return (
    <main className={`aq-page aq-home ${inter.className}`}>
      <header className="aq-home-nav aq-rise" style={{ "--i": 0 } as React.CSSProperties}>
        <div className="flex items-center gap-2.5">
          <Sigil detail="simple" className="h-8 w-8" />
          <span className={`${cinzel.className} text-sm font-black tracking-[0.22em] text-[var(--aq-title)]`}>AETHERQUEST</span>
        </div>
        <button type="button" onClick={() => void go("/mesa")} className="aq-button-secondary aq-button-compact">
          Entrar
        </button>
      </header>

      <section className="aq-home-hero">
        <div className="aq-home-sigil" aria-hidden="true">
          <Sigil />
        </div>

        <div className="aq-rise" style={{ "--i": 1 } as React.CSSProperties}>
          <span className="aq-kicker">Mesa virtual de RPG · PC e celular</span>
        </div>

        <h1 className={`${cinzel.className} aq-home-title aq-rise`} style={{ "--i": 2 } as React.CSSProperties}>
          <span className="aq-title-glow">Aether</span>
          <span className="aq-shimmer-text">Quest</span>
        </h1>

        <p className="aq-home-lead aq-rise" style={{ "--i": 3 } as React.CSSProperties}>
          Terror, mistério e combate na mesma mesa. Mapa em perspectiva, dados na tela e a sessão inteira sincronizada em tempo real.
        </p>

        <div className="aq-home-ctas aq-rise" style={{ "--i": 4 } as React.CSSProperties}>
          <button type="button" onClick={() => void go("/mesa")} disabled={Boolean(going)} className="aq-button-primary aq-home-cta">
            <Play size={15} className="fill-current" />
            {going === "/mesa" ? "Abrindo o portal..." : "Abrir a mesa"}
          </button>
          <button type="button" onClick={() => void go("/fichas")} disabled={Boolean(going)} className="aq-button-secondary aq-home-cta">
            <BookOpen size={15} />
            {going === "/fichas" ? "Abrindo..." : "Minhas fichas"}
          </button>
        </div>

        <div className="aq-home-board aq-rise" style={{ "--i": 5 } as React.CSSProperties} aria-hidden="true">
          <div className="aq-home-board-plane">
            <div className="aq-home-board-grid" />
            {PINS.map((pin) => (
              <span
                key={pin.x}
                className="aq-home-pin"
                style={{ left: pin.x, top: pin.y, "--pin": pin.c, animationDelay: pin.d } as React.CSSProperties}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="aq-home-features">
        {FEATURES.map((feature, index) => {
          const Icon = feature.icon;
          return (
            <article key={feature.title} className="aq-surface aq-lift aq-rise aq-home-feature" style={{ "--i": 6 + index } as React.CSSProperties}>
              <div className="aq-home-feature-icon">
                <Icon size={20} strokeWidth={1.7} />
              </div>
              <h3 className={`${cinzel.className} text-base font-black tracking-[0.08em] text-[var(--aq-title)]`}>{feature.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--aq-text-muted)]">{feature.text}</p>
            </article>
          );
        })}
      </section>

      <footer className="aq-home-footer">Feito para mestres e jogadores que gostam de um bom susto.</footer>
    </main>
  );
}
