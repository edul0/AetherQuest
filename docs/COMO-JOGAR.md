# Como jogar no AetherQuest

Site: https://aetherquestrpg.vercel.app


## Começar rapido: aventura pronta

Em **Sessões**, como mestre, abra a pasta **Aventura pronta** e toque em
**Montar e abrir**. O app cria a sessão "O nome no poço" com o mapa, três
criaturas escondidas, seis pistas e o **Roteiro do mestre**, que fica em
Arquivos e nunca aparece para os jogadores. Leia o roteiro antes de jogar,
mande o convite e aceite as fichas.

## Mestre: abrir a mesa

1. Entre no site. Na sala de investigação, coloque a fita na TV e preencha o termo (login).
2. Escolha **Mestre** e crie uma sala com **Criar sala**.
3. No **Menu** da mesa, toque em **Copiar** ao lado do convite. Mande o link para os jogadores.
4. Monte a cena: em **Cena**, escolha o mapa, a grade, a névoa e as paredes. Coloque monstros pelo bestiário.

## Jogador: entrar

1. Abra o link do convite e preencha o termo (crie a conta se for a primeira vez).
2. Escolha uma ficha sua ou crie uma nova. O mestre recebe o pedido e toca em **Aceitar**.
3. Seu token aparece no mapa. **Ficha** abre a sua ficha; **Chat** tem os dados.
- Primeira vez? Em **Escolher ficha** há quatro personagens prontos de Ordem.
- Se a internet cair, a mesa avisa e se atualiza sozinha quando voltar.

## Durante a sessão

- **Teste** (mestre): escolha a perícia, a DT e quem rola. Cada jogador recebe um cartão com **Rolar**, e o resultado volta para o mestre e para o chat.
- **Arquivos** (mestre): crie documentos e fotos, mostre ou esconda para os jogadores, ou prenda no mapa como papéis. Tocar num papel abre a inspeção: girar, aumentar o brilho e acender a lanterna UV.
- **Turno** (mestre): role a iniciativa e comece o combate. A câmera segue o personagem da vez.
- **Som da mesa** (alto-falante no topo): cada um ajusta o seu volume. O mestre envia músicas e a que ele tocar toca para todos; a marcada com as espadas entra sozinha no combate.
- **Segredos** (aba do Chat): o mestre escreve para um jogador só, e o jogador escreve só para o mestre. Com **Visão** marcada, a mensagem toma a tela de quem recebe.
- A tela do jogador reage à Sanidade do personagem. Dá para desligar no alto-falante.
- **Quadro** (barra de baixo): cortiça de todos. Prenda notas e pistas, arraste e ligue com fio vermelho. Pista que o mestre prendeu sem revelar aparece virada.
- Quando o mestre pede um teste, dá para **chacoalhar o celular** em vez de tocar em Rolar (Android).
- **Trocar de cena**: o mestre abre outra cena em Locais e prepara sozinho; os jogadores continuam onde estão. Em **Trazer todos**, o grupo muda junto. Em **Só alguém**, o grupo se divide, e cada jogador vê a cena do próprio personagem.

## Combate

- Na sua vez aparecem as ações do seu sistema. Toque numa ação para marcar que já gastou; elas voltam na sua próxima vez.
- Para atacar, abra **Ataque** no painel do seu token, escolha a arma e toque no inimigo no mapa.
- O painel mostra a distância. Fora do alcance, o jogador não rola: use **Avançar** para chegar perto (gasta o Movimento).
- O dano que um jogador causa em ficha do mestre vira um pedido; o mestre aprova.
- Condições (caído, sangrando, atordoado…) têm rodadas e somem sozinhas. Quem sangra gera um aviso de dano para o mestre.
- Na vez de um monstro, o mestre já recebe os ataques dele mirando no personagem mais perto.

## Para o mestre que hospeda

- O banco é o Supabase do projeto `bekjfcjlywgrsfqkakfn`. Migrações novas ficam em `supabase/migrations/` e são rodadas no SQL Editor desse projeto.
- Cada push no `main` publica sozinho na Vercel.
