"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Cinzel, Inter } from "next/font/google";
import { ArrowRight, BookOpen, Dices, KeyRound, Map, Radio, ShieldCheck, Sparkles, Swords, Users } from "lucide-react";
import { supabase } from "@/src/lib/supabase";

const cinzel = Cinzel({ subsets: ["latin"], weight: ["400", "700", "900"] });
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"] });

const cleanInvite = (value: string) =>
  value.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase();

export default function HomePage() {
  const router = useRouter();
  const [invite, setInvite] = useState("");
  const [starting, setStarting] = useState(false);

  const openAuthenticated = async (target: string) => {
    if (starting) return;
    setStarting(true);
    try {
      const { data } = await supabase.auth.getSession();
      router.push(data.session ? target : `/login?next=${encodeURIComponent(target)}`);
    } catch {
      router.push(`/login?next=${encodeURIComponent(target)}`);
    } finally {
      setStarting(false);
    }
  };

  const joinSession = (event: FormEvent) => {
    event.preventDefault();
    const code = cleanInvite(invite);
    if (code.length >= 6) void openAuthenticated(`/mesa?convite=${code}`);
  };

  const features = [
    [Map, "Tabuleiro tático", "Mapas, grid e tokens sincronizados."],
    [Dices, "Dados compartilhados", "Rolagens visíveis para toda a mesa."],
    [Sparkles, "Direção de cena", "Atmosfera, áudio, pistas e handouts."],
    [Users, "Elenco conectado", "Fichas, vida e iniciativa ao vivo."],
  ] as const;

  return (
    <main className={`aq-page aq-landing min-h-screen overflow-hidden ${inter.className}`}>
      <div className="aq-landing-orb aq-landing-orb-a" />
      <div className="aq-landing-orb aq-landing-orb-b" />
      <div className="aq-landing-grid" />

      <div className="aq-shell relative z-10 py-6 md:py-10">
        <nav className="flex items-center justify-between">
          <div className={`${cinzel.className} flex items-center gap-3 text-sm font-black tracking-[0.2em] text-[var(--aq-title)]`}>
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-cyan-200/20 bg-cyan-200/10 text-cyan-200">
              <Dices size={19} />
            </span>
            AETHER<span className="text-[var(--aq-accent)]">QUEST</span>
          </div>
          <button className="aq-landing-ghost" onClick={() => void openAuthenticated("/fichas")}>
            Minhas fichas <ArrowRight size={14} />
          </button>
        </nav>

        <section className="grid min-h-[calc(100vh-8rem)] items-center gap-12 py-16 lg:grid-cols-[1.08fr_0.92fr]">
          <div>
            <div className="aq-pill mb-7"><Radio size={12} /> Mesa online em tempo real</div>
            <h1 className={`${cinzel.className} max-w-4xl text-5xl font-black leading-[0.96] tracking-[-0.04em] text-[var(--aq-title)] sm:text-6xl lg:text-8xl`}>
              Sua história.
              <span className="mt-2 block bg-gradient-to-r from-cyan-200 via-blue-300 to-emerald-200 bg-clip-text text-transparent">
                Uma mesa viva.
              </span>
            </h1>
            <p className="mt-7 max-w-2xl text-base leading-8 text-[var(--aq-text)] md:text-lg">
              Crie campanhas de investigação e horror, reúna o grupo por convite e conduza
              mapas, combates, pistas e fichas em uma experiência compartilhada.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <button className="aq-landing-primary" onClick={() => void openAuthenticated("/mesa")} disabled={starting}>
                <Swords size={17} /> {starting ? "Abrindo..." : "Criar campanha"}
              </button>
              <button className="aq-landing-secondary" onClick={() => void openAuthenticated("/fichas")} disabled={starting}>
                <BookOpen size={17} /> Criar personagem
              </button>
            </div>
            <div className="mt-10 flex flex-wrap gap-x-7 gap-y-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--aq-text-muted)]">
              <span className="flex items-center gap-2"><ShieldCheck size={15} className="text-emerald-300" /> Conta protegida</span>
              <span className="flex items-center gap-2"><Radio size={15} className="text-cyan-300" /> Sincronização ao vivo</span>
              <span className="flex items-center gap-2"><Users size={15} className="text-blue-300" /> Mestre e jogadores</span>
            </div>
          </div>

          <aside className="aq-landing-slate">
            <div className="mb-7 flex items-start justify-between gap-4">
              <div>
                <div className="aq-kicker">Já existe uma sessão?</div>
                <h2 className={`${cinzel.className} mt-2 text-2xl font-bold text-[var(--aq-title)]`}>Entre pelo convite</h2>
              </div>
              <span className="grid h-11 w-11 place-items-center rounded-2xl border border-cyan-200/20 bg-cyan-200/10 text-cyan-200">
                <KeyRound size={20} />
              </span>
            </div>

            <form onSubmit={joinSession}>
              <label htmlFor="invite" className="text-[10px] font-black uppercase tracking-[0.2em] text-[var(--aq-text-muted)]">
                Código da mesa
              </label>
              <div className="mt-2 flex gap-2">
                <input id="invite" value={invite} onChange={(event) => setInvite(cleanInvite(event.target.value))}
                  className="aq-input min-w-0 flex-1 font-mono text-lg font-black tracking-[0.22em]"
                  placeholder="ABCD1234" autoComplete="off" />
                <button className="aq-button-primary px-5" disabled={invite.length < 6 || starting} aria-label="Entrar na mesa">
                  <ArrowRight size={18} />
                </button>
              </div>
              <p className="mt-2 text-xs text-[var(--aq-text-muted)]">Peça ao mestre o código de 8 caracteres da campanha.</p>
            </form>

            <div className="my-7 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
            <div className="grid gap-3 sm:grid-cols-2">
              {features.map(([Icon, title, description]) => (
                <div key={title} className="aq-landing-feature">
                  <span className="aq-landing-feature-icon"><Icon size={20} /></span>
                  <div>
                    <h3 className="text-sm font-bold text-[var(--aq-title)]">{title}</h3>
                    <p className="mt-1 text-xs leading-5 text-[var(--aq-text-muted)]">{description}</p>
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </section>
      </div>
    </main>
  );
}
