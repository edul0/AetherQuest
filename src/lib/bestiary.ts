// Bestiario do mestre: criaturas originais da AetherQuest, com numeros no
// formato do Ordem Paranormal (1a edicao) e arte propria gerada em SVG.
// Nada aqui copia criaturas ou textos de livros publicados.

export type BestiaryMonster = {
  id: string;
  nome: string;
  tipo: string;
  ameaca: "Baixa" | "Média" | "Alta" | "Chefe";
  resumo: string;
  pv: number;
  defesa: number;
  atributos: { forca: number; agilidade: number; vigor: number; intelecto: number; presenca: number };
  pericias: Record<string, number>;
  ataques: Array<{ nome: string; pericia: "Luta" | "Pontaria"; dano: string; critico: string; alcance: string }>;
  habilidades: Array<{ nome: string; desc: string; dado?: string }>;
  art: { shape: "humanoid" | "hound" | "wraith" | "brute" | "swarm" | "crawler"; skin: string; glow: string; eyes: number };
  // criaturas da Ordem: arte enviada pelo mestre (public/bestiario) e numeros provisorios
  image?: string;
  elemento?: string;
  provisorio?: boolean;
  credito?: string;
  vd?: number;
  tamanho?: string;
  tokenSize?: number;
  deslocamento?: string;
  fonte?: string;
};

export const BESTIARY: BestiaryMonster[] = [
  {
    id: "cultista",
    nome: "Cultista Encapuzado",
    tipo: "Humano",
    ameaca: "Baixa",
    resumo: "Fanático armado com uma lâmina ritual. Anda em grupo.",
    pv: 12,
    defesa: 12,
    atributos: { forca: 1, agilidade: 2, vigor: 1, intelecto: 1, presenca: 2 },
    pericias: { Luta: 5, Furtividade: 5, Ocultismo: 5 },
    ataques: [{ nome: "Lâmina ritual", pericia: "Luta", dano: "1d6", critico: "19", alcance: "Adjacente" }],
    habilidades: [{ nome: "Fervor", desc: "Com dois ou mais cultistas adjacentes ao mesmo alvo, cada um recebe +2 no ataque." }],
    art: { shape: "humanoid", skin: "#2a1a24", glow: "#e0b15a", eyes: 0 },
  },
  {
    id: "rastejante",
    nome: "Rastejante de Esgoto",
    tipo: "Criatura",
    ameaca: "Baixa",
    resumo: "Coisa pálida de membros longos que ataca de baixo.",
    pv: 16,
    defesa: 13,
    atributos: { forca: 1, agilidade: 3, vigor: 2, intelecto: 0, presenca: 1 },
    pericias: { Luta: 5, Furtividade: 10 },
    ataques: [{ nome: "Garras", pericia: "Luta", dano: "1d8", critico: "x2", alcance: "Adjacente" }],
    habilidades: [{ nome: "Emboscada", desc: "Se atacar alguém que não o viu, causa +1d8 de dano." }],
    art: { shape: "crawler", skin: "#cfc6b4", glow: "#7fd1a0", eyes: 2 },
  },
  {
    id: "cao-de-ossos",
    nome: "Cão de Ossos",
    tipo: "Criatura",
    ameaca: "Média",
    resumo: "Caçador veloz feito de ossos expostos. Sempre em matilha.",
    pv: 20,
    defesa: 15,
    atributos: { forca: 2, agilidade: 3, vigor: 2, intelecto: 0, presenca: 1 },
    pericias: { Luta: 10, Percepção: 10, Iniciativa: 5 },
    ataques: [{ nome: "Mordida", pericia: "Luta", dano: "2d6", critico: "x2", alcance: "Adjacente" }],
    habilidades: [{ nome: "Derrubar", desc: "Ao acertar a mordida, o alvo faz Atletismo (DT 15) ou cai." }],
    art: { shape: "hound", skin: "#e6dccb", glow: "#ff4d4d", eyes: 2 },
  },
  {
    id: "possuido",
    nome: "Possuído",
    tipo: "Humano tomado",
    ameaca: "Média",
    resumo: "Uma pessoa comum, mas algo olha de dentro dela.",
    pv: 28,
    defesa: 14,
    atributos: { forca: 3, agilidade: 2, vigor: 3, intelecto: 1, presenca: 2 },
    pericias: { Luta: 10, Vontade: 5 },
    ataques: [{ nome: "Agarrão brutal", pericia: "Luta", dano: "1d10+3", critico: "x2", alcance: "Adjacente" }],
    habilidades: [{ nome: "Voz que não é sua", desc: "Uma vez por cena: quem ouvir faz Vontade (DT 15) ou perde 1d6 de Sanidade.", dado: "1d6" }],
    art: { shape: "humanoid", skin: "#3a2030", glow: "#ff3b6b", eyes: 2 },
  },
  {
    id: "vulto",
    nome: "Vulto Sem Rosto",
    tipo: "Entidade",
    ameaca: "Média",
    resumo: "Silhueta que some na luz e reaparece onde ninguém olha.",
    pv: 30,
    defesa: 16,
    atributos: { forca: 1, agilidade: 3, vigor: 2, intelecto: 2, presenca: 3 },
    pericias: { Luta: 10, Furtividade: 15 },
    ataques: [{ nome: "Toque gelado", pericia: "Luta", dano: "2d6", critico: "x2", alcance: "Adjacente" }],
    habilidades: [
      { nome: "Medo da luz", desc: "Sob luz forte, sofre −5 em todos os testes." },
      { nome: "Olhar vazio", desc: "Quem vê o vulto pela primeira vez perde 1d4 de Sanidade.", dado: "1d4" },
    ],
    art: { shape: "wraith", skin: "#0e0a14", glow: "#9a6bff", eyes: 0 },
  },
  {
    id: "enxame",
    nome: "Enxame de Olhos",
    tipo: "Entidade",
    ameaca: "Média",
    resumo: "Nuvem de olhos pequenos que encara tudo ao mesmo tempo.",
    pv: 22,
    defesa: 14,
    atributos: { forca: 0, agilidade: 3, vigor: 1, intelecto: 1, presenca: 3 },
    pericias: { Percepção: 15 },
    ataques: [{ nome: "Encarar", pericia: "Pontaria", dano: "1d6 (Sanidade)", critico: "x2", alcance: "Curto" }],
    habilidades: [{ nome: "Sem ponto cego", desc: "Não pode ser surpreendido. Ataques em área causam dano dobrado nele." }],
    art: { shape: "swarm", skin: "#1b1016", glow: "#f3d58a", eyes: 9 },
  },
  {
    id: "carnical",
    nome: "Carniçal",
    tipo: "Criatura",
    ameaca: "Alta",
    resumo: "Devorador encurvado, forte e paciente. Arrasta presas para longe.",
    pv: 45,
    defesa: 16,
    atributos: { forca: 4, agilidade: 2, vigor: 3, intelecto: 1, presenca: 1 },
    pericias: { Luta: 10, Atletismo: 10, Fortitude: 10 },
    ataques: [
      { nome: "Mordida", pericia: "Luta", dano: "2d8", critico: "x3", alcance: "Adjacente" },
      { nome: "Garras", pericia: "Luta", dano: "1d10", critico: "x2", alcance: "Adjacente" },
    ],
    habilidades: [{ nome: "Arrastar", desc: "Ao acertar duas vezes no mesmo turno, agarra o alvo e se move com ele." }],
    art: { shape: "brute", skin: "#4a3a30", glow: "#ffb347", eyes: 2 },
  },
  {
    id: "colosso",
    nome: "Colosso de Carne",
    tipo: "Abominação",
    ameaca: "Chefe",
    resumo: "Massa de corpos costurados. Ocupa o corredor inteiro.",
    pv: 90,
    defesa: 18,
    atributos: { forca: 5, agilidade: 1, vigor: 5, intelecto: 0, presenca: 3 },
    pericias: { Luta: 15, Fortitude: 15 },
    ataques: [{ nome: "Pancada", pericia: "Luta", dano: "3d8+5", critico: "x3", alcance: "Adjacente" }],
    habilidades: [
      { nome: "Imponente", desc: "Ao entrar em cena, todos fazem Vontade (DT 20) ou perdem 2d6 de Sanidade.", dado: "2d6" },
      { nome: "Varredura", desc: "Uma vez por rodada, ataca todos os adjacentes com um único teste." },
    ],
    art: { shape: "brute", skin: "#5a2228", glow: "#ff2d4a", eyes: 6 },
  },
];

// ── arte gerada (SVG): silhueta + brilho + olhos ─────────────────────────────

const SHAPES: Record<BestiaryMonster["art"]["shape"], string> = {
  humanoid: "M100 38c16 0 27 12 27 28s-11 30-27 30-27-14-27-30 11-28 27-28Zm-46 86c10-18 28-26 46-26s36 8 46 26l14 120c-14 10-38 16-60 16s-46-6-60-16l14-120Z",
  hound: "M40 150c4-26 24-44 52-48l26-26c10-8 26-8 34 2l10 14-14 8 6 14c8 20 2 44-16 58l4 56h-16l-10-44c-14 4-30 4-44 0l-8 44H48l6-50c-10-6-16-16-14-28Z",
  wraith: "M100 30c30 0 50 28 50 64 0 30 10 60 26 96-20-10-24 4-40-6-12 12-24 0-36 16-12-16-24-4-36-16-16 10-20-4-40 6 16-36 26-66 26-96 0-36 20-64 50-64Z",
  brute: "M100 40c22 0 36 14 36 32 0 10-4 18-10 24 34 8 52 32 56 62l4 70c-24 12-58 18-86 18s-62-6-86-18l4-70c4-30 22-54 56-62-6-6-10-14-10-24 0-18 14-32 36-32Z",
  swarm: "M100 50c40 0 72 30 72 70s-32 80-72 80-72-40-72-80 32-70 72-70Z",
  crawler: "M30 200c10-30 30-46 52-52l-20-40c-4-10 6-18 14-12l26 30c6-14 14-22 24-22s18 8 24 22l26-30c8-6 18 2 14 12l-20 40c22 6 42 22 52 52-24-10-44-12-60-6l-10 30h-52l-10-30c-16-6-36-4-60 6Z",
};

const EYE_SLOTS: Array<[number, number]> = [
  [88, 70], [112, 70], [100, 58], [76, 96], [124, 96], [100, 112], [70, 130], [130, 130], [100, 150],
];

export function monsterArtSvg(art: BestiaryMonster["art"]): string {
  const eyes = EYE_SLOTS.slice(0, art.eyes)
    .map(([x, y], i) => {
      const r = art.shape === "swarm" ? 7 - (i % 3) : 4.5;
      return `<circle cx="${x}" cy="${y}" r="${r + 5}" fill="${art.glow}" opacity=".25"/><circle cx="${x}" cy="${y}" r="${r}" fill="${art.glow}"/><circle cx="${x}" cy="${y}" r="${r * 0.38}" fill="#000"/>`;
    })
    .join("");
  const hood = art.shape === "humanoid" && art.eyes === 0
    ? `<path d="M70 72c0-24 14-40 30-40s30 16 30 40v22H70Z" fill="#000" opacity=".75"/><circle cx="100" cy="78" r="3" fill="${art.glow}"/>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 280"><defs><radialGradient id="g" cx=".5" cy=".42" r=".55"><stop offset="0" stop-color="${art.glow}" stop-opacity=".35"/><stop offset="1" stop-color="${art.glow}" stop-opacity="0"/></radialGradient><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${art.skin}"/><stop offset="1" stop-color="#050307"/></linearGradient></defs><ellipse cx="100" cy="140" rx="96" ry="130" fill="url(#g)"/><path d="${SHAPES[art.shape]}" fill="url(#b)" stroke="${art.glow}" stroke-opacity=".55" stroke-width="2.5"/>${hood}${eyes}</svg>`;
}

export function monsterArtUrl(art: BestiaryMonster["art"]): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(monsterArtSvg(art))}`;
}


// ── ameacas da Ordem Paranormal ─────────────────────────────────────────────
// VD, tipo e tamanho vem do indice de ameacas do C.R.I.S. (aba Ordem
// Paranormal). Os demais numeros (PV, Defesa, pericias, dano) sao ESTIMADOS a
// partir do VD oficial, para a ameaca entrar jogavel na escala certa de poder.
// O elemento de cada bloco foi deduzido da ordem do indice e da wiki.

type Tier = BestiaryMonster["ameaca"];

type Kit = {
  atributos: BestiaryMonster["atributos"];
  pericias: string[];
  ataque: { nome: string; pericia: "Luta" | "Pontaria"; tipo: string; alcance: string };
  habilidade: { nome: string; desc: string; dado?: string };
  glow: string;
  shape: BestiaryMonster["art"]["shape"];
};

const KITS: Record<string, Kit> = {
  Sangue: {
    atributos: { forca: 3, agilidade: 2, vigor: 3, intelecto: 0, presenca: 1 },
    pericias: ["Luta", "Atletismo", "Fortitude"],
    ataque: { nome: "Garras e mordidas", pericia: "Luta", tipo: "Sangue", alcance: "Adjacente" },
    habilidade: { nome: "Frenesi", desc: "Ao reduzir um alvo a 0 PV, faz um ataque extra contra outro adjacente." },
    glow: "#c0392b",
    shape: "brute",
  },
  Morte: {
    atributos: { forca: 2, agilidade: 1, vigor: 3, intelecto: 1, presenca: 2 },
    pericias: ["Fortitude", "Vontade", "Luta"],
    ataque: { nome: "Toque da ruína", pericia: "Luta", tipo: "Morte", alcance: "Adjacente" },
    habilidade: { nome: "Tempo distorcido", desc: "Uma vez por rodada, um alvo adjacente faz Fortitude ou fica lento até o fim do próximo turno." },
    glow: "#9aa0a6",
    shape: "wraith",
  },
  Conhecimento: {
    atributos: { forca: 1, agilidade: 2, vigor: 1, intelecto: 3, presenca: 3 },
    pericias: ["Ocultismo", "Vontade", "Percepção"],
    ataque: { nome: "Toque do saber", pericia: "Luta", tipo: "Conhecimento", alcance: "Adjacente" },
    habilidade: { nome: "Presença perturbadora", desc: "Quem vê a criatura pela primeira vez faz Vontade ou perde Sanidade.", dado: "1d6" },
    glow: "#e0b15a",
    shape: "wraith",
  },
  Energia: {
    atributos: { forca: 2, agilidade: 3, vigor: 2, intelecto: 1, presenca: 2 },
    pericias: ["Reflexos", "Acrobacia", "Iniciativa"],
    ataque: { nome: "Descarga caótica", pericia: "Pontaria", tipo: "Energia", alcance: "Curto" },
    habilidade: { nome: "Imprevisível", desc: "No início de cada rodada, role 1d6: com 6 a criatura age duas vezes nesta rodada.", dado: "1d6" },
    glow: "#9a6bff",
    shape: "wraith",
  },
  Medo: {
    atributos: { forca: 3, agilidade: 2, vigor: 2, intelecto: 2, presenca: 3 },
    pericias: ["Luta", "Furtividade", "Intimidação"],
    ataque: { nome: "Garras e cabelos", pericia: "Luta", tipo: "Medo", alcance: "Adjacente" },
    habilidade: { nome: "Agarrar", desc: "Ao acertar, o alvo faz Atletismo ou fica agarrado." },
    glow: "#f0ebd8",
    shape: "wraith",
  },
  Pessoa: {
    atributos: { forca: 2, agilidade: 2, vigor: 2, intelecto: 1, presenca: 1 },
    pericias: ["Pontaria", "Luta", "Percepção"],
    ataque: { nome: "Arma de fogo", pericia: "Pontaria", tipo: "balístico", alcance: "Médio" },
    habilidade: { nome: "Cobertura", desc: "Atrás de cobertura, recebe +5 na Defesa contra ataques à distância." },
    glow: "#b08a5a",
    shape: "humanoid",
  },
  Animal: {
    atributos: { forca: 2, agilidade: 3, vigor: 2, intelecto: 0, presenca: 1 },
    pericias: ["Luta", "Percepção", "Atletismo"],
    ataque: { nome: "Mordida", pericia: "Luta", tipo: "perfuração", alcance: "Adjacente" },
    habilidade: { nome: "Instinto", desc: "Não pode ser surpreendido enquanto estiver acordado." },
    glow: "#7fbf7f",
    shape: "hound",
  },
};

const SIZE_TOKEN: Record<string, number> = { "Minúsculo": 1, Pequeno: 1, "Médio": 1, Grande: 2, Enorme: 3, Colossal: 4 };

// [id, nome, kit, VD, tipo, tamanho, tem imagem?, credito]
const ORDEM_THREATS: Array<[string, string, string, number, string, string, boolean, string?]> = [
  ["o-diabo", "O Diabo", "Sangue", 400, "Relíquia", "Médio", false],
  ["aberracao-de-carne", "Aberração de Carne", "Sangue", 40, "Criatura", "Grande", false],
  ["aniquilacao", "Aniquilação", "Sangue", 380, "Criatura", "Colossal", false],
  ["carente", "Carente", "Sangue", 300, "Criatura", "Grande", false],
  ["dama-de-sangue", "Dama de Sangue", "Sangue", 60, "Criatura", "Enorme", false],
  ["enpap-x", "Enpap-X", "Sangue", 180, "Criatura", "Grande", false],
  ["kerberos", "Kerberos", "Sangue", 340, "Criatura", "Enorme", false],
  ["minotauro", "Minotauro", "Sangue", 280, "Criatura", "Grande", false],
  ["mulher-afogada", "Mulher Afogada", "Sangue", 140, "Criatura", "Grande", false],
  ["tita-de-sangue", "Titã de Sangue", "Sangue", 220, "Criatura", "Colossal", false],
  ["zumbi-de-sangue", "Zumbi de Sangue", "Sangue", 20, "Criatura", "Médio", false],
  ["zumbi-de-sangue-bestial", "Zumbi de Sangue Bestial", "Sangue", 100, "Criatura", "Grande", false],
  ["deus-da-morte", "O Deus da Morte", "Morte", 400, "Relíquia", "Grande", true],
  ["aracnasita", "Aracnasita", "Morte", 80, "Criatura", "Grande", true],
  ["carnical-preto-da-morte", "Carniçal Preto da Morte", "Morte", 200, "Criatura", "Médio", true],
  ["ceifador-espiral", "Ceifador Espiral", "Morte", 380, "Criatura", "Grande", true],
  ["enraizado", "Enraizado", "Morte", 120, "Criatura", "Médio", true],
  ["escutado", "Escutado", "Morte", 160, "Criatura", "Médio", true],
  ["esqueleto-de-lodo", "Esqueleto de Lodo", "Morte", 20, "Criatura", "Médio", true],
  ["marionete", "Marionete", "Morte", 280, "Criatura", "Médio", true],
  ["mumia-xipofaga", "Múmia Xipófaga", "Morte", 240, "Criatura", "Médio", true],
  ["nidere", "Nidere", "Morte", 320, "Criatura", "Grande", true],
  ["sempiternal", "Sempiternal", "Morte", 360, "Criatura", "Médio", true],
  ["succ", "Succ", "Morte", 40, "Criatura", "Médio", true],
  ["mascara-do-desespero", "Máscara do Desespero", "Conhecimento", 400, "Relíquia", "Minúsculo", true],
  ["anjo", "Anjo", "Conhecimento", 380, "Criatura", "Enorme", false],
  ["bicho-papao", "Bicho-Papão", "Conhecimento", 300, "Criatura", "Grande", true],
  ["espreitador", "Espreitador", "Conhecimento", 220, "Criatura", "Médio", true],
  ["estrangeiro", "Estrangeiro", "Conhecimento", 340, "Criatura", "Grande", true],
  ["existido", "Existido", "Conhecimento", 20, "Criatura", "Médio", true],
  ["lembrado", "Lembrado", "Conhecimento", 100, "Criatura", "Médio", true],
  ["ocioso", "Ocioso", "Conhecimento", 260, "Criatura", "Grande", true],
  ["parasita-de-culpa", "Parasita de Culpa", "Conhecimento", 60, "Criatura", "Médio", true],
  ["rastejador-sombrio", "Rastejador Sombrio", "Conhecimento", 180, "Criatura", "Médio", false],
  ["silhueta", "Silhueta", "Conhecimento", 360, "Criatura", "Médio", true],
  ["vulto", "Vulto", "Conhecimento", 40, "Criatura", "Médio", true],
  ["anfitriao", "Anfitrião", "Energia", 413, "Relíquia", "Médio", true],
  ["anarquico", "Anárquico", "Energia", 20, "Criatura", "Médio", true],
  ["anarquico-descontrolado", "Anárquico Descontrolado", "Energia", 120, "Criatura", "Médio", true],
  ["anomalia", "Anomalia", "Energia", 380, "Criatura", "Médio", false],
  ["anomiatico", "Anomiático", "Energia", 240, "Criatura", "Médio", true],
  ["ciborgue", "Ciborgue", "Energia", 80, "Criatura", "Grande", true, "Arte por Andrew"],
  ["empecilho", "Empecilho", "Energia", 20, "Criatura", "Enorme", false],
  ["infecticidio", "Infecticídio", "Energia", 280, "Criatura", "Enorme", true],
  ["perturbado-de-energia", "Perturbado de Energia", "Energia", 40, "Criatura", "Médio", true],
  ["sukkalgir", "Sukkalgir", "Energia", 160, "Criatura", "Médio", true],
  ["telopsita", "Telopsia", "Energia", 340, "Criatura", "Médio", true],
  ["tempestuoso", "Tempestuoso", "Energia", 360, "Criatura", "Médio", false],
  ["viajante", "Viajante", "Energia", 200, "Criatura", "Médio", true],
  ["degolificada", "Degolificada", "Medo", 320, "Criatura", "Médio", true],
  ["degolificada-devorada", "Degolificada Devorada", "Medo", 320, "Variante", "Médio", true],
  ["degolificada-conturbada", "Degolificada Conturbada", "Medo", 320, "Variante", "Médio", true],
  ["degolificada-gnostica", "Degolificada Gnóstica", "Medo", 320, "Variante", "Médio", true],
  ["degolificada-decrepta", "Degolificada Decrépita", "Medo", 320, "Variante", "Médio", true],
  ["bandido", "Bandido", "Pessoa", 10, "Pessoa", "Médio", false],
  ["capanga", "Capanga", "Pessoa", 20, "Pessoa", "Médio", false],
  ["soldado-de-aluguel", "Soldado de Aluguel", "Pessoa", 40, "Pessoa", "Médio", false],
  ["assassino", "Assassino", "Pessoa", 80, "Pessoa", "Médio", false],
  ["comandante-mercenario", "Comandante Mercenário", "Pessoa", 120, "Pessoa", "Médio", false],
  ["iniciado", "Iniciado", "Pessoa", 20, "Pessoa", "Médio", false],
  ["investido", "Investido", "Pessoa", 40, "Pessoa", "Médio", false],
  ["lider-do-culto", "Líder do Culto", "Pessoa", 140, "Pessoa", "Médio", false],
  ["policial", "Policial", "Pessoa", 20, "Pessoa", "Médio", false],
  ["policial-de-elite", "Policial de Elite", "Pessoa", 60, "Pessoa", "Médio", false],
  ["chefe-de-policia", "Chefe de Polícia", "Pessoa", 100, "Pessoa", "Médio", false],
  ["cao-de-guarda", "Cão de Guarda", "Animal", 10, "Animal", "Médio", false],
  ["enxame-de-abelhas", "Enxame de Abelhas", "Animal", 10, "Animal (Enxame)", "Médio", false],
  ["enxame-de-ratos", "Enxame de Ratos", "Animal", 10, "Animal (Enxame)", "Médio", false],
  ["jacare", "Jacaré", "Animal", 40, "Animal", "Grande", false],
  ["javaporco", "Javaporco", "Animal", 20, "Animal", "Médio", false],
  ["onca-pintada", "Onça-Pintada", "Animal", 40, "Animal", "Médio", false],
  ["succuri", "Sucuri", "Animal", 40, "Animal", "Grande", false],
];

// elementos completos conforme a wiki da comunidade (ordemparanormal.fandom.com)
const WIKI_ELEMENTS: Record<string, string> = {
  "parasita-de-culpa": "Conhecimento, Morte, Sangue e Medo",
  "enpap-x": "Sangue e Conhecimento",
  "mascara-do-desespero": "Conhecimento e Medo",
  estrangeiro: "Transmissão",
  espreitador: "Conhecimento e Medo",
  degolificada: "Medo, Sangue, Conhecimento, Energia e Morte",
  infecticidio: "Energia e Sangue",
  sukkalgir: "Energia e Conhecimento",
  anfitriao: "Energia, Conhecimento e Medo",
  viajante: "Energia, Conhecimento e Medo",
  ciborgue: "Energia, Sangue e Medo",
  aracnasita: "Morte e Medo",
  "carnical-preto-da-morte": "Morte e Conhecimento",
  "ceifador-espiral": "Morte e Medo",
  "deus-da-morte": "Morte, Conhecimento e Medo",
  nidere: "Morte, Sangue e Medo",
  escutado: "Morte, Energia e Medo",
  succ: "Morte e Energia",
};

export function tierFromVd(vd: number): Tier {
  if (vd <= 40) return "Baixa";
  if (vd <= 160) return "Média";
  if (vd <= 300) return "Alta";
  return "Chefe";
}

// estimativas a partir do VD oficial
function statsFromVd(vd: number) {
  const dice = 1 + Math.floor(vd / 60);
  const die = vd < 200 ? 8 : vd < 340 ? 10 : 12;
  const bonus = Math.floor(vd / 40);
  return {
    pv: Math.round(10 + vd * 1.1),
    defesa: 12 + Math.round(vd / 25),
    treino: vd <= 40 ? 5 : vd <= 160 ? 10 : 15,
    bonusAttr: Math.min(3, Math.floor(vd / 100)),
    dano: `${dice}d${die}${bonus ? `+${bonus}` : ""}`,
  };
}

// Numeros do Livro de Regras versao beta 0.2 (enviado pelo mestre). So as
// ameacas que aparecem nele; o VD exibido segue o indice do livro final e a
// ficha avisa que os numeros sao da versao beta. Habilidades so com nome e um
// resumo proprio da mecanica.
type OfficialStats = Pick<BestiaryMonster, "pv" | "defesa" | "atributos" | "pericias" | "ataques" | "habilidades" | "deslocamento"> & { vdBeta: number };

const RESIST_SANGUE = { nome: "Resistências", desc: "Resistência 5 a balístico, corte, impacto, perfuração e Sangue. Vulnerável a Morte (dano dobrado)." };

const OFFICIAL_BETA: Record<string, OfficialStats> = {
  "zumbi-de-sangue": {
    vdBeta: 10,
    pv: 45,
    defesa: 17,
    atributos: { agilidade: 2, forca: 2, intelecto: 0, presenca: 1, vigor: 1 },
    pericias: { Iniciativa: 5, "Percepção": 10, Fortitude: 5, Reflexos: 5, Vontade: 5, Luta: 5 },
    ataques: [{ nome: "Duas garras", pericia: "Luta", dano: "2d6+5", critico: "x2", alcance: "Adjacente" }],
    habilidades: [
      { nome: "Presença Perturbadora", desc: "2d6 de dano mental, DT 12; quem tem NEX 10% ou mais é imune.", dado: "2d6" },
      RESIST_SANGUE,
      { nome: "Percepção Sensorial", desc: "Cego, sente o ambiente pelo movimento do ar; imune a condições de sentidos." },
    ],
    deslocamento: "9m",
  },
  "aberracao-de-carne": {
    vdBeta: 40,
    pv: 70,
    defesa: 20,
    atributos: { agilidade: 2, forca: 3, intelecto: 0, presenca: 1, vigor: 3 },
    pericias: { Iniciativa: 0, "Percepção": 5, Fortitude: 10, Reflexos: 0, Vontade: 0, Luta: 10 },
    ataques: [{ nome: "Duas pancadas", pericia: "Luta", dano: "2d8+6", critico: "x2", alcance: "Adjacente" }],
    habilidades: [
      { nome: "Presença Perturbadora", desc: "3d6 de dano mental, DT 15; quem tem NEX 15% ou mais é imune.", dado: "3d6" },
      RESIST_SANGUE,
      { nome: "Agarrão (Livre)", desc: "Ao acertar uma pancada, pode agarrar o alvo." },
      { nome: "Abocanhar (Movimento)", desc: "Morde quem estiver agarrado: 3d6 de dano de Sangue (Fortitude DT 15 reduz à metade).", dado: "3d6" },
    ],
    deslocamento: "9m",
  },
  "zumbi-de-sangue-bestial": {
    vdBeta: 80,
    pv: 112,
    defesa: 15,
    atributos: { agilidade: 3, forca: 3, intelecto: 0, presenca: 1, vigor: 3 },
    pericias: { Iniciativa: 10, "Percepção": 5, Fortitude: 5, Reflexos: 5, Vontade: 5, Luta: 10 },
    ataques: [
      { nome: "Mordida de sangue", pericia: "Luta", dano: "2d10+4 (Sangue)", critico: "x2", alcance: "Adjacente" },
      { nome: "Duas garras de sangue", pericia: "Luta", dano: "2d8+2 (Sangue)", critico: "x2", alcance: "Adjacente" },
    ],
    habilidades: [
      { nome: "Presença Perturbadora", desc: "5d6 de dano mental, DT 15; quem tem NEX 20% ou mais é imune.", dado: "5d6" },
      RESIST_SANGUE,
      { nome: "Furtivo e Letal", desc: "Causa dano extra ao atacar um alvo desprevenido." },
      { nome: "Instinto Predatório", desc: "Persegue com vantagem quem está ferido." },
      { nome: "Percepção Sensorial", desc: "Cego, sente o ambiente pelo movimento do ar; imune a condições de sentidos." },
    ],
    deslocamento: "9m",
  },
  "enpap-x": {
    vdBeta: 80,
    pv: 245,
    defesa: 22,
    atributos: { agilidade: 3, forca: 3, intelecto: 0, presenca: 1, vigor: 3 },
    pericias: { Iniciativa: 5, "Percepção": 10, Fortitude: 15, Reflexos: 10, Vontade: 10, Luta: 15 },
    ataques: [{ nome: "Duas correntes", pericia: "Luta", dano: "3d6 (Sangue)", critico: "x2", alcance: "Curto" }],
    habilidades: [
      { nome: "Presença Perturbadora", desc: "10d6 de dano mental, DT 20; quem tem NEX 45% ou mais é imune.", dado: "10d6" },
      RESIST_SANGUE,
      { nome: "Acorrentar (Livre)", desc: "Ao acertar com as correntes, prende o alvo e o estrangula: 2d6 de Sangue por rodada.", dado: "2d6" },
      { nome: "Força Desencadeada (Reação)", desc: "Acertos críticos aumentam o dano das próximas rolagens no turno." },
      { nome: "Crescer (Reação)", desc: "Ao chegar a 0 PV, recupera todos os PV e fica mais forte (até o limite descrito no livro)." },
      { nome: "Marcas do Terror (Movimento)", desc: "Marcas brilham: 2d6 de dano mental (Vontade DT 15 reduz à metade).", dado: "2d6" },
    ],
    deslocamento: "12m",
  },
};

export const ORDEM_BESTIARY: BestiaryMonster[] = ORDEM_THREATS.map(([id, nome, kitName, vd, tipo, tamanho, hasImage, credito]) => {
  const kit = KITS[kitName];
  const t = statsFromVd(vd);
  const tier = tierFromVd(vd);
  const atributos = Object.fromEntries(
    Object.entries(kit.atributos).map(([k, v]) => [k, Math.min(6, v + (v >= 2 ? t.bonusAttr : 0))]),
  ) as BestiaryMonster["atributos"];
  const pericias = Object.fromEntries(kit.pericias.map((nomePericia, i) => [nomePericia, i === 0 && vd > 300 ? t.treino + 5 : t.treino]));
  pericias[kit.ataque.pericia] = Math.max(pericias[kit.ataque.pericia] ?? 0, t.treino);
  const elementos = WIKI_ELEMENTS[id] ?? (id.startsWith("degolificada") ? WIKI_ELEMENTS.degolificada : kitName === "Pessoa" || kitName === "Animal" ? "" : kitName);
  const swarm = tipo.includes("Enxame");
  const reliquia = tipo === "Relíquia";
  const habilidades = [
    ...(kitName === "Animal" && swarm ? [{ nome: "Enxame", desc: "Ocupa o espaço dos alvos; sofre metade do dano de ataques que não sejam em área." }] : [kit.habilidade]),
    ...(reliquia ? [{ nome: "Relíquia", desc: "Entidade ligada a um objeto. Destruir ou selar a relíquia é o caminho para vencê-la." }] : []),
    ...(vd > 300 ? [{ nome: "Ameaça máxima", desc: "Age duas vezes por rodada, em pontos diferentes da iniciativa." }] : []),
  ];
  const tipoLabel = elementos ? `${tipo} de ${elementos}` : tipo;
  return {
    id: `op-${id}`,
    nome,
    tipo: tipoLabel,
    ameaca: tier,
    resumo: `VD ${vd} · ${tipo} · ${tamanho}${elementos ? ` · ${elementos}` : ""}. PV, Defesa e dano estimados pelo VD: ajuste pela ficha oficial.`,
    pv: t.pv,
    defesa: t.defesa,
    atributos,
    pericias,
    ataques: [{ nome: kit.ataque.nome, pericia: kit.ataque.pericia, dano: `${t.dano} (${kit.ataque.tipo})`, critico: vd <= 40 ? "x2" : "19/x2", alcance: kit.ataque.alcance }],
    habilidades,
    art: { shape: swarm ? "swarm" : nome === "Jacaré" || nome === "Sucuri" ? "crawler" : reliquia ? "humanoid" : kit.shape, skin: "#120c14", glow: kit.glow, eyes: swarm ? 9 : reliquia ? 2 : kitName === "Animal" ? 2 : 0 },
    image: hasImage ? `/bestiario/${id}.webp` : undefined,
    elemento: kitName === "Pessoa" ? "Pessoas" : kitName === "Animal" ? "Animais" : kitName,
    provisorio: true,
    credito,
    vd,
    tamanho,
    tokenSize: SIZE_TOKEN[tamanho] ?? 1,
  };
}).map((monster) => {
  const official = OFFICIAL_BETA[monster.id.replace(/^op-/, "")];
  if (!official) return monster;
  const { vdBeta, ...stats } = official;
  return {
    ...monster,
    ...stats,
    resumo: `VD ${monster.vd} (VD ${vdBeta} na versão beta) · ${monster.tamanho}. Números do Livro de Regras versão beta 0.2.`,
    provisorio: false,
    fonte: "Livro de Regras v0.2 (beta)",
  };
});

export const BESTIARY_ALL: BestiaryMonster[] = [...ORDEM_BESTIARY, ...BESTIARY];

export const ELEMENT_GLOW: Record<string, string> = Object.fromEntries(Object.entries(KITS).map(([k, v]) => [k, v.glow]));

/** imagem da criatura: arte enviada (Ordem) ou a arte gerada em SVG */
export function monsterImage(monster: BestiaryMonster): string {
  return monster.image ?? monsterArtUrl(monster.art);
}
