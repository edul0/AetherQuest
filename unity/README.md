# AetherQuest Unity

Novo cliente nativo do AetherQuest.

## Requisitos

- Unity Hub
- Unity 6.0 LTS, editor `6000.0.65f1`
- Módulos Windows Build Support e Android Build Support
- Para iOS, um Mac com Xcode é necessário na etapa de exportação
- Docker Desktop para executar o servidor local

## Abrir

1. No Unity Hub, escolha **Add project from disk**.
2. Selecione esta pasta `unity`.
3. Aguarde o Package Manager instalar URP, Input System e Nakama.
4. Use o Input System quando o editor solicitar reinicialização.

O código inicial fica em `Assets/AetherQuest/Runtime`. A primeira cena será construída
no editor após a importação dos pacotes, para que prefabs e referências sejam serializados
pela versão correta do Unity.
