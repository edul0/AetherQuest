import type { AmbiancePreset } from "@/src/lib/types";

export type Adventure = {
  id: string;
  titulo: string;
  chamada: string;
  cena: { nome: string; mapa: string; ambiance: AmbiancePreset; gridSize: number };
  /** modelo: id no bestiario; entram escondidas dos jogadores */
  criaturas: Array<{ modelo: string; nome: string; u: number; v: number; pv: number; nota: string }>;
  /** com u/v, o papel ja fica preso no mapa (o jogador so ve depois de liberado) */
  arquivos: Array<{ titulo: string; tipo: string; texto: string; uv?: string; visivel?: boolean; u?: number; v?: number }>;
  roteiro: string;
};

/** Arquivo do mestre com o roteiro: nunca pode ser mostrado aos jogadores. */
export const ROTEIRO_TIPO = "roteiro";
