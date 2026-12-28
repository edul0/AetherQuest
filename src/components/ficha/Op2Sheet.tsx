"use client";

import React, { useMemo, useState } from "react";
import { Backpack, Check, Dices, Minus, Pencil, Plus, RotateCcw, Sparkles, Swords, Trash2, Users, X } from "lucide-react";
import { DiceRoll3D, type DiceRollEvent } from "@/src/components/vtt/DiceRoll3D";
import {
  APTIDAO_FOCOS,
  ATTR_LEVEL,
  type Die,
  OP2_ATTRS,
  OP2_OCUPACOES,
  OP2_PERFIS,
  OP2_SKILLS,
  OP2_TEMPLATES,
  type Op2Attr,
  type Op2Data,
  type Op2Habilidade,
  type Op2TestResult,
  SKILL_LEVEL,
  ocupacaoHabilidade,
  op2FromTemplate,
  perfilHabilidade,
  rollOp2Test,
  newOp2Id,
  type Op2Arma,
  type Op2Item,
  stepDie,
  survivalDt,
} from "@/src/lib/op2";
import { playSfx } from "@/src/lib/sfx";

// formato de cada dado, como nas fichas oficiais (d4 triangulo, d6 quadrado...)
export function DieShape({ sides, size = 28, color = "#c0392b", label }: { sides: number; size?: number; color?: string; label?: React.ReactNode }) {
  const s = size;
  const shape =
    sides === 4 ? (
      <polygon points={`${s / 2},2 ${s - 2},${s - 3} 2,${s - 3}`} />
    ) : sides === 6 ? (
      <rect x="3" y="3" width={s - 6} height={s - 6} rx="3" />
    ) : sides === 8 ? (
      <polygon points={`${s / 2},1 ${s - 1},${s / 2} ${s / 2},${s - 1} 1,${s / 2}`} />
    ) : sides === 10 ? (
      <polygon points={`${s / 2},1 ${s - 2},${s * 0.42} ${s / 2},${s - 1} 2,${s * 0.42}`} />
    ) : sides === 12 ? (
      <polygon points={Array.from({ length: 8 }, (_, i) => { const a = (Math.PI / 4) * i + Math.PI / 8; return `${s / 2 + Math.cos(a) * (s / 2 - 1.5)},${s / 2 + Math.sin(a) * (s / 2 - 1.5)}`; }).join(" ")} />
    ) : (
      <polygon points={Array.from({ length: 6 }, (_, i) => { const a = (Math.PI / 3) * i - Math.PI / 2; return `${s / 2 + Math.cos(a) * (s / 2 - 1)},${s / 2 + Math.sin(a) * (s / 2 - 1)}`; }).join(" ")} />
    );
  return (
    <span className="relative inline-grid place-items-center" style={{ width: s, height: s }} aria-label={`d${sides}`}>
      <svg width={s} height={s} viewBox={`0 0 ${s} ${s}`} className="absolute inset-0" aria-hidden="true">
        <g fill={color}>{shape}</g>
      </svg>
      <span className="relative text-[11px] font-black leading-none text-white" style={{ marginTop: sides === 4 ? s * 0.18 : 0 }}>
        {label ?? sides}
      </span>
    </span>
  );
}

type Props = {
  nome: string;
  art?: string;
  onPickArt?: () => void;
  onDice?: (event: DiceRollEvent) => void;
  uploadingArt?: boolean;
  data: Op2Data;
  onChange: (next: Op2Data) => void;
  onNameChange: (nome: string) => void;
  onSwitchSystem: () => void;
  onPublish: (content: string) => void;
  canPublish: boolean;
  /** usar habilidade: gasta PD do custo, rola o dado da descricao e anima o ritual */
  onUseAbility?: (h: Op2Habilidade) => void;
};

type RollSetup = { label: string; attr: Op2Attr; skill: string | null };

const attrLabel = (a: Op2Attr) => OP2_ATTRS.find((x) => x.id === a)?.label ?? a;

export default function Op2Sheet({ nome, art, onPickArt, onDice, uploadingArt, data, onChange, onNameChange, onSwitchSystem, onPublish, canPublish, onUseAbility }: Props) {
  const perfil = OP2_PERFIS.find((p) => p.id === data.perfil) ?? OP2_PERFIS[0];
  const color = perfil.color;
  const [setup, setSetup] = useState<RollSetup | null>(null);
  const [dt, setDt] = useState(7);
  const [ajuda, setAjuda] = useState(0);
  const [useImpeto, setUseImpeto] = useState(false);
  const [useFoco, setUseFoco] = useState(false);
  const [extra, setExtra] = useState<Die | null>(null);
  const [last, setLast] = useState<(Op2TestResult & { label: string }) | null>(null);
  const [fx, setFx] = useState<DiceRollEvent | null>(null);
  // embutida na mesa: a mesa anima os dados para todos; fora dela, anima aqui
  const showFx = (event: DiceRollEvent) => (onDice ? onDice(event) : setFx(event));
  const [boosts, setBoosts] = useState<Op2Attr[]>([]); // Impeto x3: +1 passo ate o fim da cena (local)
  const [editing, setEditing] = useState(false); // modo editar: ajustes de dados aparecem so aqui

  const patch = (p: Partial<Op2Data>) => onChange({ ...data, ...p });
  const effAttr = (a: Op2Attr) => (boosts.includes(a) ? stepDie(data.atributos[a], 1) : data.atributos[a]);
  const hasFoco = data.habilidades.some((h) => h.nome === "Foco Mental");

  const openRoll = (s: RollSetup) => {
    setSetup(s);
    setDt(7);
    setAjuda(0);
    setUseImpeto(false);
    setUseFoco(false);
    setExtra(null);
  };

  const pool = useMemo(() => {
    if (!setup) return [] as Array<{ sides: Die; source: string }>;
    const dice: Array<{ sides: Die; source: string }> = [{ sides: effAttr(setup.attr), source: attrLabel(setup.attr) }];
    if (setup.skill) dice.push({ sides: stepDie(data.pericias[setup.skill] ?? 4, ajuda), source: setup.skill });
    if (useImpeto) dice.push({ sides: 4, source: "Ímpeto" });
    if (useFoco) dice.push({ sides: 4, source: "Foco Mental" });
    if (extra) dice.push({ sides: extra, source: "Extra" });
    return dice.slice(0, 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setup, ajuda, useImpeto, useFoco, extra, data, boosts]);

  const doRoll = () => {
    if (!setup) return;
    const result = rollOp2Test({ dice: pool, dt });
    const next: Partial<Op2Data> = {};
    if (useImpeto) next.impeto = Math.max(0, data.impeto - 1);
    if (useFoco) next.pd = { ...data.pd, atual: Math.max(0, data.pd.atual - 2) };
    // Executor: cada falha preenche um espaco de Impeto
    if (!result.success && data.perfil === "executor") next.impeto = Math.min(data.impetoMax, (next.impeto ?? data.impeto) + 1);
    if (Object.keys(next).length) patch(next);
    setLast({ ...result, label: setup.label });
    setSetup(null);
    const counted = result.dice.filter((d) => d.counted).map((d) => d.value);
    const verdict = result.fumble ? "fumble" : result.crit ? "crit" : result.success ? "success" : "fail";
    showFx({
      id: `op2-${Date.now()}`,
      author: nome || "Sobrevivente",
      formula: `${setup.label} · DT ${dt}`,
      total: result.total,
      natural: null,
      dice: result.dice.map((d) => ({ sides: d.sides, value: d.value })),
      pick: "sum",
      note: `${counted.join(" + ")} = ${result.total} contra DT ${dt}`,
      verdict,
    });
    window.setTimeout(() => setFx(null), 3600);
    const diceText = result.dice.map((d) => `d${d.sides}:${d.value}${d.counted ? "" : "×"}`).join(" ");
    const verdictText = { fumble: "FALHA CRÍTICA", crit: "SUCESSO CRÍTICO", success: "sucesso", fail: "falha" }[verdict];
    onPublish(
      `${setup.label} (DT ${dt}): ${result.total} — ${verdictText} [${diceText}] RA ${result.ra} · RB ${result.rb}${result.fumbleEffect ? ` · ${result.fumbleEffect.nome}: ${result.fumbleEffect.efeito}` : ""}`,
    );
  };

  const setPool = (key: "pv" | "pd", atual: number) => {
    const cur = data[key];
    const value = Math.max(0, Math.min(cur.max, atual));
    if (value < cur.atual) playSfx(key === "pv" ? "hit" : "fumble", { minGapMs: 150 });
    // voltar acima de 0 zera a contagem dos testes de morte/colapso
    patch({ [key]: { ...cur, atual: value }, ...(value > 0 ? (key === "pv" ? { testesFerimento: 0 } : { testesTrauma: 0 }) : {}) } as Partial<Op2Data>);
  };

  const survival = (key: "pv" | "pd") => {
    const skill = key === "pv" ? "Vigor" : "Disciplina";
    const attr: Op2Attr = key === "pv" ? "fisico" : "emocao";
    const done = key === "pv" ? data.testesFerimento : data.testesTrauma;
    const target = survivalDt(done);
    const result = rollOp2Test({ dice: [{ sides: effAttr(attr), source: attrLabel(attr) }, { sides: data.pericias[skill] ?? 4, source: skill }], dt: target });
    patch(key === "pv" ? { testesFerimento: done + 1 } : { testesTrauma: done + 1 });
    const label = key === "pv" ? "Ferimento (Vigor)" : "Trauma (Disciplina)";
    setLast({ ...result, label });
    const verdict = result.fumble ? "fumble" : result.crit ? "crit" : result.success ? "success" : "fail";
    showFx({
      id: `op2s-${Date.now()}`,
      author: nome || "Sobrevivente",
      formula: `${label} · DT ${target}`,
      total: result.total,
      natural: null,
      dice: result.dice.map((d) => ({ sides: d.sides, value: d.value })),
      pick: "sum",
      note: result.success ? "Resiste e continua agindo" : key === "pv" ? "Não resistiu aos ferimentos" : "Colapso mental",
      verdict,
    });
    window.setTimeout(() => setFx(null), 3600);
    onPublish(`${label} (DT ${target}): ${result.total} — ${result.success ? "resistiu" : key === "pv" ? "MORREU" : "COLAPSO MENTAL"}`);
  };

  const changePerfil = (id: Op2Data["perfil"]) => {
    const habilidades = [perfilHabilidade(id), ...data.habilidades.filter((h) => h.origem !== "perfil")];
    patch({ perfil: id, habilidades, impeto: id === "executor" ? data.impeto : 0 });
  };

  const changeOcupacao = (nomeOcup: string) => {
    const rest = data.habilidades.filter((h) => h.origem !== "ocupacao");
    const hab = ocupacaoHabilidade(nomeOcup);
    patch({ ocupacao: nomeOcup, habilidades: hab ? [...rest, hab] : rest });
  };

  const updateHab = (id: string, p: Partial<Op2Habilidade>) => patch({ habilidades: data.habilidades.map((h) => (h.id === id ? { ...h, ...p } : h)) });
  const updateItem = (id: string, p: Partial<Op2Item>) => patch({ itens: data.itens.map((it) => (it.id === id ? { ...it, ...p } : it)) });
  const updateArma = (id: string, p: Partial<Op2Arma>) => patch({ armas: data.armas.map((a) => (a.id === id ? { ...a, ...p } : a)) });

  const Boxes = ({ k, label }: { k: "pv" | "pd"; label: string }) => {
    const pool = data[k];
    const zero = pool.atual <= 0;
    const done = k === "pv" ? data.testesFerimento : data.testesTrauma;
    return (
      <div className="op2-res">
        <div className="flex items-center gap-2">
          <span className="op2-tag" style={{ background: color }}>{label}</span>
          <span className="font-mono text-lg font-black text-white">{pool.atual}</span>
          <span className="text-white/40">/</span>
          {!editing ? <span className="font-mono text-sm font-black text-white/60">{pool.max}</span> : null}
          <input
            hidden={!editing}
            aria-label={`${label} máximo`}
            type="number"
            min={1}
            max={99}
            value={pool.max}
            onChange={(e) => patch({ [k]: { max: Math.max(1, Math.min(99, Number(e.target.value) || 1)), atual: Math.min(pool.atual, Math.max(1, Number(e.target.value) || 1)) } } as Partial<Op2Data>)}
            className="op2-num w-12"
          />
          <div className="ml-auto flex gap-1">
            <button type="button" onClick={() => setPool(k, pool.atual - 1)} className="op2-mini" aria-label={`Perder 1 ${label}`}><Minus size={13} /></button>
            <button type="button" onClick={() => setPool(k, pool.atual + 1)} className="op2-mini" aria-label={`Recuperar 1 ${label}`}><Plus size={13} /></button>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {Array.from({ length: pool.max }, (_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`${label} ${i + 1}`}
              onClick={() => setPool(k, i + 1 === pool.atual ? i : i + 1)}
              className="op2-box"
              data-on={i < pool.atual}
              style={{ ["--c" as string]: color }}
            />
          ))}
        </div>
        {zero ? (
          <button type="button" onClick={() => survival(k)} className="op2-danger mt-2 w-full">
            {k === "pv" ? "PV zerado: teste de Vigor" : "PD zerado: teste de Disciplina"} (DT {survivalDt(done)})
          </button>
        ) : null}
      </div>
    );
  };

  return (
    <div className="op2-sheet" style={{ ["--op2" as string]: color }}>
      {/* ficha-poster no estilo das fichas do playtest: personagem no meio */}
      <section className="op2-poster" data-has-art={Boolean(art)}>
        <div className="op2-poster-frame" aria-hidden="true" />
        {art ? (
          <div className="op2-poster-artwrap">
            <img src={art} alt="" className="op2-poster-art" />
          </div>
        ) : (
          <div className="op2-poster-noart">
            <svg viewBox="0 0 100 220" aria-hidden="true"><path d="M50 8c13 0 22 10 22 24s-9 26-22 26-22-12-22-26S37 8 50 8Zm-34 76c6-14 20-20 34-20s28 6 34 20l8 70H8l8-70Zm6 80h56l-6 50H28l-6-50Z" /></svg>
          </div>
        )}
        {onPickArt ? (
          <button type="button" className="op2-poster-artbtn" data-empty={!art} onClick={onPickArt} disabled={uploadingArt}>
            {uploadingArt ? "Enviando..." : art ? "Trocar arte" : "Adicionar arte do personagem"}
          </button>
        ) : null}

        {/* topo: nome e identidade */}
        <header className="op2-poster-head">
          <input value={nome} onChange={(e) => onNameChange(e.target.value)} className="op2-name op2-poster-name" aria-label="Nome do personagem" placeholder="NOME" />
          <div className="op2-poster-id">
            {editing ? (
              <select value={data.perfil} onChange={(e) => changePerfil(e.target.value as Op2Data["perfil"])} className="op2-perfil" aria-label="Perfil">
                {OP2_PERFIS.map((p) => <option key={p.id} value={p.id}>{p.label.toUpperCase()}</option>)}
              </select>
            ) : (
              <span className="op2-perfil">{perfil.label.toUpperCase()}</span>
            )}
            <span className="op2-dot">•</span>
            {editing ? (
              <>
                <input list="op2-ocup" value={data.ocupacao} onChange={(e) => changeOcupacao(e.target.value)} placeholder="Ocupação" className="op2-inline w-36" aria-label="Ocupação" />
                <datalist id="op2-ocup">
                  {OP2_OCUPACOES.filter((o) => o.nome !== "Outra").map((o) => <option key={o.nome} value={o.nome} />)}
                </datalist>
              </>
            ) : (
              <span className="op2-poster-ocup">{(data.ocupacao || "Sem ocupação").toUpperCase()}</span>
            )}
            <span className="op2-dot">•</span>
            <span className="op2-poster-ocup">NÍVEL</span>
            {editing ? (
              <input type="number" min={1} max={10} value={data.nivel} onChange={(e) => patch({ nivel: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })} className="op2-level" aria-label="Nível" />
            ) : (
              <span className="op2-level op2-level-static">{data.nivel}</span>
            )}
          </div>
        </header>

        <div className="op2-poster-body">
          {/* esquerda: atributos e pericias */}
          <div className="op2-poster-left">
            <div className="op2-poster-attrs">
              <span className="op2-poster-tag op2-tag-tilt">Atributos</span>
              <div className="op2-poster-attrlist">
                {OP2_ATTRS.map((a, i) => {
                  const die = effAttr(a.id);
                  return (
                    <div key={a.id} className="op2-poster-attr" style={{ marginLeft: `${(2 - i) * 1.4}rem` }} title={`${a.hint} ${ATTR_LEVEL[die]}`}>
                      <button type="button" onClick={() => openRoll({ label: a.label, attr: a.id, skill: null })} className="op2-poster-attrbtn" aria-label={`Rolar ${a.label}`}>
                        <span className="op2-poster-attrname">{a.label}{boosts.includes(a.id) ? " ↑" : ""}</span>
                        <DieShape sides={die} size={30} color={color} />
                      </button>
                      {editing ? (
                        <span className="flex gap-1">
                          <button type="button" className="op2-mini" aria-label={`Diminuir ${a.label}`} onClick={() => patch({ atributos: { ...data.atributos, [a.id]: stepDie(data.atributos[a.id], -1) } })}><Minus size={11} /></button>
                          <button type="button" className="op2-mini" aria-label={`Aumentar ${a.label}`} onClick={() => patch({ atributos: { ...data.atributos, [a.id]: stepDie(data.atributos[a.id], 1) } })}><Plus size={11} /></button>
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            <span className="op2-poster-tag">Perícias</span>
            <ul className="op2-poster-skills">
              {OP2_SKILLS.map((sk) => {
                const die = data.pericias[sk.nome] ?? 4;
                return (
                  <li key={sk.nome}>
                    <button type="button" className="op2-poster-skill" onClick={() => openRoll({ label: sk.nome === "Aptidão" ? `Aptidão (${data.aptidaoFoco})` : sk.nome, attr: sk.attr, skill: sk.nome })} title={sk.desc}>
                      <span className="op2-poster-skillname" data-trained={die > 4}>{sk.nome === "Aptidão" && die > 4 ? `Aptidão (${data.aptidaoFoco})` : sk.nome}</span>
                      <DieShape sides={die} size={18} color={color} />
                      <span className="op2-plus">+</span>
                      <DieShape sides={effAttr(sk.attr)} size={18} color={color} />
                      <span className="op2-poster-skillattr">{attrLabel(sk.attr)}</span>
                    </button>
                    {editing ? (
                      <span className="flex items-center gap-1">
                        {sk.nome === "Aptidão" ? (
                          <select value={data.aptidaoFoco} onChange={(e) => patch({ aptidaoFoco: e.target.value })} className="op2-inline !w-24 !py-0 text-[10px]" aria-label="Foco da Aptidão">
                            {APTIDAO_FOCOS.map((f) => <option key={f}>{f}</option>)}
                          </select>
                        ) : null}
                        <button type="button" className="op2-mini" aria-label={`Diminuir ${sk.nome}`} onClick={() => patch({ pericias: { ...data.pericias, [sk.nome]: stepDie(die, -1) } })}><Minus size={10} /></button>
                        <button type="button" className="op2-mini" aria-label={`Aumentar ${sk.nome}`} onClick={() => patch({ pericias: { ...data.pericias, [sk.nome]: stepDie(die, 1) } })}><Plus size={10} /></button>
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* meio: espaco do personagem (a arte fica atras) */}
          <div className="op2-poster-center" aria-hidden="true" />

          {/* direita: recursos, habilidades, impeto */}
          <div className="op2-poster-right">
            <div className="op2-poster-res">
              <Boxes k="pv" label="PV" />
              <Boxes k="pd" label="PD" />
            </div>

            {data.habilidades.map((h) => (
              <div key={h.id} className="op2-poster-hab">
                {editing ? (
                  <div className="flex items-center gap-2">
                    <input value={h.nome} onChange={(e) => updateHab(h.id, { nome: e.target.value })} className="op2-hab-name" placeholder="Nome" aria-label="Nome da habilidade" />
                    <button type="button" className="op2-mini" onClick={() => patch({ habilidades: data.habilidades.filter((x) => x.id !== h.id) })} aria-label="Remover habilidade"><Trash2 size={11} /></button>
                  </div>
                ) : (
                  <span className="op2-poster-hab-head">
                    <span className="op2-poster-tag">{h.nome || "Habilidade"}</span>
                    {onUseAbility ? (
                      <button type="button" className="aq-hab-use" onClick={() => onUseAbility(h)}>
                        Usar{/(\d+)\s*PD/i.test(h.desc) ? ` · ${h.desc.match(/(\d+)\s*PD/i)![1]} PD` : ""}
                      </button>
                    ) : null}
                  </span>
                )}
                {editing ? (
                  <textarea value={h.desc} onChange={(e) => updateHab(h.id, { desc: e.target.value })} rows={3} className="op2-hab-desc" placeholder="Efeito" aria-label="Efeito da habilidade" />
                ) : (
                  <p className="op2-poster-habtext">{h.desc}</p>
                )}
                {h.nome === "Ímpeto" && data.perfil === "executor" ? (
                  <>
                    <div className="op2-poster-impeto" role="group" aria-label="Barra de ímpeto">
                      {Array.from({ length: data.impetoMax }, (_, i) => (
                        <button key={i} type="button" data-on={i < data.impeto} onClick={() => patch({ impeto: i + 1 === data.impeto ? i : i + 1 })} aria-label={`Ímpeto ${i + 1}`} />
                      ))}
                    </div>
                    {data.impeto >= 3 || boosts.length ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {OP2_ATTRS.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            className="op2-ghost"
                            disabled={data.impeto < 3 || boosts.includes(a.id)}
                            onClick={() => {
                              patch({ impeto: data.impeto - 3 });
                              setBoosts((b) => [...b, a.id]);
                              onPublish(`Usou 3 de Ímpeto: ${a.label} sobe um passo até o fim da cena.`);
                            }}
                          >
                            <Sparkles size={11} /> {a.label} ↑
                          </button>
                        ))}
                        {boosts.length ? <button type="button" className="op2-ghost" onClick={() => setBoosts([])}>Fim da cena</button> : null}
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>
            ))}
            {editing ? (
              <button type="button" className="op2-ghost" onClick={() => patch({ habilidades: [...data.habilidades, { id: `h-${Date.now().toString(36)}`, nome: "", desc: "", origem: "nivel" }] })}>
                <Plus size={12} /> Nova habilidade
              </button>
            ) : null}
          </div>
        </div>

        <footer className="op2-poster-foot">
          <button type="button" onClick={() => setEditing((v) => !v)} className="op2-ghost" data-active={editing} aria-pressed={editing}>
            {editing ? <Check size={12} /> : <Pencil size={12} />} {editing ? "Concluir edição" : "Editar ficha"}
          </button>
          <button type="button" onClick={onSwitchSystem} className="op2-ghost"><RotateCcw size={12} /> Voltar ao Ordem 1</button>
          {editing
            ? OP2_TEMPLATES.map((t) => (
                <button
                  key={t.nome}
                  type="button"
                  className="op2-ghost"
                  onClick={() => {
                    if (!window.confirm(`Preencher esta ficha com ${t.nome} (personagem pronto do Ato I)? Os valores atuais serão substituídos.`)) return;
                    onChange(op2FromTemplate(t));
                    onNameChange(t.nome);
                  }}
                >
                  <Users size={12} /> Usar {t.nome}
                </button>
              ))
            : null}
          <span className="ml-auto hidden text-[10px] text-white/35 sm:inline">Toque num atributo ou perícia para rolar</span>
        </footer>
      </section>

      <div className="op2-grid op2-gear">
        <section className="op2-card">
          <h3 className="op2-h"><span style={{ background: color }}>Armas</span><small>ataque: Físico + perícia</small></h3>
          {data.armas.length === 0 ? <p className="op2-empty">Nenhuma arma. Socos usam Luta e causam dano igual à rolagem alta.</p> : null}
          <div className="op2-list">
            {data.armas.map((arma) => (
              <div key={arma.id} className="op2-gear-row op2-gear-weapon">
                <input value={arma.nome} onChange={(e) => updateArma(arma.id, { nome: e.target.value })} placeholder="Arma" aria-label="Nome da arma" className="op2-gear-name" />
                <select value={arma.pericia} onChange={(e) => updateArma(arma.id, { pericia: e.target.value === "Pontaria" ? "Pontaria" : "Luta" })} aria-label="Perícia de ataque">
                  <option value="Luta">Luta</option>
                  <option value="Pontaria">Pontaria</option>
                </select>
                <input value={arma.dano} onChange={(e) => updateArma(arma.id, { dano: e.target.value })} placeholder="Dano (1d6+2)" aria-label="Dano" />
                <input value={arma.alcance} onChange={(e) => updateArma(arma.id, { alcance: e.target.value })} placeholder="Alcance" aria-label="Alcance" />
                <button type="button" className="op2-gear-roll" onClick={() => openRoll({ label: `Ataque · ${arma.nome || "arma"}`, attr: "fisico", skill: arma.pericia })} aria-label={`Atacar com ${arma.nome || "arma"}`} title="Rolar ataque">
                  <Swords size={14} />
                </button>
                <button type="button" className="op2-gear-del" onClick={() => patch({ armas: data.armas.filter((a) => a.id !== arma.id) })} aria-label={`Remover ${arma.nome || "arma"}`}>
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
          <button type="button" className="op2-ghost op2-gear-add" onClick={() => patch({ armas: [...data.armas, { id: newOp2Id(), nome: "", pericia: "Luta", dano: "", alcance: "Adjacente", notas: "" }] })}>
            <Plus size={12} /> Arma
          </button>
        </section>

        <section className="op2-card">
          <h3 className="op2-h"><span style={{ background: color }}>Inventário</span><small>{data.itens.length} {data.itens.length === 1 ? "item" : "itens"}</small></h3>
          <div className="op2-gear-slots">
            <Backpack size={14} />
            <span>Espaços de compra livres</span>
            <button type="button" onClick={() => patch({ espacosCompra: Math.max(0, data.espacosCompra - 1) })} aria-label="Menos um espaço"><Minus size={12} /></button>
            <strong>{data.espacosCompra}</strong>
            <button type="button" onClick={() => patch({ espacosCompra: Math.min(20, data.espacosCompra + 1) })} aria-label="Mais um espaço"><Plus size={12} /></button>
          </div>
          {data.itens.length === 0 ? <p className="op2-empty">Nada carregado. Anote aqui o que o personagem leva consigo.</p> : null}
          <div className="op2-list">
            {data.itens.map((it) => (
              <div key={it.id} className="op2-gear-row op2-gear-item">
                <input value={it.nome} onChange={(e) => updateItem(it.id, { nome: e.target.value })} placeholder="Item" aria-label="Nome do item" className="op2-gear-name" />
                <input type="number" min={0} value={it.qtd} onChange={(e) => updateItem(it.id, { qtd: Math.max(0, Number(e.target.value) || 0) })} aria-label="Quantidade" className="op2-gear-qtd" />
                <input value={it.desc} onChange={(e) => updateItem(it.id, { desc: e.target.value })} placeholder="Nota (efeito, onde está...)" aria-label="Nota do item" />
                <button type="button" className="op2-gear-del" onClick={() => patch({ itens: data.itens.filter((x) => x.id !== it.id) })} aria-label={`Remover ${it.nome || "item"}`}>
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
          <button type="button" className="op2-ghost op2-gear-add" onClick={() => patch({ itens: [...data.itens, { id: newOp2Id(), nome: "", qtd: 1, desc: "" }] })}>
            <Plus size={12} /> Item
          </button>
        </section>
      </div>

      <div className="op2-grid">
        <section className="op2-card">
          <h3 className="op2-h"><span style={{ background: color }}>Anotações</span></h3>
          <textarea value={data.notas} onChange={(e) => patch({ notas: e.target.value })} rows={4} className="op2-hab-desc" placeholder="Pistas, teorias, histórico..." aria-label="Anotações" />
        </section>
        {last ? (
          <section className="op2-card" data-verdict={last.fumble ? "fumble" : last.crit ? "crit" : last.success ? "success" : "fail"}>
            <h3 className="op2-h"><span style={{ background: color }}>Último teste</span><small>{last.label}</small></h3>
            <div className="flex items-center gap-3">
              <div className="font-mono text-3xl font-black text-white">{last.total}</div>
              <div className="text-sm text-white/70">
                {last.fumble ? "Falha crítica" : last.crit ? "Sucesso crítico" : last.success ? "Sucesso" : "Falha"} · DT {last.dt}
                <div className="text-[11px] text-white/45">RA {last.ra} · RB {last.rb} · {last.dice.map((d) => `d${d.sides}:${d.value}${d.counted ? "" : "×"}`).join("  ")}</div>
              </div>
            </div>
            {last.fumbleEffect ? (
              <p className="mt-2 rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-100">
                d8 = {last.fumbleEffect.roll}: <strong>{last.fumbleEffect.nome}</strong> — {last.fumbleEffect.efeito}
              </p>
            ) : null}
          </section>
        ) : (
          <section className="op2-card text-xs text-white/50">
            <h3 className="op2-h"><span style={{ background: color }}>Regras rápidas</span></h3>
            Teste: dado do atributo + dado da perícia contra a DT (7 por padrão). Dois dados iguais com valor 6 ou mais: sucesso crítico. Todos em 1: falha crítica. PV ou PD em 0: teste de Vigor ou Disciplina para continuar.
          </section>
        )}
      </div>

      {/* painel de teste */}
      {setup ? (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-3 sm:items-center" onClick={() => setSetup(null)}>
          <div className="op2-roll" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Teste de ${setup.label}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black uppercase tracking-[0.08em] text-white">{setup.label}</h3>
              <button type="button" onClick={() => setSetup(null)} className="op2-mini" aria-label="Fechar"><X size={14} /></button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {pool.map((d, i) => (
                <span key={i} className="flex flex-col items-center gap-1">
                  <DieShape sides={d.sides} size={38} color={color} />
                  <span className="text-[9px] font-black uppercase tracking-[0.1em] text-white/50">{d.source}</span>
                </span>
              ))}
            </div>
            <div className="mt-4 grid gap-2 text-sm">
              <label className="flex items-center justify-between gap-2 text-white/80">
                Dificuldade (DT)
                <span className="flex items-center gap-1">
                  <button type="button" className="op2-mini" onClick={() => setDt((v) => Math.max(1, v - 1))} aria-label="Diminuir DT"><Minus size={12} /></button>
                  <span className="w-8 text-center font-mono font-black text-white">{dt}</span>
                  <button type="button" className="op2-mini" onClick={() => setDt((v) => Math.min(40, v + 1))} aria-label="Aumentar DT"><Plus size={12} /></button>
                </span>
              </label>
              {setup.skill ? (
                <label className="flex items-center justify-between gap-2 text-white/80">
                  Ajuda de aliado (passo na perícia)
                  <select value={ajuda} onChange={(e) => setAjuda(Number(e.target.value))} className="op2-inline !w-28">
                    <option value={0}>Sem ajuda</option>
                    <option value={1}>+1 passo</option>
                    <option value={2}>+2 passos</option>
                  </select>
                </label>
              ) : null}
              {data.perfil === "executor" ? (
                <label className="flex items-center justify-between gap-2 text-white/80">
                  Gastar 1 Ímpeto (+d4)
                  <input type="checkbox" checked={useImpeto} disabled={data.impeto < 1} onChange={(e) => setUseImpeto(e.target.checked)} />
                </label>
              ) : null}
              {hasFoco && setup.attr === "mente" ? (
                <label className="flex items-center justify-between gap-2 text-white/80">
                  Foco Mental: gastar 2 PD (+d4)
                  <input type="checkbox" checked={useFoco} disabled={data.pd.atual < 2} onChange={(e) => setUseFoco(e.target.checked)} />
                </label>
              ) : null}
              <label className="flex items-center justify-between gap-2 text-white/80">
                Dado extra (habilidade/item)
                <select value={extra ?? 0} onChange={(e) => setExtra(Number(e.target.value) ? (Number(e.target.value) as Die) : null)} className="op2-inline !w-28">
                  <option value={0}>Nenhum</option>
                  {[4, 6, 8, 10, 12].map((d) => <option key={d} value={d}>+d{d}</option>)}
                </select>
              </label>
            </div>
            <p className="mt-3 text-[11px] text-white/45">Soma os 3 maiores dados (máx. 4 rolados). Dois dados iguais com valor 6+ = crítico. Todos em 1 = falha crítica.</p>
            <button type="button" onClick={doRoll} className="op2-rollbtn mt-4 w-full"><Dices size={16} /> Rolar {pool.length} dados</button>
            {!canPublish ? <p className="mt-2 text-center text-[10px] text-white/40">Abra a ficha pela mesa para o resultado ir ao chat.</p> : null}
          </div>
        </div>
      ) : null}

      <DiceRoll3D event={fx} />
    </div>
  );
}
