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
        text: "**Live** (num ensaio, **Ensaiar**) abre a tela na música. Uma faixa no alto diz em que ponto da setlist a banda está, a música ocupa o centro e os botões grandes ficam embaixo. Todo o resto está em **Opções** (veja [[live-v2-options]]).",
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
          "Sem internet, uma etiqueta diz **Offline**, **Offline · banda via Bluetooth**, ou “Offline · conteúdo de …” com a hora em que as músicas foram salvas no aparelho.",
        ],
      },
      {
        type: "list",
        title: "Os botões embaixo",
        items: [
          "**Anterior** e **Próximo** vão para a música anterior e para a próxima. Numa tela estreita são só setas.",
          "O botão do meio muda conforme o momento. Para o admin que conduz é **Play**. Enquanto a música toca, diz **Tocando**; no ensaio é **Pausar**, depois **Retomar**. Numa música sem BPM diz **Você conduz** (veja [[live-v2-lead-a-song]]).",
          "**Parar** tem o seu próprio lugar ao lado, para o admin que conduz, e fica apagado quando nada toca. Segure para parar a música para todos; durante a contagem basta um toque.",
          "Para um membro é **Seguindo**, **Voltar já** ou **Seguir** (veja [[live-v2-follow-the-leader]]).",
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
          "Enquanto você toca, as notificações do BandWith não aparecem nem tocam: elas esperam em Avisos com o número vermelho, e uma linha diz quantas chegaram quando você fecha a tela da música. Fora dela é igual enquanto toca uma música, um clique ou uma contagem.",
          "No Android, toque em **Permitir** ao lado de **Silencie ligações e notificações enquanto toca**, uma vez só, e ative o acesso para o BandWith. A partir daí o Não perturbe liga quando você toca e desliga depois: ligações e outros apps ficam mudos. No Android 10 a 14, um app que você deixa passar no Não perturbe ainda toca. Em um celular mais antigo, uma ligação ainda pode aparecer na tela e, se o seu próprio Não perturbe já estiver ligado, é ele que decide quem pode tocar. Os alarmes ainda tocam. Depois de três horas sem um toque, sem música nova e sem nada tocando, as ligações voltam a tocar até o próximo toque ou música.",
          "No iPhone e no iPad, um app não pode silenciar as ligações. Toque em **Como** ao lado de **Silencie as ligações enquanto toca**: com esses passos você cria uma vez um Foco só para o BandWith, que liga sozinho enquanto o BandWith está aberto. Deixe as Notificações Relevantes desativadas: com elas ativadas, lembretes e entregas ainda tocam. O seu Não Perturbe fica como está.",
          "No computador, ative você o Não perturbe: uma página da web não consegue silenciar outros programas.",
          "A linha aparece antes da primeira música, nunca sobre uma que já começou. Se você fechar, ela está em **Banda** › **Notificações**.",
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
            "A visualização da música. Só são oferecidas as visualizações que esta música tem. **Acordes grandes** mostra o acorde a tocar agora e o próximo em tamanho muito grande no lugar da música. É oferecida numa música com acordes e BPM, e a escolha fica neste aparelho.",
          ],
          ["**Tamanho do texto**", "− e + diminuem ou aumentam o texto da música."],
          ["**Meu tom**", "− e + descem ou sobem os acordes um semitom, só para você. Aparece quando a música tem acordes."],
          ["**Arranjo**", "Só admins: a ordem em que as seções da música são tocadas (veja [[live-v2-arrangement]])."],
          ["**Destaque em movimento**", "Ativado, o acorde a tocar agora acende enquanto a banda toca. Desativado, fica oculto neste aparelho (veja [[live-v2-chords-on-the-beat]])."],
          ["**Mostrar o próximo acorde**", "**Não**, **½ tempo** ou **1 tempo**: com quanta antecedência o próximo acorde ganha contorno, neste aparelho."],
          ["**Acordes simplificados**", "Ativada, os acordes de passagem (um tempo ou menos) saem da grade de acordes e da letra neste aparelho; o acorde anterior continua. Começa desativada."],
          ["**Conexão**", "**Internet** e **Bluetooth**: um ponto aceso quer dizer que essa ligação com a banda funciona agora."],
          ["**Para ensaios**", "**Luz do tempo** liga ou desliga a luz do tempo. **Contagem** abre as opções da contagem (veja [[stage-click]] e [[count-in]])."],
          ["**Enquanto a música toca**", "**Repetir** e **Tap tempo** do líder, mostrados enquanto a banda toca a música (veja [[live-v2-lead-a-song]])."],
          ["As suas notas", "A chave e os botões das suas notas sobre esta música (veja [[my-notes-and-files]])."],
          ["**Cabine: áudio daqui**", "Os admins, e o membro escolhido como cabine para o evento: faz deste aparelho o que toca o áudio das músicas (veja [[stage-manager]]). Quando ele toca, os controles voltam para a tela."],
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
          "Como a banda conta se define nas opções da contagem (veja [[count-in]]).",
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
          "Com um pedal, enquanto a banda toca a música, uma pisada leva todos para a seção seguinte ou para a anterior, no tempo.",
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
        text: "Ao abrir a tela da música você segue o líder. Ainda não há ninguém? No meio aparece **Aguardando o líder** e você move a sua tela. Quando o líder entra, a música da sua tela muda com ele, e enquanto a banda toca o destaque acompanha a música. Um só botão vale para as duas coisas: o do meio, **Seguindo**. Se o seu aparelho fica sem sinal, ele diz **Sem sinal** e volta a seguir sozinho quando o sinal volta.",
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
          "**Acordes simplificados** em **Opções** oculta os acordes de passagem, de um tempo ou menos, na grade de acordes e na letra neste aparelho. O acorde anterior continua sendo o que se toca. Começa desativada.",
          "**Destaque em movimento** em **Opções** oculta o destaque neste aparelho. Começa ativado.",
          "As duas escolhas ficam no aparelho, não na sua conta.",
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
          "Toque em **Próximo** ou **Anterior** embaixo.",
          "Deslize a música para o lado: para a esquerda para a próxima música, para a direita para a anterior.",
          "Pise num pedal vira-páginas ou aperte uma tecla: → e Page Down vão para a próxima música, ← e Page Up para a anterior, em todas as visualizações. Numa partitura com as páginas paradas, eles viram primeiro as páginas.",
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
          "O aparelho da cabine não toca nenhum arquivo de áudio numa música com ordem própria.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Se a gravação da música é cortada e as seções dela estão marcadas (veja [[live-v2-track-sections]]), as telas da banda seguem essas seções e o aparelho do diretor de palco ainda toca o arquivo. Uma ordem de vocês, ou **Como está escrito**, vale mais que elas: aí nenhum arquivo toca.",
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
    summary: "Como admin, deixe o app ouvir a gravação da música: ele encontra o BPM, onde fica o compasso 1 e onde o andamento muda, para que cada tela siga a gravação compasso a compasso.",
    roles: ["admin"],
    kind: "task",
    keywords: ["mapa de andamento", "mudança de andamento", "playback", "sequência", "faixa de clique", "clique", "midi", "daw", "compasso 1", "primeiro tempo forte", "ritardando"],
    related: ["live-v2-lead-a-song", "edit-or-delete-a-song", "song-live-settings", "song-fields"],
    body: [
      {
        type: "p",
        text: "Se a música tem uma gravação, o app pode ouvi-la e encontrar o BPM, o compasso 1 e cada vez que ela acelera ou desacelera. O destaque, os acordes, a luz do tempo e a contagem seguem depois a gravação compasso a compasso em cada celular.",
      },
      {
        type: "steps",
        title: "Encontrar o andamento",
        items: [
          "Abra a página da música e toque em **Editar música**. Em **Detalhes**, abra **Andamento e base**.",
          "Toque em **Encontrar o andamento**. O app ouve no seu aparelho, mesmo um arquivo que você acabou de escolher: leva alguns segundos, mais numa música longa.",
          "Toque em **Ouvir**: a gravação toca com um clique. Os cliques não caem no tempo? Toque em **Metade** ou **Dobro**, ou marque o tempo em **Tap**.",
          "Quando uma gravação pode ser contada de mais de um jeito, ou a música já tem um andamento, o app mostra entre o que escolher, no máximo três, cada um com seu botão para ouvir. **Usar** fica com um, **Manter** deixa o que a música tem: antes disso nada muda.",
          "Toque em **Salvar** no alto: tudo é salvo com a música.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Um link do YouTube, Spotify ou outro não pode ser ouvido. Adicione a gravação como arquivo em **Detalhes**, ou use **Tap**.",
      },
      {
        type: "steps",
        title: "Definir o compasso 1",
        items: [
          "Em **Onde a música começa** você vê a gravação com um 1 em cima. É o compasso 1: onde a contagem termina e de onde a música é contada.",
          "Arraste o 1, ou mova-o um tempo por vez com − e +.",
          "Toque em **Ouvir o compasso 1** para ouvi-lo com o clique. Enquanto toca, você também pode tocar em **Este é o 1** bem ali.",
        ],
      },
      {
        type: "list",
        title: "Mudanças de andamento",
        items: [
          "Em **Mudanças de andamento** cada linha diz a partir de quando e a que velocidade. **Ouvir a mudança** toca a primeira com o clique.",
          "O lápis corrige uma linha, a lixeira a tira, **Adicionar uma mudança** adiciona uma. O app segue a música, mas pode não ouvir um final que só desacelera nos últimos tempos: adicione essa mudança à mão.",
          "A gravação foi feita com clique? **Faixa de clique** lê o clique sozinho e **Arquivo MIDI** um arquivo MIDI padrão com o andamento: os dois são exatos. Exporte-os desde o mesmo início da gravação.",
        ],
      },
      {
        type: "list",
        title: "Bom saber",
        items: [
          "O andamento da gravação, o compasso 1 e as mudanças são daquele arquivo. Troque a gravação da música e eles não são usados na nova: encontre-os de novo.",
          "O BPM da música é diferente do da gravação? O app avisa, e a letra segue a gravação. Escolha qual dos dois usar.",
          "A contagem usa o andamento do compasso 1. Se a gravação já conta sozinha, o app avisa em **Contagem**: **Usar essa contagem** não põe mais cliques por cima.",
          "Uma música sem mudanças de andamento toca num só BPM. Uma seção com um andamento no nome, por exemplo “Bridge = 92”, toca a 92.",
          "As mudanças de andamento não são usadas numa música com ordem própria das seções (veja [[live-v2-arrangement]]). Com as partes da música marcadas numa gravação cortada, são (veja [[live-v2-track-sections]]).",
        ],
      },
      { type: "shot", id: "live-v2-bar1-found", caption: "Andamento e base com o andamento encontrado na gravação: o BPM, o compasso 1 e onde muda." },
      {
        type: "note",
        tone: "privacy",
        text: "A gravação é ouvida no seu aparelho. A faixa de clique e o arquivo MIDI que você escolhe também são lidos ali, e não são enviados.",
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
          ["**Compasso 1**", "A música não tem faixa, ou o compasso 1 está definido na faixa (veja [[live-v2-tempo-map]]). Sem ele, a faixa e as telas podem ficar defasadas pela contagem.", "“Defina onde está o compasso 1, em Onde a música começa.” abre **Onde a música começa**. O app pode encontrá-lo na faixa."],
          ["**Acordes**", "A música tem grade, acordes sobre a letra ou linhas de acordes (veja [[live-v2-chords-on-the-beat]]). Só com a letra, aparece só a letra. Sem nada escrito, é só uma informação: a faixa e a luz do tempo funcionam mesmo assim, e a música não conta como não pronta.", "Nada a corrigir. Para os acordes acenderem enquanto você toca, escreva-os sobre a letra ou em linhas, ou importe uma grade."],
          ["**Tempo da letra**", "Sincronizadas com [[live-v2-sync-lines]], ou estimadas pela duração da música (só informação). Editar a letra mantém o tempo de cada linha que continua lá (uma palavra corrigida mantém tudo); uma linha nova precisa do tempo de novo: isso é para corrigir, por exemplo “Linha 9 · Toque o tempo dela de novo”.", "“Sincronize a letra de novo, em Tempo da letra.” abre **Tempo da letra**."],
          ["**Duração da faixa**", "A faixa não é muito mais curta que a letra, ou as partes da música que ela toca estão marcadas (veja [[live-v2-track-sections]]). Senão uma versão cortada, como um medley, espalharia toda a letra em menos tempo.", "“Marque as partes da música que esta faixa toca, em Partes da música na gravação.” abre **Partes da música na gravação**."],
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
    title: "Tempo da letra: toque onde cada linha começa",
    summary: "Como admin, marque no ritmo da faixa da música, ou diga quantos compassos dura cada linha, para as telas da banda seguirem as linhas onde elas são cantadas.",
    roles: ["admin"],
    kind: "task",
    keywords: ["sincronizar linhas", "marcar no ritmo", "compassos por linha", "tempo das linhas", "letra", "desfazer", "voltar 5 s", "estimadas", "letra mudou"],
    related: ["live-v2-ready-for-live", "live-v2-tempo-map", "live-v2-chords-on-the-beat"],
    body: [
      {
        type: "p",
        text: "Até você sincronizar a letra, as telas posicionam as linhas pela duração da música. Basta uma escuta: toque quando cada linha começa e as telas da banda seguem as linhas onde elas são cantadas. As seções e suas linhas de acordes também seguem as linhas, então uma estrofe longa ou um refrão curto tocam os compassos que têm de verdade.",
      },
      {
        type: "steps",
        title: "Abra Tempo da letra",
        items: [
          "Abra a página da música e toque em **Editar música**. Em **Detalhes**, abra **Andamento e base**: a linha fica no fim.",
          "Toque em **Tempo da letra**. A linha mostra o que está salvo: **Estimadas pela duração da música.**, **Sincronizadas: marcadas junto com a faixa**, **Sincronizadas: compassos por linha** ou **Sincronizadas: tempos de um arquivo .lrc** (veja [[import-chords-and-lyrics]]).",
        ],
      },
      {
        type: "steps",
        title: "Marque no ritmo da faixa",
        items: [
          "Toque em **Play**. No botão grande você vê a próxima linha a marcar. Num aparelho de duas telas dobrado como notebook, as linhas ficam na metade de cima e os botões na de baixo, sob suas mãos.",
          "Toque no botão quando cada linha começar. Uma linha de acordes sem nada cantado depois, como uma intro ou um solo, é marcada quando os acordes começam; uma linha de acordes com linhas cantadas depois começa com elas.",
          "Tocou cedo demais? **Desfazer** tira o último toque. Se perdeu? **Voltar 5 s** volta a faixa e tira as linhas marcadas depois desse ponto. **Recomeçar** tira todas.",
          "Quando todas as linhas estiverem marcadas, toque em **Pronto** e depois em **Salvar** no alto da música.",
          "Precisa de uma pausa? Feche (X, Voltar ou um toque fora): ele pergunta, por exemplo, “Salvar 12 linhas?”. **Salvar**, abaixo de **Você termina depois**, guarda seus toques neste dispositivo, e ao abrir **Tempo da letra** de novo você continua na linha seguinte. **Continuar** fica, **Descartar** apaga.",
        ],
      },
      { type: "shot", id: "live-v2-sync-lines", caption: "Tempo da letra enquanto a faixa toca: três linhas marcadas, a próxima no botão grande." },
      {
        type: "steps",
        title: "Mover todas as linhas juntas",
        items: [
          "Todas as linhas acendem um pouco antes ou depois? Abra **Tempo da letra** em uma música marcada na faixa: abaixo dos botões está **Mover todas as linhas**.",
          "Toque em **Tocar**, ou em uma linha da lista para começar pouco antes. **Acesa agora** mostra a linha que se acenderia naquele momento.",
          "Toque em 0,1 s ou 0,5 s em **Antes** ou **Mais tarde** até ficar certo, depois toque em **Pronto** e salve a música.",
        ],
      },
      {
        type: "steps",
        title: "Sem faixa: compassos por linha",
        items: [
          "Sem gravação, com uma que este dispositivo não consegue tocar, ou em **Compassos por linha**, cada linha tem − e + para dizer quantos compassos dura, desde o compasso 1. Começa pela estimativa do app.",
          "Toque em **Pronto** e salve a música. **Usar a estimativa** tira uma sincronização salva.",
        ],
      },
      {
        type: "steps",
        title: "Duas vozes ao mesmo tempo",
        items: [
          "Quando dois cantores se sobrepõem, em **Compassos por linha** ative **Juntas** entre as duas linhas (aparece quando duas linhas vizinhas têm vozes diferentes, marcadas na letra). As duas continuam acesas até começar a linha seguinte ou um solo, cada uma com seus acordes.",
          "Toque em **Pronto** e salve a música. O início das linhas não muda.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "A sincronização conta a partir do compasso 1 e segue as mudanças de andamento: se a faixa tem contagem, defina antes o compasso 1 em **Onde a música começa**. Uma mudança de andamento depois não a perde, nem editar a letra: ao salvar, o app diz “Salvo. Tempos mantidos”, ou indica as linhas novas para marcar de novo. O passo precisa da letra: sem ela, diz “Escreva a letra primeiro.”",
      },
      {
        type: "note",
        tone: "tip",
        text: "Uma gravação cortada em algumas seções (veja [[live-v2-track-sections]]) não pode ser marcada no ritmo: use **Compassos por linha**. Linhas marcadas antes de marcar as partes da música precisam ser sincronizadas de novo.",
      },
    ],
  },
  {
    id: "live-v2-track-sections",
    title: "Marcar as partes da música que uma gravação cortada toca",
    summary: "Como admin, quando a gravação de uma música é uma versão curta ou um trecho de medley, marque as partes da música que ela toca para as telas as seguirem e a faixa ainda tocar.",
    roles: ["admin"],
    kind: "task",
    keywords: ["seções desta faixa", "versão cortada", "versão curta", "medley", "playback", "faixa mais curta", "como está escrito"],
    related: ["live-v2-ready-for-live", "live-v2-arrangement", "live-v2-tempo-map", "live-v2-sync-lines"],
    body: [
      {
        type: "p",
        text: "Uma gravação que pula seções (uma versão curta, um trecho de medley) não bate com a música como está escrita. **Pronta para tocar** mostra então “A faixa parece bem mais curta que a letra (uma versão cortada?).” Marque as seções que a gravação toca, na ordem dela: as telas as seguem em todos os celulares e o aparelho do diretor de palco ainda toca o arquivo, alinhado compasso a compasso.",
      },
      {
        type: "steps",
        title: "Marcar as partes da música",
        items: [
          "Abra a página da música e toque em **Editar música**. Em **Detalhes**, abra **Andamento e base**: a linha fica no fim.",
          "Toque em **Partes da música na gravação** (**Partes da música no playback** se vocês tocam com uma base). A linha mostra **Como está escrito** ou as seções marcadas.",
          "Em **Ordem**, tire com × as seções que a gravação pula e mova as outras com as setas para a ordem da gravação.",
          "Em **Adicionar uma seção**, toque no nome de uma seção para pô-la no fim, por exemplo um refrão que a gravação repete.",
          "Toque em **Pronto** e depois em **Salvar** no alto da música.",
        ],
      },
      { type: "shot", id: "live-v2-track-sections", caption: "Partes da música na gravação: a ordem que a gravação toca, Adicionar uma seção, Como está escrito e Pronto." },
      {
        type: "list",
        title: "Bom saber",
        items: [
          "A linha aparece numa música com uma gravação enviada e pelo menos duas seções.",
          "As seções valem para uma gravação. Troque a gravação da música e elas não são usadas até você marcá-las de novo.",
          "**Como está escrito** as remove: a gravação toca a música como está escrita.",
          "As mudanças de andamento e o compasso 1 são da gravação, então continuam valendo.",
          "Uma ordem que a banda define enquanto toca, ou **Como está escrito** lá, vale mais que as seções da gravação. Aí o aparelho do diretor de palco não toca nenhum arquivo (veja [[live-v2-arrangement]]).",
          "Uma gravação cortada em algumas seções não pode ser marcada no ritmo em **Tempo da letra**: use **Compassos por linha**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Marca as partes da música no editor dela, em **Andamento e base**." },
          { role: "member", text: "Segue as partes enquanto toca. Vê se o passo está feito, com **Avisar o admin**." },
        ],
      },
    ],
  },
];
