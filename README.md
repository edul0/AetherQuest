# AetherQuest

Mesa virtual (VTT) para RPG de mesa no estilo tabletop de Ordem Paranormal.
Funciona no navegador do PC e do Android e pode ser instalada como app (PWA).

## O que tem

**Mesa 2.5D**
- Tabuleiro inclinado em perspectiva, com personagens em pé (standees 2D) que respiram em idle.
- Câmera fluida com inércia, pinça para zoom no celular e roda do mouse no PC.
- No celular: tocar seleciona o token, arrastar move. Arrastar no vazio move a câmera.
- Grid ajustável, alinhamento do mapa, régua de distância em metros e ping no mapa.

**Clima e terror**
- Atmosferas animadas: poeira, brasas, neve, aura arcana e chuva.
- Escuridão dinâmica: o mapa fica em trevas e só a luz em volta dos personagens aparece.
- Névoa de guerra pintada pelo mestre e sincronizada com os jogadores.
- "Revelar ao andar": personagens de jogador abrem a névoa em volta de si ao se mover.
- Paredes e portas desenhadas pelo mestre bloqueiam luz e linha de visão: cada jogador só vê o que os personagens enxergam. Precisa da migração `20261210_scene_walls.sql`.
- Tokens ocultos não chegam aos jogadores: o banco só entrega a linha ao mestre (migração `20261214_tokens_hidden_from_players.sql`), e o app descarta o que vier oculto.
- Imagens (retratos, arte da ficha, mapas) ficam nos buckets `avatares` e `mapas`, criados pela migração `20261215_storage_buckets.sql`.
- Combate com rodadas e vez de cada um, visível a todos na faixa de turnos. O estado fica na tabela `combat_states` (só o mestre escreve) e o jogador encerra a própria vez por uma função que confere a posse da ficha: migração `20261216_combat_states.sql`.
- Tempo real entre aparelhos (tokens, cenas, fichas, chat): migração `20261217_realtime_publication.sql`, que liga o Supabase Realtime nas tabelas da mesa.
- Som ambiente gerado no navegador, sem arquivos de áudio.

**Combate no tabuleiro**
- Ataques com investida do atacante, impacto no alvo e números de dano flutuantes.
- Rolagem cinematográfica de dados para todos os jogadores.
- Rastreador de iniciativa com anúncio de turno.

**Dados e chat**
- Bandeja de dados d4 a d100 com quantidade, modificador e modos soma, maior e menor.
- Fórmulas livres (`2d6+3`, `1d20-1`) e chat da sessão em tempo real.

**Fichas**
- Dois sistemas na mesma ficha: Ordem Paranormal (1) e Ordem Paranormal 2 (playtest alpha). No Ordem 2: perfis, atributos e perícias em dados d4 a d12, teste contra DT com crítico e falha crítica, PV/PD com testes de Vigor e Disciplina, Ímpeto do Executor e personagens prontos do Ato I.
- Fichas completas com atributos, perícias, habilidades e armas por sistema.
- Testes rolados direto da ficha aparecem no chat da mesa.
- Arte de token: retrato, vista de cima e vista lateral com fundo removido.

**Sessões**
- Salas com código de convite, cenas múltiplas, handouts (cartas que viram) e bestiário.
- Login por senha ou link mágico, recuperação de senha e reenvio de confirmação.
- A tela não apaga durante a sessão (Wake Lock).

## Stack

Next.js 14 (App Router), React 18, TypeScript, Tailwind, Pixi.js 8 e Supabase
(Auth, Postgres, Realtime e Storage).

## Rodar localmente

```bash
npm ci
cp .env.example .env.local   # preencha com os dados do seu projeto Supabase
npm run dev                  # http://localhost:3000
```

Outros comandos:

```bash
npm run typecheck   # checagem de tipos
npm run build       # build de produção
npm start           # serve o build
```

## Variáveis de ambiente

| Variável | Onde achar |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase > Project Settings > API > Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase > Project Settings > API Keys > publishable key |

As duas são públicas. Nunca coloque a `service_role` key no app.

## Banco de dados

O app usa as tabelas `fichas`, `salas`, `cenas`, `tokens`, `messages`,
`handouts`, `map_items`, `sala_membros` e `iniciativa`, e os buckets de
Storage `avatares` e `mapas`.

As tabelas base (`fichas`, `salas`, `cenas`, `tokens` e `messages`) já existem
no projeto Supabase atual, mas ainda não têm script de criação neste repositório.
Os scripts daqui partem delas. No editor SQL do Supabase, rode:

1. `supabase-auth-ownership.sql` (dono de fichas e salas).
2. `supabase-storage-policies.sql` (crie antes os buckets `avatares` e `mapas`).
3. Os arquivos de `supabase/migrations/`, em ordem de nome (data).

`supabase-ownership-backfill.sql` é opcional: ele atribui dados antigos a um usuário.
Edite o UUID dentro dele antes de rodar.

`20260614_scene_3d.sql` vem de um modo 3D experimental que foi removido.
As colunas que ele cria não são mais usadas, e mantê-las não causa problema.

## E-mails de login

O e-mail padrão do Supabase tem limite baixo de envio e costuma cair no spam.
Para produção:

- Configure um SMTP próprio em Authentication > Emails > SMTP Settings.
- Coloque a URL do site em Authentication > URL Configuration (Site URL e Redirect URLs).
- Ou, para testes, desligue "Confirm email" em Authentication > Providers > Email.

## Deploy

Funciona na Vercel sem configuração extra:

1. Importe o repositório na Vercel.
2. Cadastre as duas variáveis de ambiente.
3. Adicione o domínio gerado nas Redirect URLs do Supabase.
