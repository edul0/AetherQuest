"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, Grid, Sky, Billboard } from "@react-three/drei";
import * as THREE from "three";
import { Boxes, Eraser, Hand, Trees, Flame, Layers, Wand2, Loader2, X } from "lucide-react";
import { supabase, withFreshSession } from "@/src/lib/supabase";
import { useTokenFichaSync } from "@/src/lib/hooks/useTokenFichaSync";
import type { FichaVTTSnapshot, Token } from "@/src/lib/types";

type SceneProp = { id: string; kind: PropKind; gx: number; gy: number; gz: number; rot: number; tint?: string | null };

type PropKind =
  | "floor_stone" | "floor_grass" | "floor_wood"
  | "wall" | "pillar" | "crate"
  | "rock" | "tree" | "bush"
  | "water" | "campfire" | "torch";

const CELL = 70; // px do mundo 2D por célula (mantém tokens em sincronia com o 2D)

const KIT: Array<{ kind: PropKind; label: string }> = [
  { kind: "floor_stone", label: "Piso" },
  { kind: "floor_grass", label: "Grama" },
  { kind: "floor_wood", label: "Tábua" },
  { kind: "wall", label: "Parede" },
  { kind: "pillar", label: "Pilar" },
  { kind: "crate", label: "Caixa" },
  { kind: "rock", label: "Pedra" },
  { kind: "tree", label: "Árvore" },
  { kind: "bush", label: "Arbusto" },
  { kind: "water", label: "Água" },
  { kind: "campfire", label: "Fogueira" },
  { kind: "torch", label: "Tocha" },
];

// ── peças do kit (primitivas) ──────────────────────────────────────────
function PropMesh({ prop, onClick }: { prop: SceneProp; onClick?: (e: ThreeEvent<MouseEvent>) => void }) {
  const x = prop.gx + 0.5;
  const z = prop.gy + 0.5;
  const y = prop.gz;
  const rotY = (prop.rot ?? 0) * (Math.PI / 2);
  const tint = prop.tint || undefined;

  const body = (() => {
    switch (prop.kind) {
      case "floor_stone":
        return <mesh position={[0, 0.06, 0]}><boxGeometry args={[1, 0.12, 1]} /><meshStandardMaterial color={tint || "#6b7280"} roughness={0.95} /></mesh>;
      case "floor_grass":
        return <mesh position={[0, 0.06, 0]}><boxGeometry args={[1, 0.12, 1]} /><meshStandardMaterial color={tint || "#4f7a4a"} roughness={1} /></mesh>;
      case "floor_wood":
        return <mesh position={[0, 0.06, 0]}><boxGeometry args={[1, 0.12, 1]} /><meshStandardMaterial color={tint || "#7a5230"} roughness={0.85} /></mesh>;
      case "wall":
        return <mesh position={[0, 0.65, 0]}><boxGeometry args={[1, 1.3, 0.22]} /><meshStandardMaterial color={tint || "#8a8f99"} roughness={0.9} /></mesh>;
      case "pillar":
        return <mesh position={[0, 0.7, 0]}><cylinderGeometry args={[0.18, 0.22, 1.4, 12]} /><meshStandardMaterial color={tint || "#9aa0aa"} roughness={0.9} /></mesh>;
      case "crate":
        return <mesh position={[0, 0.4, 0]}><boxGeometry args={[0.78, 0.78, 0.78]} /><meshStandardMaterial color={tint || "#8a5a2b"} roughness={0.8} /></mesh>;
      case "rock":
        return <mesh position={[0, 0.32, 0]} rotation={[0.3, 0.6, 0]}><dodecahedronGeometry args={[0.42, 0]} /><meshStandardMaterial color={tint || "#777d86"} roughness={1} flatShading /></mesh>;
      case "tree":
        return (
          <group>
            <mesh position={[0, 0.45, 0]}><cylinderGeometry args={[0.12, 0.16, 0.9, 8]} /><meshStandardMaterial color="#6b4a2b" roughness={1} /></mesh>
            <mesh position={[0, 1.15, 0]}><coneGeometry args={[0.55, 1.0, 9]} /><meshStandardMaterial color={tint || "#3f6b46"} roughness={1} flatShading /></mesh>
            <mesh position={[0, 1.6, 0]}><coneGeometry args={[0.4, 0.8, 9]} /><meshStandardMaterial color={tint || "#48794f"} roughness={1} flatShading /></mesh>
          </group>
        );
      case "bush":
        return <mesh position={[0, 0.3, 0]}><sphereGeometry args={[0.38, 10, 8]} /><meshStandardMaterial color={tint || "#3f6b46"} roughness={1} flatShading /></mesh>;
      case "water":
        return <mesh position={[0, 0.08, 0]}><boxGeometry args={[1, 0.1, 1]} /><meshStandardMaterial color={tint || "#2f6f9e"} transparent opacity={0.72} roughness={0.2} metalness={0.1} /></mesh>;
      case "campfire":
        return (
          <group>
            <mesh position={[0, 0.1, 0]} rotation={[0, 0.6, 0]}><cylinderGeometry args={[0.06, 0.06, 0.7, 6]} /><meshStandardMaterial color="#5b3a1e" /></mesh>
            <mesh position={[0, 0.1, 0]} rotation={[0, -0.5, 0]}><cylinderGeometry args={[0.06, 0.06, 0.7, 6]} /><meshStandardMaterial color="#4a2f18" /></mesh>
            <mesh position={[0, 0.38, 0]}><coneGeometry args={[0.22, 0.5, 7]} /><meshStandardMaterial color="#ff8a2a" emissive="#ff6a1a" emissiveIntensity={1.4} /></mesh>
            <pointLight position={[0, 0.6, 0]} color="#ff8a3a" intensity={6} distance={6} decay={2} />
          </group>
        );
      case "torch":
        return (
          <group>
            <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.05, 0.06, 1.0, 6]} /><meshStandardMaterial color="#5b3a1e" /></mesh>
            <mesh position={[0, 1.05, 0]}><sphereGeometry args={[0.13, 8, 8]} /><meshStandardMaterial color="#ffb454" emissive="#ff7a1a" emissiveIntensity={1.6} /></mesh>
            <pointLight position={[0, 1.1, 0]} color="#ffa64a" intensity={4} distance={5} decay={2} />
          </group>
        );
      default:
        return null;
    }
  })();

  return (
    <group position={[x, y, z]} rotation={[0, rotY, 0]} onClick={onClick}>
      {body}
    </group>
  );
}

// ── standee 2D do personagem (billboard) ───────────────────────────────
function useImageTexture(url?: string) {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    if (!url) { setTex(null); return; }
    let alive = true;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    loader.load(url, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      if (alive) setTex(t); else t.dispose();
    });
    return () => { alive = false; };
  }, [url]);
  return tex;
}

function Standee({
  token, ficha, selected, onSelect,
}: {
  token: Token;
  ficha: FichaVTTSnapshot | null;
  selected: boolean;
  onSelect: (t: Token) => void;
}) {
  const url =
    ficha?.dados?.token_images?.side ||
    ficha?.dados?.token_images?.portrait ||
    token.avatar_url ||
    ficha?.avatar_url ||
    ficha?.dados?.avatar_url ||
    "";
  const tex = useImageTexture(url || undefined);
  const gx = Math.round(token.x / CELL);
  const gy = Math.round(token.y / CELL);
  const x = gx + 0.5;
  const z = gy + 0.5;
  const img = tex?.image as { width?: number; height?: number } | undefined;
  const aspect = img ? (img.width || 1) / (img.height || 1) : 0.62;
  const h = 1.5;
  const w = h * aspect;
  const name = ficha?.nome_personagem || token.nome || "Entidade";
  const color = token.cor || "#8ab8ff";

  return (
    <group position={[x, 0, z]} onClick={(e) => { e.stopPropagation(); onSelect(token); }}>
      {/* sombra de contato */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.42, 20]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.34} />
      </mesh>
      {/* base/anel no chão */}
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.34, 0.42, 24]} />
        <meshBasicMaterial color={selected ? "#8ab8ff" : color} transparent opacity={selected ? 0.95 : 0.6} side={THREE.DoubleSide} />
      </mesh>
      <Billboard position={[0, h / 2 + 0.05, 0]}>
        {tex ? (
          <mesh>
            <planeGeometry args={[w, h]} />
            <meshBasicMaterial map={tex} transparent alphaTest={0.12} side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
        ) : (
          <mesh>
            <planeGeometry args={[0.9, h]} />
            <meshBasicMaterial color={color} transparent opacity={0.92} side={THREE.DoubleSide} />
          </mesh>
        )}
      </Billboard>
    </group>
  );
}

// ── chão de construção (raycast para posicionar) ───────────────────────
function BuildGround({ onPlace, onHover }: { onPlace: (gx: number, gy: number) => void; onHover: (c: { gx: number; gy: number } | null) => void }) {
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, 0, 0]}
      onPointerMove={(e) => { e.stopPropagation(); onHover({ gx: Math.floor(e.point.x), gy: Math.floor(e.point.z) }); }}
      onPointerOut={() => onHover(null)}
      onClick={(e) => { e.stopPropagation(); onPlace(Math.floor(e.point.x), Math.floor(e.point.z)); }}
    >
      <planeGeometry args={[200, 200]} />
      <meshStandardMaterial color="#10151f" roughness={1} />
    </mesh>
  );
}

function SceneContents({
  props, tokens, fichasMap, tool, level, selectedTokenId,
  onPlace, onErase, onSelectToken,
}: {
  props: SceneProp[];
  tokens: Token[];
  fichasMap: Record<string, FichaVTTSnapshot>;
  tool: string;
  level: number;
  selectedTokenId: string | null;
  onPlace: (gx: number, gy: number) => void;
  onErase: (id: string) => void;
  onSelectToken: (t: Token) => void;
}) {
  const [hover, setHover] = useState<{ gx: number; gy: number } | null>(null);
  const building = tool !== "select" && tool !== "erase";

  return (
    <>
      <color attach="background" args={["#0a0e16"]} />
      <fog attach="fog" args={["#0a0e16", 26, 70]} />
      <Sky sunPosition={[12, 18, 8]} turbidity={8} rayleigh={1.2} mieCoefficient={0.02} inclination={0.52} />
      <hemisphereLight args={["#cfe0ff", "#1a2030", 0.7]} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[14, 20, 8]} intensity={1.15} color="#fff3e0" />

      <Grid
        args={[200, 200]}
        cellSize={1}
        cellThickness={0.6}
        cellColor="#2c3850"
        sectionSize={5}
        sectionThickness={1}
        sectionColor="#46587a"
        fadeDistance={48}
        fadeStrength={1.2}
        position={[0, 0.02, 0]}
        infiniteGrid
      />

      <BuildGround onPlace={onPlace} onHover={setHover} />

      {props.map((p) => (
        <PropMesh key={p.id} prop={p} onClick={tool === "erase" ? (e) => { e.stopPropagation(); onErase(p.id); } : undefined} />
      ))}

      {tokens.map((t) => (
        <Standee key={t.id} token={t} ficha={t.ficha_id ? fichasMap[t.ficha_id] ?? null : null} selected={selectedTokenId === t.id} onSelect={onSelectToken} />
      ))}

      {/* fantasma da peça a posicionar */}
      {building && hover ? (
        <mesh position={[hover.gx + 0.5, level + 0.5, hover.gy + 0.5]}>
          <boxGeometry args={[1, 1, 1]} />
          <meshBasicMaterial color="#8ab8ff" transparent opacity={0.18} />
        </mesh>
      ) : null}

      <OrbitControls makeDefault enablePan minDistance={3} maxDistance={60} maxPolarAngle={Math.PI / 2.05} />
    </>
  );
}

interface Scene3DProps {
  cenaId: string;
  salaId: string;
  canEdit?: boolean;
  selectedTokenId: string | null;
  onSelectToken: (token: Token | null) => void;
  onTokensChange?: (tokens: Token[]) => void;
}

export default function Scene3D({ cenaId, salaId, canEdit = false, selectedTokenId, onSelectToken, onTokensChange }: Scene3DProps) {
  const [props, setProps] = useState<SceneProp[]>([]);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [tool, setTool] = useState<string>("select");
  const [level, setLevel] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState("");
  const [aiReplace, setAiReplace] = useState(true);

  const fichaIds = useMemo(() => tokens.map((t) => t.ficha_id).filter((id): id is string => Boolean(id)), [tokens]);
  const fichasMap = useTokenFichaSync(fichaIds);

  // props da cena (realtime)
  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data } = await withFreshSession<SceneProp[]>(() => supabase.from("scene_props").select("*").eq("cena_id", cenaId));
      if (active && data) setProps(data as SceneProp[]);
    };
    void load();
    const ch = supabase
      .channel(`scene_props_${cenaId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "scene_props", filter: `cena_id=eq.${cenaId}` }, (payload) => {
        if (payload.eventType === "INSERT") setProps((cur) => [...cur.filter((p) => p.id !== (payload.new as SceneProp).id), payload.new as SceneProp]);
        if (payload.eventType === "DELETE") setProps((cur) => cur.filter((p) => p.id !== (payload.old as { id: string }).id));
        if (payload.eventType === "UPDATE") setProps((cur) => cur.map((p) => (p.id === (payload.new as SceneProp).id ? (payload.new as SceneProp) : p)));
      })
      .subscribe();
    return () => { active = false; supabase.removeChannel(ch); };
  }, [cenaId]);

  // tokens da cena (realtime) — mesma fonte do 2D
  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data } = await withFreshSession<Token[]>(() => supabase.from("tokens").select("*").eq("cena_id", cenaId));
      if (active && data) setTokens(data as Token[]);
    };
    void load();
    const ch = supabase
      .channel(`scene3d_tokens_${cenaId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tokens", filter: `cena_id=eq.${cenaId}` }, (payload) => {
        if (payload.eventType === "INSERT") setTokens((cur) => [...cur.filter((t) => t.id !== payload.new.id), payload.new as Token]);
        if (payload.eventType === "UPDATE") setTokens((cur) => cur.map((t) => (t.id === payload.new.id ? (payload.new as Token) : t)));
        if (payload.eventType === "DELETE") setTokens((cur) => cur.filter((t) => t.id !== payload.old.id));
      })
      .subscribe();
    return () => { active = false; supabase.removeChannel(ch); };
  }, [cenaId]);

  useEffect(() => onTokensChange?.(tokens), [onTokensChange, tokens]);

  const placeOrMove = async (gx: number, gy: number) => {
    if (tool === "select") {
      // mover o token selecionado para a célula
      if (!selectedTokenId) return;
      setTokens((cur) => cur.map((t) => (t.id === selectedTokenId ? { ...t, x: gx * CELL, y: gy * CELL } : t)));
      await withFreshSession(() => supabase.from("tokens").update({ x: gx * CELL, y: gy * CELL }).eq("id", selectedTokenId));
      return;
    }
    if (tool === "erase") return;
    // posiciona peça do kit
    const { error } = await withFreshSession(() =>
      supabase.from("scene_props").insert([{ cena_id: cenaId, sala_id: salaId, kind: tool, gx, gy, gz: level, rot: 0 }]),
    );
    if (error) console.error("[Scene3D] erro ao posicionar peça:", error.message);
  };

  const erase = async (id: string) => {
    setProps((cur) => cur.filter((p) => p.id !== id));
    await withFreshSession(() => supabase.from("scene_props").delete().eq("id", id));
  };

  const buildWithAI = async () => {
    const prompt = aiPrompt.trim();
    if (!prompt || aiBusy) return;
    setAiBusy(true);
    setAiMsg("Construindo o cenário...");
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) { setAiMsg("Faça login novamente."); setAiBusy(false); return; }
      const res = await fetch("/api/build-scene", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ prompt, cenaId, salaId, mode: aiReplace ? "replace" : "add" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAiMsg(json?.error || "Não foi possível construir o cenário.");
      } else {
        setAiMsg(`Cenário pronto: ${json.count} peças.`);
        setAiPrompt("");
        if (aiReplace) setProps([]); // o realtime traz as novas peças
      }
    } catch (error: any) {
      setAiMsg(`Erro: ${error?.message ?? "tente de novo"}`);
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[2] bg-[#0a0e16]">
      <Canvas dpr={[1, 1.5]} frameloop="demand" camera={{ position: [9, 10, 13], fov: 50 }} gl={{ antialias: true, powerPreference: "high-performance" }}>
        <Suspense fallback={null}>
          <SceneContents
            props={props}
            tokens={tokens}
            fichasMap={fichasMap}
            tool={tool}
            level={level}
            selectedTokenId={selectedTokenId}
            onPlace={placeOrMove}
            onErase={erase}
            onSelectToken={onSelectToken}
          />
        </Suspense>
      </Canvas>

      {/* dica de modo */}
      <div className="pointer-events-none fixed left-1/2 top-[120px] z-[40] -translate-x-1/2 rounded-full border border-[#8ab8ff]/16 bg-[#060b18]/82 px-3 py-1.5 text-[9px] font-black uppercase tracking-[0.18em] text-[var(--aq-text-muted)] backdrop-blur-md md:top-[4.6rem]">
        {tool === "select" ? "Toque num personagem e numa célula para mover · arraste p/ girar a câmera" : tool === "erase" ? "Toque numa peça para remover" : `Construindo: ${KIT.find((k) => k.kind === tool)?.label ?? tool} · nível ${level}`}
      </div>

      {canEdit ? (
        <>
          {/* chat da IA: descreva o cenário e a IA constrói */}
          <div className="fixed inset-x-3 bottom-[170px] z-[50] mx-auto max-w-xl md:bottom-24">
            <div className="rounded-2xl border border-[var(--aq-border-strong)] bg-[rgba(6,11,24,0.92)] p-2.5 shadow-[0_10px_34px_rgba(0,0,0,0.45)] backdrop-blur-md">
              <div className="mb-2 flex items-center gap-2 px-1">
                <Wand2 size={14} className="text-[var(--aq-accent)]" />
                <span className="text-[10px] font-black uppercase tracking-[0.18em] text-[var(--aq-accent)]">Construir com IA</span>
                <button
                  onClick={() => setAiReplace((v) => !v)}
                  className={`ml-auto rounded-full border px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.14em] transition ${aiReplace ? "border-[#8ab8ff]/55 bg-[rgba(138,184,255,0.16)] text-[var(--aq-accent)]" : "border-[var(--aq-border)] text-[var(--aq-text-muted)]"}`}
                  title="Substituir limpa o cenário antes de gerar"
                >
                  {aiReplace ? "Substituir cena" : "Adicionar"}
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") buildWithAI(); }}
                  placeholder="Ex: uma masmorra de pedra com tochas e uma sala com baús"
                  disabled={aiBusy}
                  className="aq-input !rounded-xl !px-3 !py-2.5 text-sm"
                />
                <button onClick={buildWithAI} disabled={aiBusy || !aiPrompt.trim()} className="aq-button-primary !rounded-xl !px-4 disabled:opacity-50">
                  {aiBusy ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />}
                </button>
              </div>
              {aiMsg ? <div className="mt-2 px-1 text-[11px] text-[var(--aq-text-muted)]">{aiMsg}</div> : null}
            </div>
          </div>

          <button
            onClick={() => setPaletteOpen((v) => !v)}
            className="fixed bottom-[104px] right-3 z-[50] flex items-center gap-2 rounded-full border border-[var(--aq-border-strong)] bg-[rgba(6,11,24,0.92)] px-4 py-3 text-[10px] font-black uppercase tracking-[0.18em] text-[var(--aq-title)] shadow-[0_8px_30px_rgba(0,0,0,0.4)] backdrop-blur-md md:bottom-5 md:right-4"
          >
            <Boxes size={15} /> Manual
          </button>

          {paletteOpen ? (
            <>
              <button className="fixed inset-0 z-[49]" onClick={() => setPaletteOpen(false)} aria-label="Fechar" />
              <div className="aq-scrollbar fixed inset-x-3 bottom-[96px] z-[50] max-h-[60vh] overflow-y-auto rounded-3xl border border-[var(--aq-border-strong)] bg-[rgba(10,15,24,0.96)] p-4 shadow-[0_0_28px_rgba(0,0,0,0.5)] backdrop-blur-md md:inset-x-auto md:bottom-20 md:right-4 md:w-[340px]">
                <div className="mb-3 flex items-center justify-between">
                  <div className="text-sm font-black uppercase tracking-[0.16em] text-[var(--aq-title)]">Kit de construção</div>
                  <button onClick={() => setPaletteOpen(false)} className="rounded-xl border border-[var(--aq-border)] p-2 text-[var(--aq-text-muted)]"><X size={16} /></button>
                </div>

                <div className="mb-3 grid grid-cols-3 gap-2">
                  <button onClick={() => setTool("select")} className="aq-dice-mode" data-active={tool === "select"}><Hand size={14} className="mx-auto mb-1" />Mover</button>
                  <button onClick={() => setTool("erase")} className="aq-dice-mode" data-active={tool === "erase"}><Eraser size={14} className="mx-auto mb-1" />Apagar</button>
                  <div className="aq-dice-stepper">
                    <span className="aq-dice-stepper-label"><Layers size={12} /></span>
                    <button onClick={() => setLevel((l) => Math.max(0, l - 1))}>−</button>
                    <span className="aq-dice-stepper-val">{level}</span>
                    <button onClick={() => setLevel((l) => Math.min(6, l + 1))}>+</button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {KIT.map((k) => (
                    <button key={k.kind} onClick={() => setTool(k.kind)} className="aq-dice-chip !min-h-[3rem] flex-col gap-1" data-active={tool === k.kind}>
                      {k.kind === "tree" || k.kind === "bush" ? <Trees size={14} /> : k.kind === "campfire" || k.kind === "torch" ? <Flame size={14} /> : <Boxes size={14} />}
                      <span className="text-[8px]">{k.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
