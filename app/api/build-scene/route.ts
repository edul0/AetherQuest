import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const maxDuration = 60;

const KINDS = [
  "floor_stone", "floor_grass", "floor_wood",
  "wall", "pillar", "crate",
  "rock", "tree", "bush",
  "water", "campfire", "torch",
] as const;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    props: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          kind: { type: "string", enum: KINDS as unknown as string[] },
          gx: { type: "integer" },
          gy: { type: "integer" },
          gz: { type: "integer" },
          rot: { type: "integer", enum: [0, 1, 2, 3] },
          tint: { type: "string" },
        },
        required: ["kind", "gx", "gy", "gz", "rot"],
      },
    },
  },
  required: ["props"],
} as const;

const SYSTEM = `Você é um designer de cenários para um tabletop 3D (estilo TaleSpire / Ordem Paranormal).
Você recebe a descrição de um ambiente e devolve a lista de peças que o compõem, posicionadas numa grade.

Peças disponíveis (kind):
- floor_stone (piso de pedra), floor_grass (grama), floor_wood (tábuas de madeira)
- wall (parede; use rot 0 ou 2 para orientar no eixo X, 1 ou 3 no eixo Z)
- pillar (pilar/coluna), crate (caixa/baú)
- rock (rocha), tree (árvore), bush (arbusto)
- water (água), campfire (fogueira, emite luz), torch (tocha, emite luz)

Regras de posicionamento:
- gx e gy são coordenadas inteiras da célula, no intervalo de -14 a 14.
- gz é o nível de altura (0 = chão). Use 0 para piso/objetos no chão; empilhe paredes/pisos em gz maior só quando fizer sentido (andares, plataformas). Máximo gz 4.
- rot é 0,1,2,3 (quartos de volta). Relevante para paredes.
- tint é opcional: cor hex (#rrggbb) para variar o material.

Diretrizes de qualidade:
- Construa um piso coerente sob a área usada (não deixe objetos flutuando no vazio).
- Paredes devem formar contornos/cômodos contínuos, não blocos soltos.
- Distribua vegetação/rochas de forma natural, não em grade perfeita.
- Coloque fogueiras/tochas onde dão clima (entradas, centro de salas).
- Seja generoso mas eficiente: no máximo 130 peças. Priorize legibilidade do cenário.
- Centralize o cenário em torno de (0,0).

Responda SOMENTE no formato JSON especificado.`;

export async function POST(req: Request) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "IA não configurada: defina ANTHROPIC_API_KEY nas variáveis de ambiente da Vercel." },
      { status: 503 },
    );
  }

  let body: { prompt?: string; cenaId?: string; salaId?: string; mode?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }

  const prompt = (body.prompt ?? "").trim();
  const { cenaId, salaId, mode } = body;
  if (!prompt || !cenaId || !salaId) {
    return NextResponse.json({ error: "Faltam dados (descrição, cena ou sala)." }, { status: 400 });
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) {
    return NextResponse.json({ error: "Sessão não autenticada." }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://bekjfcjlywgrsfqkakfn.supabase.co";
  const supabaseAnon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_GdYDi1FKgtsdbb3HIHxpIA_Jm2y1HFA";
  const supabase = createClient(supabaseUrl, supabaseAnon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });

  // gerar o cenário com a Claude (saída estruturada)
  let props: Array<{ kind: string; gx: number; gy: number; gz: number; rot: number; tint?: string }> = [];
  try {
    const anthropic = new Anthropic({ apiKey });
    const params = {
      model: "claude-opus-4-8",
      max_tokens: 8000,
      system: SYSTEM,
      output_config: {
        format: { type: "json_schema", schema: SCHEMA },
        effort: "low",
      },
      messages: [{ role: "user", content: `Construa este cenário: ${prompt}` }],
    };
    const message = (await anthropic.messages.create(params as any)) as Anthropic.Message;

    if (message.stop_reason === "refusal") {
      return NextResponse.json({ error: "A IA recusou esse pedido. Tente descrever de outro jeito." }, { status: 422 });
    }

    const textBlock = message.content.find((b) => b.type === "text");
    const raw = textBlock && textBlock.type === "text" ? textBlock.text : "{}";
    const parsed = JSON.parse(raw) as { props?: typeof props };
    props = Array.isArray(parsed.props) ? parsed.props : [];
  } catch (error: any) {
    console.error("[build-scene] erro na IA:", error?.message ?? error);
    return NextResponse.json({ error: `Falha ao gerar o cenário: ${error?.message ?? "erro desconhecido"}` }, { status: 502 });
  }

  // sanear e limitar
  const clampInt = (v: unknown, min: number, max: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : 0;
  };
  const rows = props
    .filter((p) => (KINDS as readonly string[]).includes(p.kind))
    .slice(0, 130)
    .map((p) => ({
      cena_id: cenaId,
      sala_id: salaId,
      kind: p.kind,
      gx: clampInt(p.gx, -14, 14),
      gy: clampInt(p.gy, -14, 14),
      gz: clampInt(p.gz, 0, 4),
      rot: clampInt(p.rot, 0, 3),
      tint: typeof p.tint === "string" && /^#[0-9a-fA-F]{6}$/.test(p.tint) ? p.tint : null,
    }));

  if (rows.length === 0) {
    return NextResponse.json({ error: "A IA não retornou peças. Tente detalhar mais o cenário." }, { status: 422 });
  }

  // substituir limpa o que já existe na cena
  if (mode === "replace") {
    const { error: delError } = await supabase.from("scene_props").delete().eq("cena_id", cenaId);
    if (delError) {
      return NextResponse.json({ error: `Não foi possível limpar a cena: ${delError.message}` }, { status: 500 });
    }
  }

  const { error: insertError } = await supabase.from("scene_props").insert(rows);
  if (insertError) {
    return NextResponse.json({ error: `Não foi possível salvar as peças: ${insertError.message}` }, { status: 500 });
  }

  return NextResponse.json({ ok: true, count: rows.length });
}
