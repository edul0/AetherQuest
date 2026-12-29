import { PRESETS } from "@/src/lib/constants";
import { ORDEM_PARANORMAL } from "@/src/lib/data/ordem";

/** Personagens originais, em NEX 5%, para quem nunca fez uma ficha. */
export type PersonagemPronto = {
  id: string;
  nome: string;
  papel: string;
  frase: string;
  classe: string;
  trilha: string;
  origem: string;
  atributos: { forca: number; agilidade: number; intelecto: number; presenca: number; vigor: number };
  treinadas: string[];
  armas: string[];
  rituais?: string[];
  itens: Array<{ nome: string; qtd: number; desc: string; cura?: string }>;
};

const CURATIVO = { nome: "Bandagem", qtd: 2, desc: "Um rolo de gaze e fita.", cura: "1d6" };

export const PERSONAGENS_PRONTOS: PersonagemPronto[] = [
  {
    id: "teo",
    nome: "Téo Barros",
    papel: "Luta de perto",
    frase: "Segurança de boate. Entra primeiro e aguenta pancada.",
    classe: "Combatente",
    trilha: "Guerreiro",
    origem: "Militar",
    atributos: { forca: 3, agilidade: 2, intelecto: 1, presenca: 1, vigor: 2 },
    treinadas: ["Luta", "Fortitude", "Atletismo", "Pontaria", "Tática", "Iniciativa"],
    armas: ["Bastão", "Revólver"],
    itens: [CURATIVO, { nome: "Lanterna", qtd: 1, desc: "Pilha nova." }],
  },
  {
    id: "nara",
    nome: "Nara Lins",
    papel: "Cura o grupo",
    frase: "Paramédica de plantão. Mantém todo mundo de pé.",
    classe: "Especialista",
    trilha: "Medico de Campo",
    origem: "Agente de Saúde",
    atributos: { forca: 1, agilidade: 2, intelecto: 3, presenca: 2, vigor: 1 },
    treinadas: ["Medicina", "Percepção", "Investigação", "Ciências", "Vontade", "Reflexos"],
    armas: ["Pistola"],
    itens: [{ nome: "Kit de primeiros socorros", qtd: 4, desc: "Curativos, soro e analgésico.", cura: "1d8+3" }, { nome: "Lanterna clínica", qtd: 1, desc: "Pequena, cabe na boca." }],
  },
  {
    id: "icaro",
    nome: "Ícaro Motta",
    papel: "Acha as pistas",
    frase: "Repórter policial. Nota o que os outros não viram.",
    classe: "Especialista",
    trilha: "Infiltrador",
    origem: "Investigador",
    atributos: { forca: 1, agilidade: 2, intelecto: 3, presenca: 2, vigor: 1 },
    treinadas: ["Investigação", "Percepção", "Intuição", "Furtividade", "Crime", "Pontaria"],
    armas: ["Pistola", "Faca"],
    itens: [CURATIVO, { nome: "Gravador", qtd: 1, desc: "Às vezes grava vozes que ninguém ouviu." }],
  },
  {
    id: "dalva",
    nome: "Dalva Reis",
    papel: "Usa rituais",
    frase: "Zeladora de capela. Reza para quem responde.",
    classe: "Ocultista",
    trilha: "Intuitivo",
    origem: "Religioso",
    atributos: { forca: 1, agilidade: 1, intelecto: 2, presenca: 3, vigor: 2 },
    treinadas: ["Ocultismo", "Vontade", "Religião", "Intuição", "Percepção"],
    armas: ["Faca"],
    rituais: ["Decadência", "Cicatrização", "Terceiro Olho"],
    itens: [CURATIVO, { nome: "Caderno de orações", qtd: 1, desc: "Metade das páginas não é oração." }],
  },
];

export function montarPersonagem(p: PersonagemPronto, userId: string, salaId: string | null) {
  const preset = PRESETS.ordem_paranormal;
  const classe = preset.classes?.find((entry) => entry.nome === p.classe);
  const raca = preset.racas?.[0];
  const uid = (i: number) => Date.now() + i;
  const rituais = (ORDEM_PARANORMAL.rituais as Array<{ nome: string; dado?: string; desc: string }>).filter((r) => p.rituais?.includes(r.nome));
  const armas = (ORDEM_PARANORMAL.armas as Array<Record<string, any>>).filter((a) => p.armas.includes(a.nome));
  const vida = Number(classe?.vidaBase ?? 10) + p.atributos.vigor * 2;
  const pe = Number(classe?.peBase ?? 0) + p.atributos.presenca;
  const sanidade = Number(classe?.sanidadeBase ?? 10) + p.atributos.presenca;
  const progresso = preset.progressMin ?? 1;
  return {
    user_id: userId,
    nome_personagem: p.nome,
    sistema_preset: "ordem_paranormal",
    sala_id: salaId,
    avatar_url: null,
    dados: {
      nex: progresso,
      progressao: progresso,
      classe: p.classe,
      classe_custom: "",
      trilha: p.trilha,
      trilha_custom: "",
      origem: p.origem,
      origem_custom: "",
      raca: raca?.nome ?? "",
      raca_custom: "",
      deslocamento: raca?.deslocamento ?? "9m",
      idade: "",
      altura: "",
      gostos: p.frase,
      avatar_url: "",
      token_images: { portrait: "", top: "", side: "" },
      atributos: { ...p.atributos, destreza: 1, sabedoria: 1, carisma: 1 },
      rolagens_status: Object.fromEntries((preset.statusRolls ?? []).map((entry) => [entry.key, 0])),
      status: { vida: { atual: vida, max: vida }, sanidade: { atual: sanidade, max: sanidade }, pe: { atual: pe, max: pe } },
      habilidades: rituais.map((r, i) => ({ id: uid(i), nome: r.nome, dado: r.dado ?? "-", desc: r.desc, subcat: "Ritual", fonte: "Ordem Paranormal" })),
      armas: armas.map((a, i) => ({ id: uid(100 + i), nome: a.nome, tipo: a.tipo, habilidade: a.habilidade, dano: a.dano, critico: a.critico, alcance: a.alcance, categoria: a.categoria, desc: a.desc, melhorias: "", maldicoes: "", notas: "" })),
      itens: p.itens.map((it, i) => ({ id: `it-${uid(200 + i)}`, ...it, ...(it.cura ? { recurso: "vida" } : {}) })),
      pericias: Object.fromEntries(p.treinadas.map((nome) => [nome, { treino: 5, outros: 0 }])),
      defesa: { passiva: 10 + p.atributos.agilidade + Number(classe?.defesaBonus ?? 0), bloqueio: 0, esquiva: 0 },
    },
  };
}
