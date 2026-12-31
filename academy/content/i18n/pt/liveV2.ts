import type { AreaText } from '../../types';

/** The new Live (docs switch live-v2): the texts of ../../liveV2.ts, same ids and block order. */
export const liveV2Texts: AreaText['articles'] = [
  {
    id: "live-v2-screen",
    title: "A tela da música: faixa, música e botões",
    summary: "O que há na tela da música: a faixa no alto, a música, os botões embaixo, e como ela muda em telas largas.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["tela do live", "faixa do alto", "transporte", "anterior", "próximo", "coluna", "deck", "fim da setlist", "offline"],
    related: ["live-v2-options", "live-v2-lead-a-song", "live-v2-follow-the-leader", "stage-mode"],
    body: [
      {
        type: "p",
        text: "No dia do show, **Live** (num ensaio, **Ensaiar**) abre a tela na música. Uma faixa no alto diz em que ponto da setlist a banda está, a música ocupa o centro e os botões grandes ficam embaixo. Todo o resto está em **Opções** (veja [[live-v2-options]]).",
      },
      { type: "shot", id: "live-v2-screen", caption: "A tela antes da primeira música: a música com suas linhas de acordes, o andamento da contagem ao lado do tom, e Play." },
      {
        type: "list",
        title: "A faixa no alto",
        items: [
          "No alto, em letra pequena, quem conduz: **Você conduz** para o admin, **Seguindo** e o nome do líder para um membro. Abaixo, a posição da música na setlist e o título, por exemplo 04/12 Superstition. Uma música pulada hoje aparece riscada.",
          "Sob o título, o tom e o BPM, depois **Próximo** e o título da próxima música, ou **Última música**. Para o admin que conduz, o BPM é o da contagem, por exemplo “Contagem · 100 BPM”. As músicas puladas hoje ficam de fora, e cada música mantém o seu número.",
          "Uma barra fina com um trecho para cada seção da música. Enquanto a banda toca, a seção que está tocando fica acesa.",
          "Toque na faixa para abrir a setlist. Você continua seguindo o líder enquanto lê.",
          "À direita há dois botões redondos: **Opções** e X (**Sair do Live**; num ensaio, **Sair do ensaio**). Numa tela muito estreita aparece só **Opções**, com a saída dentro.",
          "Sem internet, uma etiqueta diz **Offline**, **Offline · Bluetooth**, ou “Offline · …” com a hora em que as músicas foram salvas no dispositivo.",
        ],
      },
      {
        type: "list",
        title: "Os botões embaixo",
        items: [
          "**Anterior** e **Próximo** vão para a música anterior e para a próxima. Numa tela estreita são só setas. Enquanto uma música toca, segure o botão por meio segundo para trocar: um toque só diz **Segure para trocar de música**.",
          "O botão do meio muda conforme o momento. Para o admin que conduz é **Play**. Enquanto a música toca, diz **Tocando**; no ensaio é **Pausar**, depois **Retomar**. Numa música sem BPM diz **Você conduz** (veja [[live-v2-lead-a-song]]).",
          "**Parar** tem o seu próprio lugar ao lado, para o admin que conduz, e fica apagado quando nada toca. Segure para parar a música para todos; durante a contagem basta um toque.",
          "Quando uma música termina, a barra diz **Fim da música** e fica ali. O botão do meio de quem conduz vira **Do início**, para tocar de novo; com **Próximo** basta um toque para seguir.",
          "Para um membro é **Seguindo**, **Voltar já** ou **Seguir** (veja [[live-v2-follow-the-leader]]). Numa música com andamento, o membro tem ao lado também a luz do tempo: o andamento com **Luz** embaixo (**Luz do tempo** em telas largas); um toque inicia ou para (veja [[stage-click]]).",
        ],
      },
      {
        type: "list",
        title: "Sobre a música",
        items: [
          "**A seguir**, perto do fim da música (veja [[live-v2-up-next]]).",
          "As suas notas sobre a música, quando estão ativadas (veja [[my-notes-and-files]]).",
          "Quando a última música da setlist termina, **Fim da setlist** e **Sair do Live** (**Sair do ensaio** num ensaio).",
        ],
      },
      {
        type: "list",
        title: "Silêncio enquanto você toca",
        items: [
          "Enquanto você toca, as notificações do BandWith não aparecem nem tocam: elas esperam em Avisos com o número vermelho, e uma linha diz quantas chegaram quando você fecha a tela da música. Fora dela é igual enquanto toca uma música, um clique ou uma contagem. O aviso do celular para sair também espera: se a hora dele passar enquanto você toca, ele não aparece depois.",
          "No Android, toque em **Permitir** ao lado de **Silencie ligações e notificações enquanto toca**, uma vez só, e ative o acesso para o BandWith. A partir daí o Não perturbe liga quando você toca e desliga depois: ligações e outros apps ficam mudos. No Android 10 a 14, um app que você deixa passar no Não perturbe ainda toca. Em um celular mais antigo, uma ligação ainda pode aparecer na tela e, se o seu próprio Não perturbe já estiver ligado, é ele que decide quem pode tocar. Os alarmes ainda tocam. Depois de três horas sem um toque, sem música nova e sem nada tocando, as ligações voltam a tocar até o próximo toque ou música.",
          "No iPhone e no iPad, um app não pode silenciar as ligações. Toque em **Como** ao lado de **Silencie as ligações enquanto toca**: com esses passos você cria uma vez um Foco só para o BandWith, que liga sozinho enquanto o BandWith está aberto. Deixe as Notificações Relevantes desativadas: com elas ativadas, lembretes e entregas ainda tocam. O seu Não Perturbe fica como está.",
          "No computador, ative você o Não perturbe: uma página da web não consegue silenciar outros programas.",
          "A linha aparece antes da primeira música, nunca sobre uma que já começou. Se você fechar, ela está em **Banda** › **Você e ajustes** › **Notificações**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Conduz. O botão do meio é **Play** (no ensaio, depois **Pausar**), com **Parar** ao lado, e ir para outra música move a banda toda." },
          { role: "member", text: "Segue. O botão do meio é **Seguindo**, e ir para outra música é uma olhada que volta sozinha para a música do líder." },
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["phone", "phoneLand", "duoClosed"], text: "A faixa, a música e os botões, como descrito acima." },
          {
            devices: ["tablet", "web", "duoBook"],
            text: "Numa tela larga na horizontal e num celular de duas telas aberto como livro, uma coluna ao lado da música traz o local, **Setlist** com todas as músicas (a atual destacada, a próxima com um contorno, **A seguir** e a entrada dela), o acorde a tocar agora e o próximo em tamanho grande, o ponto em que a banda está (“Verso 1 · Compasso 7”) e um mapa das seções. Toque numa música da coluna para ir até ela. Uma linha de título acima da música diz **Você conduz**, **Seguindo**, **Espiando** ou **Por conta própria**. **Opções** passa para o fim da fileira de baixo.",
          },
          {
            devices: ["tablet"],
            text: "Num tablet na vertical, um deck acima da música traz um ponto para cada música da setlist, a linha de título, o acorde de agora e o próximo em tamanho grande, o ponto em que a banda está, as seções com o nome e a entrada da próxima música. A letra fica em duas colunas quando a tela é larga o bastante.",
          },
          {
            devices: ["duoLaptop"],
            text: "A música fica na metade em pé. A metade deitada traz o acorde de agora e o próximo, o ponto em que a banda está, o mapa das seções, a entrada da próxima música e os botões.",
          },
        ],
      },
    ],
  },
  {
    id: "live-v2-options",
    title: "Opções na tela da música: visualizações, tamanho do texto e ferramentas",
    summary: "Tudo o que há na folha Opções da tela da música, linha por linha.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["opções", "acordes grandes", "tamanho do texto", "transpor", "destaque em movimento", "próximo acorde", "conexão", "tela cheia", "sair do ao vivo"],
    related: ["live-v2-screen", "live-v2-chords-on-the-beat", "live-v2-arrangement"],
    body: [
      {
        type: "p",
        text: "Toque em **Opções** na faixa, ou no fim da fileira de baixo numa tela larga. A folha traz tudo o que você não precisa a cada compasso. Uma linha só aparece quando tem a ver com a música e com você.",
      },
      {
        type: "table",
        head: ["Linha", "O que faz"],
        rows: [
          ["**Parar a música para todos**", "Aparece enquanto toca uma música ou a contagem, para quem conduz: para com um toque, se segurar **Parar** for difícil."],
          [
            "**Letra**, **Letra e acordes**, **Grade de acordes**, **Acordes grandes**",
            "A visualização da música. Só são oferecidas as visualizações que esta música tem. **Acordes grandes** mostra o acorde a tocar agora e o próximo em tamanho muito grande no lugar da música. É oferecida numa música com acordes e BPM, e a escolha fica neste dispositivo.",
          ],
          ["**Tamanho do texto**", "− e + diminuem ou aumentam o texto da música."],
          ["**Meu tom**", "− e + descem ou sobem os acordes um semitom, só para você. Aparece quando a música tem acordes."],
          ["**Arranjo**", "Só admins: a ordem em que as seções da música são tocadas (veja [[live-v2-arrangement]])."],
          ["**Destaque em movimento**", "Ativado, o acorde a tocar agora acende enquanto a banda toca. Desativado, fica oculto neste dispositivo (veja [[live-v2-chords-on-the-beat]])."],
          ["**Mostrar o próximo acorde**", "**Não**, **½ tempo** ou **1 tempo**: com quanta antecedência o próximo acorde ganha contorno, neste dispositivo."],
          ["**Acordes simplificados**", "Ativada, os acordes de passagem (um tempo ou menos) saem da grade de acordes e da letra neste dispositivo; o acorde anterior continua. Começa desativada."],
          ["**Conexão**", "**Internet** e **Bluetooth**: um ponto aceso quer dizer que essa ligação com a banda funciona agora."],
          ["**Para ensaios**", "**Luz do tempo** liga ou desliga a luz do tempo. **Contagem** abre as opções da contagem (veja [[stage-click]] e [[count-in]])."],
          ["**Enquanto a música toca**", "**Repetir** e **Tap tempo** do líder, mostrados enquanto a banda toca a música (veja [[live-v2-lead-a-song]])."],
          ["As suas notas", "A chave e os botões das suas notas sobre esta música (veja [[my-notes-and-files]])."],
          ["**Cabine: áudio daqui**", "Os admins, e o membro escolhido como cabine para o evento: faz deste dispositivo o que toca o áudio das músicas (veja [[stage-manager]]). Quando ele toca, os controles voltam para a tela."],
          ["**Tela cheia**", "Dá à música a tela inteira. A faixa e os botões ficam."],
          ["**Sair do Live**", "Fecha a tela da música. No ensaio a linha diz **Sair do ensaio**."],
        ],
      },
    ],
  },
  {
    id: "live-v2-lead-a-song",
    title: "Conduzir uma música: Play, sincronizar aqui e tap tempo",
    summary: "Como admin que conduz, dê a contagem à banda com um só botão, leve todos a um ponto da música e marque o andamento com toques.",
    roles: ["admin"],
    kind: "task",
    keywords: ["play", "contagem", "parar", "primeiro acorde", "sincronizar aqui", "toque longo", "tap tempo", "repetir", "soltar", "continuar", "playback", "faixa + banda"],
    related: ["live-v2-screen", "live-v2-chords-on-the-beat", "live-v2-step-songs", "count-in", "song-live-settings"],
    body: [
      {
        type: "p",
        text: "Como admin que conduz, você começa cada música com um só botão. A banda recebe a contagem e depois cada celular segue a música desde o compasso 1.",
      },
      {
        type: "steps",
        title: "Começar uma música",
        items: [
          "Vá até a música com **Próximo**, **Anterior** ou pela setlist.",
          "Toque em **Play**. Sob o título da música você lê o andamento da contagem, por exemplo “Contagem · 100 BPM”.",
          "Acompanhe a contagem: ela corre em todos os celulares. No último tempo a tela mostra **Primeiro acorde** com o acorde em que começar.",
          "Toque: a música começa no compasso 1 para todos. Para parar para a banda toda, segure **Parar**, ao lado do botão do meio: um toque sem querer não corta a música. Durante a contagem basta um toque. No ensaio o botão do meio é **Pausar**, depois **Retomar** desse compasso ou **Do início** (veja [[stage-mode]]).",
        ],
      },
      {
        type: "list",
        items: [
          "**Play** está em toda música com BPM, também com playback ou enquanto a cabine toca o áudio. O arquivo da cabine começa alinhado com o compasso 1 da banda, e no meio você lê **Faixa + banda** enquanto essa faixa toca.",
          "Uma música sem BPM não pode ter contagem: o botão diz **Você conduz** e a banda segue você mesmo assim de uma música para outra. Para colocar o BPM veja [[song-live-settings]].",
          "Quem faz a contagem, o app ou alguém da banda, é escolhido nas opções da contagem (veja [[count-in]]).",
        ],
      },
      {
        type: "steps",
        title: "Levar a banda a um ponto da música",
        items: [
          "Enquanto a banda toca a música, mantenha pressionado um compasso, uma linha ou uma seção.",
          "Confira o lugar: ele fica marcado, e um cartão pergunta **Sincronizar a banda aqui?**",
          "Toque em **Sincronizar a banda aqui**. Todos pulam para esse ponto, no tempo mais próximo. **Cancelar** deixa a banda onde está.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Um toque simples na música não move ninguém, então um toque sem querer não consegue mover a banda. O cartão some sozinho depois de 8 segundos sem resposta.",
      },
      {
        type: "steps",
        title: "Marcar o andamento com toques",
        items: [
          "Enquanto a banda toca a música, abra **Opções**.",
          "Em **Enquanto a música toca**, toque em **Tap tempo** quatro vezes, firme e no tempo. Depois do primeiro toque o botão faz a contagem regressiva: **Mais 3 toques**.",
          "Leia o novo BPM no botão depois do quarto toque. As telas da banda seguem esse andamento e ninguém perde o lugar na música.",
        ],
      },
      {
        type: "list",
        title: "Repetir uma seção ou esperar",
        items: [
          "**Repetir**, ao lado de **Tap tempo**, repete a seção que está tocando (um vamp, um solo) até você tocar em **Soltar**. Enquanto ela se repete, **Soltar** também fica sobre a música.",
          "Numa fermata a música espera por você: toque em **Continuar** sobre a música.",
          "Com um pedal, enquanto a banda toca a música, uma pisada leva todos para a seção seguinte ou para a anterior, no tempo. Na primeira e na última seção, mantenha-o pisado para ir à música anterior ou seguinte.",
        ],
      },
    ],
  },
  {
    id: "live-v2-follow-the-leader",
    title: "Seguir o líder, olhar adiante e voltar",
    summary: "Como membro, siga a música e a posição do líder, olhe outra música por um momento, ou fique por conta própria.",
    roles: ["member"],
    kind: "task",
    keywords: ["seguir", "seguindo", "olhada", "espiando", "voltar já", "fico aqui", "por conta própria", "voltar ao vivo"],
    related: ["live-v2-screen", "live-v2-step-songs", "live-v2-chords-on-the-beat", "stage-bluetooth-sync"],
    body: [
      {
        type: "p",
        text: "Ao abrir a tela da música você segue o líder. Ainda não há ninguém? No meio aparece **Aguardando o líder** e você move a sua tela. Quando o líder entra, a música da sua tela muda com ele, e enquanto a banda toca o destaque acompanha a música. Um só botão vale para as duas coisas: o do meio, **Seguindo**. Se o seu dispositivo fica sem sinal, ele diz **Sem sinal** e volta a seguir sozinho quando o sinal volta.",
      },
      {
        type: "steps",
        title: "Olhar outra música",
        items: [
          "Toque em **Próximo** ou **Anterior**, deslize a música para o lado, ou toque na faixa e escolha uma música da setlist.",
          "Olhe a faixa: ela diz **Espiando** e um anel faz a contagem regressiva. O botão do meio diz **Voltar já**, com os segundos que faltam embaixo.",
          "Espere: depois de 8 segundos a sua tela volta para a música do líder, no ponto em que a banda está. Cada toque recomeça os 8 segundos.",
          "Toque em **Voltar já** para voltar na hora.",
        ],
      },
      {
        type: "steps",
        title: "Ficar por conta própria",
        items: [
          "Toque em **Fico aqui** na faixa enquanto olha outra música. A faixa diz **Por conta própria** e nada move a sua tela.",
          "Toque em **Seguir** para voltar para a banda.",
        ],
      },
      {
        type: "list",
        items: [
          "Tocar em **Seguindo** também deixa você por conta própria, a qualquer momento.",
          "Olhar outra música muda só a sua tela. O líder e o resto da banda não veem.",
          "Embaixo de **Seguindo** você lê **Faixa + banda** enquanto o playback da música toca.",
          "Sem internet você continua seguindo por Bluetooth quando o celular do líder está perto (veja [[stage-bluetooth-sync]]).",
        ],
      },
    ],
  },
  {
    id: "live-v2-chords-on-the-beat",
    title: "O acorde a tocar agora, aceso no seu tempo",
    summary: "Enquanto a banda toca, o acorde a tocar agora acende no seu tempo e o próximo ganha contorno um pouco antes.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["sincronia de acordes", "destaque", "destaque em movimento", "próximo acorde", "meio tempo", "acordes grandes", "agora", "próximo"],
    related: ["live-v2-options", "live-v2-lead-a-song", "live-v2-follow-the-leader"],
    body: [
      {
        type: "p",
        text: "Enquanto a banda toca uma música, o acorde a tocar agora acende no seu tempo, na grade e nos acordes sobre a letra. O compasso em que ele está mantém um destaque suave. A linha que está sendo cantada fica colorida, com uma barra fina ao longo da borda esquerda, para você achar seu lugar num relance. Nada na tela se mexe ou muda de tamanho.",
      },
      { type: "shot", id: "live-v2-chords-lit", caption: "G aceso no seu tempo na linha de acordes da estrofe, a linha levemente acesa e a linha cantada colorida, com a barra na borda." },
      {
        type: "list",
        items: [
          "Os acordes escritos como uma linha no topo de uma parte, por exemplo ♪ [Am] [F] [C] [G], são a progressão dessa parte: repetem compasso a compasso sob as linhas cantadas, e a linha fica levemente acesa enquanto toca. Barras (|) ou um espaço maior marcam os compassos; sem eles, cada acorde é um compasso.",
          "Uma linha sem nada cantado depois, como uma introdução ou um solo, toca seus compassos tantas vezes quanto diz seu “x2”, “(x3)” ou “repeat”. Palavras como “to top” ou “D.C.” aparecem, mas não são tocadas.",
          "Uma parte escrita sem acordes próprios, como uma segunda estrofe, toca a linha da última parte do mesmo tipo. O acorde aparece em **Acordes grandes** e ao lado da música em telas largas; nada acende na outra parte.",
          "O próximo acorde ganha contorno um pouco antes, para você ver a mudança chegando. Uma repetição do acorde que está tocando não ganha contorno.",
          "Escolha a antecedência em **Opções**, em **Mostrar o próximo acorde**: **Não**, **½ tempo** ou **1 tempo**. Começa em **½ tempo**.",
          "**Acordes simplificados** em **Opções** oculta os acordes de passagem, de um tempo ou menos, na grade de acordes e na letra neste dispositivo. O acorde anterior continua sendo o que se toca. Começa desativada.",
          "**Destaque em movimento** em **Opções** oculta o destaque neste dispositivo. Começa ativado.",
          "As duas escolhas ficam no dispositivo, não na sua conta.",
          "**Acordes grandes** em **Opções** mostra só o acorde de agora e o próximo, bem grandes.",
          "É preciso uma música com acordes e BPM que o líder começou com **Play** (veja [[live-v2-lead-a-song]]).",
        ],
      },
      {
        type: "devices",
        rows: [
          {
            devices: ["tablet", "web", "duoBook", "duoLaptop"],
            text: "O acorde de agora e o próximo também aparecem em tamanho grande ao lado, acima ou abaixo da música, com os tempos que faltam para a mudança.",
          },
        ],
      },
    ],
  },
  {
    id: "live-v2-step-songs",
    title: "Ir para outra música: botões, deslizar, pedais e Desfazer",
    summary: "Quatro jeitos de ir para a próxima música ou para a anterior enquanto você toca, e como o líder desfaz um deslize.",
    roles: ["admin", "member"],
    kind: "task",
    keywords: ["deslizar", "pedal", "vira-páginas", "próxima música", "música anterior", "desfazer", "setas", "page down"],
    related: ["live-v2-screen", "live-v2-follow-the-leader", "live-v2-lead-a-song"],
    body: [
      {
        type: "p",
        text: "Há quatro formas de ir para outra música enquanto você toca. As músicas puladas hoje são ignoradas.",
      },
      {
        type: "list",
        items: [
          "Toque em **Próximo** ou **Anterior** embaixo. Enquanto uma música toca, segure por meio segundo.",
          "Deslize a música para o lado: para a esquerda para a próxima música, para a direita para a anterior.",
          "Pise num pedal vira-páginas ou aperte uma tecla: → e Page Down vão para a próxima música, ← e Page Up para a anterior, em todas as visualizações. Numa partitura com as páginas paradas, eles viram primeiro as páginas. Enquanto uma música toca, quem conduz o mantém pisado: uma só pisada nunca muda de música.",
          "Toque na faixa e escolha uma música da setlist.",
        ],
      },
      {
        type: "roles",
        rows: [
          {
            role: "admin",
            text: "Cada passo move a banda toda. Depois de um deslize, **Banda movida para … · Desfazer** aparece por 3 segundos: toque para trazer a banda de volta para a música de antes. Enquanto uma música toca, o seu deslize não troca de música: use **Anterior**, **Próximo** ou a setlist. Sem nada tocando, ou em pausa, ele troca. Enquanto a banda toca uma música, ou a música está em pausa, o pedal passa pelas seções dela (veja [[live-v2-lead-a-song]]).",
          },
          { role: "member", text: "Um passo é uma olhada em outra música: a sua tela volta sozinha para a música do líder (veja [[live-v2-follow-the-leader]])." },
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Um deslize só conta quando é claramente para o lado e não começa na borda da tela, então rolar a letra não troca de música. Numa grade mais larga que a tela, ou em páginas ampliadas, o dedo para o lado move só elas e a música fica.",
      },
    ],
  },
  {
    id: "live-v2-up-next",
    title: "A seguir: a próxima música e quem começa",
    summary: "Perto do fim de uma música, um cartão mostra o tom, o BPM e a entrada da próxima música, e avisa quando é você quem começa.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["a seguir", "entrada", "quem começa", "você começa", "primeiro acorde", "próxima música", "tom", "emenda"],
    related: ["live-v2-screen", "live-v2-lead-a-song", "live-v2-step-songs"],
    body: [
      {
        type: "p",
        text: "Enquanto a banda toca uma música, na última seção ou nos últimos 8 compassos, um cartão sobre a música diz **A seguir**. A faixa já dá o nome da próxima música; o cartão acrescenta o que você precisa para começá-la.",
      },
      {
        type: "list",
        items: [
          "O tom e o BPM da próxima música.",
          "A entrada dela, quando a música tem uma: quem começa, como (contagem, virada de bateria, um acorde, nota única, pad, a faixa ou entrada livre), em que acorde, por quantos compassos e tempos, e uma nota curta. Por exemplo “Sam começa: virada de bateria · em Em7 · 1 compasso”.",
          "Quando a entrada indica você, pela sua conta ou pelo instrumento que você toca, o cartão fica preenchido com a cor de destaque e diz **Você começa**.",
          "A setlist de um show pode ter uma entrada própria para uma música. Ela vale no lugar da entrada da música, detalhe por detalhe.",
          "No último tempo da contagem, **Primeiro acorde** mostra o acorde da entrada, ou então o primeiro acorde da música.",
          "As músicas puladas hoje não contam: o cartão fala da próxima música que a banda vai tocar.",
          "A última música não tem cartão. Quando ela termina, a tela diz **Fim da setlist**.",
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["tablet", "web", "duoBook"], text: "Na horizontal, a entrada também fica embaixo da próxima música na coluna da setlist." },
          { devices: ["tablet", "duoLaptop"], text: "Num tablet na vertical e na metade deitada de um celular de duas telas dobrado como notebook, a entrada da próxima música fica no deck durante a música toda: um cartão preenchido **Você começa** quando é a sua vez, uma linha nos outros casos." },
        ],
      },
    ],
  },
  {
    id: "live-v2-arrangement",
    title: "Mudar a ordem em que as seções de uma música são tocadas",
    summary: "Como admin, defina a ordem das seções de uma música só para hoje à noite ou para sempre, em Opções na tela da música.",
    roles: ["admin"],
    kind: "task",
    keywords: ["arranjo", "ordem das seções", "versão curta", "só hoje à noite", "sempre", "repetir o refrão", "pular um verso", "como está escrito"],
    related: ["live-v2-options", "live-v2-lead-a-song", "lyrics-and-chords-format"],
    body: [
      {
        type: "p",
        text: "O arranjo de uma música é a ordem em que a banda toca as seções dela: repetir o refrão, tirar um verso, fazer uma versão curta hoje à noite. O destaque, os compassos, as linhas e os acordes seguem essa ordem em todos os celulares.",
      },
      {
        type: "steps",
        items: [
          "Na tela da música, vá até a música e toque em **Opções**.",
          "Toque em **Arranjo**. A linha mostra a ordem tocada agora.",
          "Em **Ordem**, suba ou desça uma seção com as setas, ou tire-a com ×.",
          "Em **Adicionar uma seção**, toque no nome de uma seção para colocá-la no fim da ordem. Toque de novo para tocá-la mais uma vez.",
          "Em **Salvar para**, escolha **Só hoje à noite** (a setlist deste show) ou **Sempre** (a própria música).",
          "Toque em **Salvar**.",
        ],
      },
      {
        type: "list",
        items: [
          "**Como está escrito** devolve a ordem à música como ela está escrita. Toque em **Salvar** para deixar assim.",
          "A ordem de hoje à noite vale no lugar da ordem da música, inteira. A folha diz qual está em uso: “Hoje à noite tem uma ordem própria.” ou “A música tem uma ordem própria.”",
          "A linha existe numa música com pelo menos duas seções.",
          "Uma música tocada com playback mantém a ordem da gravação: a linha diz **Como a gravação** e a folha não tem nada para mudar.",
          "Num ensaio não há **Só hoje à noite**: a ordem é salva na música.",
          "O dispositivo da cabine não toca nenhum arquivo de áudio numa música com ordem própria.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Se a gravação da música é cortada e as seções dela estão marcadas (veja [[live-v2-track-sections]]), as telas da banda seguem essas seções e o dispositivo do diretor de palco ainda toca o arquivo. Uma ordem de vocês, ou **Como está escrito**, vale mais que elas: aí nenhum arquivo toca.",
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Define a ordem em **Opções**." },
          { role: "member", text: "Segue a ordem na tela. Em **Opções** não há a linha **Arranjo**." },
        ],
      },
    ],
  },
  {
    id: "live-v2-tempo-map",
    title: "Encontrar o andamento de uma gravação, o compasso 1 e as mudanças",
    summary: "Como admin, deixe o app ouvir o arquivo da música: em Faixa ele encontra o BPM, o compasso 1 e as mudanças de andamento, para que cada tela a siga compasso a compasso.",
    roles: ["admin"],
    kind: "task",
    keywords: ["mapa de andamento", "mudança de andamento", "playback", "sequência", "faixa de clique", "clique", "midi", "daw", "compasso 1", "primeiro tempo forte", "ritardando"],
    related: ["live-v2-lead-a-song", "edit-or-delete-a-song", "song-live-settings", "song-fields"],
    body: [
      {
        type: "p",
        text: "Com um arquivo na música (a gravação ou um playback), o app pode ouvi-lo e encontrar o BPM, onde está o compasso 1 e cada aceleração ou freada. O destaque, os acordes, a luz do tempo e a contagem passam a segui-lo compasso a compasso em cada celular.",
      },
      {
        type: "steps",
        title: "Encontrar o andamento",
        items: [
          "Na página da música, abra **Opções** (•••), toque em **Editar música**. Em **Detalhes**, em **Faixa**, toque em **Fazer a letra acompanhar**. Na primeira vez o app ouve o arquivo no seu dispositivo: leva alguns segundos, mais numa música longa.",
          "**Faixa** abre em **Andamento**, com a música desenhada nos compassos. Toque em **Tocar** com **Clique** ligado. O app pode errar: o clique agudo cai no primeiro tempo de cada compasso? Então toque em **No tempo**. Se não, **Fora do tempo** leva você ao 1.",
          "O próprio andamento está errado, rápido demais ou lento demais? Abra a linha do andamento e toque em **Metade** ou **Dobro**, ou bata o tempo em **Tap**. **Procurar de novo** ouve o arquivo outra vez.",
          "Quando o arquivo pode ser contado de mais de um jeito, você escolhe: **Usar** pega um, **Manter** deixa o que há, e cada um tem seu botão para ouvir. Quando a música diz um BPM diferente do arquivo, o app pergunta qual é o certo: **Andamento do playback** ou **Andamento da música**.",
          "Com um arquivo em estéreo, o app pode oferecer um clique em um lado: **Adicionar clique** ou **Manter estéreo**. Toque em **Salvar** no topo da música: tudo é salvo com ela.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Um link do YouTube, Spotify ou outro não pode ser ouvido. Adicione o arquivo em **Detalhes** com **Adicionar um playback**, ou toque em **Tocar por cima da gravação** quando a música tiver uma. Sem arquivo, **Faixa** abre assim mesmo, com **Contar a música em compassos**: os compassos vão no andamento da música.",
      },
      {
        type: "steps",
        title: "Definir o compasso 1",
        items: [
          "Em **Andamento**, o 1 no desenho da música é o compasso 1: onde a contagem termina e de onde a música é contada. Arraste-o até o primeiro tempo.",
          "Abaixo da resposta, **Mover o 1** o move um tempo por vez com − e +, **Um triz** só um pouco, e a linha diz onde o compasso 1 começa. **Ouvir o compasso 1** o toca com o clique.",
        ],
      },
      {
        type: "list",
        title: "Mudanças de andamento",
        items: [
          "Para adicionar uma, toque a música ou toque no desenho naquele ponto, depois no botão que adiciona uma mudança de andamento nesse compasso. Cada mudança tem sua linha, com o compasso em que começa e a velocidade. **Ouvir a mudança** a toca com o clique, **Remover** a tira.",
          "O app segue o arquivo, mas pode não ouvir uma freada só nos últimos tempos: adicione essa mudança à mão.",
          "O arquivo foi feito com clique? Em **Andamento exato da sua DAW**, **Faixa de clique** lê o clique sozinho e **Arquivo MIDI** um arquivo MIDI padrão com o andamento: os dois são exatos. Exporte-os do mesmo projeto do arquivo.",
        ],
      },
      {
        type: "list",
        title: "Bom saber",
        items: [
          "Os compassos, o compasso 1 e as mudanças de andamento pertencem àquele arquivo. Ponha outro arquivo na música e a linha **Fazer a letra acompanhar** pede para conferir o andamento de novo.",
          "A contagem usa o andamento do compasso 1. Se o playback já conta sozinho, o app diz em **Contagem**: **Usar essa contagem** não põe cliques por cima. Se antes do compasso 1 toca a bateria da própria gravação, ligue ali **Bateria antes do compasso 1**: a contagem mostra os números e o nosso clique fica mudo assim que se ouve a gravação, se o celular que a toca a tiver pronta. Atualize o app em todos os celulares.",
          "Uma música sem mudanças de andamento toca em um só BPM.",
          "As mudanças de andamento não são usadas enquanto a banda toca sua própria ordem de seções (veja [[live-v2-arrangement]]).",
          "Com o Pro, o app também pode tocar o clique à parte, em um lado, no tempo do playback. O playback como ele é continua grátis.",
          "O playback muda de tom com a música quando você diz o dele: em **Som**, **Este arquivo está em**. Um playback com mais de 7 minutos não pode mudar de tom.",
        ],
      },
      { type: "shot", id: "live-v2-bar1-found", caption: "Faixa, em Andamento: o andamento encontrado no arquivo, o compasso 1 e os botões para ouvir." },
      {
        type: "note",
        tone: "privacy",
        text: "O arquivo é ouvido no seu dispositivo. A faixa de clique e o arquivo MIDI escolhidos também são lidos ali e não são enviados.",
      },
    ],
  },
  {
    id: "live-v2-ready-for-live",
    title: "Pronta para tocar: o que uma música precisa antes do show",
    summary: "Em uma música e em uma setlist, veja o que as telas da banda precisam para acompanhar cada música e, como admin, como corrigir.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["pronta para o live", "compasso 1", "andamento", "linhas de acordes", "duração da faixa", "coisas para corrigir", "setlist", "medley"],
    related: ["live-v2-chords-on-the-beat", "live-v2-tempo-map", "live-v2-sync-lines", "live-v2-lead-a-song"],
    body: [
      {
        type: "p",
        text: "Antes do show ou do ensaio, o BandWith confere o que as telas da banda precisam para acompanhar cada música. No menu da música, a linha **Pronta para tocar** mostra um visto, ou quantas coisas há para corrigir. Toque nela para ver a lista. Para um admin, cada correção é um botão que abre o editor da música naquele passo.",
      },
      {
        type: "table",
        head: ["Verificação", "Pronta quando", "Como um admin corrige"],
        rows: [
          ["**Andamento**", "A música tem um BPM. Sem ele, as telas não conseguem acompanhá-la.", "“Defina o andamento: toque junto ou pegue da gravação.” abre o **BPM** em **Detalhes**."],
          ["**Compasso 1**", "A música não tem um arquivo para tocar por cima, ou o compasso 1 está definido em **Faixa** (veja [[live-v2-tempo-map]]). Sem ele, o playback e as telas podem ficar defasados pela contagem inteira.", "“Defina o andamento e o compasso 1, em Faixa.” leva a **Detalhes**, em **Faixa**: toque em **Fazer a letra acompanhar**."],
          ["**Acordes**", "A música tem grade, acordes sobre a letra ou linhas de acordes (veja [[live-v2-chords-on-the-beat]]). Só com a letra, aparece só a letra. Sem nada escrito, é só uma informação: a faixa e a luz do tempo funcionam mesmo assim, e a música não conta como não pronta.", "Nada a corrigir. Para os acordes acenderem enquanto você toca, escreva-os sobre a letra ou em linhas, ou importe uma grade de acordes."],
          ["**Tempo da letra**", "Conferido em **Faixa** (veja [[live-v2-sync-lines]]), ou estimado pela duração da música (só informação). Uma linha nova ou alterada pode precisar ter o lugar conferido: é algo a corrigir, por exemplo “Linha 9 · Toque o tempo dela de novo”.", "“Confira onde a letra entra, em Faixa.” leva a **Fazer a letra acompanhar**, depois **Letra**."],
          ["**Duração da faixa**", "A faixa não é muito mais curta que a letra, ou as seções dela em **Faixa** dizem o que ela toca (veja [[live-v2-track-sections]]). Senão, uma versão cortada, como um medley, espalharia a letra inteira em menos tempo.", "“Confira as seções, em Faixa.” leva a **Fazer a letra acompanhar**, depois **Seções**."],
        ],
      },
      { type: "shot", id: "live-v2-ready-song", caption: "Pronta para tocar numa música cuja faixa ainda não tem compasso 1: cada verificação, e como um admin corrige." },
      {
        type: "list",
        title: "Em uma setlist",
        items: [
          "A setlist de um show ou de um ensaio mostra uma linha como “3 músicas não estão prontas para tocar”. Toque nela para ver essas músicas e o que falta em cada uma.",
          "Quando todas as músicas estão prontas, a linha diz **Todas as músicas estão prontas para tocar**.",
        ],
      },
      { type: "shot", id: "live-v2-ready-setlist", caption: "A setlist de hoje à noite: a linha embaixo das músicas diz que uma música não está pronta para tocar." },
      {
        type: "note",
        tone: "tip",
        text: "Os admins veem como corrigir cada ponto, e cada correção abre o editor da música naquele passo. Os membros veem só o status, com **Avisar o admin** para mandar ao admin o que falta. Em uma setlist eles leem “Seus admins podem corrigir isso antes do show.”",
      },
    ],
  },
  {
    id: "live-v2-sync-lines",
    title: "Tempos da letra: confira onde cada linha entra",
    summary: "Como admin, veja onde cada linha da letra cai nos compassos da música e corrija à mão ou de ouvido, para as telas seguirem as palavras onde são cantadas.",
    roles: ["admin"],
    kind: "task",
    keywords: ["sincronizar linhas", "marcar no ritmo", "compassos por linha", "tempo das linhas", "letra", "desfazer", "voltar 5 s", "estimadas", "letra mudou"],
    related: ["live-v2-ready-for-live", "live-v2-tempo-map", "live-v2-chords-on-the-beat"],
    body: [
      {
        type: "p",
        text: "**Faixa** coloca cada linha nos compassos, a partir dos acordes e das seções. Ouça uma vez e corrija o que entra cedo ou tarde: depois as telas seguem as linhas onde são cantadas.",
      },
      {
        type: "steps",
        title: "Abrir a letra",
        items: [
          "Na página da música, abra **Opções** (•••), toque em **Editar música**. Em **Detalhes**, em **Faixa**, toque em **Fazer a letra acompanhar**.",
          "Toque em **Letra**. O título pergunta **A letra acompanha?** Um ponto numa aba significa que ali ainda há algo a conferir.",
        ],
      },
      {
        type: "steps",
        title: "Ouvir e mover uma linha",
        items: [
          "Toque em **Tocar**: cada linha acende no seu compasso.",
          "Uma linha entra cedo ou tarde? Toque nela e mova com − e +, um tempo ou um compasso por vez. **Ouvir** toca de um pouco antes.",
          "Quando as linhas entrarem onde são cantadas, toque em **Acompanha**, depois em **Salvar** no topo da música.",
        ],
      },
      { type: "shot", id: "live-v2-sync-lines", caption: "Faixa, em Letra: as linhas nos compassos, com os botões para mover uma e ouvir." },
      {
        type: "steps",
        title: "Refazer uma seção de ouvido",
        items: [
          "Toque em **De ouvido** numa seção: ela toca, e você vê a próxima linha a marcar.",
          "Toque no botão grande **Tap** quando cada linha começar. **Voltar uma** desfaz o último toque.",
          "Depois da última linha da seção a marcação termina, e a seção toca de novo para você ouvir.",
        ],
      },
      {
        type: "steps",
        title: "Todas cedo ou tarde",
        items: [
          "Todas as linhas entram um triz cedo ou tarde? Então o compasso 1 está fora do lugar: em **Andamento**, arraste o 1, ou mova-o com **Um triz** em **Mover o 1** (veja [[live-v2-tempo-map]]).",
          "As linhas andam com os compassos.",
        ],
      },
      {
        type: "steps",
        title: "Duas vozes ao mesmo tempo",
        items: [
          "Quando dois cantores se sobrepõem, ligue **Juntas** entre as duas linhas (aparece quando linhas vizinhas têm vozes diferentes, marcadas na letra). As duas ficam acesas até a linha seguinte.",
          "Toque em **Salvar** no topo da música.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Se as palavras mudarem depois, a linha **Fazer a letra acompanhar** diz **A letra mudou: confira**. Uma música sem letra mostra **Adicione a letra à música e aqui ela cai nos compassos.**",
      },
      {
        type: "note",
        tone: "tip",
        text: "O arquivo pula uma parte da música? Tire essa seção em **Seções** (veja [[live-v2-track-sections]]): as linhas dela ficam de fora, e **Pôr de volta** as traz de volta.",
      },
    ],
  },
  {
    id: "live-v2-track-sections",
    title: "Seções: faça baterem com o arquivo, mesmo numa versão cortada",
    summary: "Como admin, confira se as seções batem com o arquivo da música compasso a compasso, e tire o que uma versão curta ou um trecho de medley pula.",
    roles: ["admin"],
    kind: "task",
    keywords: ["seções desta faixa", "versão cortada", "versão curta", "medley", "playback", "faixa mais curta", "como está escrito"],
    related: ["live-v2-ready-for-live", "live-v2-arrangement", "live-v2-tempo-map", "live-v2-sync-lines"],
    body: [
      {
        type: "p",
        text: "Um arquivo que pula seções (versão curta, trecho de medley) não bate com a música como está escrita. **Prontas para tocar** diz então “A faixa parece bem mais curta que a letra (uma versão cortada?).” Em **Faixa**, em **Seções**, diga o que o arquivo toca: as telas o seguem em cada celular, compasso a compasso.",
      },
      {
        type: "steps",
        title: "Fazer as seções baterem",
        items: [
          "Na página da música, abra **Opções** (•••), toque em **Editar música**. Em **Detalhes**, em **Faixa**, toque em **Fazer a letra acompanhar**, depois **Seções**.",
          "Cada seção tem seus compassos: − e + a encurtam ou alongam. Toque numa seção para renomear, ou tirar com a lixeira quando o arquivo a pula.",
          "Para cortar uma em duas, toque a música ou toque no desenho naquele compasso, depois no botão que começa uma seção ali.",
          "Ou toque em **Marque enquanto toca**: o arquivo toca, e você toca em **Tap** quando cada seção começa. **Voltar uma** desfaz, **Pronto** mantém o que você marcou.",
          "Toque em **Batem**, depois em **Salvar** no topo da música.",
        ],
      },
      { type: "shot", id: "live-v2-track-sections", caption: "Faixa, em Seções: as seções uma após a outra, cada uma em compassos." },
      {
        type: "list",
        title: "Bom saber",
        items: [
          "Abaixo do título o app diz se os compassos batem com o arquivo.",
          "As linhas de uma seção tirada ficam de fora: **Letra** diz quantas, com **Pôr de volta**.",
          "**Desfazer**, no topo de **Faixa**, desfaz a última mudança.",
          "As seções pertencem a um arquivo. Ponha outro arquivo na música e confira de novo.",
          "Uma ordem que a banda define na tela da música, ou **Como está escrito** ali, vale mais que as seções do arquivo. Aí o dispositivo de reprodução não toca arquivo (veja [[live-v2-arrangement]]).",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Ajusta as seções no editor da música, em **Faixa**." },
          { role: "member", text: "Segue as partes enquanto toca. Vê se o passo está feito, com **Avisar o admin**." },
        ],
      },
    ],
  },
];
