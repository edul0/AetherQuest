# AetherQuest — Handoff entre máquinas

Atualizado em 29 de julho de 2026.

## Objetivo

Transformar o AetherQuest em uma plataforma de RPG de mesa 100% online, com
aplicativos nativos para PC e celular. A experiência desejada é inspirada em
mesas narrativas de investigação e horror, com direção cinematográfica, sem
copiar identidade visual, conteúdo ou propriedade intelectual de terceiros.

O usuário prioriza qualidade e aceita substituir completamente o motor atual.

## Decisão técnica

A direção escolhida para a nova versão é:

- Unity 6 LTS com C#;
- Universal Render Pipeline;
- cliente nativo para Windows, Android e futuramente iOS;
- Nakama para autenticação, salas, presença, chat e multiplayer;
- PostgreSQL como persistência do Nakama;
- storage compatível com S3 para mapas, tokens, áudios e documentos;
- servidor autoritativo ou relayed conforme o tipo de evento;
- versão web mantida temporariamente como legado e referência funcional.

Unity foi escolhido em vez de Unreal porque o produto é majoritariamente uma
mesa 2D/2.5D com muita interface. Unreal adicionaria custo de build, tamanho e
complexidade sem benefício proporcional. Godot continua sendo uma alternativa
viável, mas Unity foi preferido pela maturidade multiplataforma, ecossistema,
ferramentas de UI, profiling e possibilidade de efeitos/dados 3D.

## Estado do repositório

A versão original é um projeto Next.js com Supabase e PixiJS. Ela já contém:

- autenticação;
- campanhas e convites;
- fichas;
- cenas;
- mapas e grid;
- tokens;
- chat e dados;
- iniciativa;
- fog of war;
- handouts;
- ferramentas de combate;
- sincronização Supabase Realtime.

Durante a sessão atual, a versão web recebeu:

- nova landing page com fluxos separados para mestre, jogador e fichas;
- entrada direta por código de convite;
- atualização para Next.js 16 e React 19;
- atualização das dependências principais;
- validação TypeScript reativada;
- migração de `middleware.ts` para `proxy.ts`;
- `.env.example`;
- README mais completo;
- correção do arrasto dos tokens: movimento livre durante o drag e snap somente
  ao soltar.

As verificações executadas após essas alterações passaram:

```text
npm run typecheck
npm run build
```

O `npm audit` ainda reportou alertas altos em dependências transitivas da versão
mais recente do Next.js disponível durante a sessão. Não foi aplicado downgrade
nem atualização forçada destrutiva.

## Nova estrutura Unity

Foi iniciado um projeto em `unity/`, preparado para Unity `6000.0.65f1`.

Arquivos iniciais:

- `unity/Packages/manifest.json`
- `unity/ProjectSettings/ProjectVersion.txt`
- `unity/Assets/AetherQuest/Runtime/Network/MatchProtocol.cs`
- `unity/Assets/AetherQuest/Runtime/Network/NakamaSession.cs`
- `unity/Assets/AetherQuest/Runtime/Board/BoardCameraController.cs`
- `unity/Assets/AetherQuest/Runtime/Board/NetworkToken.cs`
- `unity/Assets/AetherQuest/Runtime/Board/BoardRuntime.cs`

Essa base contém o protocolo de mensagens, sessão Nakama, câmera ortográfica,
arrasto suave, snap ao soltar, previews de movimento e aplicação de snapshots.

### Atenção

O código Unity ainda não foi compilado ou importado pelo Editor porque Unity Hub
e Unity Editor não estavam instalados na máquina de origem. Versões de pacotes,
APIs do SDK Nakama, assemblies, serialização e referências de cena precisam ser
validados no primeiro import.

Não considere a vertical slice Unity concluída até:

1. o projeto abrir sem erros;
2. todos os pacotes resolverem;
3. uma cena de bootstrap ser criada;
4. dois clientes conectarem à mesma sala;
5. um token se mover suavemente e sincronizar entre ambos;
6. reconexão e snapshot serem testados.

## Backend Nakama

Existe uma configuração inicial em:

```text
server/docker-compose.yml
```

Ela declara PostgreSQL e Nakama, mas ainda não foi executada porque Docker
Desktop não estava instalado. Os segredos presentes são apenas valores locais
de desenvolvimento e devem ser substituídos antes de qualquer publicação.

Ainda falta implementar o runtime autoritativo do Nakama. O protocolo inicial
reserva opcodes para:

- solicitação de snapshot;
- snapshot;
- preview de movimento;
- commit de movimento;
- criação e remoção de token;
- ping no mapa.

## Arquitetura de sincronização pretendida

Durante interações:

- o cliente reage imediatamente;
- movimentos temporários são enviados em baixa latência e limitados a cerca de
  20 atualizações por segundo;
- clientes remotos interpolam posições;
- o estado definitivo é validado e persistido quando a interação termina;
- ao reconectar, o cliente solicita um snapshot completo;
- informações secretas do mestre nunca são enviadas para jogadores sem
  autorização.

O banco não deve receber uma gravação para cada frame do arrasto.

## Interface pretendida

### PC

- tabuleiro central;
- painel do mestre lateral;
- roster e iniciativa;
- chat e dados;
- atalhos de teclado;
- múltiplas janelas ou painéis destacáveis futuramente.

### Celular e tablet

- tabuleiro ocupando a tela;
- gestos para pan e pinch-to-zoom;
- painéis em bottom sheets;
- alvos e botões com áreas de toque adequadas;
- redução automática de partículas, luzes e resolução quando necessário;
- orientação paisagem preferencial para a mesa.

## Próximos passos obrigatórios

Na nova máquina:

1. Instalar Git e clonar a branch de migração.
2. Instalar Unity Hub.
3. Instalar Unity 6 LTS compatível com `ProjectVersion.txt`.
4. Adicionar Windows Build Support.
5. Adicionar Android Build Support, SDK, NDK e OpenJDK.
6. Instalar Docker Desktop.
7. Abrir `unity/` pelo Unity Hub.
8. Resolver e fixar os pacotes do `manifest.json`.
9. Compilar os scripts e corrigir incompatibilidades verificadas.
10. Criar uma cena `Bootstrap`.
11. Criar uma cena `Lobby`.
12. Criar uma cena `Board`.
13. Criar prefab de token com collider e raycaster compatíveis.
14. Implementar runtime Nakama.
15. Subir o servidor local.
16. Testar dois clientes simultâneos.

Depois da vertical slice:

- campanhas e códigos amigáveis;
- papéis mestre/jogador;
- upload e cache de mapas;
- fog of war;
- fichas;
- iniciativa;
- chat;
- rolagens;
- áudio;
- handouts;
- combate;
- reconexão;
- testes de Android;
- pipeline de builds.

## Regras de segurança

- Nunca colocar chaves secretas no cliente Unity.
- Nunca confiar no cliente para permissões de mestre.
- Validar sala, usuário, papel e propriedade no servidor.
- Não usar valores locais do Docker em produção.
- Não copiar credenciais ou diretórios inteiros de perfil entre máquinas.
- Reautenticar GitHub, Codex e serviços externos na máquina nova.
- Não apagar a versão web até a vertical slice nativa estar validada.

## Estado do Git

Na criação deste handoff, as alterações estavam no checkout local de `main` e
ainda não haviam sido commitadas ou enviadas. O GitHub CLI não estava instalado
na máquina de origem.

Antes de continuar em outra máquina, confirmar:

```text
git status -sb
git branch --show-current
git log -5 --oneline
```

## Prompt recomendado para o novo Codex

```text
Leia completamente HANDOFF.md e AGENTS.md antes de agir.
Continue a migração do AetherQuest para Unity 6 + Nakama.
Primeiro verifique git status, Unity, Docker e a resolução dos pacotes.
Não apague a versão web e não considere os scripts Unity validados sem abrir e
compilar o projeto no Editor.
O primeiro objetivo é uma vertical slice com lobby, dois clientes, mapa, câmera
e token sincronizado com reconexão e snapshot.
```
