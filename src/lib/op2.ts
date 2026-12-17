// ─────────────────────────────────────────────────────────────────────────
// Ordem Paranormal RPG 2 — regras do playtest alpha ("A Maldicao do Idolo
// de Pedra", Ato I). Descricoes escritas por nos; os numeros seguem o PDF.
// Atributos e pericias sao DADOS (d4..d12). Teste = dado do atributo +
// dado da pericia (ate 4 dados rolados, soma dos 3 maiores) contra a DT.
// ─────────────────────────────────────────────────────────────────────────

export const OP2_PRESET_KEY = "ordem_paranormal_2";

export const DIE_STEPS = [4, 6, 8, 10, 12] as const;
export type Die = 4 | 6 | 8 | 10 | 12 | 20;

export type Op2Attr = "fisico" | "mente" | "emocao";
export const OP2_ATTRS: Array<{ id: Op2Attr; label: string; hint: string }> = [
  { id: "fisico", label: "Físico", hint: "Força, coordenação, velocidade e fôlego." },
  { id: "mente", label: "Mente", hint: "Raciocínio, estudo e percepção." },
  { id: "emocao", label: "Emoção", hint: "Vontade, presença social e instinto." },
];

export const ATTR_LEVEL: Record<number, string> = {
  4: "Abaixo da média",
  6: "Média humana",
  8: "Acima da média",
  10: "Muito acima da média",
  12: "Ápice humano",
  20: "Sobre-humano (paranormal)",
};

export const SKILL_LEVEL: Record<number, string> = {
  4: "Destreinado",
  6: "Treinado",
  8: "Especialista",
  10: "Mestre",
  12: "Grão-mestre",
};

export const OP2_SKILLS: Array<{ nome: string; attr: Op2Attr; desc: string }> = [
  { nome: "Acrobacia", attr: "fisico", desc: "Ginástica, parkour, equilíbrio." },
  { nome: "Aptidão", attr: "mente", desc: "Conhecimento num campo (escolha o foco)." },
  { nome: "Atletismo", attr: "fisico", desc: "Correr, saltar, escalar, nadar." },
  { nome: "Crime", attr: "fisico", desc: "Furtar, abrir fechaduras, falsificar." },
  { nome: "Disciplina", attr: "emocao", desc: "Estudar, meditar, aguentar traumas e sustos." },
  { nome: "Enganação", attr: "emocao", desc: "Mentir, disfarçar, seduzir." },
  { nome: "Furtividade", attr: "fisico", desc: "Esconder-se, mover-se sem ser notado." },
  { nome: "Intimidar", attr: "emocao", desc: "Assustar e coagir." },
  { nome: "Intuição", attr: "emocao", desc: "Sexto sentido sobre pessoas e lugares." },
  { nome: "Luta", attr: "fisico", desc: "Ataque corpo a corpo, armado ou não." },
  { nome: "Máquinas", attr: "mente", desc: "Operar e consertar máquinas, dirigir." },
  { nome: "Medicina", attr: "mente", desc: "Primeiros socorros, tratamentos, necropsia." },
  { nome: "Ocultismo", attr: "mente", desc: "Saber sobre o paranormal." },
  { nome: "Percepção", attr: "mente", desc: "Notar detalhes, revistar lugares." },
  { nome: "Persuasão", attr: "emocao", desc: "Convencer com argumento e lábia." },
  { nome: "Pesquisar", attr: "mente", desc: "Documentos, bancos de dados, evidências." },
  { nome: "Pontaria", attr: "fisico", desc: "Armas de disparo e de arremesso." },
  { nome: "Sobrevivência", attr: "mente", desc: "Acampar, rastrear, lidar com animais." },
  { nome: "Tecnologia", attr: "mente", desc: "Dispositivos, redes e invasões." },
  { nome: "Vigor", attr: "fisico", desc: "Fôlego, venenos, aguentar ferimentos." },
];

export const APTIDAO_FOCOS = ["Artes", "Atualidades", "Burocracia", "Exatas", "Humanas", "Tática"];

export type Op2Perfil = "executor" | "analista" | "vigilante";
export const OP2_PERFIS: Array<{ id: Op2Perfil; label: string; color: string; desc: string; habilidade: { nome: string; desc: string } }> = [
  {
    id: "executor",
    label: "Executor",
    color: "#c0392b",
    desc: "Age primeiro e pensa depois. Insiste até conseguir.",
    habilidade: {
      nome: "Ímpeto",
      desc: "Barra de 3 espaços. Cada teste falho preenche um espaço. Apague 1 espaço para somar +d4 a um teste, ou 3 espaços para subir um atributo em um passo até o fim da cena.",
    },
  },
  {
    id: "analista",
    label: "Analista",
    color: "#2f80ed",
    desc: "Observa, entende e se prepara antes de agir, com precisão.",
    habilidade: { nome: "Avaliação", desc: "Copie aqui o efeito da sua ficha (a regra ainda não foi publicada no playtest gratuito)." },
  },
  {
    id: "vigilante",
    label: "Vigilante",
    color: "#2e8b57",
    desc: "Sempre atento, aproveita brechas e decide bem sob pressão.",
    habilidade: { nome: "Prontidão", desc: "Copie aqui o efeito da sua ficha (a regra ainda não foi publicada no playtest gratuito)." },
  },
];

export const OP2_OCUPACOES: Array<{ nome: string; habilidade: { nome: string; desc: string } }> = [
  { nome: "Cientista", habilidade: { nome: "Foco Mental", desc: "Em um teste de Mente, gaste 2 PD para somar +d4 ao teste." } },
  { nome: "Operário", habilidade: { nome: "Esforço e Suor", desc: "Uma perícia de Físico à sua escolha sobe para d6 (já marcada na ficha)." } },
  { nome: "Artista", habilidade: { nome: "Foco Emocional", desc: "Copie aqui o efeito da sua ficha." } },
  { nome: "Profissional de escritório", habilidade: { nome: "Conhecimento Técnico", desc: "Copie aqui o efeito da sua ficha." } },
  { nome: "Professor", habilidade: { nome: "Mentoria", desc: "Copie aqui o efeito da sua ficha." } },
  { nome: "Policial", habilidade: { nome: "Linha de Tiro", desc: "Copie aqui o efeito da sua ficha." } },
  { nome: "Militar", habilidade: { nome: "Para Bellum", desc: "Copie aqui o efeito da sua ficha." } },
  { nome: "Outra", habilidade: { nome: "", desc: "" } },
];

// tabela de falha critica (d8) — efeitos resumidos com nossas palavras
export const CRIT_FAIL_TABLE: Array<{ nome: string; efeito: string }> = [
  { nome: "Vexame", efeito: "Descreva a falha do jeito mais constrangedor. Sem efeito em regras." },
  { nome: "Machucado", efeito: "Físico cai um passo até o fim da cena." },
  { nome: "Desatenção", efeito: "Mente cai um passo até o fim da cena." },
  { nome: "Irritação", efeito: "Emoção cai um passo até o fim da cena." },
  { nome: "Acidente", efeito: "Perde d4 PV." },
  { nome: "Frustração", efeito: "Perde d4 PD." },
  { nome: "Perda", efeito: "Um item que você carrega se perde, quebra ou é roubado." },
  { nome: "Sem efeito", efeito: "Nada além da falha." },
];

export type Op2Habilidade = { id: string; nome: string; desc: string; origem: "perfil" | "ocupacao" | "nivel" | "outra" };

export type Op2Item = { id: string; nome: string; qtd: number; desc: string };
export type Op2Arma = { id: string; nome: string; pericia: "Luta" | "Pontaria"; dano: string; alcance: string; notas: string };

export type Op2Data = {
  perfil: Op2Perfil;
  ocupacao: string;
  nivel: number;
  nex: number;
  atributos: Record<Op2Attr, Die>;
  pericias: Record<string, Die>;
  aptidaoFoco: string;
  pv: { atual: number; max: number };
  pd: { atual: number; max: number };
  impeto: number;
  impetoMax: number;
  // testes de morte/colapso ja feitos com PV/PD zerados (DT 7, +3 por teste)
  testesFerimento: number;
  testesTrauma: number;
  habilidades: Op2Habilidade[];
  // o que o personagem carrega; a falha critica "Perda" tira um item ou um espaco de compra
  itens: Op2Item[];
  armas: Op2Arma[];
  espacosCompra: number;
  notas: string;
};

const uid = () => `h-${Math.random().toString(36).slice(2, 9)}`;

export function stepDie(die: number, delta: number): Die {
  const idx = DIE_STEPS.indexOf(die as (typeof DIE_STEPS)[number]);
  if (idx < 0) return die >= 20 ? 20 : 4;
  return DIE_STEPS[Math.max(0, Math.min(DIE_STEPS.length - 1, idx + delta))];
}

const asDie = (value: unknown, fallback: Die): Die => {
  const n = Number(value);
  return n === 20 || (DIE_STEPS as readonly number[]).includes(n) ? (n as Die) : fallback;
};

export function defaultOp2(): Op2Data {
  const executor = OP2_PERFIS[0];
  return {
    perfil: "executor",
    ocupacao: "",
    nivel: 1,
    nex: 0,
    atributos: { fisico: 6, mente: 6, emocao: 6 },
    pericias: Object.fromEntries(OP2_SKILLS.map((s) => [s.nome, 4])) as Record<string, Die>,
    aptidaoFoco: "Humanas",
    pv: { atual: 10, max: 10 },
    pd: { atual: 12, max: 12 },
    impeto: 0,
    impetoMax: 3,
    testesFerimento: 0,
    testesTrauma: 0,
    habilidades: [{ id: uid(), nome: executor.habilidade.nome, desc: executor.habilidade.desc, origem: "perfil" }],
    itens: [],
    armas: [],
    espacosCompra: 0,
    notas: "",
  };
}

/** Normaliza o bloco op2 salvo (dado do banco: nunca confia no formato). */
export function normalizeOp2(raw: unknown): Op2Data {
  const base = defaultOp2();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, any>;
  const perfil = OP2_PERFIS.some((p) => p.id === r.perfil) ? (r.perfil as Op2Perfil) : base.perfil;
  const pool = (v: any, fb: { atual: number; max: number }) => {
    const max = Math.max(0, Math.min(999, Number(v?.max ?? fb.max) || 0));
    return { max, atual: Math.max(0, Math.min(max, Number(v?.atual ?? max) || 0)) };
  };
  return {
    perfil,
    ocupacao: typeof r.ocupacao === "string" ? r.ocupacao.slice(0, 60) : "",
    nivel: Math.max(1, Math.min(10, Number(r.nivel) || 1)),
    nex: Math.max(0, Math.min(100, Number(r.nex) || 0)),
    atributos: {
      fisico: asDie(r.atributos?.fisico, 6),
      mente: asDie(r.atributos?.mente, 6),
      emocao: asDie(r.atributos?.emocao, 6),
    },
    pericias: Object.fromEntries(OP2_SKILLS.map((s) => [s.nome, asDie(r.pericias?.[s.nome], 4)])) as Record<string, Die>,
    aptidaoFoco: APTIDAO_FOCOS.includes(r.aptidaoFoco) ? r.aptidaoFoco : base.aptidaoFoco,
    pv: pool(r.pv, base.pv),
    pd: pool(r.pd, base.pd),
    impetoMax: Math.max(1, Math.min(6, Number(r.impetoMax) || 3)),
    impeto: Math.max(0, Math.min(Math.max(1, Math.min(6, Number(r.impetoMax) || 3)), Number(r.impeto) || 0)),
    testesFerimento: Math.max(0, Number(r.testesFerimento) || 0),
    testesTrauma: Math.max(0, Number(r.testesTrauma) || 0),
    habilidades: Array.isArray(r.habilidades)
      ? r.habilidades.slice(0, 40).map((h: any) => ({
          id: typeof h?.id === "string" ? h.id : uid(),
          nome: String(h?.nome ?? "").slice(0, 60),
          desc: String(h?.desc ?? "").slice(0, 600),
          origem: ["perfil", "ocupacao", "nivel", "outra"].includes(h?.origem) ? h.origem : "outra",
        }))
      : base.habilidades,
    itens: Array.isArray(r.itens)
      ? r.itens.slice(0, 60).map((it: any) => ({
          id: typeof it?.id === "string" ? it.id : uid(),
          nome: String(it?.nome ?? "").slice(0, 60),
          qtd: Math.max(0, Math.min(999, Number(it?.qtd ?? 1) || 0)),
          desc: String(it?.desc ?? "").slice(0, 300),
        }))
      : [],
    armas: Array.isArray(r.armas)
      ? r.armas.slice(0, 20).map((a: any) => ({
          id: typeof a?.id === "string" ? a.id : uid(),
          nome: String(a?.nome ?? "").slice(0, 60),
          pericia: a?.pericia === "Pontaria" ? "Pontaria" : "Luta",
          dano: String(a?.dano ?? "").slice(0, 30),
          alcance: String(a?.alcance ?? "").slice(0, 30),
          notas: String(a?.notas ?? "").slice(0, 200),
        }))
      : [],
    espacosCompra: Math.max(0, Math.min(20, Number(r.espacosCompra) || 0)),
    notas: typeof r.notas === "string" ? r.notas.slice(0, 4000) : "",
  };
}

export const newOp2Id = uid;

export type Op2RolledDie = { sides: Die; value: number; counted: boolean; source: string };

export type Op2TestResult = {
  dice: Op2RolledDie[];
  total: number;
  dt: number;
  success: boolean;
  crit: boolean; // 2+ dados com o mesmo valor >= 6
  fumble: boolean; // todos os dados em 1
  ra: number; // rolagem alta (entre os somados)
  rb: number; // rolagem baixa (entre os somados)
  fumbleEffect?: { roll: number; nome: string; efeito: string };
};

const rollDie = (sides: number) => Math.floor(Math.random() * sides) + 1;

/**
 * Teste do Ordem 2: rola os dados (no maximo 4) e soma os 3 maiores.
 * Critico: dois ou mais dados com o mesmo valor, e esse valor >= 6.
 * Falha critica: todos os dados em 1 (rola d8 na tabela).
 */
export function rollOp2Test(input: { dice: Array<{ sides: Die; source: string }>; dt: number }): Op2TestResult {
  const pool = input.dice.slice(0, 4);
  const rolled = pool.map((d) => ({ sides: d.sides, value: rollDie(d.sides), counted: false, source: d.source }));
  const order = rolled.map((d, i) => ({ i, v: d.value })).sort((a, b) => b.v - a.v);
  order.slice(0, 3).forEach(({ i }) => (rolled[i].counted = true));
  const counted = rolled.filter((d) => d.counted);
  const total = counted.reduce((sum, d) => sum + d.value, 0);
  const freq = new Map<number, number>();
  rolled.forEach((d) => freq.set(d.value, (freq.get(d.value) ?? 0) + 1));
  const crit = Array.from(freq.entries()).some(([v, n]) => v >= 6 && n >= 2);
  const fumble = rolled.length > 0 && rolled.every((d) => d.value === 1);
  const values = counted.map((d) => d.value);
  const result: Op2TestResult = {
    dice: rolled,
    total,
    dt: input.dt,
    crit,
    fumble,
    success: fumble ? false : crit ? true : total >= input.dt,
    ra: values.length ? Math.max(...values) : 0,
    rb: values.length ? Math.min(...values) : 0,
  };
  if (fumble) {
    const r = rollDie(8);
    result.fumbleEffect = { roll: r, ...CRIT_FAIL_TABLE[r - 1] };
  }
  return result;
}

/** DT do teste de Vigor (PV 0) ou Disciplina (PD 0): 7, +3 por teste ja feito. */
export const survivalDt = (testsDone: number) => 7 + 3 * Math.max(0, testsDone);

// ── personagens prontos do Ato I (numeros das fichas; textos nossos) ──────
type Template = { nome: string; perfil: Op2Perfil; ocupacao: string; nivel: number; atributos: Record<Op2Attr, Die>; pv: number; pd: number; aptidaoFoco?: string; pericias: Partial<Record<string, Die>> };

export const OP2_TEMPLATES: Template[] = [
  {
    nome: "Alan",
    perfil: "executor",
    ocupacao: "Cientista",
    nivel: 2,
    atributos: { fisico: 6, mente: 8, emocao: 8 },
    pv: 10,
    pd: 16,
    aptidaoFoco: "Humanas",
    pericias: { Aptidão: 6, Crime: 6, Disciplina: 6, Enganação: 6, Percepção: 8, Pesquisar: 6, Vigor: 6 },
  },
  {
    nome: "Edgar",
    perfil: "executor",
    ocupacao: "Operário",
    nivel: 2,
    atributos: { fisico: 10, mente: 6, emocao: 6 },
    pv: 18,
    pd: 10,
    pericias: { Atletismo: 8, Crime: 6, Intimidar: 6, Luta: 6, Percepção: 6, Sobrevivência: 6, Vigor: 6 },
  },
];

export function op2FromTemplate(t: Template): Op2Data {
  const base = defaultOp2();
  const perfil = OP2_PERFIS.find((p) => p.id === t.perfil)!;
  const ocup = OP2_OCUPACOES.find((o) => o.nome === t.ocupacao);
  const habilidades: Op2Habilidade[] = [{ id: uid(), nome: perfil.habilidade.nome, desc: perfil.habilidade.desc, origem: "perfil" }];
  if (ocup?.habilidade.nome) habilidades.push({ id: uid(), nome: ocup.habilidade.nome, desc: ocup.habilidade.desc, origem: "ocupacao" });
  return {
    ...base,
    perfil: t.perfil,
    ocupacao: t.ocupacao,
    nivel: t.nivel,
    atributos: { ...t.atributos },
    pericias: { ...base.pericias, ...(t.pericias as Record<string, Die>) },
    aptidaoFoco: t.aptidaoFoco ?? base.aptidaoFoco,
    pv: { atual: t.pv, max: t.pv },
    pd: { atual: t.pd, max: t.pd },
    habilidades,
  };
}

/** Habilidade padrao de um perfil/ocupacao (para trocar sem apagar as outras). */
export function perfilHabilidade(perfil: Op2Perfil): Op2Habilidade {
  const p = OP2_PERFIS.find((x) => x.id === perfil)!;
  return { id: uid(), nome: p.habilidade.nome, desc: p.habilidade.desc, origem: "perfil" };
}

export function ocupacaoHabilidade(nome: string): Op2Habilidade | null {
  const o = OP2_OCUPACOES.find((x) => x.nome === nome);
  return o?.habilidade.nome ? { id: uid(), nome: o.habilidade.nome, desc: o.habilidade.desc, origem: "ocupacao" } : null;
}
