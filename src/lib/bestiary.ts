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
