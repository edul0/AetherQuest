# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- **Mestre (GM):** runs a horror-investigation RPG session for friends, usually Ordem Paranormal. Prepares scenes and maps, places monsters from the bestiary, runs initiative and combat, approves player damage and player entry, reveals fog and handouts.
- **Jogadores:** join a GM's table by invite code, mostly from a phone, some from a PC. Play one character: move their token, open their sheet, roll tests, attack, chat.
- Sessions are live and simultaneous: PC and phone (Android) at the same table, often a voice call running alongside.

## Product Purpose
AetherQuest is a virtual tabletop for Brazilian horror-investigation RPGs. It puts the map, the characters, the sheets and the dice of an Ordem Paranormal session in one place, live across devices. Success: a group plays a whole session in it, on phones and PCs, without reaching for another tool, and it feels like playing a game rather than filling forms.

## Positioning
A tabletop built around Ordem Paranormal's own rules rather than a generic d20 VTT: Ordem 1 tests (d20 per attribute, keep highest), the Ordem 2 playtest (attribute die + skill die vs DT), VD-scaled threats, sanity and PE, and phone-first play. Immersive tilted board with standing miniatures instead of flat chips.

## Operating Context
- Played at night in long sessions; dark room, phone in hand or PC with a voice call.
- The GM manages several panels at once; players mostly look at the board and their own sheet.
- Portuguese (pt-BR) interface throughout.

## Capabilities and Constraints
- Next.js 14 + React 18 + Tailwind, Pixi.js v8 canvas board with CSS 3D tilt, Supabase (auth, realtime, storage, RLS).
- Board: map, grid, fog, darkness with light radii, standees with depth, radial token menu, director camera, ping, turn ring.
- Sheets: Ordem Paranormal 1 and the Ordem 2 playtest (switchable), D&D 5e preset exists; sheet opens in a drawer inside the table.
- Combat: shared initiative and turn strip (GM drives, DB-backed), attacks with weapons, criticals, resistances/vulnerabilities, player damage approved by the GM.
- 3D dice with every die type and per-system rules; procedural sound.
- Bestiary of Ordem threats with official VD, the GM's supplied art, VD-estimated sheets (4 from the beta rulebook); GM can import creature images.
- Player entry: player requests with their ficha, GM accepts.
- Must stay fast on mid-range Android phones; phone held upright is a first-class layout.

## Brand Commitments
- Name: AetherQuest.
- The table should feel like a game, immersive, in the spirit of Ordem Paranormal (paranormal horror investigation, the Ordem's occult sigils and elements: Sangue, Morte, Conhecimento, Energia, Medo).
- The user rejected: blue/navy palettes, a Zelda-like green, a "dossier/case file" treatment of the table HUD, and code-drawn vector maps. Dark tones with gold and purple were requested earlier and are open to change in a full redesign.

## Evidence on Hand
- Creature art supplied by the GM in `public/bestiario/` (Ordem creatures; one fan art credited "Arte por Andrew").
- A battle map supplied by the GM in `public/mapas/casa-na-floresta.webp`.
- No official Jambô art may be invented or reproduced beyond what the GM supplied.

## Product Principles
1. The board is the game: every panel serves the map and gets out of its way.
2. Phone first, PC equal: the same actions in the same places on both.
3. The rules of the system the sheet uses, never a generic stand-in.
4. The GM is the authority; players act, the GM confirms what touches shared state.
5. Fewer, clearer controls over more options.
