import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const maxDuration = 60;

const KINDS = [
  "floor_stone", "floor_grass", "floor_wood",
  "wall", "pillar", "crate",
  "rock", "tree", "bush",
  "water", "campfire", "torch",
] as const;

// Esquema de saída estruturada do Gemini (subconjunto OpenAPI; tipos em maiúsculas)
const SCHEMA = {
  type: "OBJECT",
  properties: {
    props: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          kind: { type: "STRING", enum: KINDS as unknown as string[] },
          gx: { type: "INTEGER" },
          gy: { type: "INTEGER" },
          gz: { type: "INTEGER" },
          rot: { type: "INTEGER" },
          tint: { type: "STRING" },
        },
        required: ["kind", "gx", "gy", "gz", "rot"],
      },
    },
  },
  required: ["props"],
};

const SYSTEM = `Você é um designer de cenários para um tabletop 3D (estilo TaleSpire / Ordem Paranormal).
Recebe a descrição de um ambiente e devolve a lista de peças que o compõem, posicionadas numa grade.

Peças disponíveis (kind):
- floor_stone (piso de pedra), floor_grass (grama), floor_wood (tábuas de madeira)
- wall (parede; rot 0/2 orienta no eixo X, 1/3 no eixo Z)
- pillar (pilar), crate (caixa/baú)
- rock (rocha), tree (árvore), bush (arbusto)
- water (água), campfire (fogueira, emite luz), torch (tocha, emite luz)

Posicionamento:
- gx, gy: célula inteira, intervalo -14 a 14.
- gz: nível de altura (0 = chão). Use 0 para piso e objetos no chão; empilhe (gz maior) só para andares/plataformas. Máx gz 4.
- rot: 0,1,2,3 (quartos de volta), relevante para paredes.
- tint: opcional, cor hex #rrggbb para variar o material.

Qualidade:
- Coloque piso coerente sob a área usada (nada flutuando no vazio).
- Paredes formam contornos/cômodos contínuos, não blocos soltos.
- Vegetação e rochas distribuídas de forma natural (não em grade perfeita).
- Fogueiras/tochas onde dão clima (entradas, centro de salas).
- No máximo 130 peças; priorize legibilidade. Centralize em (0,0).`;

export async function POST(req: Request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "IA não configurada: defina GEMINI_API_KEY nas variáveis de ambiente." },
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

  // gerar o cenário com o Gemini (saída estruturada em JSON)
  let props: Array<{ kind: string; gx: number; gy: number; gz: number; rot: number; tint?: string }> = [];
  try {
    // tenta vários modelos: nomes/cotas do free tier variam por conta e região
    const candidates = [
      process.env.GEMINI_MODEL,
      "gemini-2.0-flash",
      "gemini-2.0-flash-001",
      "gemini-flash-latest",
      "gemini-1.5-flash",
      "gemini-1.5-flash-latest",
    ].filter((m): m is string => Boolean(m));

    const reqBody = JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: "user", parts: [{ text: `Construa este cenário: ${prompt}` }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: SCHEMA,
        maxOutputTokens: 8192,
        temperature: 0.8,
      },
    });

    let data: any = null;
    let lastErr = "";
    let lastStatus = 0;
    for (const model of candidates) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: reqBody,
      });
      if (res.ok) {
        data = await res.json();
        break;
      }
      lastStatus = res.status;
      try {
        const errJson = await res.json();
        lastErr = errJson?.error?.message || JSON.stringify(errJson).slice(0, 300);
      } catch {
        lastErr = (await res.text().catch(() => "")).slice(0, 300);
      }
      console.error(`[build-scene] Gemini ${model} -> HTTP ${res.status}: ${lastErr}`);
      if (res.status === 403) break; // chave sem permissão: trocar modelo não resolve
    }

    if (!data) {
      const friendly =
        lastStatus === 403
          ? `Chave do Gemini sem permissão. Detalhe do Google: ${lastErr}`
          : lastStatus === 429
            ? `Cota do Gemini indisponível nesse projeto/modelo. Detalhe do Google: ${lastErr}`
            : `Falha na IA (HTTP ${lastStatus || "?"}). Detalhe: ${lastErr}`;
      return NextResponse.json({ error: friendly }, { status: 502 });
    }

    const blocked = data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason === "SAFETY";
    if (blocked) {
      return NextResponse.json({ error: "A IA recusou esse pedido. Descreva de outro jeito." }, { status: 422 });
    }
    const text: string = data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text ?? "").join("") ?? "{}";
    const parsed = JSON.parse(text) as { props?: typeof props };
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
