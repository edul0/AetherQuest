import { BESTIARY_ALL, type BestiaryMonster } from "@/src/lib/bestiary";
import { ROTEIRO_TIPO, type Adventure } from "@/src/lib/adventures/types";
import { supabase, withFreshSession } from "@/src/lib/supabase";

// o tabuleiro encaixa o mapa cobrindo uma area de 1600 x 900; o que passa sobra igual dos dois lados
const BOARD = { width: 1600, height: 900 };

function boardPoint(u: number, v: number, map: { width: number; height: number }) {
  const scale = Math.max(BOARD.width / map.width, BOARD.height / map.height);
  const w = map.width * scale;
  const h = map.height * scale;
  return { x: Math.round((BOARD.width - w) / 2 + u * w), y: Math.round((BOARD.height - h) / 2 + v * h) };
}

async function mapSize(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return { width: img.naturalWidth, height: img.naturalHeight };
}

type FichaPayload = Record<string, any> & { dados: Record<string, any> };

/** Cria a sessao inteira. Se algo falhar no meio, apaga o que ja tinha criado. */
export async function criarAventura(
  aventura: Adventure,
  userId: string,
  montarCriatura: (salaId: string, nome: string, modelo: BestiaryMonster | null) => FichaPayload,
): Promise<{ id: string; nome: string }> {
  const insert = async (table: string, rows: Array<Record<string, unknown>>) => {
    const { data, error } = await withFreshSession(() => supabase.from(table).insert(rows).select());
    if (error || !data?.length) throw new Error(`${table}: ${error?.message ?? "o banco não devolveu os dados"}`);
    return data as Array<Record<string, any>>;
  };

  const map = await mapSize(aventura.cena.mapa);
  const [sala] = await insert("salas", [{ nome: aventura.titulo, user_id: userId }]);
  const fichaIds: string[] = [];
  try {
    const { error: memberError } = await supabase.from("sala_membros").upsert([{ sala_id: sala.id, role: "mestre" }], { onConflict: "sala_id,user_id" });
    if (memberError) console.warn("[aventura] sala_membros:", memberError.message);

    const [cena] = await insert("cenas", [
      { sala_id: sala.id, nome: aventura.cena.nome, mapa_url: aventura.cena.mapa, grid_size: aventura.cena.gridSize, grid_opacity: 0.06, show_grid: true, snap_to_grid: true, ambiance: aventura.cena.ambiance, darkness: false },
    ]);

    for (const criatura of aventura.criaturas) {
      const modelo = BESTIARY_ALL.find((entry) => entry.id === criatura.modelo) ?? null;
      const payload = montarCriatura(sala.id, criatura.nome, modelo);
      payload.dados = { ...payload.dados, gostos: criatura.nota, status: { ...payload.dados.status, vida: { atual: criatura.pv, max: criatura.pv } } };
      const [ficha] = await insert("fichas", [payload]);
      fichaIds.push(ficha.id);
      await insert("tokens", [
        { cena_id: cena.id, sala: sala.id, ficha_id: ficha.id, nome: criatura.nome, ...boardPoint(criatura.u, criatura.v, map), cor: modelo?.art.glow ?? "#d7b46a", visible_to_players: false },
      ]);
    }

    // o roteiro vai por ultimo na lista e nunca e liberado
    const arquivos = await insert("handouts", [
      ...aventura.arquivos.map((a) => ({ sala_id: sala.id, cena_id: null, titulo: a.titulo, tipo: a.tipo, content: a.texto, uv_text: a.uv ?? null, visible_to_players: Boolean(a.visivel) })),
      { sala_id: sala.id, cena_id: null, titulo: "Roteiro do mestre", tipo: ROTEIRO_TIPO, content: aventura.roteiro, uv_text: null, visible_to_players: false },
    ]);
    const presos = aventura.arquivos.filter((a) => a.u !== undefined && a.v !== undefined);
    await insert(
      "map_items",
      presos.map((a) => ({
        sala_id: sala.id,
        cena_id: cena.id,
        nome: a.titulo,
        tipo: "handout",
        ...boardPoint(a.u!, a.v!, map),
        width: 80,
        height: 80,
        payload: { handout_id: arquivos.find((h) => h.titulo === a.titulo)?.id },
        visible_to_players: Boolean(a.visivel),
      })),
    );
    return { id: sala.id, nome: sala.nome };
  } catch (error) {
    if (fichaIds.length) await supabase.from("fichas").delete().in("id", fichaIds);
    await supabase.from("salas").delete().eq("id", sala.id);
    throw error;
  }
}
