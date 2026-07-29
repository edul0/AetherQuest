# Instruções do projeto AetherQuest

Leia `HANDOFF.md` completamente antes de alterar a arquitetura, o cliente Unity
ou o backend Nakama.

## Direção do produto

- O produto final é 100% online e multiplataforma.
- O cliente principal será Unity 6; a aplicação Next.js é legado temporário.
- Priorize Windows e Android na primeira vertical slice.
- Preserve a possibilidade de iOS, macOS e tablets.
- Não use propriedade intelectual, nomes, sistemas ou identidade visual de
  terceiros sem autorização.

## Regras de trabalho

- Não apague nem reescreva a versão web antes de a substituição nativa estar
  funcional e validada.
- Não declare scripts Unity como validados sem compilá-los no Unity Editor.
- Não declare multiplayer funcional sem testar pelo menos dois clientes.
- Fixe versões de dependências e mantenha lockfiles quando disponíveis.
- Nunca versione segredos, tokens, senhas reais ou chaves de produção.
- Preserve alterações do usuário que não pertençam à tarefa atual.
- Antes de mudanças amplas, execute `git status -sb` e inspecione o diff.

## Unity

- Use C# e Unity 6 LTS.
- Prefira URP e Input System.
- Separe domínio, apresentação, input, rede e persistência.
- Evite singletons globais, exceto serviços de ciclo de vida claramente
  definidos, como sessão e composição da aplicação.
- O cliente deve ser responsivo imediatamente; rede confirma o estado depois.
- Movimentos remotos devem ser interpolados.
- Snap de grid deve acontecer no fim do arrasto, não a cada frame.
- Use pooling para tokens, partículas, indicadores e efeitos repetitivos.
- Profile em hardware móvel antes de adicionar efeitos caros.
- UI para celular deve usar áreas de toque e safe areas apropriadas.

## Multiplayer

- Nakama é o backend principal planejado.
- Use mensagens temporárias para previews e commits para estado definitivo.
- O servidor valida permissões, papel, propriedade e limites.
- Um jogador nunca deve receber dados secretos do mestre.
- Reconexão deve recuperar o estado por snapshot e revisão monotônica.
- Mensagens precisam ser versionáveis e tolerantes a duplicação ou atraso.
- Não grave no PostgreSQL a cada frame.

## Validação

Para a versão web:

```text
npm ci
npm run typecheck
npm run build
```

Para Unity:

- abrir o projeto sem erros;
- compilar em modo batch quando o Editor estiver disponível;
- executar EditMode e PlayMode tests;
- testar Windows;
- testar Android físico;
- testar dois clientes na mesma sala;
- testar queda e recuperação de conexão.

Para Nakama:

- subir `server/docker-compose.yml`;
- confirmar PostgreSQL saudável;
- confirmar API em `localhost:7350`;
- confirmar console em `localhost:7351`;
- executar testes do runtime;
- testar autorização negativa, não apenas o caminho feliz.

## Entrega

Toda entrega deve informar:

- o que mudou;
- o que foi realmente testado;
- o que ainda não pôde ser validado;
- riscos e próximos passos;
- branch e commit quando houver publicação.
