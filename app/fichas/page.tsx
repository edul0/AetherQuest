"use client";
import { SigilLoader } from "@/src/components/ui/Sigil";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { displayFont as cinzel, bodyFont as inter } from "@/src/lib/fonts";
import { Plus, Shield, Swords, Trash2 } from "lucide-react";
import { isExpiredJwtError, recoverExpiredSession, supabase, withFreshSession } from "@/src/lib/supabase";
import { OP2_PERFIS, OP2_PRESET_KEY, defaultOp2 } from "@/src/lib/op2";
import { PRESETS } from "@/src/lib/constants";


export default function FichasHubPage() {
  const router = useRouter();
  const [fichas, setFichas] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selectedPresetId, setSelectedPresetId] = useState("ordem_paranormal");

  const redirectToLogin = useCallback(() => {
    // mantem o pedido de criar ficha (vindo da sala de investigacao) depois do login
    router.replace(`/login?next=${encodeURIComponent(`/fichas${window.location.search}`)}`);
  }, [router]);

  useEffect(() => {
    const carregarFichas = async () => {
      try {
        const { data, error } = await withFreshSession(() =>
          supabase
            .from("fichas")
            .select("id, nome_personagem, sistema_preset, dados")
            .order("nome_personagem"),
        );
        if (error) {
          if (isExpiredJwtError(error)) {
            redirectToLogin();
            return;
          }
          throw error;
        }
        setFichas(data ?? []);
      } catch (error) {
        console.error("Erro ao carregar fichas:", error);
        setLoadError("Não foi possível carregar suas fichas agora. Recarregue a página em instantes.");
      } finally {
        setLoading(false);
      }
    };

    carregarFichas();
    // servidor sem resposta: libera a tela com aviso em vez de carregar para sempre
    const timer = window.setTimeout(() => {
      setLoading((current) => {
        if (current) setLoadError("O servidor demorou demais para responder. Ele pode estar fora do ar; recarregue em instantes.");
        return false;
      });
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [redirectToLogin]);

  // papel escolhido no quadro da sala de investigacao: cria a ficha direto naquele sistema
  const autoCreated = useRef(false);
  useEffect(() => {
    if (autoCreated.current) return;
    const novo = new URLSearchParams(window.location.search).get("novo");
    if (!novo || !Object.hasOwn(PRESETS, novo) || PRESETS[novo].hidden) return;
    // so cria sozinho se o clique veio do quadro nesta aba (um link externo nao cria ficha)
    let intent: { preset?: string; at?: number } = {};
    try {
      intent = JSON.parse(window.sessionStorage.getItem("aq:novo-ficha") ?? "{}");
      window.sessionStorage.removeItem("aq:novo-ficha");
    } catch {
      intent = {};
    }
    setSelectedPresetId(novo);
    if (intent.preset !== novo || !intent.at || Date.now() - intent.at > 5 * 60 * 1000) return;
    autoCreated.current = true;
    void criarNovaFicha(novo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const criarNovaFicha = async (presetId: string = selectedPresetId) => {
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      let session = sessionData.session;

      if (sessionError || !session?.user) {
        session = await recoverExpiredSession();
      }
      
      if (!session?.user) {
        alert("Sua sessão expirou ou não foi encontrada. Faça login novamente.");
        redirectToLogin();
        return;
      }

      const preset = PRESETS[presetId] ?? PRESETS.ordem_paranormal;
      const firstClass = preset.classes?.[0];
      const firstRace = preset.racas?.[0];
      const firstOrigin = preset.origens?.[0];
      const firstPath = firstClass?.caminhos?.[0];
      const progressValue = preset.progressMin ?? 1;

      const novaFicha = {
        nome_personagem: "Novo Personagem",
        sistema_preset: presetId,
        user_id: session.user.id,
        dados: {
          nex: progressValue,
          progressao: progressValue,
          classe: firstClass?.nome ?? "",
          classe_custom: "",
          trilha: firstPath?.nome ?? "",
          trilha_custom: "",
          origem: firstOrigin?.nome ?? "",
          origem_custom: "",
          raca: firstRace?.nome ?? "",
          raca_custom: "",
          deslocamento: firstRace?.deslocamento ?? "9m",
          idade: "",
          altura: "",
          gostos: "",
          avatar_url: "",
          token_images: { portrait: "", top: "", side: "" },
          atributos: { forca: 1, agilidade: 1, destreza: 1, vigor: 1, intelecto: 1, presenca: 1, sabedoria: 1, carisma: 1 },
          rolagens_status: Object.fromEntries((preset.statusRolls ?? []).map((entry) => [entry.key, 0])),
          ...(presetId === OP2_PRESET_KEY ? { op2: defaultOp2() } : {}),
          status: {
            vida: { atual: 10, max: 10 },
            sanidade: { atual: 10, max: 10 },
            pe: { atual: 10, max: 10 },
          },
          habilidades: [],
          armas: [],
          pericias: {},
          defesa: { passiva: 10, bloqueio: 0, esquiva: 0 },
        },
      };

      const { data, error } = await withFreshSession(() => supabase.from("fichas").insert([novaFicha]).select().single());
      if (error) {
        if (isExpiredJwtError(error)) {
          alert("Sua sessão expirou. Faça login novamente para criar a ficha.");
          redirectToLogin();
          return;
        }
        throw error;
      }

      if (data) {
        router.push(`/fichas/${data.id}`);
      }
    } catch (error: any) {
      alert(`Erro ao criar ficha: ${error.message}`);
    }
  };

  const deletarFicha = async (id: string) => {
    const confirmDelete = window.confirm("Deseja excluir esta ficha?");
    if (!confirmDelete) {
      return;
    }

    try {
      const { error } = await withFreshSession(() => supabase.from("fichas").delete().eq("id", id));
      if (error) {
        if (isExpiredJwtError(error)) {
          alert("Sua sessão expirou. Faça login novamente para excluir a ficha.");
          redirectToLogin();
          return;
        }
        throw error;
      }
      setFichas((current) => current.filter((ficha) => ficha.id !== id));
    } catch (error: any) {
      alert(`Erro ao excluir ficha: ${error.message}`);
    }
  };

  if (loading) {
    return (
      <div className="aq-page flex items-center justify-center">
        <SigilLoader label="Abrindo o arquivo de agentes" />
      </div>
    );
  }

  return (
    <main className={`aq-page ${inter.className}`}>
      <div className="aq-shell px-1 py-10 md:px-10 md:py-14">
        <header className="aq-rise mb-10 flex flex-col gap-4 border-b border-[var(--aq-border)] pb-8 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="aq-kicker">Arquivo de agentes</div>
            <h1 className={`${cinzel.className} aq-title-glow mt-3 text-4xl font-black tracking-[0.06em] md:text-6xl`}>
              Seus personagens
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--aq-text-muted)]">
              Crie, organize e abra fichas prontas para a mesa. Cada personagem leva retrato, status e testes direto para a sessão.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button onClick={() => router.push("/mesa")} className="aq-button-secondary">
              Abrir Mesa
            </button>
            <button onClick={() => void criarNovaFicha()} className="aq-button-primary">
              <Plus size={14} />
              Criar Novo
            </button>
          </div>
        </header>

        <section className="aq-surface aq-rise mb-10 p-5 md:p-6" style={{ "--i": 1 } as React.CSSProperties}>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="aq-kicker">Sistema de regras</div>
              <h2 className={`${cinzel.className} mt-2 text-2xl font-black tracking-[0.08em] text-[var(--aq-title)]`}>
                Escolha o sistema antes de criar
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--aq-text-muted)]">
                A ficha já nasce com classe, origem, raça e caminho base do sistema escolhido. Depois você ainda pode trocar tudo ou usar opções personalizadas.
              </p>
            </div>
            <button onClick={() => void criarNovaFicha()} className="aq-button-primary">
              <Plus size={14} />
              Criar no sistema atual
            </button>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {Object.entries(PRESETS).filter(([, preset]) => !preset.hidden).map(([presetId, preset]) => (
              <button
                key={presetId}
                onClick={() => setSelectedPresetId(presetId)}
                className={`aq-preset-card rounded-3xl border p-5 text-left ${
                  selectedPresetId === presetId
                    ? "border-[var(--aq-border-strong)] bg-[rgba(224,177,90,0.08)] shadow-[0_0_24px_rgba(224,177,90,0.12)]"
                    : "border-[var(--aq-border)] bg-[rgba(11,7,12,0.58)] hover:border-[var(--aq-border-strong)]"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className={`${cinzel.className} text-xl font-black tracking-[0.06em] text-[var(--aq-title)]`}>
                    {preset.nome}
                  </h3>
                  {selectedPresetId === presetId ? <span className="aq-pill">Ativo</span> : null}
                </div>
                <div className="mt-4 space-y-2 text-xs uppercase tracking-[0.18em] text-[var(--aq-text-muted)]">
                  {presetId === OP2_PRESET_KEY ? (
                    <>
                      <div>3 perfis · Nível 1-10</div>
                      <div>20 perícias em dados d4-d12</div>
                      <div>PV e Determinação (PD)</div>
                      <div>Teste: 2 dados contra DT 7</div>
                    </>
                  ) : (
                    <>
                      <div>{`${preset.progressLabel ?? "Nível"} ${preset.progressMin ?? 1}-${preset.progressMax ?? 20}`}</div>
                      <div>{`${preset.classes?.length ?? 0} classes`}</div>
                      <div>{`${preset.racas?.length ?? 0} raças`}</div>
                      <div>{`${preset.origens?.length ?? 0} origens`}</div>
                    </>
                  )}
                </div>
              </button>
            ))}
          </div>
        </section>

        {loadError ? (
          <div className="mb-6 rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-100" role="alert">{loadError}</div>
        ) : null}
        {fichas.length === 0 ? (
          <div className="aq-empty-state">Nenhum personagem encontrado.</div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {fichas.map((ficha, index) => {
              const avatar = ficha.dados?.avatar_url || ficha.dados?.token_images?.portrait || "";
              const vida = ficha.dados?.status?.vida ?? { atual: 0, max: 0 };
              const sanidade = ficha.dados?.status?.sanidade ?? { atual: 0, max: 0 };
              const vidaRatio = vida.max ? Math.max(0, Math.min(1, vida.atual / vida.max)) : 0;
              const sanRatio = sanidade.max ? Math.max(0, Math.min(1, sanidade.atual / sanidade.max)) : 0;
              const op2 = ficha.sistema_preset === OP2_PRESET_KEY ? ficha.dados?.op2 : null;
              const classe = op2
                ? [OP2_PERFIS.find((p) => p.id === op2.perfil)?.label, op2.ocupacao].filter(Boolean).join(" · ")
                : ficha.dados?.classe_custom || ficha.dados?.classe || "";
              const progressao = op2 ? op2.nivel : ficha.dados?.progressao ?? ficha.dados?.nex;
              const presetNome = PRESETS[ficha.sistema_preset]?.nome ?? String(ficha.sistema_preset ?? "desconhecido").replace(/_/g, " ");
              const initials = (ficha.nome_personagem || "??").slice(0, 2).toUpperCase();

              return (
                <div
                  key={ficha.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => router.push(`/fichas/${ficha.id}`)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      router.push(`/fichas/${ficha.id}`);
                    }
                  }}
                  className="aq-surface aq-lift aq-rise group cursor-pointer p-5 text-left"
                  style={{ "--i": 2 + index } as React.CSSProperties}
                >
                  <div className="flex items-start gap-4">
                    {avatar ? (
                      <img src={avatar} alt={ficha.nome_personagem || "Retrato"} className="h-16 w-16 shrink-0 rounded-2xl border border-[var(--aq-border)] object-cover shadow-[0_8px_22px_rgba(0,0,0,0.4)]" />
                    ) : (
                      <div className={`${cinzel.className} flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-[var(--aq-border)] bg-[rgba(224,177,90,0.1)] text-xl font-black text-[var(--aq-accent)]`}>
                        {initials}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <h2 className={`${cinzel.className} truncate text-xl font-black tracking-[0.05em] text-[var(--aq-title)] transition-colors group-hover:text-[var(--aq-accent)]`}>
                        {ficha.nome_personagem || "Sem Nome"}
                      </h2>
                      <p className="mt-1 truncate text-[10px] uppercase tracking-[0.2em] text-[var(--aq-accent)]">
                        {presetNome}
                      </p>
                      {classe || progressao ? (
                        <p className="mt-1 truncate text-[10px] uppercase tracking-[0.16em] text-[var(--aq-text-muted)]">
                          {[classe, progressao ? `${PRESETS[ficha.sistema_preset]?.progressLabel ?? "Nível"} ${progressao}` : ""].filter(Boolean).join(" · ")}
                        </p>
                      ) : null}
                    </div>
                    <button
                      onClick={(event) => {
                        event.stopPropagation();
                        deletarFicha(ficha.id);
                      }}
                      className="shrink-0 rounded-full border border-red-500/30 p-2 text-red-300 transition-colors hover:border-red-400 hover:text-red-200"
                      title="Excluir personagem"
                      aria-label={`Excluir ${ficha.nome_personagem || "personagem"}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <div className="mt-5 grid gap-3 border-t border-[var(--aq-border)] pt-4">
                    <div>
                      <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-[0.18em]">
                        <span className="flex items-center gap-1.5 text-red-300"><Shield size={12} /> Vida</span>
                        <span className="font-mono text-[var(--aq-title)]">{vida.atual}/{vida.max}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div className="h-full rounded-full bg-gradient-to-r from-red-500 to-emerald-400 transition-all" style={{ width: `${vidaRatio * 100}%` }} />
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-[0.18em]">
                        <span className="flex items-center gap-1.5 text-[var(--aq-accent)]"><Swords size={12} /> Sanidade</span>
                        <span className="font-mono text-[var(--aq-title)]">{sanidade.atual}/{sanidade.max}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div className="h-full rounded-full bg-gradient-to-r from-violet-400 to-amber-300 transition-all" style={{ width: `${sanRatio * 100}%` }} />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
