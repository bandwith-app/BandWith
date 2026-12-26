import type { AreaText } from '../../types';

/** The new Live (docs switch live-v2): the texts of ../../liveV2.ts, same ids and block order. */
export const liveV2Texts: AreaText['articles'] = [
  {
    id: "live-v2-screen",
    title: "A tela do Live: faixa, música e botões",
    summary: "O que há na tela do Live: a faixa no alto, a música, os três botões embaixo, e como ela muda em telas largas.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["tela do live", "faixa do alto", "transporte", "anterior", "próximo", "coluna", "deck", "fim do setlist", "offline"],
    related: ["live-v2-options", "live-v2-lead-a-song", "live-v2-follow-the-leader", "stage-mode"],
    body: [
      {
        type: "p",
        text: "O Live abre na música. Uma faixa no alto diz em que ponto da setlist a banda está, a música ocupa o centro e três botões grandes ficam embaixo. Todo o resto está em **Opções** (veja [[live-v2-options]]).",
      },
      { type: "shot", id: "live-v2-screen", caption: "O Live antes da primeira música: a música com suas linhas de acordes, e Play com o andamento da contagem." },
      {
        type: "list",
        title: "A faixa no alto",
        items: [
          "No alto, em letra pequena, quem conduz: **Você conduz** para o admin, **Seguindo** e o nome do líder para um membro. Abaixo, a posição da música no setlist e o título, por exemplo 04/12 Superstition. Uma música pulada hoje aparece riscada.",
          "Sob o título, o tom e o BPM, depois **Próximo** e o título da próxima música, ou **Última música**. Músicas puladas hoje não contam.",
          "Uma barra fina com um trecho para cada seção da música. Enquanto a banda toca, a seção que está tocando fica acesa.",
          "Toque na faixa para abrir a setlist. Você continua seguindo o líder enquanto lê.",
          "À direita há dois botões redondos: **Opções** e X (**Sair do Live**). Numa tela muito estreita aparece só **Opções**, com a saída dentro.",
          "Sem internet, uma etiqueta diz **Offline**, **Offline · banda via Bluetooth**, ou “Offline · conteúdo de …” com a hora em que as músicas foram salvas no aparelho.",
        ],
      },
      {
        type: "list",
        title: "Os botões embaixo",
        items: [
          "**Anterior** e **Próximo** vão para a música anterior e para a próxima. Numa tela estreita são só setas.",
          "O botão do meio muda conforme o momento. Para o admin que conduz é **Play**, **Parar** (no ensaio, **Pausar**), ou **Você conduz** numa música sem BPM (veja [[live-v2-lead-a-song]]).",
          "Para um membro é **Seguindo**, **Voltar já** ou **Seguir** (veja [[live-v2-follow-the-leader]]).",
        ],
      },
      {
        type: "list",
        title: "Sobre a música",
        items: [
          "**A seguir**, perto do fim da música (veja [[live-v2-up-next]]).",
          "As suas notas sobre a música, quando estão ativadas (veja [[my-notes-and-files]]).",
          "Quando a última música da setlist termina, **Fim do setlist** com o número de músicas tocadas e **Sair do Live**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Conduz. O botão do meio é **Play** ou **Parar** (no ensaio, **Pausar**), e ir para outra música move a banda toda." },
          { role: "member", text: "Segue. O botão do meio é **Seguindo**, e ir para outra música é uma olhada que volta sozinha para a música do líder." },
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["phone", "phoneLand", "duoClosed"], text: "A faixa, a música e os botões, como descrito acima." },
          {
            devices: ["tablet", "web", "duoBook"],
            text: "Numa tela larga na horizontal e num celular de duas telas aberto como livro, uma coluna ao lado da música traz o local, **Setlist** com todas as músicas (a atual destacada, a próxima com um aro e a entrada dela embaixo), o acorde a tocar agora e o próximo em tamanho grande, o ponto em que a banda está (“Verso 1 · Compasso 7”) e um mapa das seções. Toque numa música da coluna para ir até ela. Uma linha de título acima da música diz **Você conduz**, **Seguindo**, **Espiando** ou **Por conta própria**. **Opções** passa para o fim da fileira de baixo.",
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
    title: "Opções no Live: visualizações, tamanho do texto e ferramentas",
    summary: "Tudo o que há na folha Opções da tela do Live, linha por linha.",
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
          [
            "**Letra**, **Letra e acordes**, **Grade de acordes**, **Acordes grandes**",
            "A visualização da música. Só são oferecidas as visualizações que esta música tem. **Acordes grandes** mostra o acorde a tocar agora e o próximo em tamanho muito grande no lugar da música. É oferecida numa música com acordes e BPM, e a escolha fica neste aparelho.",
          ],
          ["**Tamanho do texto**", "− e + diminuem ou aumentam o texto da música."],
          ["**Meu tom**", "− e + descem ou sobem os acordes um semitom, só para você. Aparece quando a música tem acordes."],
          ["**Arranjo**", "Só admins: a ordem em que as seções da música são tocadas (veja [[live-v2-arrangement]])."],
          ["**Destaque em movimento**", "Ativado, o acorde a tocar agora acende enquanto a banda toca. Desativado, fica oculto neste aparelho (veja [[live-v2-chords-on-the-beat]])."],
          ["**Mostrar o próximo acorde**", "**Desativada**, **½ tempo** ou **1 tempo**: com quanta antecedência o próximo acorde ganha contorno, neste aparelho."],
          ["**Acordes simplificados**", "Ativada, os acordes de passagem (um tempo ou menos) saem da grade de acordes e da letra neste aparelho; o acorde anterior continua. Começa desativada."],
          ["**Conexão**", "**Internet** e **Bluetooth**: um ponto aceso quer dizer que essa ligação com a banda funciona agora."],
          ["**Para ensaios**", "**Luz do tempo** liga ou desliga a luz do tempo. **Contagem** abre as opções da contagem (veja [[stage-click]] e [[count-in]])."],
          ["**Enquanto a música toca**", "**Repetir** e **Tap tempo** do líder, mostrados enquanto a banda toca a música (veja [[live-v2-lead-a-song]])."],
          ["As suas notas", "A chave e os botões das suas notas sobre esta música (veja [[my-notes-and-files]])."],
          ["**Cabine: áudio daqui**", "Os admins, e o membro escolhido como cabine para o evento: faz deste aparelho o que toca o áudio das músicas (veja [[stage-manager]]). Quando ele toca, os controles voltam para a tela."],
          ["**Tela cheia**", "Dá ao Live a tela inteira. A faixa e os botões ficam."],
          ["**Sair do Live**", "Fecha o Live."],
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
          "Toque em **Play**. Embaixo você lê o andamento da contagem, por exemplo “Contagem · 100 BPM”.",
          "Acompanhe a contagem: ela corre em todos os celulares. No último tempo a tela mostra **Primeiro acorde** com o acorde em que começar.",
          "Toque: a música começa no compasso 1 para todos. O botão agora é **Parar**. Toque nele para parar a contagem ou a música para a banda toda. No ensaio é **Pausar**, depois **Retomar** desse compasso ou **Do início** (veja [[stage-mode]]).",
        ],
      },
      {
        type: "list",
        items: [
          "**Play** está em toda música com BPM, também com playback ou enquanto a cabine toca o áudio. O arquivo da cabine começa alinhado com o compasso 1 da banda, e embaixo do botão você lê **Faixa + banda** enquanto essa faixa toca.",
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
        text: "Ao abrir o Live você segue o líder. Ainda não há ninguém? No meio aparece **Aguardando o líder** e você move a sua tela. Quando o líder entra, a música da sua tela muda com ele, e enquanto a banda toca o destaque acompanha a música. Um só botão vale para as duas coisas: o do meio, **Seguindo**.",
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
        text: "Enquanto a banda toca uma música, o acorde a tocar agora acende no seu tempo, na cifra e nos acordes sobre a letra. O compasso em que ele está mantém um destaque suave. A linha que está sendo cantada fica colorida, com uma barra fina ao longo da borda esquerda, para você achar seu lugar num relance. Nada na tela se mexe ou muda de tamanho.",
      },
      { type: "shot", id: "live-v2-chords-lit", caption: "G aceso no seu tempo na linha de acordes da estrofe, a linha levemente acesa e a linha cantada colorida, com a barra na borda." },
      {
        type: "list",
        items: [
          "Os acordes escritos como uma linha no topo de uma parte, por exemplo ♪ [Am] [F] [C] [G], são a progressão dessa parte: repetem compasso a compasso sob as linhas cantadas, e a linha fica levemente acesa enquanto toca. Barras (|) ou um espaço maior marcam os compassos; sem eles, cada acorde é um compasso.",
          "Uma linha sem nada cantado depois, como uma introdução ou um solo, toca seus compassos tantas vezes quanto diz seu “x2”, “(x3)” ou “repeat”. Palavras como “to top” ou “D.C.” aparecem, mas não são tocadas.",
          "Uma parte escrita sem acordes próprios, como uma segunda estrofe, toca a linha da última parte do mesmo tipo. O acorde aparece em **Acordes grandes** e ao lado da música em telas largas; nada acende na outra parte.",
          "O próximo acorde ganha contorno um pouco antes, para você ver a mudança chegando. Uma repetição do acorde que está tocando não ganha contorno.",
          "Escolha a antecedência em **Opções**, em **Mostrar o próximo acorde**: **Desativada**, **½ tempo** ou **1 tempo**. Começa em **½ tempo**.",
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
    summary: "Quatro jeitos de ir para a próxima música ou para a anterior no Live, e como o líder desfaz um deslize.",
    roles: ["admin", "member"],
    kind: "task",
    keywords: ["deslizar", "pedal", "vira-páginas", "próxima música", "música anterior", "desfazer", "setas", "page down"],
    related: ["live-v2-screen", "live-v2-follow-the-leader", "live-v2-lead-a-song"],
    body: [
      {
        type: "p",
        text: "Há quatro formas de ir para outra música no Live. As músicas puladas hoje são ignoradas.",
      },
      {
        type: "list",
        items: [
          "Toque em **Próximo** ou **Anterior** embaixo.",
          "Deslize a música para o lado: para a esquerda para a próxima música, para a direita para a anterior.",
          "Pise num pedal vira-páginas ou aperte uma tecla: → e Page Down vão para a próxima música, ← e Page Up para a anterior, em todas as visualizações.",
          "Toque na faixa e escolha uma música da setlist.",
        ],
      },
      {
        type: "roles",
        rows: [
          {
            role: "admin",
            text: "Cada passo move a banda toda. Depois de um deslize, **Desfazer: voltar para …** aparece por 3 segundos: toque para trazer a banda de volta para a música de antes. Enquanto a banda toca uma música, ou a música está em pausa, o pedal passa pelas seções dela (veja [[live-v2-lead-a-song]]).",
          },
          { role: "member", text: "Um passo é uma olhada em outra música: a sua tela volta sozinha para a música do líder (veja [[live-v2-follow-the-leader]])." },
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "Um deslize só conta quando é claramente para o lado e não começa na borda da tela, então rolar a letra não troca de música. Numa grade de acordes que rola para o lado, o deslize só troca de música quando a grade chegou ao fim.",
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
          "A última música não tem cartão. Quando ela termina, a tela diz **Fim do setlist**.",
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
    summary: "Como admin, defina a ordem das seções de uma música só para hoje à noite ou para sempre, em Opções no Live.",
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
          "No Live, vá até a música e toque em **Opções**.",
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
        text: "Se a gravação da música é cortada e as seções dela estão marcadas (veja [[live-v2-track-sections]]), o Live segue essas seções e o aparelho do diretor de palco ainda toca o arquivo. Uma ordem de vocês, ou **Como está escrito**, vale mais que elas: aí nenhum arquivo toca.",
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
    title: "Marcar as mudanças de andamento de um playback",
    summary: "Como admin, diga ao app onde fica o compasso 1 e onde um playback muda de andamento, a partir de uma faixa de clique ou de um arquivo MIDI, para que cada tela siga o playback compasso a compasso.",
    roles: ["admin"],
    kind: "task",
    keywords: ["mapa de andamento", "mudança de andamento", "playback", "sequência", "faixa de clique", "clique", "midi", "daw", "compasso 1", "primeiro tempo forte", "ritardando"],
    related: ["live-v2-lead-a-song", "edit-or-delete-a-song", "song-live-settings", "song-fields"],
    body: [
      {
        type: "p",
        text: "Um playback cujo andamento muda precisa das mudanças de andamento marcadas: onde a música começa e cada aceleração ou desaceleração do arquivo. Com elas, o destaque, os acordes, a luz do tempo e a contagem seguem o playback compasso a compasso em todos os celulares.",
      },
      {
        type: "steps",
        title: "Abrir Mudanças de andamento",
        items: [
          "Abra a página da música e toque em **Editar música**. Em **Detalhes**, abra **Andamento e base**: a linha fica em **Seguir a gravação**. No celular, toque antes em **Mais ferramentas**, no fim de **Detalhes**.",
          "Toque em **Mudanças de andamento**. A linha mostra o que está salvo: **Nenhum**, **Um só andamento do início ao fim**, o número de mudanças de andamento, ou **Feito para outro playback**.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "**Mudanças de andamento** precisa de uma gravação enviada e salva com a música. Adicione-a em **Detalhes** › **Arquivos** e toque antes em **Salvar**; depois abra **Editar música** de novo.",
      },
      {
        type: "steps",
        title: "Criá-lo a partir de um arquivo",
        items: [
          "Toque em **De uma faixa de clique** e escolha o clique sozinho, exportado da sua DAW desde o mesmo início do playback. O app encontra os cliques.",
          "Ou toque em **De um arquivo MIDI** e escolha um arquivo MIDI padrão com a faixa de andamento, exportado desde o mesmo início.",
          "Confira a imagem do playback: as linhas finas são os compassos, as linhas marcadas são as mudanças de andamento e a linha branca é o compasso 1.",
          "Em **O compasso 1 começa em**, mova o compasso 1 para antes ou depois com − e +: os pequenos 10 ms, os grandes 100 ms.",
          "Toque em **Ouvir com o clique** para ouvir o playback com um clique que segue suas mudanças de andamento. Toque em **Parar** para terminar.",
          "Toque em **Salvar**.",
        ],
      },
      {
        type: "list",
        title: "Corrigir à mão",
        items: [
          "Em **Mudanças de andamento**, cada linha tem o segundo em que começa e o BPM. Você pode mudar os dois.",
          "**Adicionar uma mudança de andamento** adiciona uma linha; sem nenhuma linha o botão é **Adicionar o primeiro andamento**. × tira uma linha.",
          "Cada mudança tem de vir depois da anterior, entre 20 e 400 BPM.",
          "**Remover as mudanças de andamento** apaga o que está salvo.",
        ],
      },
      {
        type: "list",
        title: "Bom saber",
        items: [
          "As mudanças de andamento são marcadas para uma só gravação. Se você trocar a gravação da música, elas não são usadas até você marcá-las de novo.",
          "A contagem usa o andamento do compasso 1.",
          "Uma música sem mudanças de andamento toca num só BPM. Uma seção com um andamento no nome, por exemplo “Bridge = 92”, toca a 92.",
          "As mudanças de andamento não são usadas numa música com ordem própria das seções (veja [[live-v2-arrangement]]).",
        ],
      },
      {
        type: "list",
        title: "Compasso 1 encontrado na faixa",
        items: [
          "Se a música ainda não tem compasso 1, o app escuta o início da gravação no seu aparelho. Se ouvir uma contagem (baquetas ou um clique antes da banda), ele diz onde a banda entra, por exemplo “Contagem encontrada: 4 batidas. Compasso 1 em 0:01.840, onde a banda entra.” Se a banda começa depois de um silêncio, ele propõe a primeira batida dela.",
          "Toque em **Usar** para pôr o compasso 1 ali, depois em **Ouvir com o clique** para conferir e em **Salvar**. Nada é salvo antes disso.",
          "“Confira de ouvido.” acompanha uma sugestão para conferir: a primeira batida da banda depois do silêncio, batidas fora do andamento da música, ou uma música que ainda não tem BPM.",
          "O compasso 1 pode ser salvo sem nenhuma mudança de andamento: a linha mostra então **Compasso 1 em** e o tempo.",
          "Com as partes da música marcadas numa gravação cortada, as mudanças de andamento são usadas (veja [[live-v2-track-sections]]).",
            "O compasso 1 pertence à gravação em que você o marcou. Se você troca a gravação, ou numa música cujo compasso 1 foi salvo antes de isso ser guardado, a linha diz **Compasso 1** e “Toque de novo para este arquivo”: toque em **Tocar e marcar** para marcá-lo de novo.",
        ],
      },
      { type: "shot", id: "live-v2-bar1-found", caption: "Mudanças de andamento numa faixa ainda sem compasso 1: onde a banda começa, e Usar." },
      {
        type: "note",
        tone: "privacy",
        text: "A faixa de clique e o arquivo MIDI que você escolhe são lidos no seu aparelho. Eles não são enviados.",
      },
    ],
  },
  {
    id: "live-v2-ready-for-live",
    title: "Pronta para o Live: o que uma música precisa antes do show",
    summary: "Em uma música e em um setlist, veja o que o Live precisa para acompanhar cada música com a banda e, como admin, como corrigir.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["pronta para o live", "compasso 1", "andamento", "linhas de acordes", "duração da faixa", "coisas para corrigir", "setlist", "medley"],
    related: ["live-v2-chords-on-the-beat", "live-v2-tempo-map", "live-v2-sync-lines", "live-v2-lead-a-song"],
    body: [
      {
        type: "p",
        text: "Antes do show, o BandWith confere o que o Live precisa para acompanhar cada música com a banda. No menu da música, a linha **Pronta para o Live** mostra um visto, ou quantas coisas há para corrigir. Toque nela para ver a lista. Para um admin, cada correção é um botão que abre o editor da música naquele passo.",
      },
      {
        type: "table",
        head: ["Verificação", "Pronta quando", "Como um admin corrige"],
        rows: [
          ["**Andamento**", "A música tem um BPM. Sem ele, o Live não consegue acompanhá-la.", "“Defina o andamento: toque junto ou pegue da gravação.” abre o **BPM** em **Detalhes**."],
          ["**Compasso 1**", "A música não tem faixa, ou o compasso 1 está definido na faixa (veja [[live-v2-tempo-map]]). Sem ele, a faixa e as telas podem ficar defasadas pela contagem.", "“Defina onde fica o compasso 1, em Mudanças de andamento.” abre **Mudanças de andamento**. O app pode encontrá-lo na faixa."],
          ["**Acordes**", "A música tem cifra, acordes sobre a letra ou linhas de acordes (veja [[live-v2-chords-on-the-beat]]). Só com a letra, o Live mostra a letra. Sem nada escrito, é só uma informação: o Live toca a faixa e a luz do tempo mesmo assim, e a música não conta como não pronta.", "Nada a corrigir. Para acender acordes no Live, escreva-os sobre a letra ou em linhas, ou importe uma cifra."],
          ["**Tempo da letra**", "Sincronizadas com [[live-v2-sync-lines]], ou estimadas pela duração da música (só informação). Editar a letra mantém o tempo de cada linha que continua lá (uma palavra corrigida mantém tudo); uma linha nova precisa do tempo de novo: isso é para corrigir, por exemplo “Linha 9 · Toque o tempo dela de novo”.", "“Sincronize a letra de novo, em Tempo da letra.” abre **Tempo da letra**."],
          ["**Duração da faixa**", "A faixa não é muito mais curta que a letra, ou as partes da música que ela toca estão marcadas (veja [[live-v2-track-sections]]). Senão uma versão cortada, como um medley, espalharia toda a letra em menos tempo.", "“Marque as partes da música que esta faixa toca, em Partes da música na gravação.” abre **Partes da música na gravação**."],
        ],
      },
      { type: "shot", id: "live-v2-ready-song", caption: "Pronta para o Live numa música cuja faixa ainda não tem compasso 1: cada verificação, e como um admin corrige." },
      {
        type: "list",
        title: "Em um setlist",
        items: [
          "O setlist de um show ou de um ensaio mostra uma linha como “3 músicas não estão prontas para o Live”. Toque nela para ver essas músicas e o que falta em cada uma.",
          "Quando todas as músicas estão prontas, a linha diz **Todas as músicas estão prontas para o Live**.",
        ],
      },
      { type: "shot", id: "live-v2-ready-setlist", caption: "O setlist de hoje à noite: a linha embaixo das músicas diz que uma música não está pronta para o Live." },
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
    summary: "Como admin, marque no ritmo da faixa da música, ou diga quantos compassos dura cada linha, para o Live seguir as linhas onde elas são cantadas.",
    roles: ["admin"],
    kind: "task",
    keywords: ["sincronizar linhas", "marcar no ritmo", "compassos por linha", "tempo das linhas", "letra", "desfazer", "voltar 5 s", "estimadas", "letra mudou"],
    related: ["live-v2-ready-for-live", "live-v2-tempo-map", "live-v2-chords-on-the-beat"],
    body: [
      {
        type: "p",
        text: "Até você sincronizar a letra, o Live posiciona as linhas pela duração da música. Basta uma escuta: toque quando cada linha começa e o Live segue as linhas onde elas são cantadas. As seções e suas linhas de acordes também seguem as linhas, então uma estrofe longa ou um refrão curto tocam os compassos que têm de verdade.",
      },
      {
        type: "steps",
        title: "Abra Tempo da letra",
        items: [
          "Abra a página da música e toque em **Editar música**. Em **Detalhes**, abra **Andamento e base**: a linha fica em **Seguir a gravação**. No celular, toque antes em **Mais ferramentas**, no fim de **Detalhes**.",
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
          "Quando todas as linhas estiverem marcadas, toque em **Salvar**. O passo mostra **Pronto** na hora.",
          "Precisa de uma pausa? Feche (X, Voltar ou um toque fora): ele pergunta, por exemplo, “Salvar 12 linhas?”. **Salvar e terminar depois** guarda seus toques neste dispositivo, e ao abrir **Tempo da letra** de novo você continua na linha seguinte. **Continuar** fica, **Descartar** apaga.",
        ],
      },
      { type: "shot", id: "live-v2-sync-lines", caption: "Tempo da letra enquanto a faixa toca: três linhas marcadas, a próxima no botão grande." },
      {
        type: "steps",
        title: "Mover todas as linhas juntas",
        items: [
          "Todas as linhas acendem um pouco antes ou depois? Abra **Tempo da letra** em uma música marcada na faixa: abaixo dos botões está **Mover todas as linhas**.",
          "Toque em **Tocar**, ou em uma linha da lista para começar pouco antes. **Acesa agora no Live** mostra a linha que o Live acenderia naquele momento.",
          "Toque em 0,1 s ou 0,5 s em **Antes** ou **Mais tarde** até ficar certo e depois toque em **Salvar**.",
        ],
      },
      {
        type: "steps",
        title: "Sem faixa: compassos por linha",
        items: [
          "Sem gravação, com uma que este dispositivo não consegue tocar, ou em **Compassos por linha**, cada linha tem − e + para dizer quantos compassos dura, desde o compasso 1. Começa pela estimativa do Live.",
          "Toque em **Salvar**. **Usar a estimativa** tira uma sincronização salva.",
        ],
      },
      {
        type: "steps",
        title: "Duas vozes ao mesmo tempo",
        items: [
          "Quando dois cantores se sobrepõem, em **Compassos por linha** ative **Juntas** entre as duas linhas (aparece quando duas linhas vizinhas têm vozes diferentes, marcadas na letra). As duas continuam acesas até começar a linha seguinte ou um solo, cada uma com seus acordes.",
          "Toque em **Salvar**. O início das linhas não muda.",
        ],
      },
      {
        type: "note",
        tone: "tip",
        text: "A sincronização conta a partir do compasso 1 e segue as mudanças de andamento: se a faixa tem contagem, defina antes o compasso 1 em **Mudanças de andamento**. Uma mudança de andamento depois não a perde, nem editar a letra: ao salvar, o app diz “Salvo. Tempos mantidos”, ou indica as linhas novas para marcar de novo. O passo precisa da letra: sem ela, diz “Precisa da letra: adicione-a em Palavras.”",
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
    summary: "Como admin, quando a gravação de uma música é uma versão curta ou um trecho de medley, marque as partes da música que ela toca para o Live segui-las e a faixa ainda tocar.",
    roles: ["admin"],
    kind: "task",
    keywords: ["seções desta faixa", "versão cortada", "versão curta", "medley", "playback", "faixa mais curta", "como está escrito"],
    related: ["live-v2-ready-for-live", "live-v2-arrangement", "live-v2-tempo-map", "live-v2-sync-lines"],
    body: [
      {
        type: "p",
        text: "Uma gravação que pula seções (uma versão curta, um trecho de medley) não bate com a música como está escrita. **Pronta para o Live** mostra então “A faixa parece bem mais curta que a letra (uma versão cortada?).” Marque as seções que a gravação toca, na ordem dela: o Live as segue em todos os celulares e o aparelho do diretor de palco ainda toca o arquivo, alinhado compasso a compasso.",
      },
      {
        type: "steps",
        title: "Marcar as partes da música",
        items: [
          "Abra a página da música e toque em **Editar música**. Em **Detalhes**, abra **Andamento e base**: a linha fica em **Seguir a gravação**. No celular, toque antes em **Mais ferramentas**, no fim de **Detalhes**.",
          "Toque em **Partes da música na gravação**. A linha mostra **Como está escrito** ou as seções marcadas.",
          "Em **Ordem**, tire com × as seções que a gravação pula e mova as outras com as setas para a ordem da gravação.",
          "Em **Adicionar uma seção**, toque no nome de uma seção para pô-la no fim, por exemplo um refrão que a gravação repete.",
          "Toque em **Salvar**. Fica salvo na música na hora.",
        ],
      },
      { type: "shot", id: "live-v2-track-sections", caption: "Partes da música na gravação: a ordem que a gravação toca, Adicionar uma seção, Como está escrito e Salvar." },
      {
        type: "list",
        title: "Bom saber",
        items: [
          "A linha aparece numa música com uma gravação enviada e pelo menos duas seções.",
          "As seções valem para uma gravação. Troque a gravação da música e elas não são usadas (a linha mostra **Marcadas em outra faixa**) até você marcá-las de novo.",
          "**Como está escrito** as remove: a gravação toca a música como está escrita.",
          "As mudanças de andamento e o compasso 1 são da gravação, então continuam valendo.",
          "Uma ordem que a banda define no Live, ou **Como está escrito** lá, vale mais que as seções da gravação. Aí o aparelho do diretor de palco não toca nenhum arquivo (veja [[live-v2-arrangement]]).",
          "Uma gravação cortada em algumas seções não pode ser marcada no ritmo em **Tempo da letra**: use **Compassos por linha**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Marca as partes da música no editor dela, em **Andamento e base**." },
          { role: "member", text: "Segue as partes no Live. Vê se o passo está feito, com **Avisar o admin**." },
        ],
      },
    ],
  },
];
