"use client";
import { SigilLoader } from "@/src/components/ui/Sigil";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { displayFont as cinzel, bodyFont as inter, osdFont as osd } from "@/src/lib/fonts";
import { ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { isExpiredJwtError, recoverExpiredSession, supabase, withFreshSession } from "@/src/lib/supabase";
import { OP2_PERFIS, OP2_PRESET_KEY, defaultOp2 } from "@/src/lib/op2";
import { PRESETS } from "@/src/lib/constants";


export default function FichasHubPage() {
  const router = useRouter();
  const [fichas, setFichas] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selectedPresetId, setSelectedPresetId] = useState("ordem_paranormal");
  const [openingId, setOpeningId] = useState<string | null>(null);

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

  const abrirFicha = (id: string) => {
    if (openingId) return;
    setOpeningId(id);
    // a pasta abre na mesa antes de trocar de pagina
    window.setTimeout(() => router.push(`/fichas/${id}`), 380);
  };

  if (loading) {
    return (
      <div className="aq-page flex items-center justify-center">
        <SigilLoader label="Abrindo o arquivo" />
      </div>
    );
  }

  const presetsVisiveis = Object.entries(PRESETS).filter(([, preset]) => !preset.hidden);

  return (
    <main className={`aq-archive ${inter.className}`}>
      {/* mesa renderizada no Blender (public/home/desk.webp) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="aq-archive-bg" src="/home/desk.webp" alt="" draggable={false} />
      <div className="aq-footage" aria-hidden="true">
        <span className={`${osd.className} aq-footage-rec`}><i /> REC</span>
        <span className={`${osd.className} aq-footage-tc`}>{`${fichas.length} ${fichas.length === 1 ? "PASTA" : "PASTAS"}`}</span>
        <span className={`${osd.className} aq-footage-cam`}>CAM 04 · ARQUIVO</span>
        <span className="aq-footage-vignette" />
      </div>

      <header className="aq-archive-bar">
        <button type="button" className={`${osd.className} aq-archive-link`} onClick={() => router.push("/")}>
          <ChevronLeft size={15} /> Voltar para a sala
        </button>
        <h1 className={`${cinzel.className} aq-archive-title`}>Arquivo</h1>
        <button type="button" className={`${osd.className} aq-archive-link`} onClick={() => router.push("/mesa")}>
          Abrir a mesa <ChevronRight size={15} />
        </button>
      </header>

      <section className="aq-archive-forms" aria-label="Formulários em branco: criar ficha nova">
        <p className={`${osd.className} aq-archive-note`}>Formulários em branco</p>
        <div className="aq-archive-pads">
          {presetsVisiveis.map(([presetId, preset], index) => (
            <button
              key={presetId}
              type="button"
              className="aq-pad"
              style={{ "--r": `${[-3, 2, -1][index % 3]}deg` } as React.CSSProperties}
              onClick={() => {
                setSelectedPresetId(presetId);
                void criarNovaFicha(presetId);
              }}
            >
              <span className={`${osd.className} aq-pad-kind`}>Nova ficha</span>
              <span className={`${cinzel.className} aq-pad-title`}>{preset.nome}</span>
              <span className={`${osd.className} aq-pad-lines`}>
                {presetId === OP2_PRESET_KEY
                  ? "3 perfis · nível 1 a 10 · vida e determinação"
                  : `${preset.progressLabel ?? "Nível"} ${preset.progressMin ?? 1}-${preset.progressMax ?? 20} · ${preset.classes?.length ?? 0} classes`}
              </span>
              <Plus size={16} className="aq-pad-plus" />
            </button>
          ))}
        </div>
      </section>

      {loadError ? (
        <p className={`${osd.className} aq-archive-alert`} role="alert">{loadError}</p>
      ) : null}

      {fichas.length === 0 ? (
        <p className={`${osd.className} aq-archive-empty`}>Nenhuma pasta na mesa. Preencha um formulário em branco para abrir a primeira.</p>
      ) : (
        <section className="aq-archive-folders" aria-label="Suas fichas">
          {fichas.map((ficha, index) => {
            const avatar = ficha.dados?.avatar_url || ficha.dados?.token_images?.portrait || "";
            const vida = ficha.dados?.status?.vida ?? { atual: 0, max: 0 };
            const sanidade = ficha.dados?.status?.sanidade ?? { atual: 0, max: 0 };
            const op2 = ficha.sistema_preset === OP2_PRESET_KEY ? ficha.dados?.op2 : null;
            const classe = op2
              ? [OP2_PERFIS.find((p) => p.id === op2.perfil)?.label, op2.ocupacao].filter(Boolean).join(" · ")
              : ficha.dados?.classe_custom || ficha.dados?.classe || "";
            const progressao = op2 ? op2.nivel : ficha.dados?.progressao ?? ficha.dados?.nex;
            const presetNome = PRESETS[ficha.sistema_preset]?.nome ?? String(ficha.sistema_preset ?? "desconhecido").replace(/_/g, " ");
            const initials = (ficha.nome_personagem || "??").slice(0, 2).toUpperCase();
            const nome = ficha.nome_personagem || "Sem nome";

            return (
              <article
                key={ficha.id}
                className="aq-folder"
                data-opening={openingId === ficha.id}
                style={{ "--r": `${[-2.5, 1.8, -1, 2.6, -1.8, 0.8][index % 6]}deg`, "--i": index } as React.CSSProperties}
              >
                <button type="button" className="aq-folder-open" onClick={() => abrirFicha(ficha.id)} aria-label={`Abrir a ficha de ${nome}`}>
                  <span className={`${osd.className} aq-folder-tab`}>{nome}</span>
                  <span className="aq-folder-body">
                    <span className="aq-folder-photo">
                      {avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={avatar} alt="" />
                      ) : (
                        <span className={cinzel.className}>{initials}</span>
                      )}
                      <i className="aq-folder-clip" aria-hidden="true" />
                    </span>
                    <span className="aq-folder-info">
                      <span className={`${cinzel.className} aq-folder-name`}>{nome}</span>
                      <span className={`${osd.className} aq-folder-line`}>{presetNome}</span>
                      {classe || progressao ? (
                        <span className={`${osd.className} aq-folder-line`}>
                          {[classe, progressao ? `${PRESETS[ficha.sistema_preset]?.progressLabel ?? "Nível"} ${progressao}` : ""].filter(Boolean).join(" · ")}
                        </span>
                      ) : null}
                      {vida.max ? <span className={`${osd.className} aq-folder-line`}>{`Vida ${vida.atual}/${vida.max}`}</span> : null}
                      {sanidade.max && !op2 ? <span className={`${osd.className} aq-folder-line`}>{`Sanidade ${sanidade.atual}/${sanidade.max}`}</span> : null}
                    </span>
                    <span className={`${osd.className} aq-folder-stamp`}>Confidencial</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="aq-folder-delete"
                  onClick={() => void deletarFicha(ficha.id)}
                  title="Excluir ficha"
                  aria-label={`Excluir a ficha de ${nome}`}
                >
                  <Trash2 size={14} />
                </button>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
