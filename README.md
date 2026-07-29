# AetherQuest

VTT online para campanhas de RPG de investigação, horror e fantasia. Reúne tabuleiro
tático, fichas, iniciativa, chat, dados, handouts e direção de cena em tempo real.

## Stack

- Next.js 16, React 19 e TypeScript
- Supabase Auth, Postgres, Storage e Realtime
- PixiJS, Zustand e Tailwind CSS

## Desenvolvimento

1. Execute `npm install`.
2. Copie `.env.example` para `.env.local`.
3. Configure o Supabase e aplique `supabase/migrations`.
4. Execute `npm run dev`.

Validação: `npm run typecheck` e `npm run build`.

## Fluxo online

O mestre cria uma campanha em `/mesa`, prepara cenas e compartilha o código de convite.
O jogador entra pelo código, escolhe sua ficha e recebe as mudanças ao vivo via Supabase.
