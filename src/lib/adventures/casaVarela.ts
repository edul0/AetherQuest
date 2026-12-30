import type { Adventure } from "@/src/lib/adventures/types";

/**
 * Aventura original da AetherQuest, escrita em volta do mapa "casa na floresta".
 * Posicoes em fracao da imagem (0 a 1), a partir do canto de cima, a esquerda.
 */
const casaVarela: Adventure = {
  id: "casa-varela",
  titulo: "O nome no poço",
  chamada: "Uma casa de hóspedes, três desaparecidos e uma menina que ninguém lembra. Para 2 a 4 jogadores iniciantes, de 1h30 a 2h.",
  cena: { nome: "Casa Varela", mapa: "/mapas/casa-na-floresta.webp", ambiance: "rain", gridSize: 64 },
  criaturas: [
    { modelo: "op-existido", nome: "Hóspede sem rosto", u: 0.385, v: 0.43, pv: 24, nota: "Sobe do porão no ato 2." },
    { modelo: "op-existido", nome: "Hóspede sem rosto", u: 0.13, v: 0.135, pv: 24, nota: "Sai do caixão aberto, no mausoléu." },
    { modelo: "op-vulto", nome: "O Anfitrião", u: 0.182, v: 0.7, pv: 54, nota: "Fica no poço. Perde força quando o nome certo é dito." },
  ],
  arquivos: [
    {
      titulo: "Ordem de serviço",
      tipo: "documento",
      visivel: true,
      texto:
        "CASO: CASA VARELA\n\nTrês hóspedes sumiram em nove dias. Os quartos estavam pagos, as malas continuam lá.\n\nO detalhe que trouxe o caso até vocês: as famílias confirmam os sobrenomes, mas nenhuma consegue dizer o primeiro nome de quem sumiu.\n\nO caseiro, Anselmo Prates, telefonou ontem às 23h40. Falou por onze segundos:\n\n\"Venham antes que eu esqueça quem está ligando.\"\n\nObjetivos\n1. Encontrar Anselmo.\n2. Descobrir o que tira os nomes.\n3. Fazer parar.",
    },
    {
      titulo: "Livro de hóspedes",
      tipo: "documento",
      u: 0.415,
      v: 0.56,
      texto:
        "12/08   ______ Moura        quarto 1\n15/08   ______ Tavares      quarto 1\n19/08   ______ Nogueira     quarto 2\n\nOnde deveria estar o primeiro nome, o papel está liso, sem marca de borracha. Como se nunca tivessem escrito nada ali.\n\nNo pé da página, com letra tremida:\n\n\"Ele só leva o que está escrito e o que é dito em voz alta perto do poço.\"",
      uv: "Débora Moura\nCaio Tavares\nRenata Nogueira\n\nA tinta sumiu. O sulco da caneta, não.",
    },
    {
      titulo: "Bilhete no travesseiro",
      tipo: "carta",
      u: 0.5,
      v: 0.6,
      texto:
        "Acordei e a mulher ao meu lado perguntou quem eu era. Fui rir e percebi que também não sabia.\n\nO sangue é meu. Escrevi meu nome no braço com a faca, para não perder.\n\nJá não consigo ler.",
      uv: "CAIO",
    },
    {
      titulo: "Diário de Anselmo",
      tipo: "carta",
      u: 0.41,
      v: 0.665,
      texto:
        "Os donos tinham uma filha. Sei porque há uma cama pequena no porão e marcas de altura no batente da porta. Pergunto a eles e respondem que nunca tiveram filhos. Não mentem. Eles não lembram.\n\nEla caiu no poço em 2006. O que mora lá embaixo não quis a menina. Quis o nome. Tomou gosto.\n\nEnquanto ninguém disser quem ela é, ele tem a porta aberta e chama isto aqui de casa.\n\nEu sabia o nome. Escrevi num lugar onde ele não olha: junto dela.",
      uv: "Ele responde a perguntas.\nNunca diga o seu nome perto da água.",
    },
    {
      titulo: "Marcas no batente",
      tipo: "documento",
      u: 0.435,
      v: 0.485,
      texto:
        "Riscos de lápis na madeira, na descida do porão, um para cada aniversário. Param na altura do peito de um adulto.\n\nAo lado de cada risco há uma idade: 3, 4, 5, 6, 7, 8.\n\nO nome no alto da coluna foi arrancado junto com a tinta. Sobrou a primeira letra: L.",
    },
    {
      titulo: "Placa do mausoléu",
      tipo: "documento",
      u: 0.14,
      v: 0.17,
      texto:
        "FAMÍLIA VARELA\n\nDois caixões. Num deles, uma placa polida: \"Ofélia Varela, 1931 a 2002\".\n\nNo outro, menor, a placa está em branco. A tampa foi empurrada por dentro.",
      uv: "LÍVIA VARELA\n1998 a 2006\n\nescrito por A. Prates, para que alguém lembre",
    },
  ],
  roteiro: `O NOME NO POÇO
Roteiro do mestre. Os jogadores não veem este arquivo.

A VERDADE
Lívia Varela caiu no poço em 2006. A coisa que vive lá, o Anfitrião, ficou com o nome dela, e todos a esqueceram, até os pais. Desde então, ele toma os nomes de quem dorme na casa. Quem perde o nome vira um hóspede sem rosto.
Para vencer: dizer "Lívia Varela" em voz alta diante do poço.

ANTES DE COMEÇAR
- A "Ordem de serviço" já está liberada. Os outros arquivos estão presos no mapa, escondidos. Toque no olho para mostrar cada um quando o grupo achar.
- As três criaturas estão no mapa, escondidas.
- Antes de aceitar as fichas, deixe a câmera em cima da escada da frente, à direita da casa: os personagens entram onde você está olhando.
- Quem nunca jogou pode escolher um personagem pronto na hora de entrar.
- Avise os jogadores: a lanterna roxa, dentro de cada arquivo, serve para alguma coisa.

ATO 1: A CASA (30 a 40 min)
Chuva fina, neblina verde, uma abóbora acesa no jardim. A porta está encostada. A lareira ainda queima, e ninguém responde.
Deixe explorarem na ordem que quiserem:
- Sala: três xícaras servidas, uma ainda morna. Percepção DT 15: há quatro cadeiras afastadas da mesa, mas só três marcas de pés.
- Balcão da cozinha: Livro de hóspedes.
- Quarto, cama com sangue: Bilhete no travesseiro. Medicina DT 15: o corte foi feito pela própria pessoa, há dois dias.
- Escrivaninha: Diário de Anselmo.
- Banheira: água limpa, cheia até a borda. Quem olhar o reflexo por muito tempo faz Vontade DT 15. Se falhar, perde 1d4 de Sanidade: o reflexo demora a imitar.
Se travarem: o telefone toca. É Anselmo, sussurrando: "O porão. Olhem a altura dela."

ATO 2: O PORÃO (20 a 30 min)
Na descida estão as Marcas no batente. Lá embaixo há uma cama pequena e, sentado nela, Anselmo. Vivo, assustado, sem lembrar como se chama. Se alguém disser o nome dele, ele chora de alívio e ajuda: conta do mausoléu.
Quando o grupo for subir, revele o primeiro Hóspede sem rosto (toque nele, "Aparição"). É o primeiro combate.
Saída sem luta: chamar pelo nome certo, Caio, Débora ou Renata (lanterna no Livro de hóspedes). Ele para, chora e se desfaz.

ATO 3: O MAUSOLÉU (15 a 20 min)
As mãos de pedra ficam na entrada, de palmas abertas. Os nomes estão na Placa do mausoléu. Sem a lanterna, Investigação DT 20 sente as letras com os dedos.
O segundo Hóspede sem rosto sai do caixão se alguém abrir a tampa ou falar o próprio nome em voz alta.

ATO 4: O POÇO (20 a 30 min)
A água brilha azul. Uma voz de criança, educada, pergunta: "E você, como se chama?"
Quem responder com o nome verdadeiro faz Vontade DT 20. Se falhar, perde 1d6 de Sanidade e fica sem nome: os outros só podem chamar o personagem de "você" até o fim da cena.
Quando recusarem ou atacarem, revele o Anfitrião.
O combate:
- Ele começa com 54 de vida.
- Dizer "Lívia Varela" pela primeira vez: ele perde 25 de vida e fica atordoado por 1 rodada. Use o Ajuste do mestre e ponha a condição na ordem de turnos.
- Cada hóspede chamado pelo nome completo perto do poço: ele perde 5 de vida.
- Sem o nome da menina ele ainda pode ser vencido, mas volta em um ano. Diga isso ao grupo com a voz dele.

SEGREDOS PARA SUSSURRAR
No Chat, aba Segredos, só o jogador escolhido lê. "Visão" toma a tela dele.
- Na sala, para um jogador: "A quarta cadeira está quente."
- Depois do espelho d'água, como visão: "O seu reflexo piscou antes de você."
- Para quem perder o nome no poço: "Você ouve os outros chamando alguém. Demora a entender que é você."
- Para o mais desconfiado do grupo: "Você tem certeza de que eram tantos no carro?"
A tela de cada jogador também escurece e falha conforme a Sanidade dele cai.

FINAL
A água apaga. Em algum lugar da casa, uma mulher grita um nome que não dizia há vinte anos.
Se salvaram Anselmo, ele pede uma caneta e escreve o próprio nome no livro, bem devagar.
Se alguém ficou sem nome, a última cena é essa pessoa abrindo a carteira. O documento está em branco.

SE O GRUPO FOR
- De 2 jogadores: use só um Hóspede sem rosto e tire 15 da vida do Anfitrião.
- De Ordem 2 ou D&D: mantenha a história e troque as perícias pelas mais próximas da ficha.
Os números das criaturas são uma base para começar. Ajuste durante o jogo, se precisar.`,
};

export default casaVarela;
