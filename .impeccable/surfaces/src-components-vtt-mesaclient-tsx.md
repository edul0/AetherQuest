---
version: 1
slug: "src-components-vtt-mesaclient-tsx"
primary_target: "src/components/vtt/MesaClient.tsx"
related_targets: ["app/page.tsx"]
---

# Surface: AetherQuest whole app (mesa, lobby, fichas, home)

Mode: operate (table, sheets, lobby); the home intro is the one cinematic moment.
Audience/job: GM and players running an Ordem Paranormal session live on phones and PCs; also used for adventure RPGs.
Constraints: navigation, controls and layouts already settled (left rail on PC, bottom bar on phone, token panel tabs, one panel at a time) stay; this replaces the visual world only. Fast on mid-range Android.

## Direction contract
THESIS: The table is footage. A session is a tape being recorded: the board is the camera's viewfinder and the interface is its on-screen display. Refuses the parchment-fantasy VTT and the neon-arcane dashboard.
OWN-WORLD: warm black ground, tape grey surfaces, OSD white text; REC red for recording, danger and damage; amber for selection and success. Condensed cinema display face for titles, monospaced OSD face only for timecode, numbers and short status, a plain UI face for reading. Thin 1px OSD rules, square-ish 10px radii, no glass, no glow halos.
STORY: You press play on the case; the table is live footage of it; every roll and hit is recorded.
FIRST VIEWPORT: home opens on a tape boot sequence (black, tracking noise, PLAY, title resolves out of static), then the product entry. In the table, viewfinder corners and a REC timecode frame the board.
SIGNATURE: viewfinder frame with REC and session timecode; a short tracking glitch on criticals, damage and scene cuts.
RISK: tape effects fatiguing long sessions; keep them rare and short, nothing loops on the board.
seed: seed:758e6e7d0874334c (degraded roll, assigned candidate 6, chosen by the user in words)
