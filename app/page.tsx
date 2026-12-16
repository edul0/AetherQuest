"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Inter } from "next/font/google";
import { displayFont as cinzel } from "@/src/lib/fonts";
import { BookOpen, Play } from "lucide-react";
import { getSessionWithTimeout } from "@/src/lib/supabase";
import TapeIntro from "@/src/components/ui/TapeIntro";

const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });

// o que esta na fita: o que o app faz, na ordem em que aparece numa sessao
const TAPE_INDEX = [
  { tc: "00:00:12", title: "A mesa", text: "Mapa inclinado, personagens em pé, névoa e escuridão que só as lanternas cortam." },
  { tc: "00:03:47", title: "A ficha", text: "Ordem Paranormal, o playtest do Ordem 2 e D&D 5e, cada um rolando pela própria regra." },
  { tc: "00:09:20", title: "Os dados", text: "Rolagens em 3D para a mesa inteira, do d4 ao d100." },
  { tc: "00:14:05", title: "O combate", text: "Iniciativa compartilhada, críticos, resistências e o mestre aprovando cada golpe." },
  { tc: "00:21:33", title: "As criaturas", text: "Um bestiário inteiro, pronto para entrar em cena com ficha." },
];

const pad = (n: number) => String(n).padStart(2, "0");

export default function HomePage() {
  const router = useRouter();
  const [going, setGoing] = useState<string | null>(null);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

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

  const stamp = now
    ? `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()}  ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
    : "";

  return (
    <main className={`aq-page aq-tape-home ${inter.className}`}>
      <TapeIntro />

      <section className="aq-tape-frame">
        <span className="aq-vf-corner" data-pos="tl" aria-hidden="true" />
        <span className="aq-vf-corner" data-pos="tr" aria-hidden="true" />
        <span className="aq-vf-corner" data-pos="bl" aria-hidden="true" />
        <span className="aq-vf-corner" data-pos="br" aria-hidden="true" />

        <header className="aq-tape-osd aq-tape-osd-top">
          <span className="aq-tape-rec"><i aria-hidden="true" /> REC</span>
          <span suppressHydrationWarning>{stamp}</span>
        </header>

        <div className="aq-tape-hero">
          <h1 className={`${cinzel.className} aq-tape-title`}>AetherQuest</h1>
          <p className="aq-tape-lead">
            Mesa virtual para RPG de mistério. Ordem Paranormal, D&amp;D e o que mais o seu grupo jogar, no PC e no celular, ao vivo.
          </p>
          <div className="aq-tape-ctas">
            <button type="button" onClick={() => void go("/mesa")} disabled={Boolean(going)} className="aq-tape-cta aq-tape-cta-main">
              <Play size={16} className="fill-current" />
              {going === "/mesa" ? "Abrindo..." : "Abrir a mesa"}
            </button>
            <button type="button" onClick={() => void go("/fichas")} disabled={Boolean(going)} className="aq-tape-cta">
              <BookOpen size={16} />
              {going === "/fichas" ? "Abrindo..." : "Minhas fichas"}
            </button>
          </div>
        </div>

        <footer className="aq-tape-osd aq-tape-osd-bottom">
          <span>SP · CH 01</span>
          <span>role para ver a fita</span>
        </footer>
      </section>

      <section className="aq-tape-index" aria-label="O que tem na mesa">
        <h2 className={`${cinzel.className} aq-tape-index-title`}>Nesta fita</h2>
        <ol>
          {TAPE_INDEX.map((item) => (
            <li key={item.tc}>
              <span className="aq-tape-tc">{item.tc}</span>
              <h3 className={cinzel.className}>{item.title}</h3>
              <p>{item.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <footer className="aq-tape-footer">Para mestres e jogadores que gostam de um bom susto.</footer>
    </main>
  );
}
