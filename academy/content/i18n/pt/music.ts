import type { AreaText } from '../../types';

const music: AreaText = {
  area: {
    id: "music",
    title: "Repertório, setlists e palco",
    intro:
      "Guarde as músicas da banda numa só biblioteca, monte setlists para os shows e leia letras e acordes no palco com todos na mesma música.",
    icon: "music",
  },

  articles: [
    // ───────────────────────────── Repertório ─────────────────────────────
    {
      id: "repertoire-overview",
      title: "A tela Repertório",
      summary: "Onde ficam as músicas e as setlists da banda, e o que faz cada parte da tela.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["músicas", "biblioteca", "catálogo", "repertório", "lista de músicas", "preparação"],
      related: ["add-a-song", "song-menu-actions", "build-a-setlist", "music-what-members-can-do"],
      body: [
        {
          type: "p",
          text: "O Repertório é a biblioteca de músicas da banda. Cada música nele pertence à banda, e todos os membros ativos podem ler todas as músicas. As setlists são montadas com essas músicas.",
        },
        {
          type: "steps",
          title: "Abrir o Repertório",
          items: [
            "Na página **Banda**, toque em **Repertório**.",
            "No alto você escolhe de quem são as músicas: de uma banda, **Minhas músicas**, só suas (veja [[my-songs]]), ou **Tudo**, onde uma música que você toca em duas bandas é uma linha só.",
          ],
        },
        {
          type: "list",
          title: "O que tem na tela",
          items: [
            "**Músicas** e **Setlists**, no alto, alternam entre as duas listas. Cada uma mostra quantos itens tem.",
            "A busca olha nas músicas da banda e nas suas, e diz onde está cada uma. Em **Setlists**, ela procura pelo nome da setlist.",
            "O cartão grande mostra uma música que a banda está aprendendo, para retomar na hora.",
            "Cada música tem três linhas: o título, o artista e depois o tom e o BPM. **Sugerida** ou **Aprendendo** vem em seguida quando a música ainda não está pronta. A duração fica à direita. Em **Tudo**, a terceira linha mostra cada banda que a toca, com o seu tom.",
            "No celular, **Reproduzir** à esquerda da linha toca a gravação da música ou abre o link dela.",
            "Toque em qualquer outro ponto da linha para abrir a página da música (veja [[song-menu-actions]]).",
            "Acima das músicas, os admins veem **Sugestões dos membros** quando há algo para revisar; os membros sempre veem **Minhas sugestões** (veja [[review-song-suggestions]] e [[suggest-a-change-to-a-song]]). Uma linha **Para praticar** também aparece ali quando há músicas com notas de ensaio abertas para você ou para a banda: ela abre a página **Para praticar**.",
          ],
        },
        {
          type: "table",
          head: ["Status", "Significado"],
          rows: [
            ["**Pronta**", "A banda toca essa música."],
            ["**Aprendendo**", "A banda está trabalhando nela. Músicas novas, sugestões aprovadas e uma lista importada começam aqui, a não ser que se escolha **Pronta**."],
            ["**Sugerida**", "Um membro propôs. Espera um admin aprovar ou recusar."],
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Vê **Adicionar música** no pé da lista de músicas e **Nova setlist** no pé da lista de setlists. **Opções** (•••), no alto, tem **Importar lista de músicas**. Pode editar, mudar o status e excluir todas as músicas." },
            { role: "member", text: "Lê todas as músicas e setlists. O botão no pé da lista de músicas é **Sugerir**; na lista de setlists não há botão." },
            { role: "deputy", text: "Um substituto não é membro da banda e não tem Repertório. Os substitutos só veem os shows para os quais foram chamados e, depois de reservados, os ensaios deles (veja [[deputy-gigs]])." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet"], text: "Na horizontal, uma coluna à esquerda tem a busca, **Músicas** e **Setlists**, os filtros por status e **Adicionar música**; uma música ou uma setlist fica sempre aberta ao lado da lista, primeiro a música que você está aprendendo. Na vertical, as músicas são uma tabela com **Tom**, **Andamento**, **Status** e **Duração**, e a música aberta desliza por cima." },
            { devices: ["duoBook", "duoLand"], text: "O Repertório é a página da esquerda: o cabeçalho, a busca com **Adicionar música** ao lado, as abas, os filtros e a lista. Na página da direita uma música ou setlist está aberta desde o início, primeiro a que você está aprendendo; toque numa linha para trocar." },
            { devices: ["duoLaptop"], text: "O cartão **Repertório da banda** vai para a metade de cima (o Display), e as listas ficam na metade de baixo." },
          ],
        },
        { type: "shot", id: "music-repertoire", caption: "O Repertório na lista de músicas." },
      ],
    },
    {
      id: "add-a-song",
      title: "Adicionar uma música ao repertório",
      summary: "Adicione uma música na página do editor: só o título é obrigatório. O resto pode esperar, a música tem a própria página.",
      roles: ["admin"],
      kind: "task",
      keywords: ["nova música", "criar música", "adicionar faixa", "formulário de música"],
      related: ["song-fields", "suggest-a-song", "import-a-song-list", "import-chords-and-lyrics"],
      body: [
        {
          type: "steps",
          items: [
            "No repertório, em **Músicas**, toque em **Adicionar música**. Abre uma página vazia, com **Nova, para a banda** no alto. De qualquer outra página: **+** e depois **Nova música**, ou **Nova música** abaixo de **Ferramentas da banda** no Início. A mesma página abre por cima de onde você está, e ao salvar ou fechar você continua ali.",
            "Escreva o título em **Título**. Enquanto você digita, músicas da nossa lista aparecem embaixo do campo: toque em uma para preencher o artista, o gênero e a duração.",
            "Adicione o que você já tem: o tom, o BPM, a duração, a letra, os acordes, os arquivos. [[song-fields]] explica um por um.",
            "Toque em **Salvar** no alto. A música entra no repertório como **Aprendendo**, a menos que você tenha escolhido **Pronta** em **Status e gênero**, e a página dela se abre. Com letra e sem playback, a página diz depois **Para a letra acompanhar, adicione um playback.**",
          ],
        },
        {
          type: "steps",
          title: "Adicione músicas do iReal Pro",
          items: [
            "Na mesma página, toque em **Várias músicas do iReal Pro** e escreva o título em **Buscar no fórum**.",
            "Toque em **Buscar no fórum do iReal Pro**: o fórum abre nessa busca. Toque em uma música ou playlist, ou cole um link irealb:// em **Link do iReal Pro** (veja [[import-from-ireal-pro]]).",
            "A lista inteira aparece, com as músicas de mesmo nome da busca já marcadas. Marque as outras que quiser e toque no botão de baixo, que conta quantas são.",
            "Elas entram juntas como **Aprendendo**, com acordes, tom e andamento. Uma música que você já tem fica de fora, e o app diz quantas são.",
          ],
        },
        { type: "note", tone: "tip", text: "Se a banda já tem a música, a página avisa embaixo dos campos, com **Abrir**. Se quiser mesmo duas cópias, salve assim mesmo." },
        {
          type: "list",
          title: "Bom saber",
          items: [
            "Se você fechar antes de salvar, o que escreveu não se perde: fica neste dispositivo, e **Adicionar música** traz de volta, com **Recomeçar** para esvaziar a página. Um arquivo escolhido não é guardado, por isso o app pergunta antes.",
            "Sem sinal, a música é adicionada neste dispositivo e enviada depois. Os arquivos precisam de conexão: adicione quando o sinal voltar. Um playback escolhido antes de o sinal cair não some sem aviso: **Salvar** pergunta, **Esperar** ou **Salvar sem o playback**.",
            "Os outros da banda recebem uma única push. As músicas que chegam juntas são um só aviso, não um para cada.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Adiciona músicas direto no repertório da banda." },
            { role: "member", text: "Para a banda, vê **Sugerir uma música**: a música espera um admin (veja [[suggest-a-song]]). Em **Minhas músicas**, um membro tem esta mesma página, só para si (veja [[my-songs]])." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "duoBook", "duoLand"], text: "A página abre ao lado da lista do repertório, e **Status e gênero** aparece sem abrir **Mais ferramentas**." },
          ],
        },
      ],
    },
    {
      id: "song-fields",
      title: "Todos os campos de uma música",
      summary: "O que cada campo de uma música faz e onde ele fica no editor.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["detalhes da música", "bpm", "tom", "duração", "gênero", "gravação", "cifra", "youtube", "notas", "letra"],
      related: ["add-a-song", "transpose-and-tempo", "lyrics-and-chords-format", "play-a-song-recording"],
      body: [
        { type: "p", text: "Na página da música, abra **Opções** (•••) e toque em **Editar música**. O editor tem três abas: **Detalhes**, **Letra e acordes** e **Grade**. Um só **Salvar** salva tudo. No celular, as ferramentas menos usadas ficam em **Mais ferramentas**, no fim de **Detalhes**. **Editar música** abre na última aba que você usou neste aparelho, e em **Detalhes** na primeira vez. Um botão para uma coisa específica, como **Adicionar a letra**, abre onde essa coisa está." },
        {
          type: "table",
          head: ["Campo", "Onde", "O que faz"],
          rows: [
            ["**Título**", "**Detalhes**", "O nome da música. Obrigatório."],
            ["**Artista**", "**Detalhes**", "Aparece embaixo do título em todo lugar e serve para achar duplicatas."],
            ["**Tom**", "**Detalhes**", "Escolhido entre os tons maiores e menores. Para mover também os acordes, use **Transpor**: veja [[transpose-and-tempo]]."],
            ["**BPM**", "**Detalhes**", "O andamento. Toque em **Tap** no ritmo da música para achar; os dois botões ao lado dividem ou dobram."],
            ["**Duração**", "**Detalhes**", "Minutos e segundos, escritos 3:30 ou 330. Usado nos totais das setlists. Se ficar vazio, usa a duração da gravação que você adicionar."],
            ["A letra", "**Detalhes**, **Letra e acordes**", "**Buscar a letra** abre uma busca na web, **Colar a letra** traz o que você copiou. Escreve-se e corrige-se em **Letra e acordes**: veja [[lyrics-and-chords-format]]."],
            ["Os acordes", "**Detalhes**, **Letra e acordes**, **Grade**", "**Importar os acordes** lê um arquivo ou o que você copiou (veja [[import-chords-and-lyrics]]). À mão, vão nas palavras ou nos compassos: veja [[chord-editor]]."],
            ["**Gravação**", "**Detalhes** › **Arquivos**", "O arquivo que o **Reproduzir** usa: veja [[play-a-song-recording]]. No celular, um link no lugar do arquivo fica em **Mais ferramentas**."],
            ["**Vídeo do YouTube**, **Spotify**", "**Detalhes** › **Arquivos**", "Links que a banda abre pelas **Opções** da música."],
            ["**Partitura**", "**Detalhes** › **Arquivos**", "PDFs ou fotos, até 20 MB cada. As páginas podem seguir a música: veja [[score-pages]]."],
            ["**Nota para a banda**", "**Detalhes**", "Ideias de arranjo, mudanças de tom. A banda inteira lê acima da música. Em **Minhas músicas** é **Nota da música**, e só você lê."],
            ["**Faixa**", "**Detalhes**", "O arquivo para tocar por cima, o andamento, as seções, a letra e a contagem: veja [[song-live-settings]]."],
            ["**Status e gênero**", "**Detalhes** › **Mais ferramentas**", "**Aprendendo** ou **Pronta**, e os gêneros que filtram a biblioteca na hora de montar uma setlist."],
          ],
        },
        { type: "note", tone: "privacy", text: "Gravações e partituras enviadas ficam privadas para a banda: só os membros abrem. Os arquivos de **Minhas músicas** são só seus." },
      ],
    },
    {
      id: "song-menu-actions",
      title: "A página da música: todas as ações",
      summary: "O que mostra a página de uma música, onde ficam o Play e o menu, e o que há em Options.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["página da música", "ações da música", "opções da música", "opções", "praticar", "ultimate guitar", "marcar como pronta"],
      related: ["read-a-song", "edit-or-delete-a-song", "play-a-song-recording", "chord-editor"],
      body: [
        { type: "p", text: "Toque em uma música no repertório: a página abre direto na música. No alto ficam o título, o tom e o BPM; depois a letra, a grade por compassos ou a partitura. A tela fica acesa enquanto a página está aberta." },
        {
          type: "steps",
          title: "Abrir o menu",
          items: [
            "Toque na página, ou na seta embaixo à direita (**Mostrar o menu**). O menu aparece em cima e embaixo, sobre a letra. Toque de novo na página para escondê-lo.",
            "No alto: **Voltar**, **Meu lápis**, **Meus ajustes** e **Opções** (•••).",
            "Embaixo: **Tom** (o seu), **Tam.** (tamanho do texto) e **Contagem**, depois **Letra**, **Grade** e **Partitura** (só os que a música tem), **Acordes** para mostrar ou esconder os acordes sobre a letra, e **Tocar**.",
            "Toque em **Tocar**: uma contagem, e a música segue a gravação ou o BPM (veja [[play-a-song-recording]]). O menu some enquanto toca; o botão embaixo à direita é **Pausar**.",
          ],
        },
        {
          type: "list",
          title: "Na página",
          items: [
            "A nota da banda aparece inteira acima da música, assim como as suas notas sobre a música toda. O que foi anotado nos ensaios também está ali.",
            "**Quem canta o quê** fica embaixo da última linha (veja [[who-sings-what]]).",
            "Segure uma linha ou um compasso para tocar dali; segure uma linha para escrever uma nota nela.",
            "Ainda não há nada para ler? A página diz **Ainda sem letra nem grade**. O botão de baixo é o próximo passo: **Adicionar a letra** para admins, **Sugerir a letra** para membros. Se a música tem algo para tocar, **Tocar** fica embaixo e esse botão fica na página. Admins também têm **Adicionar um arquivo**.",
          ],
        },
        {
          type: "table",
          head: ["Em Options", "O que faz", "Quem"],
          rows: [
            ["O status, com **Mudar**", "Escolha **Aprendendo** ou **Pronta**. Em uma música sugerida, escolher um a aprova para a banda.", "Admins"],
            ["**Meu lápis**", "Escreve na música, como o lápis do alto: veja [[my-pencil]].", "Todos"],
            ["**Editar música**", "Abre o editor, para a banda toda: veja [[edit-or-delete-a-song]].", "Admins"],
            ["**Sugerir uma alteração**", "Manda aos admins uma correção, um novo tom, andamento ou duração, ou uma nota: veja [[suggest-a-change-to-a-song]].", "Membros"],
            ["**Criar minha versão**", "A sua versão, só você vê. Quando ela já existe, a linha diz **Abrir minha versão** (veja [[my-songs]]).", "Todos"],
            ["**Notas**", "A nota da banda (**Toda a banda**) e a sua (**Só você**), cada uma com o seu botão para escrever. Só os admins mudam a nota da banda.", "Todos"],
            ["**Arquivos**", "A gravação, a partitura, o vídeo do YouTube, o Spotify e o link dos acordes, cada um com o seu botão. **Salvar no dispositivo** guarda a gravação para quando não houver internet. Admins também têm **Adicionar um arquivo**.", "Todos quando há arquivos, os admins sempre"],
            ["**Mais**", "**Tocar de um ponto**, **Pronta para tocar**, **Abrir no Ultimate Guitar** e, para admins, **Adicionar a uma setlist**, **Copiar para minhas bandas** e **Excluir** (dá para desfazer por 10 segundos). Quando falta algo para o palco, **Pronta para tocar** fica entre as primeiras linhas.", "Todos"],
          ],
        },
        { type: "p", text: "**Copiar para minhas bandas** lista as outras bandas em que você é admin. São copiados letra, acordes, estrutura, arquivos, notas da banda e quem canta o quê; as suas notas ficam na música original. Uma banda que já tem a música avisa e não pode ser escolhida." },
        {
          type: "devices",
          rows: [
            { devices: ["phone", "duoClosed"], text: "A página ocupa a tela, e o menu vem com um toque." },
            { devices: ["tablet", "web"], text: "Em uma tela larga na horizontal, a página abre ao lado da lista, com o menu sempre ali e a linha da música marcada. **Tocar**, ou um toque na música, dá a ela a janela inteira; **Voltar à lista** traz a lista de volta. Na vertical ela desliza sobre a lista pela direita." },
            { devices: ["duoBook", "duoLand"], text: "A página abre na metade direita, ao lado da lista, com o menu sempre visível. **Voltar** é a seta na barra lateral." },
          ],
        },
      ],
    },
    {
      id: "edit-or-delete-a-song",
      title: "Editar, aprovar ou excluir uma música",
      summary: "Mude os detalhes ou o status de uma música, ou tire-a da biblioteca.",
      roles: ["admin"],
      kind: "task",
      keywords: ["mudar música", "atualizar música", "remover música", "status da música", "aprovar música"],
      related: ["song-fields", "song-menu-actions", "music-notifications"],
      body: [
        {
          type: "steps",
          title: "Editar uma música",
          items: [
            "Na página da música, abra o menu, depois **Opções** (•••), e toque em **Editar música**. No alto está escrito **Editando para a banda**, ou **Só você** em **Minhas músicas**.",
            "Escolha uma aba: **Detalhes** tem o título, o tom, o BPM e os arquivos; **Letra e acordes** tem a letra com os acordes; **Grade** tem a música por compassos. [[song-fields]] lista todos os campos.",
            "Mude o que precisar. Passar de uma aba a outra não perde nada, e em **Letra e acordes** e **Grade** a seta do alto desfaz o último passo.",
            "Toque em **Salvar**, sempre no alto. Você volta para a música, com “Salvo para a banda”.",
          ],
        },
        {
          type: "p",
          text: "Só os campos que você mudou são salvos, então a alteração que um colega fizer em outro campo ao mesmo tempo é mantida. O resto da banda recebe um único push, por exemplo “Música atualizada · Paper Boats” com “Leo M. alterou: tom, andamento.”",
        },
        {
          type: "list",
          title: "Bom saber",
          items: [
            "Se você fechar o editor sem salvar, nada se perde: as mudanças ficam neste dispositivo e voltam na próxima vez que você abrir, com **Descartar** para descartá-las. Se escolheu um arquivo que ainda não foi enviado, o app pergunta antes.",
            "Sem sinal, **Salvar** funciona do mesmo jeito: as mudanças são enviadas depois. Um arquivo precisa de conexão. Se o servidor recusar, o editor continua aberto com as suas mudanças e diz “Não foi salvo. Nada se perdeu.” Com um arquivo escolhido e sem sinal, **Salvar** pergunta se quer esperar ou salvar sem ele.",
            "Se outro admin salvou a mesma música enquanto você editava, as alterações dele são mantidas. Se os dois mudaram a mesma coisa, o editor pergunta, por exemplo “Marta alterou estas notas”: mostra **A sua** e **De Marta**, e depois **Manter as duas** (nas notas da banda: primeiro as dela, depois as suas), **Usar a minha** ou **Usar a de Marta**. Nada se perde.",
            "O que as telas precisam está em **Detalhes**: o **Compasso** e, em **Faixa**, o arquivo, o andamento e a contagem: veja [[song-live-settings]].",
          ],
        },
        {
          type: "steps",
          title: "Mudar o status de uma música",
          items: [
            "Toque na música e depois em **Opções** (•••).",
            "No alto da lista, ao lado do status da música, toque em **Mudar** e escolha **Aprendendo** ou **Pronta**. Em uma música sugerida, escolher um aprova a música para a banda.",
          ],
        },
        {
          type: "steps",
          title: "Excluir uma música",
          items: [
            "Toque na música e depois em **Opções** (•••) e **Excluir**.",
            "A música sai da lista e embaixo aparece **“…” excluído** com **Desfazer** e uma contagem de 10 segundos.",
            "Toque em **Desfazer** para trazê-la de volta. Passados os 10 segundos, ou ao sair da tela, ela é excluída.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Excluir uma música a tira de todas as setlists em que ela está, e a gravação e a grade enviadas são apagadas de vez passados os 10 segundos. Se a exclusão não der certo (sem sinal), a música volta e o app avisa. Uma música tocada num show futuro pergunta antes, citando as setlists e os shows que a perdem, e essa exclusão não dá para desfazer.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Edita, muda o status e exclui todas as músicas da banda." },
            { role: "member", text: "Não pode editar nem excluir músicas da banda: **Sugerir uma alteração** manda a correção aos admins (veja [[suggest-a-change-to-a-song]]). Uma cópia em **Minhas músicas** pode ser editada à vontade (veja [[my-songs]])." },
          ],
        },
      ],
    },
    {
      id: "my-songs",
      title: "Minhas músicas: o seu repertório",
      summary: "Músicas e setlists que só você vê, que acompanham você em todas as bandas, e como sugerir uma a uma banda.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["minhas músicas", "músicas privadas", "repertório próprio", "trazer músicas", "propor uma música"],
      related: ["repertoire-overview", "edit-or-delete-a-song", "suggest-a-change-to-a-song", "build-a-setlist"],
      body: [
        { type: "p", text: "**Minhas músicas** é seu, não de uma banda. Ninguém mais vê, nem os admins, e continua igual quando você troca de banda. Ali você faz tudo o que um admin faz: adicionar, editar, tocar, escrever notas, adicionar arquivos e montar setlists." },
        {
          type: "steps",
          title: "Abrir e preencher",
          items: [
            "No repertório, toque em **Minhas músicas** ao lado do nome da banda, no alto. Em um tablet na horizontal e no computador, toque primeiro no nome no alto e depois em **Minhas músicas**. Também fica em **Você e ajustes**, na página **Banda**.",
            "Toque em **Adicionar música** para escrever uma nova: veja [[add-a-song]].",
            "Para trazer músicas de uma banda, toque em **Trazer de uma banda** (depois fica em **Opções**). Escolha a banda, marque as músicas ou uma setlist inteiro e traga. Uma música que você já tem avisa e fica como está.",
            "Em uma música de uma banda, toque em **Opções** e depois em **Criar minha versão**.",
          ],
        },
        {
          type: "steps",
          title: "Dar uma música a uma banda",
          items: [
            "Abra a sua música. A linha embaixo do título diz como ela está, por exemplo **Só você vê esta música**. Toque nela.",
            "Escolha a banda, escreva uma mensagem se ajudar e sugira. Os admins da banda a encontram em **Sugestões dos membros**. Em uma banda em que você é admin não há a quem pedir: você mesmo a adiciona.",
            "Você pode continuar mudando a sua enquanto eles decidem, ou tocar em **Retirar a sugestão**.",
          ],
        },
        {
          type: "table",
          head: ["O que a linha diz", "Significado"],
          rows: [
            ["**Só você vê esta música**", "Nenhuma banda a recebeu de você."],
            ["“Alterada por você”, com o nome da banda", "A sua é diferente da versão da banda. Sugira as mudanças ou fique com elas."],
            ["“Aguardando”, com o nome da banda", "Você a sugeriu; os admins ainda não responderam."],
            ["“Tem a sua versão”, com o nome da banda", "Um admin aceitou: agora a banda toda toca do seu jeito."],
            ["“Mudou”, com o nome da banda", "A música da banda mudou depois que você a trouxe. Toque na linha para ver o quê e fique com as mudanças deles ou com as suas, parte por parte onde os dois mudaram."],
          ],
        },
        {
          type: "list",
          title: "Uma música, suas versões",
          items: [
            "**Tudo** mostra cada música uma vez só, as suas e as das bandas juntas: título, artista e depois onde ela está com o tom. Dali abre a sua versão, se você tiver uma. Pelo nome de uma banda, por uma setlist ou por um show, abre sempre a da banda.",
            "Uma música com mais de uma versão diz embaixo do título qual você está lendo. Toque nela para ver as outras e o que muda.",
            "A sua versão está em outro tom? O número ao lado diz a quantos semitons ela está do tom da banda: **D +2**.",
            "Salvar a sua versão nunca muda a música de uma banda. Quando ela é diferente, perguntamos se a banda também deve tê-la: um admin a atualiza, um membro a sugere aos admins. **Só a minha versão** encerra a pergunta para essa música; em **Versões** o botão continua.",
            "A pergunta também aparece sem sinal. Sua resposta fica no dispositivo e segue quando você voltar a ficar online. Se a música da banda mudou nesse meio-tempo, nada é enviado, e você fica sabendo.",
            "Quando você e a banda mudaram a mesma parte, **Versões** avisa. Toque nessa linha para escolher uma das duas.",
          ],
        },
        {
          type: "list",
          title: "O que continua seu",
          items: [
            "As gravações e partituras de uma banda não são copiadas: em **Minhas músicas** elas tocam e abrem enquanto você estiver nessa banda.",
            "Se você sair de uma banda, as músicas que pegou continuam suas, com letra, acordes e notas. Só param as gravações e partituras da banda, e você pode adicionar as suas.",
            "**Minhas músicas** é para todos, com quantas músicas você quiser. Os arquivos que você adiciona ali contam no seu espaço, não no de uma banda.",
          ],
        },
        {
          type: "list",
          title: "Bom saber",
          items: [
            "A busca procura nas músicas da banda e nas suas, e mostra em dois grupos, assim você sempre sabe de quem é cada uma. Em **Tudo**, cada música é uma linha só.",
            "Toca em mais de uma banda? No alto, toque no nome de uma banda para ver as músicas dela, ou em **Tudo** para ver cada música uma vez só, suas e delas. O resto do app continua na banda atual.",
            "Quando você usa as alterações da banda, os sinais dela vêm com a letra dela; quando sugere a sua versão, os seus sinais ficam na sua música.",
          ],
        },
        { type: "note", tone: "privacy", text: "Uma banda nunca vê o que há em **Minhas músicas**. Ela só vê uma música quando você a sugere ou adiciona." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Tem o mesmo **Minhas músicas** que todos. Adiciona uma música à sua banda sem pedir." },
            { role: "member", text: "Edita livremente em **Minhas músicas** e sugere uma música aos admins da banda." },
          ],
        },
      ],
    },
    {
      id: "lyrics-and-chords-format",
      title: "Como se escrevem letras e acordes",
      summary: "O formato de música da banda: seções, acordes no meio do texto e o que o app arruma ao salvar.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["chordpro", "markdown", "seções", "estrofe", "refrão", "acordes no texto", "formato", "json"],
      related: ["read-a-song", "chord-editor", "import-chords-and-lyrics", "voice-parts"],
      body: [
        { type: "p", text: "A letra é texto simples com algumas marcas fáceis. O mesmo texto guarda as palavras e os acordes, então uma música serve para quem canta e para quem toca." },
        {
          type: "list",
          title: "As marcas",
          items: [
            "Uma seção começa com uma linha de título: `# Verse 1` ou `[Chorus]`. O refrão volta? Basta `[Chorus]` sozinho, sem linhas embaixo: a página da música mostra “De novo:” e as primeiras palavras.",
            "Uma linha em branco separa as estrofes.",
            "Um acorde vai entre colchetes logo antes da palavra em que cai: `[Am]word`. Na página da música, ele aparece em cima dessa palavra.",
            "Uma linha só de acordes (uma introdução, um solo) aparece como uma única fileira compacta de acordes: `[A] [D] | [E]  x2`. Um `|` desenha uma barra de compasso fina, dois espaços deixam um intervalo maior entre compassos e `x2` fica como uma pequena nota.",
            "`**bold**` e `*italic*` funcionam dentro de uma linha.",
            "As partes vocais são marcas em volta das palavras: `{v2}…{/v2}` segunda voz, `{bv}…{/bv}` coro, `{all}…{/all}` todos, `{sp}…{/sp}` falado. Veja [[voice-parts]].",
            "JSON também funciona, por exemplo uma lista de linhas ou uma lista de seções com nome e linhas.",
          ],
        },
        {
          type: "list",
          title: "O que o app arruma quando a música é salva",
          items: [
            "Os nomes das seções ficam num único formato: “Rit.” vira Refrão, “[Strofa 2]” vira Estrofe 2. O app entende nomes em italiano, espanhol, francês, alemão e português.",
            "Estrofes sem número são numeradas quando há várias.",
            "Uma linha de acordes sobre uma linha de palavras (cifras com acordes em cima da letra) é juntada em acordes no meio do texto.",
            "Um acorde solto antes de um espaço é ligado à palavra seguinte.",
          ],
        },
        {
          type: "p",
          text: "Os nomes das seções ficam escritos em inglês no texto, mas cada pessoa os vê no idioma do próprio app.",
        },
        {
          type: "note",
          tone: "tip",
          text: "Se a letra não puder ser desenhada, a página diz “Esta letra não pode ser exibida. Confira o formato em “Editar música”.”",
        },
      ],
    },
    {
      id: "read-a-song",
      title: "Ler letras e acordes",
      summary: "Ler na página da música: letra, grade por compassos ou partitura, o tamanho e o seu tom.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["letra", "acordes", "estrutura", "leitor", "tamanho do texto", "visualização", "cifra", "letra e acordes", "grade de acordes"],
      related: ["lyrics-and-chords-format", "transpose-and-tempo", "my-pencil", "score-pages", "my-notes-and-files", "stage-mode"],
      body: [
        {
          type: "steps",
          items: [
            "No repertório, toque na música: a página abre na letra, na grade por compassos ou na partitura.",
            "Toque na página para abrir o menu, depois em **Letra**, **Grade** ou **Partitura** para mudar a vista, e em **Acordes** para mostrar ou esconder os acordes sobre a letra.",
            "**Tamanho** muda o tamanho do texto. **Ajustado** deixa uma música curta tão grande quanto a tela permite; uma longa rola no seu tamanho. Toque em um acorde, sobre a letra ou na grade, para ver a posição no violão.",
            "**Meu tom** muda os acordes só para você, neste dispositivo. A música da banda continua no tom dela.",
          ],
        },
        {
          type: "table",
          head: ["Vista", "O que mostra"],
          rows: [
            ["**Letra**", "A letra, com os acordes em cima quando **Acordes** está ligado."],
            ["**Grade**", "Os acordes compasso a compasso, ou os de cada seção em quadros."],
            ["**Partitura**", "A foto ou o PDF enviado. Se o seu dispositivo não mostra um PDF na página, toque em **Abrir a partitura**."],
          ],
        },
        {
          type: "list",
          title: "My setup",
          items: [
            "No menu, toque em **Meus ajustes**: como você lê e ouve, só para você. Tem **Ajustar à tela**, **Tamanho do texto**, **Meu tom**, **Acordes**, **Acordes de guitarra**, **Marcas da banda**, **Frases e ritmo**, **Sinais de repetição** em uma grade e **As músicas abrem em**. Uma partitura em PDF ou em fotos tem **Tamanho da página** e **Páginas escuras**, branco no preto para o palco. Você só vê o que a música tem.",
            "**As músicas abrem em** parte do que você toca: a letra se você canta, a grade por compassos para bateria e percussão, senão a letra. Se você escolhe a mesma outra vista em algumas músicas, a página passa a começar por ela e avisa, com **Desfazer**.",
            "Abaixo, o que você ouve e vê enquanto a música toca: **Destaque em movimento**, **Contagem**, **Som da contagem** e **Vibração da contagem**. Depois as suas notas: **Adicionar nota** e **Adicionar arquivo** (veja [[my-notes-and-files]]).",
          ],
        },
        { type: "p", text: "De **Para praticar**, a página da música abre na hora. Sem internet, ela mostra a cópia guardada neste dispositivo; se a música não estiver lá, ela avisa, com **Tentar de novo**." },
        {
          type: "devices",
          rows: [
            { devices: ["duoLaptop"], text: "A música ocupa a metade de cima (o Display) e o menu fica na de baixo (o Deck)." },
            { devices: ["tablet", "web"], text: "Em uma tela larga na horizontal, a página abre ao lado do repertório. **Tocar**, ou um toque na música, dá a ela a janela inteira; **Voltar à lista** traz a lista de volta." },
            { devices: ["duoBook", "duoLand"], text: "A página abre no segundo painel, ao lado do repertório." },
          ],
        },
        { type: "shot", id: "music-reader", caption: "A página de uma música na letra, com os acordes em cima." },
      ],
    },
    {
      id: "chart-symbols",
      title: "Símbolos da grade",
      summary: "O que cada sinal de uma grade pede para tocar, com a ordem dos compassos: repetições, casas, segno, coda e o resto.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["símbolos", "sinais", "legenda", "repetição", "ritornello", "segno", "coda", "d.c.", "d.s.", "da capo", "dal segno", "fine", "final", "casa", "volta", "fermata", "n.c.", "barra", "compasso"],
      related: ["read-a-song", "import-from-ireal-pro", "chord-editor", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Todas as grades usam os mesmos sinais: na página da música, no editor e no palco. Embaixo de um sinal que muda a ordem, os compassos numerados mostram o que você toca. Para chegar aqui de uma música, abra a grade dela e depois **Opções**, **Mais**, **Símbolos da grade**.",
        },
        {
          type: "symbols",
          title: "Repetições",
          rows: [
            { symbol: "repeat-start", what: "Início da repetição", text: "A parte que se repete começa aqui." },
            { symbol: "repeat-end", what: "Fim da repetição", text: "Volte ao início da repetição e toque de novo; sem sinal de início, volte ao começo." },
            { symbol: "repeat-times", n: 3, what: "3 vezes", text: "Toque a parte repetida 3 vezes ao todo." },
            { symbol: "ending", n: 1, what: "Primeira casa", text: "Toque só na primeira vez." },
            { symbol: "ending", n: 2, what: "Segunda casa", text: "Na segunda vez, pule a primeira casa e toque esta." },
            { symbol: "repeat-bar", what: "Repete o compasso anterior", text: "Toque mais uma vez o compasso de antes." },
            { symbol: "repeat-two-bars", what: "Repete os dois compassos anteriores", text: "Toque mais uma vez os dois compassos de antes." },
          ],
        },
        {
          type: "symbols",
          title: "Saltos na forma",
          rows: [
            { symbol: "segno", what: "Segno", text: "O D.S. manda você de volta a este compasso." },
            { symbol: "coda", what: "Coda", text: "Depois de um D.C. ou D.S. al Coda, pule do primeiro sinal de coda para o segundo." },
            { symbol: "to-coda", what: "Para a coda", text: "Depois do D.C. ou D.S., pule daqui para a coda." },
            { symbol: "dc", what: "Da capo", text: "Volte ao início e toque até o fim." },
            { symbol: "dc-al-coda", what: "Da capo al coda", text: "Volte ao início e pule no sinal de coda." },
            { symbol: "dc-al-fine", what: "Da capo al fine", text: "Volte ao início e pare em Fine." },
            { symbol: "dc-al-ending", n: 2, what: "Da capo à segunda casa", text: "Volte ao início e termine com a segunda casa." },
            { symbol: "ds", what: "Dal segno", text: "Volte ao segno e toque até o fim." },
            { symbol: "ds-al-coda", what: "Dal segno al coda", text: "Volte ao segno e pule no sinal de coda." },
            { symbol: "ds-al-fine", what: "Dal segno al fine", text: "Volte ao segno e pare em Fine." },
            { symbol: "ds-al-ending", n: 2, what: "Dal segno à segunda casa", text: "Volte ao segno e termine com a segunda casa." },
            { symbol: "fine", what: "Fine", text: "Depois de um D.C. ou D.S. al Fine, a música termina aqui." },
          ],
        },
        {
          type: "symbols",
          title: "No compasso",
          rows: [
            { symbol: "fermata", what: "Fermata", text: "Sustente o acorde mais do que está escrito e siga com a banda." },
            { symbol: "no-chord", what: "Sem acorde", text: "Aqui não se toca nenhum acorde." },
            { symbol: "slash", what: "Mesmo acorde, tempo seguinte", text: "Toque de novo o mesmo acorde no tempo seguinte." },
            { symbol: "break", what: "Break", text: "Aqui a banda para por um momento." },
            { symbol: "on-cue", what: "Ao sinal", text: "Espere o sinal de alguém da banda e siga." },
          ],
        },
        {
          type: "symbols",
          title: "Partes e barras",
          rows: [
            { symbol: "section", name: "A", what: "Seção", text: "Uma nova parte começa aqui; Intro e Verso são escritos por extenso." },
            { symbol: "time-signature", name: "3/4", what: "Fórmula de compasso", text: "A partir daqui, conte estes tempos: neste caso, três semínimas." },
            { symbol: "double-bar", what: "Barra dupla", text: "Uma parte termina aqui." },
            { symbol: "final-bar", what: "Barra final", text: "A grade termina aqui." },
            { symbol: "end", what: "End", text: "A música para aqui." },
          ],
        },
        {
          type: "list",
          title: "Bom saber",
          items: [
            "Os leitores de tela dizem o nome de cada sinal no seu idioma (por exemplo “Repete o compasso anterior”).",
            "As palavras escritas em um compasso que não são um sinal (“Solo on AABA”) ficam como foram escritas.",
            "As grades importadas antes desta atualização também mostram os sinais. Uma fermata, uma barra ou uma repetição de dois compassos que faltava volta quando você importa a grade de novo.",
          ],
        },
      ],
    },
    {
      id: "transpose-and-tempo",
      title: "Transpor uma música e achar o andamento",
      summary: "Mude o tom para a banda toda ou só na sua tela, e ache o BPM batendo o ritmo.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["transpor", "mudar tom", "semitom", "bpm", "tap tempo", "detectar andamento"],
      related: ["song-fields", "read-a-song", "stage-click"],
      body: [
        {
          type: "table",
          head: ["Onde", "O que muda", "Quem"],
          rows: [
            ["**Transpor**, no editor da música", "O tom, a grade e os acordes sobre a letra, para todos, depois de salvar.", "Admins"],
            ["**Meu tom**, na página da música", "Só o que a sua tela mostra, guardado neste dispositivo. Para a banda a música continua no tom dela.", "Todos"],
            ["**Tom nesta setlist**", "O tom em que a banda toca só naquela setlist: veja [[setlist-key]].", "Admins"],
          ],
        },
        {
          type: "steps",
          title: "Transpor para a banda toda",
          items: [
            "Na página da música, abra **Opções** (•••) e toque em **Editar música**. No celular, abra **Mais ferramentas** no fim de **Detalhes**.",
            "Em **Transpor**, desça ou suba um semitom por vez. O tom e os acordes mudam juntos.",
            "Toque em **Salvar**. A banda é avisada de que o tom e os acordes mudaram.",
          ],
        },
        {
          type: "steps",
          title: "Achar o BPM",
          items: [
            "Em **Detalhes**, no editor, toque em **Tap** no ritmo da música. Depois de dois toques o BPM é preenchido.",
            "Se o número for a metade ou o dobro do andamento real, toque em **Metade** ou **Dobro**.",
          ],
        },
        { type: "p", text: "Tem gravação e não tem BPM? **Encontrar o andamento**, em **Detalhes**, o tira da gravação. Para os compassos e cada aceleração ou freada, abra **Fazer a letra acompanhar**: veja [[song-live-settings]]." },
      ],
    },
    {
      id: "chord-editor",
      title: "Editar os acordes de uma música",
      summary: "Ponha os acordes nas palavras com um toque, copie entre seções e edite a grade compasso a compasso.",
      roles: ["admin"],
      kind: "task",
      keywords: ["editor de acordes", "editar acordes", "adicionar acorde", "mover acorde", "copiar acordes", "ireal"],
      related: ["lyrics-and-chords-format", "suggest-a-change-to-a-song", "import-from-ireal-pro", "mark-voice-parts"],
      body: [
        {
          type: "steps",
          title: "Sobre a letra",
          items: [
            "Na página da música, abra **Opções** (•••) e toque em **Editar música** e depois em **Letra e acordes**.",
            "Toque em uma palavra e depois em **Acorde**. Escolha um dos acordes da música ou escreva um novo. Toque em outra palavra para continuar, e em **Pronto** para voltar à letra.",
            "Para mudar ou tirar um acorde, toque nele. Para mover, arraste até outra palavra.",
            "Os mesmos acordes na próxima estrofe? Se uma seção ainda não tem, **Copiar acordes** pega de outra.",
          ],
        },
        {
          type: "steps",
          title: "Sinais para a banda",
          items: [
            "Em **Letra e acordes**, toque em uma palavra, ou no nome de uma seção, e depois em **Sinais**, ao lado de **Acorde**.",
            "Numa palavra, escolha **Parar**, **Segurar**, **Crescer** ou **Suave**; numa seção, **Sem bateria**, **Só baixo**, **Crescer** ou **Suave**. Ou escreva suas palavras, como “só bateria”.",
            "Uma música com grade tem os sinais nos compassos: toque em um compasso e depois em **Sinais**. Se uma parte volta, escolha se o sinal vale sempre ou só na 1ª, na 2ª vez e assim por diante.",
            "A banda lê os sinais sobre a letra, na grade e nas caixas de acordes, não em uma partitura. Cada um pode desligá-los em **Meus ajustes**, com **Marcas da banda**.",
          ],
        },
        {
          type: "steps",
          title: "Posições de acordes para violão e guitarra",
          items: [
            "Toque em **Posições**, acima da letra. No celular você também pode tocar em um acorde em **Letra e acordes**, ou no compasso dele em **Grade**, e depois em **Desenhar a posição**. Há um cartão para cada acorde da música. As setas passam pelas posições que o app conhece; **Desenhar** cria a sua.",
            "Ative **Mostrar na música** e toda a banda as vê com os acordes. Desligado, qualquer um ainda pode tocar em um acorde, sobre a letra ou na grade, para ver a posição.",
            "**Desenhar** está em cada cartão: toque onde vão os dedos, e acima de uma corda para dizer se é solta ou não tocada. **A partir da casa** sobe pelo braço. **Usar esta** guarda a sua posição.",
          ],
        },
        {
          type: "steps",
          title: "Compasso a compasso",
          items: [
            "Toque em **Grade**. Se ainda não há grade, comece por **Dos acordes da letra**, **Escrever à mão** ou **Importar uma grade**.",
            "Toque em um compasso para mudar os acordes, as repetições e o que vem depois, para pôr um sinal ou para escrever acima um ritmo ou uma frase curta. Toque no nome de uma seção para renomeá-la, movê-la, copiá-la ou excluí-la.",
            "**Com repetições** mostra a grade curta, com os sinais; **Cada compasso** mostra na ordem em que se toca.",
          ],
        },
        {
          type: "steps",
          title: "Um ritmo ou uma frase",
          items: [
            "Em **Grade**, toque em um compasso e depois em **Ritmo**: escolha um dos **Ritmos comuns** ou monte um com as figuras.",
            "Para um riff ou poucas notas, toque em **Frase**: diga quem toca e quantos compassos dura, e escreva as notas. No celular há um pequeno piano; em uma tela maior você escreve na pauta.",
            "A banda lê tudo sobre os compassos. Cada pessoa pode desligar em **Meus ajustes**, com **Frases e ritmo**.",
          ],
        },
        {
          type: "list",
          title: "O que o editor confere",
          items: [
            "**Arrumar o formato** aparece quando nomes de seção ou acordes podem ser arrumados; salvar também faz isso.",
            "O editor avisa quando os acordes soam em outro tom que não o da música, com um botão para transpor, e quais acordes estão na letra mas não na grade. Se a música não tem tom e os acordes são claros, ele pergunta, por exemplo, “Parece estar em G. Usar como tom?”: **Usar** define o tom, **Agora não** deixa vazio.",
          ],
        },
        { type: "p", text: "**Prévia** mostra como a música vai ser lida enquanto você escreve: no lugar do editor, ou ao lado dele numa tela larga. Toque em **Salvar** quando terminar: a banda recebe um push avisando que os acordes mudaram. A seta no alto desfaz o último passo." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Edita os acordes da banda para todos." },
            { role: "member", text: "Sugere uma correção de acordes com **Sugerir uma alteração** (veja [[suggest-a-change-to-a-song]]), ou edita uma cópia em **Minhas músicas** (veja [[my-songs]])." },
          ],
        },
      ],
    },
    // ───────────────────────────── Partes vocais ─────────────────────────────
    {
      id: "voice-parts",
      title: "As partes vocais na letra",
      summary: "Voz principal, segunda voz, coro, todos juntos e linhas faladas têm cada um o seu visual, para cada cantor achar a sua parte.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["vozes", "harmonia", "coro", "backing vocal", "vocal de apoio", "segunda voz", "falado", "voz principal", "partes", "abertura de vozes", "bv", "v2"],
      related: ["mark-voice-parts", "who-sings-what", "highlight-my-part", "lyrics-and-chords-format", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Quando uma música tem mais de uma voz, a letra pode mostrar quem canta quais palavras. Cada parte tem um visual próprio, feito de uma forma e de uma cor, para ser lida num palco escuro, no sol e por músicos daltônicos.",
        },
        {
          type: "table",
          head: ["Parte", "Como aparece"],
          rows: [
            ["**Voz principal**", "Texto normal. As linhas sem parte são da voz principal."],
            ["**Segunda voz**", "Uma linha colorida contínua embaixo das palavras."],
            ["**Coro**", "Uma linha colorida tracejada embaixo das palavras."],
            ["**Todos**", "Em negrito, com uma linha colorida: todo mundo canta."],
            ["**Falado**", "Uma linha colorida pontilhada embaixo das palavras."],
          ],
        },
        {
          type: "list",
          title: "Onde você as vê",
          items: [
            "Na página da música, no palco e no monitor de chão de um dispositivo de tela dupla.",
            "As partes que a música usa aparecem com quem canta cada uma, por exemplo “Coro · Sam, Alex”: embaixo da última linha na página da música, no alto enquanto você toca. Elas só aparecem quando a música tem partes.",
            "Sem sinal também: as partes vão junto com a setlist no seu celular ([[live-mode-offline]]).",
            "Uma nota de ensaio numa linha mostra a parte, por exemplo “Coro · linha 3”.",
          ],
        },
        {
          type: "list",
          title: "Como são escritas",
          items: [
            "Você não precisa digitar nada: os admins marcam as partes no editor de acordes ([[mark-voice-parts]]).",
            "No texto da letra, uma parte é uma marca curta em volta das palavras: `{v2}…{/v2}` segunda voz, `{bv}…{/bv}` coro, `{all}…{/all}` todos, `{sp}…{/sp}` falado. A voz principal não tem marca.",
            "Por exemplo, `{bv}(ooh, [Am]yeah){/bv}` é uma linha de coro com um acorde em “yeah”.",
            "Uma parte cobre uma linha inteira ou algumas palavras dela, nunca mais de uma linha. O app arruma as marcas quando a música é salva.",
            "As suas notas e as notas de ensaio continuam na linha delas quando partes são adicionadas.",
          ],
        },
        { type: "shot", id: "voice-parts-stage", caption: "Uma música com partes vocais no palco: a legenda no alto, a segunda voz numa linha contínua e o coro numa tracejada." },
      ],
    },
    {
      id: "mark-voice-parts",
      title: "Marcar quem canta cada linha",
      summary: "No editor da música, selecione uma linha ou algumas palavras e escolha Voz principal, Segunda voz, Coro, Todos ou Falado.",
      roles: ["admin"],
      kind: "task",
      keywords: ["escolher a voz", "marcar coro", "marcar backing vocal", "harmonia", "segunda voz", "editar partes", "voz"],
      related: ["voice-parts", "chord-editor", "who-sings-what"],
      body: [
        {
          type: "steps",
          items: [
            "Na página da música, abra **Opções** (•••) e toque em **Editar música** e depois em **Letra e acordes**.",
            "Selecione as palavras de uma voz. Para uma linha inteira no celular, toque na linha e depois em **Marcar**, acima do teclado; a partir do nome de uma seção, **Marcar** pega a seção toda.",
            "Toque na voz. As palavras ganham o visual dela na hora. **Principal** tira uma marca.",
            "Toque em **Salvar**.",
          ],
        },
        { type: "p", text: "Na letra, uma linha toda entre parênteses, como “(ooh, yeah)”, parece de coro, e uma que começa com “Todos:” parece de todos juntos. O editor diz quantas achou: **Marcar as partes vocais** marca essas linhas, **Agora não** deixa a letra como está." },
        {
          type: "list",
          title: "Nomes e cores",
          items: [
            "**Dar nome aos estilos** dá a **Segunda voz**, **Coro**, **Tudo** e **Falado** os nomes que você quiser nesta música, por exemplo “Theo e Sam”. Todos veem.",
            "Dê uma cor às palavras selecionadas, a um acorde ou a todos e, em **Dar nome aos estilos**, a cada estilo.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Marca as partes para a banda toda." },
            { role: "member", text: "Vê as partes. Para pedir uma mudança, usa **Sugerir uma alteração** (veja [[suggest-a-change-to-a-song]])." },
          ],
        },
        { type: "shot", id: "voice-picker", caption: "Marcar quem canta: as palavras selecionadas e depois as cinco vozes." },
      ],
    },
    {
      id: "who-sings-what",
      title: "Dizer quem canta o quê",
      summary: "Dê a cada cantor uma cor, a parte dele e as linhas que ele canta, para todos os shows ou só para uma setlist.",
      roles: ["admin"],
      kind: "task",
      keywords: ["atribuir cantores", "partes vocais", "vocais de apoio", "backing vocal", "substituto que canta", "quem canta", "cantores", "cores dos cantores", "adicionar uma voz", "harmonia acima"],
      related: ["voice-parts", "highlight-my-part", "mark-voice-parts"],
      body: [
        {
          type: "steps",
          items: [
            "Abra a página da música e toque em **Quem canta o quê**, embaixo da última linha da letra. Enquanto você toca, fica no alto, quando a música já tem vozes marcadas ou cantores.",
            "Cada cantor tem uma linha com a cor dele, por exemplo “Lena P. · Principal” ou “Sam O. · Coro”.",
            "Para adicionar um cantor, toque em **Adicionar uma voz**, toque num membro, escreva a parte em **Parte**, por exemplo “Harmonia acima”, e toque em **Adicionar**. Uma música pode ter quantas vozes precisar.",
            "Toque num nome, depois toque embaixo nas partes que ele canta e nas linhas da letra que ele canta: cada linha tocada fica com a cor desse cantor. Toque numa linha de novo para tirá-la.",
            "Numa música aberta pela setlist de um show, ou enquanto você toca, **Só este show** já está escolhido: **Salvar** muda só este show, por exemplo quando um substituto canta. Escolha **Todos os shows** para mudar quem costuma cantar a música.",
            "Toque em **Salvar**.",
          ],
        },
        {
          type: "list",
          items: [
            "Na primeira vez, os cantores são preenchidos pelo instrumento de cada membro: “Backing vocals” vai para Coro, “Lead vocals” para Principal. Mude o que precisar e salve.",
            "Uma linha que você não dá a ninguém vai para os cantores da parte dela. As linhas que todos cantam mostram Todos.",
            "Para tirar um cantor, toque no X ao lado do nome dele.",
            "Para voltar às partes da própria música num show, abra **Só este show** e toque em **Usar as partes da música**.",
            "Uma música com cantores próprios para aquele show diz isso acima da letra, quando você a abre pela setlist do show: **Cantores deste show**.",
            "Na letra, cada linha mostra o nome de quem a canta na cor dele, e cada cantor pode deixar visíveis só as próprias linhas ([[highlight-my-part]]).",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Diz quem canta o quê, para a música ou para um show." },
            { role: "member", text: "Vê os nomes na página da música e ao lado de cada linha. Não pode mudá-los." },
          ],
        },
        { type: "shot", id: "who-sings-what", caption: "Quem canta o quê num show: Todos os shows ou Só este show, cada cantor com a sua cor, e Adicionar uma voz." },
      ],
    },
    {
      id: "highlight-my-part",
      title: "Ver só a sua parte",
      summary: "Escolha Todos para ver todas as linhas iguais, ou Minha parte para deixar as suas linhas bem visíveis e as outras um pouco esmaecidas, no seu próprio dispositivo.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["minha parte", "todos", "esmaecer", "destacar", "cantor", "backing vocal", "coro", "linhas esmaecidas", "linhas apagadas"],
      related: ["voice-parts", "who-sings-what"],
      body: [
        {
          type: "steps",
          items: [
            "Abra uma música com partes de voz, na página dela ou enquanto você toca.",
            "**Minha parte**, acima da letra, está ligado: as suas linhas ficam bem visíveis e as outras um pouco esmaecidas.",
            "Na primeira vez, uma dica diz “As linhas que você não canta ficam esmaecidas. Toque em Todos para ver todas.” Toque em **Fechar**.",
            "Para ver todas as linhas iguais, toque em **Todos**. Toque em **Minha parte** para esmaecer as outras de novo.",
          ],
        },
        {
          type: "list",
          items: [
            "A sua parte vem de **Quem canta o quê**. Se nada estiver definido ali, ela vem do seu instrumento na banda: com “Backing vocals” você vê Coro destacado.",
            "Quando a música diz quem canta o quê, cada linha começa com o nome de quem a canta na cor dele, com **Todos** e com **Minha parte**.",
            "As linhas que todos cantam (**Todos**) ficam sempre visíveis.",
            "**Todos** e **Minha parte** só aparecem quando você canta na música. A sua escolha fica guardada neste dispositivo e vale para todas as músicas.",
          ],
        },
      ],
    },
    {
      id: "import-chords-and-lyrics",
      title: "Importar acordes e letra para uma música",
      summary: "Cole a letra, ou importe um arquivo ou um link do iReal Pro: o editor mostra o que há dentro e você pega o que quiser.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["importar letra", "colar letra", "chordpro", "musicxml", "grade de acordes", "importar arquivo"],
      related: ["import-from-ireal-pro", "open-a-chart-from-another-app", "lyrics-and-chords-format"],
      body: [
        {
          type: "steps",
          title: "Achar e colar a letra",
          items: [
            "Em **Detalhes**, no editor, toque em **Buscar a letra**: abre uma busca na web com o título e o artista já escritos. Precisa de sinal.",
            "Copie a letra, volte e toque em **Colar a letra**. O app só lê a área de transferência nesse toque.",
            "Confira a prévia e toque em **Usar esta letra**. Se a música já tem letra, a prévia avisa que esta substitui a outra.",
          ],
        },
        { type: "p", text: "**Letra e acordes** tem os mesmos dois botões, **Buscar** e **Colar**, para a letra com os acordes." },
        {
          type: "steps",
          title: "Importar um arquivo ou um link",
          items: [
            "Em **Letra e acordes**, toque em **Importar**. Em **Detalhes** o botão é **Importar os acordes**, e em **Grade**, se ainda não há grade, **Importar uma grade**.",
            "**Escolher um arquivo**: MusicXML, ChordPro, texto, um PDF ou uma foto. Ou cole os acordes sobre a letra, ou um link do iReal Pro, e toque em **Ler**.",
            "**O que tem dentro** lista o que foi encontrado, cada item com o seu botão: a letra e os acordes, a grade, a partitura, a gravação. Cada um diz se substitui o que a música já tem ou se mantém.",
            "Toque em **Adicionar** e depois em **Salvar**.",
          ],
        },
        {
          type: "list",
          title: "Bom saber",
          items: [
            "Ao colar, as linhas vazias separam as seções; os acordes sobre a letra ou entre [colchetes] ficam com ela. Uma letra sem nomes de seção é dividida em estrofes, pré-refrões e refrões.",
            "O que a página deixou em volta da letra (créditos, links, botões) é retirado, e a prévia diz o quê.",
            "Um arquivo .lrc também traz o momento de cada linha, para uma gravação: importe-o em **Letra e acordes**. Aí cada linha se acende sozinha. Os tempos precisam do BPM da música: se faltar, o app pede.",
            "Do iReal Pro no seu dispositivo: Compartilhar › Exportar › MusicXML, salve em Arquivos e depois **Escolher um arquivo**.",
          ],
        },
        { type: "note", tone: "privacy", text: "Só a sua banda vê as letras e as grades que você importa. Importe só o que você tem o direito de usar." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Importa em qualquer música da banda." },
            { role: "member", text: "Importa nas músicas de **Minhas músicas**. Para uma música da banda, usa **Sugerir uma alteração** (veja [[suggest-a-change-to-a-song]])." },
          ],
        },
      ],
    },
    {
      id: "import-from-ireal-pro",
      title: "Importar uma grade de acordes do iReal Pro",
      summary: "Busque sua música no fórum do iReal Pro e traga para o BandWith os acordes, a forma, o tom e o andamento de uma música ou de uma playlist.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["ireal", "ireal pro", "irealb", "grade de acordes", "playlist", "fórum"],
      related: ["import-chords-and-lyrics", "read-a-song", "chord-editor"],
      body: [
        {
          type: "steps",
          title: "Em uma música",
          items: [
            "No editor da música, abra **Importar os acordes** em **Detalhes** e depois **Procure no fórum do iReal Pro**.",
            "Confira o título e toque em **Buscar no fórum do iReal Pro**. O fórum abre nessa busca: toque em uma música e os acordes chegam na hora.",
            "Confira **O que tem dentro**, toque em **Adicionar** e depois em **Salvar**.",
          ],
        },
        {
          type: "steps",
          title: "Várias músicas de uma vez",
          items: [
            "Em **Adicionar música**, toque em **Várias músicas do iReal Pro** e busque no fórum.",
            "Uma playlist abre com a lista inteira. As músicas com o nome buscado chegam marcadas: marque outras, ou digite em **Buscar uma música** para encurtar uma lista longa.",
            "Toque no botão de baixo: ele diz quantas músicas entram.",
          ],
        },
        { type: "p", text: "Nos dois lugares você também pode colar um link irealb:// em **Link do iReal Pro**." },
        { type: "p", text: "O que chega: os acordes e a forma (seções, compassos, repetições), com o tom, o estilo, o andamento e a fórmula de compasso. Sem melodia e sem letra." },
        { type: "note", tone: "tip", text: "Se o seu navegador bloquear a janela do fórum, permita pop-ups para o BandWith e tente de novo." },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "O fórum abre em uma janela ao lado do app. Arraste o link de uma música para o quadro, ou copie o link e toque em **Colar link**." },
          ],
        },
      ],
    },
    {
      id: "open-a-chart-from-another-app",
      title: "Abrir uma grade MusicXML de outro app",
      summary: "Envie um arquivo MusicXML ao BandWith e anexe a grade de acordes dele a uma música.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["abrir em", "compartilhar", "musicxml", "arquivo recebido", "anexar cifra"],
      related: ["import-chords-and-lyrics", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Em outro app (por exemplo o iReal Pro ou o Arquivos), compartilhe ou abra um arquivo MusicXML com o BandWith.",
            "O BandWith abre uma janela **Arquivo recebido**. Os admins veem **Associar a grade de acordes**; os membros veem **Sugerir a grade de acordes**.",
            "Escolha a música a que ele pertence. Use **Buscar uma música** para procurar. Uma música que já tem grade avisa que ela será substituída.",
            "Toque em **Abrir acordes** para conferir, ou em **Pronto**.",
          ],
        },
        {
          type: "list",
          items: [
            "Para uma música nova, adicione a música primeiro. Depois, no editor dela, toque em **Importar os acordes** em **Detalhes**: o arquivo está lá, com o nome dele e **Aberto com o BandWith**. Toque nele, veja **O que tem dentro**, toque em **Adicionar** e depois em **Salvar**.",
            "Toque em **Descartar o arquivo** se não quiser usá-lo.",
            "Uma partitura com letra mas sem acordes não gera grade; para usar a letra, importe o arquivo em **Letra e acordes** (veja [[import-chords-and-lyrics]]).",
            "Se as suas músicas não carregarem, a janela diz “Não foi possível carregar suas músicas” com **Tentar de novo**. Ela nunca diz que o repertório está vazio quando só não conseguiu lê-lo.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "A grade é anexada à música da banda na hora." },
            { role: "member", text: "A grade vai para o admin como sugestão. A música da banda não muda até ele aceitar." },
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "Não disponível: receber arquivos de outros apps funciona nos apps de celular e tablet." },
          ],
        },
      ],
    },
    {
      id: "import-a-song-list",
      title: "Importar uma lista de músicas",
      summary: "Adicione muitas músicas de uma vez a partir de um arquivo CSV ou de texto, ou escolha músicas da nossa lista enquanto digita.",
      roles: ["admin"],
      kind: "task",
      keywords: ["csv", "excel", "planilha", "importação em massa", "txt", "numbers", "google sheets", "sugestões", "excluir músicas", "exclusão em massa", "desfazer importação"],
      related: ["add-a-song", "repertoire-overview"],
      body: [
        {
          type: "steps",
          items: [
            "No Repertório, em **Músicas**, toque em **Opções** (•••) no alto e depois em **Importar lista de músicas**. Com a biblioteca vazia, você também pode tocar em **Importar lista (CSV/TXT)**.",
            "Escolha um arquivo .csv, .tsv ou .txt de até 2 MB.",
            "Uma prévia lista as músicas encontradas, todas marcadas. Acima dela: quantas linhas ficaram de fora (letras soltas, títulos como “Set 1”; as linhas em branco não são contadas) e quantas músicas já estão na sua biblioteca. Desmarque as que não quiser e toque em **Adicionar** (mostra quantas músicas estão marcadas). **Cancelar** não adiciona nada. Se a adição falhar, a prévia continua com as suas marcas, diz que não foi possível importar e oferece **Tentar de novo**. **Tentar de novo** nunca adiciona as mesmas músicas duas vezes.",
            "Mudou de ideia? Toque em **Desfazer** na linha que confirma a importação: ela remove as músicas que você acabou de adicionar.",
          ],
        },
        {
          type: "list",
          title: "Como o arquivo pode ser",
          items: [
            "Uma planilha salva como CSV (Excel, Numbers, Google Sheets) com uma linha de cabeçalho. Colunas lidas: title (ou song, name, track), artist (ou band, performer), key, bpm (ou tempo), duration (ou length, time; m:ss ou segundos) e genre.",
            "Uma lista simples digitada no Notas: uma música por linha, como “Título - Artista”, “Título – Artista”, “Título, Artista” ou só “Título”. Linhas numeradas, marcadores e linhas em branco não são problema. Uma linha nunca é dividida em palavras.",
            "Até 2000 músicas por arquivo.",
          ],
        },
        {
          type: "p",
          text: "Uma música que já está na biblioteca fica de fora: mesmo título e artista, ou mesmo título quando a linha não tem artista. Se quase toda linha tiver uma só palavra, a prévia avisa que o texto pode estar quebrado em várias linhas. As músicas importadas entram como **Aprendendo**, para a banda conferir; ligue **Prontas para tocar** na prévia para adicioná-las como **Pronta**.",
        },
        {
          type: "steps",
          title: "Escolher da nossa lista de músicas",
          items: [
            "Em **Adicionar música**, digite algumas letras do título ou do artista: músicas da nossa lista aparecem embaixo do campo.",
            "Toque numa para preencher título, artista, gênero e duração. Nada entra na sua biblioteca até você adicionar a música.",
          ],
        },
        {
          type: "steps",
          title: "Excluir muitas músicas de uma vez",
          items: [
            "No Repertório, em **Músicas**, toque em **Opções** (•••) e depois em **Excluir músicas**.",
            "Marque as músicas ou toque em **Selecionar todos**. Depois toque em **Excluir** (mostra quantas músicas estão marcadas) e confirme. As gravações e os arquivos também são excluídos, e isso não pode ser desfeito.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Importar uma lista de músicas é só para admins: ela vai direto para a biblioteca da banda. Os membros sugerem músicas uma por uma, e um admin revisa cada uma.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Vê **Importar lista de músicas** e **Excluir músicas**." },
            { role: "member", text: "Só vê esses botões em **Minhas músicas**, para uma lista própria." },
          ],
        },
      ],
    },
    {
      id: "play-a-song-recording",
      title: "Tocar uma gravação, abrir uma partitura ou um link",
      summary: "Tocar uma música na página dela, com contagem e um destaque que avança, e abrir os arquivos.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["tocar", "áudio", "mini player", "gravação", "spotify", "youtube", "cifra em pdf"],
      related: ["song-menu-actions", "song-fields", "read-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "Abra a música e toque na página: **Tocar** fica embaixo. No celular, o botão redondo na linha de uma música a toca direto da lista.",
            "A contagem mostra como se conta e a música começa: a linha e o acorde que tocam acendem e a página rola com eles. **Destaque em movimento** em **Meus ajustes** desliga isso.",
            "Para começar de outro ponto, segure uma linha ou um compasso, ou toque em **Opções**, **Mais**, **Tocar de um ponto**.",
            "**Pausar** fica embaixo à direita da letra. Um toque na página só mostra ou esconde o menu: ali está **Parar**, que volta ao começo.",
          ],
        },
        {
          type: "list",
          title: "O que você ouve",
          items: [
            "Com mais de uma fonte, **Ouvir** no menu alterna entre elas: **Gravação**, **Playback**, **YouTube**, **Spotify** ou **Sem som**.",
            "**Sem som** segue o BPM, com a contagem. O vídeo do YouTube e o Spotify tocam no player deles; o destaque não os acompanha.",
            "Um link de compartilhamento do Dropbox toca como um arquivo enviado, e um do Google Drive também nos apps de celular e tablet, não no navegador. Um link do OneDrive pode não tocar, e o app diz como compartilhá-lo.",
            "Para ouvir a gravação sem internet, toque em **Salvar no dispositivo** em **Opções**, **Arquivos**, ou em **Baixar o áudio** em uma setlist para todas as músicas.",
          ],
        },
        { type: "p", text: "Em **Opções**, **Arquivos**, um link do YouTube, do Spotify ou dos acordes abre dentro do app no celular ou tablet, e em outra aba no computador. A música fica com a página dela: se você vai para outro lugar do app ela para, e por alguns segundos aparece **Retomar**. Ela continua com o celular bloqueado ou com outro app na frente." },
        { type: "note", tone: "tip", text: "Se nada abrir, o app avisa que não conseguiu abrir a música e pede para conferir a gravação ou os links. Se um link falhar no player, **Abrir o link** o abre fora." },
      ],
    },
    {
      id: "my-notes-and-files",
      title: "Minhas notas e arquivos numa música",
      summary: "Adicione notas privadas numa música, numa linha, numa palavra ou num acorde, e guarde arquivos seus que ninguém mais vê.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["notas pessoais", "notas privadas", "minhas notas", "anotações", "meus arquivos", "gravação própria"],
      related: ["read-a-song", "stage-mode", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "note",
          tone: "privacy",
          text: "As suas notas e arquivos são só seus: ninguém mais da banda os vê, nem os admins. A música da banda não muda para os outros.",
        },
        {
          type: "steps",
          title: "Adicionar uma nota",
          items: [
            "Abra a música, na página dela ou enquanto você toca. Segure uma linha, ou um compasso da grade, por meio segundo e toque em **Nota para mim**.",
            "Ou toque em **Adicionar nota**: fica em **Meus ajustes**, no menu da música (enquanto você toca, o botão é **Nota**). **Minhas notas** ligam sozinhas; na primeira vez uma folha explica o que são: toque em **Continuar**.",
            "Uma barra embaixo da tela diz **Toque na linha onde você quer a nota**: toque na linha que você quer, ou em **Música inteira** para uma nota na música toda. **Cancelar** sai.",
            "Enquanto você conduz uma música, segurar uma linha pergunta se quer mover a banda: toque em **Opções** e depois em **Nota**.",
            "O mesmo menu copia a letra: **Copiar a linha** ou **Copiar toda a letra** (com Minhas notas ativadas, segurar uma linha abre este menu em vez de selecionar o texto).",
            "Numa linha, escolha onde fica a nota: **Linha inteira**, uma das palavras ou um dos acordes dela.",
            "Digite em **Minha nota** e toque em **Salvar nota**.",
            "**Nota salva em “…”** mostra onde ela ficou.",
          ],
        },
        {
          type: "list",
          items: [
            "As suas notas aparecem embaixo da linha delas, destacadas. As notas sobre a música toda aparecem acima da letra.",
            "Toque numa nota para mudá-la ou toque em **Excluir nota**: ela some na hora, com **Nota excluída** e **Desfazer** por 10 segundos. Fechar uma nota com palavras alteradas pergunta antes “Salvar as alterações?”.",
            "Enquanto você escolhe a linha de uma nota nova, Voltar (ou Esc) cancela só a escolha: a letra continua aberta.",
            "Uma nota fica na linha dela mesmo quando um admin edita os acordes ou move seções. Se a linha não estiver mais na música, a nota vai para o alto para não se perder.",
            "Desative **Minhas notas** para escondê-las, por exemplo no palco. A escolha fica guardada neste dispositivo.",
          ],
        },
        {
          type: "steps",
          title: "Adicionar um arquivo seu",
          items: [
            "Com **Minhas notas** ativado, toque em **Adicionar arquivo** e escolha uma gravação ou uma partitura.",
            "Ele aparece como um chip embaixo da barra. Toque nele para abri-lo; toque no X dele e confirme para removê-lo.",
          ],
        },
        {
          type: "p",
          text: "Para compartilhar uma nota com a banda, toque em **Sugerir à banda** na janela da nota. Ela vai para o admin como sugestão, com a linha em que estava.",
        },
        {
          type: "devices",
          rows: [{ devices: ["phone", "phoneLand", "duoClosed"], text: "Enquanto você toca, a barra mostra **Nota** e um ícone para **Adicionar arquivo**, assim cabe numa linha acima da letra." }],
        },
      ],
    },

    // ───────────────────────────── Sugestões ─────────────────────────────
    {
      id: "my-pencil",
      title: "Escrever em uma música com meu lápis",
      summary: "Marque uma respiração, uma nota longa, uma palavra para lembrar ou desenhe à mão sobre a letra ou a grade: só para você ou, se você é admin, para a banda toda.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["lápis", "escrever na música", "destacar", "marca-texto", "respiração", "desenhar", "anotações", "minhas marcas", "borracha", "marcas da banda", "para a banda"],
      related: ["read-a-song", "my-notes-and-files", "chord-editor"],
      body: [
        { type: "note", tone: "privacy", text: "O que você escreve para si é só seu: ninguém mais da banda vê, nem os admins. Um admin também pode escrever **Para a banda**: essas marcas todo mundo vê, em azul, e só os admins mudam." },
        {
          type: "steps",
          items: [
            "Na página da música, toque em **Meu lápis** no alto. Se a música estiver tocando, ela para.",
            "Escolha uma ferramenta na parte de baixo da tela e toque em uma palavra ou em um compasso. Com **Marca**, **Círculo**, **Cresce** e **Diminui**, você também pode arrastar sobre vários.",
            "**Texto** escreve uma ou duas palavras onde você toca; arraste para mover. **Desenho** desenha com um dedo, e dois dedos movem a página.",
            "**Borracha** apaga: toque em uma marca ou arraste sobre várias. **Desfazer** volta um passo.",
            "Admins: embaixo da linha de ajuda, escolha **Para a banda** (azul) ou **Só eu** (rosa). Ele abre em **Para a banda**. **Borracha** e **Desfazer** mexem só nas escolhidas.",
            "Toque em **Pronto** para guardar o lápis.",
          ],
        },
        {
          type: "list",
          title: "Bom saber",
          items: [
            "O marcador é **Amarelo**, **Azul** ou **Violeta**. **Respirar** aparece se você canta; os outros têm **Stop** no lugar.",
            "Quando um admin corrige a letra, suas marcas continuam nas palavras delas. Se uma palavra ou um compasso não existe mais, o lápis diz quantas marcas havia ali, com **Apagar**.",
            "Suas marcas ficam na sua conta: você as encontra nos seus outros dispositivos, mesmo sem sinal. Enquanto toca, você as lê; desligando **Minhas notas**, elas se escondem.",
            "O que a banda escreveu aparece em azul, com uma linha azul sob o marca-texto. Você escreve o seu por cima, e não pode mover nem apagar o dela. **Marcas da banda** em **Meus ajustes** esconde.",
            "Mais a dizer? Um texto mais longo continua em uma nota: veja [[my-notes-and-files]].",
            "O lápis também escreve nas páginas de um PDF ou de fotos: toque antes em **Partitura**. Uma marca fica na página dela, mesmo se um admin mudar a ordem. Se a página for removida, o lápis diz quantas marcas havia nela.",
          ],
        },
      ],
    },
    {
      id: "score-pages",
      title: "As páginas de uma partitura, e páginas que seguem a música",
      summary: "Adicione um PDF ou fotos e ponha as páginas em ordem. Se a música também tem a letra ou a grade no BandWith, as páginas podem andar com ela.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["pdf", "partitura", "páginas", "fotos", "ordem das páginas", "seguir a música", "virar página", "girar"],
      related: ["read-a-song", "edit-or-delete-a-song", "play-a-song-recording"],
      body: [
        {
          type: "steps",
          title: "Adicionar as páginas",
          items: [
            "Na página da música, abra **Opções** (•••) e toque em **Editar música** e depois em **Detalhes**. Em **Arquivos**, toque em **Partitura** e escolha um PDF ou fotos, até 20 MB cada.",
            "**Adicionar páginas**, no fim da fileira, adiciona mais: até 40 por música.",
            "Toque em uma página para **Girar para a direita**, **Mover para antes**, **Mover para depois** ou **Remover página**. Uma foto também tem **Papel mais branco**, que tira as sombras; **Foto como foi tirada** volta atrás.",
            "Para mudar a ordem, segure uma página e arraste até o novo lugar.",
            "Toque em **Salvar**.",
          ],
        },
        {
          type: "steps",
          title: "Fazer as páginas seguirem a música",
          items: [
            "Confira se a música tem a letra ou a grade no BandWith, com as seções: são elas que movem as páginas. Só com um PDF ou fotos, **Seguir a música** não aparece: as páginas ficam paradas e é você que rola. **Adicionar letra e acordes**, embaixo das páginas, é o caminho para colocá-los.",
            "Embaixo das páginas, toque em **Seguir a música**: abre **Onde cada parte começa**.",
            "Toque na página onde começa a parte indicada. Depois ele pede a próxima.",
            "Uma parte que volta é lida no mesmo lugar. Toque na página só se ela estiver escrita de novo.",
            "Toque em **Pronto** e depois em **Salvar**.",
          ],
        },
        {
          type: "list",
          title: "Enquanto você lê",
          items: [
            "Quando você toca em **Tocar** na página da música, a parte tocada acende e a página vai até ela.",
            "Com dois dedos você aumenta as páginas.",
            "“Estas páginas ficam paradas enquanto toca.” quer dizer que ninguém mostrou onde as partes começam: os admins têm ao lado **Mostrar onde cada parte começa**.",
            "As páginas que ficam paradas rolam com o dedo. Um pedal ou um teclado (setas, Page Up, Page Down) também vira as páginas; depois da última, a tela vai para a próxima música. Enquanto a música toca, quem conduz mantém o pedal pisado para mudar de música.",
            "Em um PDF, **Abrir PDF** abre o arquivo fora da página.",
          ],
        },
        { type: "p", text: "Os admins fazem isso para a banda. Em uma música sua, em [[my-songs]], você faz para você." },
      ],
    },
    {
      id: "suggest-a-song",
      title: "Sugerir uma música nova",
      summary: "Sugira uma música para o repertório; um admin aprova ou recusa.",
      roles: ["member"],
      kind: "task",
      keywords: ["propor música", "sugerir música", "pedido de música", "ideia de música"],
      related: ["add-a-song", "my-song-suggestions", "review-song-suggestions"],
      body: [
        {
          type: "steps",
          items: [
            "No Repertório, em **Músicas**, toque em **Sugerir**.",
            "Digite o **Título da música \\*** (o único campo obrigatório) e o **Artista original**. Para a banda ouvir, cole um link em **Link (YouTube, Spotify ou uma gravação)**.",
            "Toque em **Sugerir**. A janela fecha e a página da música abre.",
          ],
        },
        {
          type: "list",
          title: "O que acontece depois",
          items: [
            "A música aparece no Repertório com a etiqueta **Sugerida**, para todos da banda.",
            "Os admins da banda recebem um push: “Música sugerida · …”. Várias músicas sugeridas no mesmo minuto geram um único push.",
            "Quando um admin aprova, ela passa para **Aprendendo** e você recebe um push. Se for recusada, a música e os arquivos dela são apagados, e você recebe um push com o motivo do admin, se ele tiver dado um.",
          ],
        },
        {
          type: "p",
          text: "A janela já avisa: “Os admins veem sua sugestão e a adicionam às músicas da banda.” Para uma música que já está na biblioteca, envie letra, acordes ou um novo tom com [[suggest-a-change-to-a-song]].",
        },
      ],
    },
    {
      id: "suggest-a-change-to-a-song",
      title: "Sugerir uma alteração numa música",
      summary: "Envie ao admin uma correção da letra ou dos acordes, um novo tom, andamento ou duração, ou uma nota para a banda toda.",
      roles: ["member"],
      kind: "task",
      keywords: ["correção", "corrigir letra", "corrigir acordes", "nota para a banda", "propor alteração"],
      related: ["my-song-suggestions", "review-song-suggestions", "my-notes-and-files"],
      body: [
        {
          type: "steps",
          items: [
            "No repertório, toque na música, abra o menu, depois **Opções** e **Sugerir uma alteração**. A música abre no editor como está agora, com **Sua sugestão** embaixo do título.",
            "Em **Letra e acordes**, toque em uma palavra, depois em **Acorde**, e escolha o acorde. A letra e as seções também mudam ali, como em [[chord-editor]].",
            "Em **Grade**, mude os compassos. Uma sugestão pode mudar a grade da banda, não tirá-la.",
            "Em **Detalhes**, defina **Tom**, **BPM** ou **Duração**. Há também uma **Nota para toda a banda** e, se ajudar, uma **Mensagem para os admins (opcional)**.",
            "Toque em **Enviar aos admins** (**Enviar** no celular). O app diz “Enviado. A música da banda muda quando os admins aceitarem.”",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "A música da banda continua igual para todos até o admin aceitar a sua sugestão.",
        },
        {
          type: "p",
          text: "Quem canta cada linha aqui é só para ler: “Para mudar quem canta uma linha, escreva na mensagem para os admins.” Gravações, páginas da partitura e cores também não podem ir numa sugestão.",
        },
        {
          type: "p",
          text: "Se você sair sem enviar, o app mantém um rascunho neste dispositivo: “Rascunho mantido. Ainda não enviado.” Ele volta na próxima vez que você sugerir uma alteração nessa música, com **Descartar** para jogá-lo fora. Descartou sem querer? **Trazer de volta** fica ali até você sair do editor. Se a banda mudou a música desde então, o app avisa: enviada assim, a sua versão toma o lugar da nova.",
        },
        {
          type: "p",
          text: "Você também pode partir de uma das suas notas: abra-a e toque em **Sugerir à banda**. A nota é enviada com a linha em que estava.",
        },
        {
          type: "p",
          text: "A letra e a grade chegam como uma só sugestão; tom, andamento e duração, como outra; a nota, à parte. Os admins recebem um push com o nome do tipo: “Correção da letra · …”, “Correção das cifras · …” ou “Nota para a banda · …”.",
        },
      ],
    },
    {
      id: "my-song-suggestions",
      title: "Acompanhar ou retirar as suas sugestões",
      summary: "Veja quais sugestões suas estão esperando, quais foram aceitas, e retire uma.",
      roles: ["member"],
      kind: "task",
      keywords: ["minhas sugestões", "retirar", "status da sugestão", "pendente"],
      related: ["suggest-a-song", "suggest-a-change-to-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "No Repertório, em **Músicas**, toque em **Minhas sugestões**. A linha diz quantas esperam o admin. A página da música também mostra, com **Sua sugestão está aguardando**: toque para abrir a sugestão.",
            "**Pendentes** lista as que ainda estão abertas; **Revisadas** lista as outras com o resultado.",
            "Toque numa para vê-la. **Alterações**, **Antes** e **Depois** mostram a diferença; uma revisada mostra o motivo do admin, se ele tiver dado um.",
            "Para retirar uma sugestão pendente, toque em **Retirar a sugestão** e de novo em **Retirar a sugestão** para confirmar, ou em **Manter**. Você volta para onde estava, e ela fica em **Revisadas** como **Retirada**.",
          ],
        },
        {
          type: "table",
          head: ["Etiqueta", "Significado"],
          rows: [
            ["**Pendentes**", "Ainda não revisada."],
            ["**Aceito**", "Aplicada como você enviou."],
            ["**Aceita com alterações**", "O admin aplicou com edições próprias."],
            ["**Não aceita**", "Recusada."],
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Retirar a sugestão de uma música nova apaga a música e os arquivos que você anexou. Os admins deixam de vê-la.",
        },
      ],
    },
    {
      id: "review-song-suggestions",
      title: "Revisar as sugestões dos membros",
      summary: "Aceite, aceite com alterações ou recuse o que os membros sugerem, com um motivo opcional.",
      roles: ["admin"],
      kind: "task",
      keywords: ["revisar", "aprovar", "recusar", "sugestões dos membros", "moderar"],
      related: ["suggest-a-change-to-a-song", "suggest-a-song", "edit-or-delete-a-song"],
      body: [
        {
          type: "steps",
          items: [
            "No Repertório, em **Músicas**, toque em **Sugestões dos membros** (mostra “… para revisar”). Você também pode tocar no push que recebeu.",
            "Em **Pendentes**, toque numa sugestão. Ela diz quem sugeriu e quando, com a mensagem da pessoa.",
            "Veja **Alterações**: a música como ela é lida, com o que é novo marcado e o que sai riscado, e os compassos que mudam na grade. **Antes** e **Depois** mostram cada versão inteira. Para uma música nova, uma lista mostra o que ela traz, para conferir antes de decidir: **Letra**, **Grade de acordes** e **Partitura** abrem com **Abrir**, e **Gravação** toca com **Tocar 2:58** (a duração dela).",
            "Se quiser, escreva um **Motivo (opcional, … vai ver)**.",
            "Toque em **Aceitar**, **Aceitar com alterações** ou **Recusar**. O app diz o que aconteceu (“Aceito. Agora a banda toda tem.”) e leva você de volta para onde estava.",
          ],
        },
        {
          type: "table",
          head: ["Botão", "O que acontece"],
          rows: [
            ["**Aceitar**", "A alteração é aplicada à música da banda. Uma música nova passa para Aprendendo."],
            ["**Aceitar com alterações**", "A sugestão abre no editor da música: corrija a letra, os acordes ou a grade e toque em **Aceitar com estas alterações** (**Aceitar** no celular); se tocar em **Voltar** com alterações, pergunta **Manter suas alterações?**, com **Manter** e **Descartar**. Uma nota abre como texto. Para uma música nova, abre a janela **Informações da música**: mude o que precisar e toque em **Salvar**, e a música é aceita como você a editou."],
            ["**Recusar**", "Nada muda. Uma música nova sugerida é apagada, com os arquivos dela."],
          ],
        },
        {
          type: "list",
          items: [
            "O membro recebe um push com o resultado e o seu motivo.",
            "Se a música mudou depois da sugestão, a tela avisa que você está comparando com a versão atual. Se alguém salvou a música depois que você abriu a sugestão, ao aceitar uma mudança na letra ou nos acordes nada é aceito: **A música mudou nesse meio-tempo** mostra as duas versões. Toque em **Manter** (a sugestão continua esperando) ou em **Usar a sugestão** (**Usar a sua versão** se você estava aceitando com alterações). Se a banda mudou a grade depois que a sugestão foi enviada, **Aceitar** abre primeiro **A grade da banda mudou**, com a mesma escolha: usar a sugestão substitui a grade inteira.",
            "Uma nota para a banda é adicionada às notas da música. Um novo tom, andamento ou duração mostra os valores, e **Aceitar** os coloca na música. Para um novo andamento numa música com mapa de tempo ou gravação, o botão é **Aplicar em Informações da música** e a linha acima diz por quê: ele abre **Informações da música** com os novos valores, para conferir, e salvar ali aceita a sugestão.",
            "Linhas com tempos os mantêm quando você aceita palavras novas; se alguma precisar ser marcada de novo, o app diz quais, para fazer em **Faixa**. Quem canta cada linha fica como a banda tem. Com a versão de um membro, uma linha alterada pode perder o cantor: a tela avisa antes de você aceitar.",
            "Uma sugestão que inclui uma grade de acordes também substitui a grade da música.",
            "As sugestões revisadas ficam em **Revisadas**. Uma lista longa mostra primeiro as mais recentes: toque em **Carregar sugestões anteriores** no fim para ver o resto.",
            "Enquanto a lista carrega, ela avisa. Se não carregar, diz “Não foi possível carregar as sugestões” com **Tentar de novo**, nunca que não há nada para revisar.",
            "Uma música que um membro sugere praticar abre **Pedir para praticar**, já preenchido: **Enviar** ou **Agora não**. Veja [[stage-mode]].",
          ],
        },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "duoBook", "duoLand"], text: "As sugestões abrem no segundo painel, ao lado do Repertório." },
          ],
        },
        { type: "shot", id: "music-suggestions", caption: "Uma correção de letra com Alterações, Antes e Depois, e os botões de revisão." },
      ],
    },

    // ───────────────────────────── Setlists ─────────────────────────────
    {
      id: "build-a-setlist",
      title: "Montar uma setlist",
      summary: "Crie uma setlist no Repertório, adicione músicas a cada set, coloque-as em ordem e salve.",
      roles: ["admin"],
      kind: "task",
      keywords: ["nova setlist", "criar setlist", "set list", "ordem do show", "playlist"],
      related: ["setlists-and-sets", "setlist-key", "attach-a-setlist-to-a-gig", "edit-a-gig-setlist", "music-notifications"],
      body: [
        {
          type: "steps",
          items: [
            "No Repertório, toque em **Setlists** e depois em **Nova setlist**.",
            "Digite um **Nome da setlist \\***, por exemplo Noite de jazz 1º set, e toque em **Criar setlist**.",
            "A nova setlist abre, com a escolha de músicas por cima.",
            "Busque, ou toque num chip de gênero para filtrar, marque as músicas e toque em **Adicionar**. Para adicionar mais depois, abra a setlist, toque em **Editar** e depois em **Adicionar músicas**. Para uma música só, o caminho curto está na página dela: **Opções**, **Mais**, **Adicionar a uma setlist**. Ela vai para o fim do último set.",
            "Para um segundo set, toque em **Novo set**: o Set 2 é criado e **Adicionar músicas** abre para ele. A partir daí cada set tem o seu próprio **Adicionar músicas ao Set …** embaixo das músicas dele.",
            "Para mover uma música, toque e segure e arraste-a dentro do set dela. Para passá-la a outro set, toque em :move: na linha dela e escolha o set. Toque no X de uma linha para removê-la.",
            "Mude o **Nome da setlist** no alto se quiser.",
            "Toque em **Salvar**: o botão fica apagado até algo mudar. Depois a setlist abre na própria página, com **Tocar**.",
          ],
        },
        {
          type: "list",
          title: "O que o editor mostra",
          items: [
            "**Ordem da setlist (… músicas)** com a duração **Total**.",
            "Com mais de um set, cada set é um bloco: **Set 1**, **Set 2**… com as músicas e o tempo dele, e o seu próprio **Adicionar músicas ao Set …**.",
            "O botão ••• de um set (**Opções do Set …**) tem **Mover set para cima**, **Mover set para baixo** e **Remover set**. Remover um set tira as músicas dele da setlist; elas continuam na biblioteca.",
            "Quantas músicas estão sem duração: adicione uma com Editar para ter um total exato.",
          ],
        },
        {
          type: "p",
          text: "Depois que você salva, os membros ativos da banda recebem um único push com o que mudou, por exemplo “Setlist atualizada · Rooftop set” e “Leo M.: 2 músicas movidas, 1 adicionada.” Uma mudança de nome só é mencionada quando nenhuma música mudou.",
        },
        { type: "p", text: "Para tocar inteiro, abra a setlist e toque em **Tocar a setlist**: a página de cada música abre em sequência, e a próxima começa sozinha. Nas **Opções** da setlist, **A próxima música começa sozinha** desliga isso, só para essa setlist. Uma música com playback também tem a sua própria escolha: a seta ao lado do tom diz que a próxima começa sozinha, e a pausa, que ela espera por você. Ou toque em uma música: a página dela abre com a anterior e a próxima embaixo, e deslizar muda de música. Todos na banda podem fazer isso (veja [[read-a-song]])." },
        { type: "p", text: "Você também pode começar no bandwith.fun, com o criador de setlists gratuito: toque lá em **Bring it to BandWith**. Com conta nova, as músicas ficam no seu repertório e a setlist fica pronta quando a banda é criada. Com uma conta que você já tem, o app mostra **Sua setlist está aqui**: adicione ali à sua banda (você precisa ser admin), ou em **Agora não** e encontre depois em Músicas e setlists." },
        {
          type: "note",
          tone: "tip",
          text: "Sair do editor com alterações não salvas pergunta “Salvar as alterações da setlist?”, com **Salvar**, **Descartar** e **Continuar editando**.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Cria, edita, renomeia e exclui setlists." },
            { role: "member", text: "Abre as setlists só para leitura: a ordem, os sets, os tons e a duração, **Tocar a setlist** e, em **Opções**, **Exportar setlist em PDF**. Sem Editar nem Salvar." },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet", "duoBook", "duoLand"], text: "A setlist abre no segundo painel, ao lado da lista de setlists." }],
        },
        { type: "shot", id: "music-setlist-editor", caption: "O editor de setlist, set por set, cada um com o seu Adicionar músicas." },
      ],
    },
    {
      id: "setlist-key",
      title: "Tocar uma música em outro tom em uma setlist",
      summary: "Uma setlist pode ter o seu próprio tom para uma música. A música e as outras setlists ficam como estão.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["tom da setlist", "outro tom", "tom só aqui"],
      related: ["build-a-setlist", "transpose-and-tempo", "setlists-and-sets"],
      body: [
        {
          type: "steps",
          items: [
            "Abra a setlist, no repertório ou pelo show dela. O tom de cada música fica no fim da linha dela.",
            "Toque no tom. Abre **Tom nesta setlist**: − e + o mudam de semitom em semitom.",
            "Toque em **Pronto**. O novo tom fica salvo para a banda toda, só nesta setlist. Se você mudar o tom por um show, o painel diz quantos outros shows ou ensaios futuros usam esta setlist: eles também ficam com o tom.",
          ],
        },
        {
          type: "list",
          items: [
            "A linha mostra o novo tom e, logo depois, a quantos semitons está do tom da música: **D +2**. O mesmo na página da música, no palco, nos ensaios e no PDF da setlist. Aberta a partir desta setlist e enquanto você toca, a música mostra os acordes nesse tom.",
            "Para voltar ao tom da própria música, abra o painel de novo: um botão embaixo do tom faz isso com um toque.",
            "O seu tom (**Meu tom**) conta a partir do tom da setlist e continua sendo só seu.",
            "Uma gravação e uma partitura em PDF ou em fotos não mudam de tom. Uma base de até 7 minutos muda com a música depois que você diz em que tom está o arquivo (**Faixa**, **Som**, **Este arquivo está em**); até lá, ela também fica como está. O painel diz o que fica.",
          ],
        },
        { type: "note", tone: "warning", text: "**Os membros precisam do BandWith 2.0 ou mais recente para ver este tom.** Um app mais antigo ainda mostra o tom da própria música." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Muda o tom de qualquer música nos setlists da banda." },
            { role: "member", text: "Vê em que tom cada música é tocada. Não pode mudar." },
          ],
        },
      ],
    },
    {
      id: "setlists-and-sets",
      title: "Setlists, sets e setlists salvas",
      summary: "Como as setlists, os sets dentro delas e as setlists salvas se relacionam com os shows.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["sets", "set 1", "set 2", "modelo", "setlist salva", "setlist do show", "reservas", "nome do set", "bis"],
      related: ["build-a-setlist", "attach-a-setlist-to-a-gig", "edit-a-gig-setlist"],
      body: [
        { type: "p", text: "Uma setlist é uma lista ordenada de músicas da banda, dividida em sets (Set 1, Set 2…), por exemplo antes e depois de um intervalo. Uma música entra uma vez numa setlist." },
        {
          type: "list",
          items: [
            "Os sets funcionam do mesmo jeito no Repertório, no formulário do show e na visão geral do show: cada set é um bloco com o seu próprio **Adicionar músicas ao Set …**, e **Novo set** embaixo do último cria o set seguinte.",
            "Para mover uma música para outro set, toque em :move: na linha dela e escolha o set, ou **Novo set** para dar a ela um set próprio no final. Adicioná-la por **Adicionar músicas ao Set …** de outro set também a move: as músicas de outro set mostram **No Set …** e, depois de marcadas, **Sai do Set …**.",
            "O botão ••• de um set o move para cima ou para baixo ou o remove. Os sets são numerados em ordem; um set sem músicas não é salvo.",
            "O mesmo botão ••• tem **Dar nome ao set**: a banda toda lê o nome.",
            "**Adicionar reservas**, ao lado de **Novo set**, cria as **Reservas**: músicas para quando der tempo. Elas são marcadas com **+**, não contam nas músicas nem no total, e a reprodução da setlist e o Live param antes delas. Toque em uma para tocá-la; **Próxima** leva de volta para onde a setlist estava.",
            "Toda setlist do Repertório é uma setlist salva. Um show as oferece em **Começar de uma setlist salva** (**Substituir por uma setlist salva** quando o show já tem músicas): primeiro as criadas no Repertório, depois **De outros shows**.",
            "Quando você carrega uma setlist salva num show, o show ganha uma cópia própria, com o nome do show (por exemplo “Setlist de Rooftop Session”). Mudar depois a setlist do show não muda a setlist de origem.",
            "Toda setlist de show também aparece no Repertório, em **Setlists**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Edita setlists em todo lugar: no Repertório, no formulário do show, na visão geral do show e na tela da música." },
            { role: "member", text: "Lê todas as setlists da banda. Só os admins editam setlists." },
          ],
        },
      ],
    },
    {
      id: "attach-a-setlist-to-a-gig",
      title: "Anexar uma setlist a um show",
      summary: "Adicione músicas ou uma setlist salva ao criar ou editar um show.",
      roles: ["admin"],
      kind: "task",
      keywords: ["atribuir setlist", "músicas do show", "setlist salva", "novo set", "setlist do evento", "modelo"],
      related: ["edit-a-gig-setlist", "setlists-and-sets", "create-a-gig"],
      body: [
        {
          type: "steps",
          items: [
            "Crie um show (veja [[create-a-gig]]). Para um show que você já tem, abra-o e use a seção **SETLIST** dele, que funciona do mesmo jeito.",
            "Em um show novo, toque em **Setlist** em **Adicione só se precisar**.",
            "Para começar de uma setlist salva, toque em **Começar de uma setlist salva** e escolha uma. Quando já há músicas, o mesmo botão vira **Substituir por uma setlist salva**.",
            "Para adicionar músicas, toque em **Adicionar músicas**, marque-as e toque em **Adicionar**. Uma música que ainda não está na biblioteca: digite o título e toque em **Adicionar “…” como nova música**.",
            "Para mais um set, toque em **Novo set**: **Adicionar músicas** abre para ele. Cada set tem o seu próprio **Adicionar músicas ao Set …**; o botão ••• dele o move ou o remove.",
            "Salve o show.",
          ],
        },
        {
          type: "p",
          text: "O show ganha uma setlist própria, com o nome do show. Quando você edita um show, a setlist dele é atualizada e a formação recebe um único push com o que mudou. **Tirar setlist**, em **Editar**, tira a setlist do show; ela continua em **Setlists**, com as músicas. Precisa de conexão.",
        },
        {
          type: "note",
          tone: "tip",
          text: "Se o show não tem setlist, a visão geral dele diz **SEM SETLIST**; os admins podem adicionar músicas ali mesmo (veja [[edit-a-gig-setlist]]).",
        },
      ],
    },
    {
      id: "edit-a-gig-setlist",
      title: "Editar a setlist de um show",
      summary: "Reordene, adicione e remova músicas a partir da visão geral do show, sem abrir o formulário de edição.",
      roles: ["admin"],
      kind: "task",
      keywords: ["reordenar músicas", "visão geral do show", "novo set", "mover música para outro set", "arrastar músicas"],
      related: ["attach-a-setlist-to-a-gig", "music-notifications", "gig-workspace"],
      body: [
        {
          type: "steps",
          items: [
            "Abra um show futuro. A seção **SETLIST** da visão geral mostra uma prévia: o número de músicas ao lado do título e as primeiras músicas (com sets, o nome de cada set, quantas músicas tem e as primeiras dele).",
            "Toque em **EDITAR** ao lado de **SETLIST**. A setlist abre num painel.",
            "Para mover uma música dentro do set dela, toque e segure e arraste-a. Com teclado, foque na alça e use as setas para cima e para baixo. Para passá-la a outro set, toque em :move: na linha dela e escolha o set.",
            "Para remover uma música, toque no X dela (**Remover música**).",
            "Para adicionar músicas, toque em **Adicionar músicas** embaixo do set (**Adicionar músicas ao Set …** quando há vários). Marque as músicas e toque em **Adicionar**. As que já estão nesse set mostram **No set**; as de outro set mostram **No Set …** e vêm para cá quando marcadas.",
            "Para mais um set, toque em **Novo set** embaixo do último. O botão ••• de um set tem **Mover set para cima**, **Mover set para baixo** e **Remover set**.",
            "Toque em **Salvar** na barra **Alterações não salvas**, ou em **Cancelar** para descartar as alterações.",
          ],
        },
        {
          type: "list",
          items: [
            "Nada é gravado até você tocar em **Salvar**. Aí a formação do show (todos que não recusaram) recebe um único push, por exemplo “Setlist atualizada · Rooftop Session” e “Leo M.: 1 música movida, 1 adicionada.”",
            "Um show ainda sem setlist ganha uma quando você salva, com o nome do show.",
            "Sair do show com alterações não salvas pergunta “Salvar as alterações da setlist?”.",
            "**+ … músicas a mais** embaixo da prévia, ou **Ver as músicas** quando já estão todas ali, abre a setlist inteira para ler, como em **Setlists**, com **Tocar a setlist** e **Editar** embaixo. **Opções** (•••), no alto, tem **Novo ensaio**, com as mesmas músicas, e **Exportar setlist em PDF**. Se nada mudou, **Pronto** volta de **Editar** para a leitura.",
            "A visão geral nunca edita a setlist: ali não há alças nem X. A página de um orçamento não tem seção de setlist; as músicas de um ensaio abrem com **EDITAR** ao lado do título delas, como **MÚSICAS DE AMANHÃ**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Edita a setlist dos shows da banda com **EDITAR** ao lado de **SETLIST**." },
            { role: "member", text: "Vê as primeiras músicas na visão geral e a setlist inteira com **+ … músicas a mais** ou **Ver as músicas**. Ali tem **Tocar a setlist** e, em **Opções**, **Exportar setlist em PDF**, mas não Editar. Sem setlist, a janela diz “O admin da banda ainda não anexou uma setlist.”" },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet", "web"], text: "Em uma tela larga, a página do show tem uma aba **SETLIST** própria ao lado de **VISÃO GERAL**, **RIDER E PALCO** e **DINHEIRO**. Ela abre para ler, com **Tocar a setlist** e, para admins, **Editar** ao lado do título. **Editar** abre o editor ali mesmo: arraste, remova e adicione músicas e depois toque em **Salvar**. Se nada mudou, **Pronto** volta." }],
        },
      ],
    },
    {
      id: "export-a-setlist-pdf",
      title: "Exportar uma setlist em PDF",
      summary: "Gere um PDF de uma setlist para imprimir ou enviar.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["pdf", "imprimir setlist", "compartilhar setlist", "baixar"],
      related: ["build-a-setlist"],
      body: [
        {
          type: "steps",
          items: [
            "No Repertório, toque em **Setlists** e abra uma setlist. Ou abra pelo show: **+ … músicas a mais** ou **Ver as músicas** embaixo da prévia ou, em uma tela larga, a aba **SETLIST**.",
            "Toque em **Opções** (•••) no canto superior direito e depois em **Exportar setlist em PDF**.",
            "No celular, escolha para onde enviá-lo na janela de compartilhamento. Na web, o PDF é baixado.",
          ],
        },
        { type: "p", text: "O PDF traz o nome da banda, o nome da setlist e cada música com artista, tom, BPM, duração e set. Pelo show, o show e a data dele ficam embaixo do nome da setlist." },
        { type: "p", text: "No Repertório, **Exportar setlist em PDF** fica cinza enquanto a setlist estiver vazia." },
      ],
    },
    {
      id: "delete-a-setlist",
      title: "Excluir uma setlist",
      summary: "Remova uma setlist; as músicas ficam na biblioteca.",
      roles: ["admin"],
      kind: "task",
      keywords: ["remover setlist", "apagar setlist"],
      related: ["build-a-setlist"],
      body: [
        {
          type: "steps",
          items: [
            "No Repertório, toque em **Setlists** e abra a setlist.",
            "Toque em **Opções** (•••) no canto superior direito e depois em **Excluir setlist**.",
            "A setlist sai da lista e embaixo aparece **Desfazer** por 10 segundos.",
            "Toque em **Desfazer** para trazê-la de volta; depois disso ela é excluída.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Os shows que usam a setlist ficam sem ela quando é excluída. As músicas continuam na sua biblioteca. Uma setlist ligada a um show futuro pergunta antes, citando os shows, e essa exclusão não dá para desfazer.",
        },
      ],
    },
    {
      id: "music-notifications",
      title: "Notificações sobre músicas e setlists",
      summary: "Quem é avisado do quê quando músicas, setlists e sugestões mudam.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["push", "notificação", "setlist atualizada", "música atualizada", "alerta"],
      related: ["build-a-setlist", "edit-a-gig-setlist", "review-song-suggestions", "notifications-inbox"],
      body: [
        {
          type: "table",
          head: ["Mudança", "Quem é avisado", "Como"],
          rows: [
            ["A setlist de um show salva (visão geral ou formulário do show)", "A formação do show, menos quem salvou", "Um push: “Setlist atualizada · <show>” com “2 músicas movidas, 1 adicionada”"],
            ["Uma setlist salva no Repertório", "Os membros ativos da banda, menos quem salvou", "Um push: “Setlist atualizada · <setlist>”, ou que ela foi renomeada"],
            ["Uma música editada (formulário ou editor de acordes)", "Os membros ativos da banda, menos quem salvou", "Um push: “Música atualizada · <música>” com os campos alterados"],
            ["Músicas novas na banda: adicionadas, importadas ou sugeridas e aceitas", "Os membros ativos da banda, menos quem as adicionou ou sugeriu", "Uma única push para todas as que chegam juntas, uns dois minutos depois da última"],
            ["Uma música ou alteração sugerida", "Os admins ativos da banda", "Push"],
            ["Uma sugestão revisada", "O membro que sugeriu", "Push, com o motivo"],
            ["Setlist reordenada enquanto se toca", "A formação do show, menos quem moveu as músicas", "Um push: “Setlist atualizada · <show>”, como ao salvar na visão geral"],
          ],
        },
        { type: "p", text: "Os textos são escritos no idioma do app de cada pessoa." },
        {
          type: "p",
          text: "Um show aberto recarrega a setlist assim que um admin a muda, então os membros veem a nova ordem sem atualizar a tela.",
        },
      ],
    },
    {
      id: "music-what-members-can-do",
      title: "O que admins, membros e substitutos podem fazer com músicas e setlists",
      summary: "Uma tabela de quem pode ler e quem pode mudar o repertório, as setlists e a tela da música.",
      roles: ["admin", "member", "deputy"],
      kind: "reference",
      keywords: ["permissões", "direitos do membro", "só admin", "só leitura", "privacidade"],
      related: ["repertoire-overview", "suggest-a-change-to-a-song", "stage-mode", "who-sees-what"],
      body: [
        {
          type: "table",
          head: ["Ação", "Admin", "Membro"],
          rows: [
            ["Ler todas as músicas, letras, acordes e arquivos", "Sim", "Sim"],
            ["Adicionar uma música à biblioteca", "Sim, como aprendendo ou pronta", "Sugere, como Sugerida"],
            ["Editar, transpor para a banda, editar acordes, excluir uma música", "Sim", "Não: sugere uma alteração"],
            ["Importar uma lista de músicas", "Sim", "Não"],
            ["Revisar sugestões", "Sim, todas as da banda", "Vê só as próprias"],
            ["Minhas notas e meus arquivos", "Só os próprios", "Só os próprios"],
            ["Ler setlists e exportá-las em PDF", "Sim", "Sim"],
            ["Criar, editar, reordenar, excluir setlists", "Sim", "Não"],
            ["Abrir o Live num show, ou Ensaiar num ensaio", "Sim, como líder", "Sim, seguindo o líder"],
            ["Mudar a música atual da banda, reordenar no palco, iniciar a luz do tempo da banda", "Sim", "Não: avança e usa a luz do tempo só no próprio celular"],
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Os admins não veem as notas nem os arquivos dos membros. Os membros veem só as próprias sugestões; os admins veem todas.",
        },
        {
          type: "roles",
          rows: [
            { role: "deputy", text: "Um substituto não é membro da banda: sem Repertório, sem Live e sem Ensaiar. Os shows como substituto mostram a data, os horários, o local, a função e o cachê oferecido e, depois de reservado, a setlist do show e as músicas dos ensaios dele. Ao lado de cada tom, vê a quantos semitons está do tom da música, se a banda a toca em outro." },
          ],
        },
      ],
    },

    // ───────────────────────────── Palco ─────────────────────────────
    {
      id: "stage-mode",
      title: "A tela da música",
      summary: "Uma tela preta, fácil de ler de relance, para tocar: a letra ou os acordes da música atual, a setlist e, no dia do show, o roteiro. Funciona em shows e em ensaios.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["palco", "dia do show", "ao vivo", "roteiro", "go live", "modo apresentação", "ensaio", "Live", "ensaio ao vivo", "acordes grandes", "só a letra", "tela cheia", "opções", "pedir para praticar", "para praticar"],
      related: ["live-lock", "lead-stage-mode", "follow-in-stage-mode", "stage-manager", "stage-click", "stage-bluetooth-sync", "live-mode-offline", "voice-parts", "stage-mode-on-devices"],
      body: [
        {
          type: "steps",
          title: "Abrir a tela",
          items: [
            "No dia do show, abra-o e toque no botão grande **Live** embaixo, ou em **Live** no alto à direita quando o botão de baixo diz outra coisa. Antes desse dia, o botão no alto é **Praticar**: toque em **Opções** (•••) e depois em **Live**.",
            "Ou, na tela Início, no dia do show, toque em **Live** no cartão **A seguir**.",
            "Num ensaio, o botão é **Ensaiar**, a partir de meia hora antes ou assim que alguém o começa, e abre a mesma tela. Antes disso, o botão é **Praticar**: para **Ensaiar**, toque em **Opções** (•••).",
            "Para sair, toque no X (**Sair do Live**) no alto à direita, ou em **Sair do Live** em **Opções**. No ensaio, é **Sair do ensaio**.",
          ],
        },
        {
          type: "list",
          title: "O que tem na tela",
          items: [
            "A tela abre na música atual. Uma faixa no alto mostra quem conduz, a posição da música na setlist e o título, o tom e o BPM, depois **Próximo** com o título da próxima, ou **Última música**.",
            "A música ocupa o centro, na visualização que você escolheu. Ela acompanha a banda quando a música muda.",
            "Embaixo ficam **Anterior**, **Próximo** e, entre eles, um botão que muda conforme a sua função. O admin que conduz vê **Play** (no ensaio, depois **Pausar**), ou **Você conduz** numa música sem BPM, sempre com **Parar** ao lado. Um membro vê **Seguindo**, **Voltar já** ou **Seguir**.",
            "A faixa tem dois botões redondos: **Opções**, com tudo o que você não precisa a cada tempo, e X (**Sair do Live**, ou **Sair do ensaio**).",
            "Deslizar a música para o lado também vai para a próxima música ou para a anterior; as setas e Page Up/Down também, para pedais de virar página. Enquanto a música toca ou está em pausa, o pedal do líder move a banda toda por seção. Para ir a outra música com o pedal enquanto esta toca, mantenha-o pisado: uma só pisada nunca faz isso.",
          ],
        },
        {
          type: "list",
          title: "A setlist e o roteiro",
          items: [
            "Toque na faixa para abrir a setlist. Ela mostra **Live · …** (num ensaio, **Ensaio · …**) com a data, o título do show, o local e a cidade.",
            "O roteiro: Montagem, Passagem de som, Show e Fim com os seus horários, no formato do seu idioma (“21:00”). O próximo fica destacado como **A seguir · …**; os que já passaram ficam apagados.",
            "O **Setlist**: cada música tem número e título, embaixo o artista e o tom com os semitons, e a duração à direita. A música atual fica destacada, a próxima diz **A seguir**. As músicas puladas hoje aparecem riscadas. Só o dispositivo da cabine tem **Play** em cada linha (veja [[stage-manager]]).",
            "Os botões de baixo são os da música, no mesmo lugar. **Luz do tempo** e **Contagem** estão em **Opções**.",
            "Para voltar à música, toque na aba **Música**, ao lado de **Setlist**.",
            "Numa tela deitada com pelo menos 1000 px de largura, e num dispositivo de duas telas aberto como livro, a setlist fica numa coluna ao lado da música. Toque numa música ali para ir até ela. Um celular deitado tem só a faixa.",
          ],
        },
        {
          type: "list",
          title: "Em Opções",
          items: [
            "A visualização da música: **Letra**, **Letra e acordes**, **Grade de acordes**, **Partitura** ou **Acordes grandes**. Só aparecem as que a música tem. Já a página da música tem **Letra**, **Grade** e **Partitura**, mais **Acordes** para vê-los sobre as palavras. **Acordes grandes** mostra só o acorde de agora e o próximo, bem grandes, em uma música com acordes e BPM.",
            "**Tamanho do texto**: − e + deixam o texto da música menor ou maior.",
            "**Meu tom**: − e + mudam os acordes um semitom, só para você.",
            "**Destaque em movimento**: enquanto a banda toca, o acorde a tocar agora e a linha que está sendo cantada ficam acesos. Ele começa ligado; desligue para escondê-lo neste dispositivo (veja [[follow-the-tempo]]).",
            "**Luz do tempo** e **Contagem**, em **Para ensaios** (veja [[stage-click]] e [[count-in]]).",
            "**Parar a música para todos**, visível enquanto toca uma música ou a contagem, para quem conduz: para com um toque, se segurar **Parar** for difícil.",
            "**Minhas notas** mostra as suas notas privadas sobre a versão da banda.",
            "**Tela cheia** dá à música a tela inteira: a barra de status do celular some e, num navegador, as barras do próprio navegador, onde ele permite. A faixa e os botões continuam.",
            "**Sair do Live** (num ensaio, **Sair do ensaio**) fecha a tela.",
          ],
        },
        {
          type: "list",
          title: "Num ensaio",
          items: [
            "A mesma tela, com o título e a data do ensaio na setlist.",
            "A setlist são as músicas do ensaio, na ordem delas. Sem nenhuma escolhida, aparece “Nenhuma música escolhida para este ensaio ainda.”",
            "Letra, acordes, **Meu tom**, tamanho do texto, luz do tempo e **Minhas notas** funcionam como no show.",
            "O admin conduz e os membros seguem, pela internet e por Bluetooth, como num show. Qualquer pessoa no ensaio pode abrir.",
            "Sem programação da noite (nem montagem, passagem de som, show ou fim) e sem **Pular uma música**.",
          ],
        },
        { type: "shot", id: "music-song-only", caption: "A tela numa música: a faixa no alto, a música com os acordes, e Anterior, o botão do meio e Próximo embaixo." },
        { type: "shot", id: "music-rehearsal-live", caption: "A tela num ensaio: as músicas do ensaio e os acordes da música atual, sem roteiro." },
        {
          type: "list",
          title: "O cronômetro do ensaio",
          items: [
            "O admin toca em **Começar o ensaio** na tela da música. O tempo corre para a banda toda: os membros veem, mas não controlam.",
            "**Pausar cronômetro** para o tempo (um intervalo não conta) e **Retomar cronômetro** continua; a música tem o seu próprio **Pausar**. **Encerrar** pergunta antes: **Continuar** ou **Encerrar agora**.",
            "No fim, todos veem o **Resumo do ensaio**: o tempo ensaiado sem intervalos e as músicas tocadas (cada música na tela enquanto o tempo corria conta uma vez). O admin ainda pode **Retomar o ensaio**.",
            "A sessão é salva: fechar a tela ou reiniciar o app a mantém, e a página do ensaio a mostra em **SESSÃO DE ENSAIO**. Um ensaio recorrente tem uma sessão por data.",
            "Sem internet, o tempo do admin continua e é salvo quando voltar a ficar online. Num celular de duas telas dobrado como notebook, a tela no chão mostra o tempo e, para o admin, **Pausar cronômetro** / **Retomar cronômetro** e **Encerrar o ensaio** (pergunta antes: **Encerrar o ensaio?**, **Continuar** ou **Encerrar agora**). Um cartão acima dos botões mostra a próxima música. Terminado o ensaio, **Resumo** reabre o resumo, que sempre aparece sobre a tela da música.",
          ],
        },
        {
          type: "list",
          title: "Notas do ensaio",
          items: [
            "Na tela da música, toque em **Marcar** quando algo precisar de trabalho: guarda a música que está tocando e o minuto, e vocês continuam tocando.",
            "Na pausa (ou no resumo) toque em **Para escrever** e em **Escrever** em cada marca: escolha no que trabalhar (**Andamento**, **Tom**, **Final**, **Solo**, **Revisar**, **Arrasou**, ou **Repetir uma seção** se a música tiver estrutura), escreva algumas palavras e diga **Para quem é**.",
            "Qualquer nota sobre uma música pode dizer **Onde na música**: uma seção e, se você quiser, uma das linhas dela (**Linha (opcional)**).",
            "Na tela da música, você também pode segurar uma linha da letra e tocar em **Nota para a banda**: a nota já abre nessa música, seção e linha. Enquanto você conduz uma música, segurar uma linha pergunta se é para mover a banda: toque em **Notas** e depois em **Nova nota**.",
            "Admins escrevem para a banda toda ou para qualquer membro; membros, para a banda ou para si mesmos. A banda toda lê todas as notas.",
            "Quem recebe a nota toca em **Marcar praticado** depois de trabalhar nela; um admin toca em **Feito** quando a banda já tem (o autor também, numa nota para membros).",
            "**Editar** abre a nota; **Excluir** a remove para a banda com **Nota excluída** e **Desfazer** por 10 segundos. Fechá-la com alterações pergunta antes “Salvar as alterações?”.",
            "A página do ensaio lista as notas em **NOTAS DO ENSAIO**, por música. As notas chegam na hora aos outros celulares que estão na tela da música; sem internet ficam no celular e vão quando a conexão voltar. Num celular de duas telas dobrado como notebook, a tela no chão tem um bloco de notas: **Marcar**, um preset com um toque, ou **Escrever…**.",
          ],
        },
        {
          type: "list",
          title: "Pedir para praticar uma música",
          items: [
            "Na página de uma música, um admin abre **Opções** e toca em **Pedir para praticar**: **A banda toda** ou só alguns, com algumas palavras se quiser. Toque em **Enviar** e cada um recebe uma notificação que abre a música.",
            "Um membro também encontra ali **Pedir para praticar** e escolhe para quem é. **Só eu** coloca a música no próprio **Para praticar**, e ninguém mais vê. **A banda** envia a ideia aos admins.",
            "Os admins encontram a ideia no Repertório, em **Sugestões dos membros**; nenhum celular toca por ela. Um toque abre o pedido já preenchido, com a banda toda e as palavras do membro: **Enviar** ou **Agora não**. O pedido diz depois de quem foi a ideia.",
            "A música fica em **Para praticar** de cada um, na tela Início e no Repertório. Na página dela, uma linha no menu diz quem pede e para quê: um toque na música a esconde com o resto do menu, outro a traz de volta.",
            "**Marcar praticado** tira a música da lista. Abra **Pedir para praticar** de novo para ver quem já praticou e quem **Ainda não**; se pedir outra vez, recomeça para quem você escolher.",
            "Não precisa de ensaio nem de setlist. Sem internet, o pedido espera no seu dispositivo e sai quando você voltar a ficar online.",
          ],
        },
        {
          type: "list",
          title: "Para praticar, e o próximo ensaio",
          items: [
            "Na tela Início, a lista Sua vez traz cada música com notas em aberto para você ou para a banda (**Para praticar**), do ensaio mais recente para o mais antigo; o botão dela abre a página da música. **Para praticar** · **Ver tudo**, abaixo da lista, abre a página **Para praticar** (também pelo Repertório e pela página da música), onde você toca em **Marcar praticado** numa nota para você. Num celular de duas telas dobrado como notebook, as músicas ficam em **Sua vez**, na mesa.",
            "Na página **Para praticar**, toque no olho riscado de uma música para **Ocultar do Início**. Ela fica esperando em **Oculto**; **Mostrar no Início** a traz de volta. Só você vê isso, em todos os seus dispositivos, e uma nota nova na música volta a mostrá-la na tela Início.",
            "A página da música mostra **Dos ensaios** acima da música, embaixo da nota da banda. Uma nota de **Andamento** ou **Tom** que indica o valor (por exemplo “Andamento: 96” ou “Tom: Bb”) ganha um botão: para os admins **Definir na música: …** (diz **Salva: …** e a música mostra o novo valor na hora), para os membros **Sugerir à banda**.",
            "Na página do próximo ensaio, as notas em aberto de ensaios anteriores ficam logo abaixo da música delas. Os admins tocam em **Feito** quando a banda já tem, e a nota se fecha para todos. Na tela da música, um selo na música abre as mesmas notas, em **Da última vez**.",
            "Quando um admin cria um ensaio, **Das notas de ensaio em aberto** oferece as músicas com notas em aberto: um toque em cada uma para adicioná-la. Uma nova enquete de ensaio já vem com elas escolhidas; tire as que você não precisa.",
            "Quando um ensaio termina, quem tem músicas para praticar recebe um único push com elas (“Para praticar: …”), no próprio idioma; quem encerrou o ensaio vê o resumo. **Notificações push**, em **Banda** › **Você e ajustes** › **Notificações**, desliga esse aviso.",
          ],
        },
        {
          type: "list",
          title: "Bom saber",
          items: [
            "A tela da música existe para os shows futuros da banda (**Live**) e para os ensaios futuros (**Ensaiar**); não para orçamentos, eventos passados nem shows pessoais.",
            "A tela fica acesa enquanto a tela da música está aberta.",
            "Uma setlist sem letras nem grades de acordes não tem música para abrir: a tela mostra o roteiro e a setlist, com **Tela cheia** e o X (**Sair do Live**, ou **Sair do ensaio**) no canto superior direito. **Sair da tela cheia** ou Voltar sai da tela cheia.",
            "Sem setlist, ele diz “Nenhuma setlist vinculada a este show.”",
            "Nos apps de celular e tablet, as setlists dos seus próximos 7 dias ficam no dispositivo, então dá para tocar sem sinal. Veja [[live-mode-offline]].",
            "Na web nada é baixado sozinho, mas um show que você abriu com internet fica guardado: ele abre para tocar a partir dessa cópia sem sinal. Uma partitura com mais de 5 MB espera você tocar em **Baixar para offline** na página do show.",
            "Sem internet e sem cópia no dispositivo, ele diz “Offline: não foi possível carregar a setlist.” com **Tentar de novo**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Conduz: começa cada música com **Reproduzir**, muda a música atual da banda, reordena a setlist segurando e arrastando uma música, pula uma música hoje e liga a luz do tempo da banda. Veja [[lead-stage-mode]]." },
            { role: "member", text: "Segue o líder, espia outra música por um momento ou fica por conta própria. Veja [[follow-in-stage-mode]]." },
            { role: "deputy", text: "Sem Live nem Ensaiar para os substitutos: depois de reservados, eles só leem a setlist desse show e as músicas dos ensaios dele." },
          ],
        },
        { type: "shot", id: "music-stage", caption: "A setlist no Live no dia do show, com o tom das músicas e Anterior / Próximo." },
      ],
    },
    {
      "id": "live-lock",
      "title": "O bloqueio no Live",
      "summary": "Depois de um minuto sem toques o Live bloqueia: a música continua aberta; dinheiro, chats e o resto do app pedem o desbloqueio do aparelho.",
      "roles": [
        "admin",
        "member"
      ],
      "kind": "reference",
      "keywords": [
        "bloqueio",
        "bloqueado",
        "desbloquear",
        "O BandWith está bloqueado",
        "Acesso Guiado",
        "estante",
        "privacidade",
        "Todas as músicas"
      ],
      "related": [
        "stage-mode",
        "live-mode-offline"
      ],
      "body": [
        {
          "type": "p",
          "text": "O Live mantém a tela acesa, então um celular ou tablet na estante fica aberto. Por isso o BandWith bloqueia sozinho tudo o que vai além do Live."
        },
        {
          "type": "list",
          "title": "O que bloqueia, e quando",
          "items": [
            "Com o Live ou um ensaio na tela, um minuto sem toques bloqueia. Aparece **Bloqueado**. A música nunca para, e a música e o seu lugar não mudam.",
            "Dinheiro, chats, shows, ajustes e todas as outras páginas pedem o desbloqueio. Também as notificações, os links, adicionar ou remover arquivos e **Sugerir à banda**.",
            "Em celulares e tablets com código, digital ou rosto configurados. Um aparelho sem nada para desbloquear, um computador e a versão web não bloqueiam."
          ]
        },
        {
          "type": "list",
          "title": "O que continua aberto",
          "items": [
            "O Live: Play e Stop, a música anterior e a próxima, o setlist, pular e reordenar, o tamanho do texto. As suas notas na música podem ser lidas; escrever ou mudar uma pede o desbloqueio. Quando a banda conta, toca ou passa para outra música, o Live volta sozinho.",
            "**Todas as músicas**, no fim do setlist: o repertório da banda, para ler e tocar. Lá nada é editado, e as suas notas, arquivos e **Minhas músicas** não aparecem.",
            "O que quem conduz envia a todos continua chegando."
          ]
        },
        {
          "type": "steps",
          "title": "Desbloquear",
          "items": [
            "Peça algo além do Live, por exemplo toque em **Sair do Live**. Aparece **O BandWith está bloqueado**.",
            "Toque em **Desbloquear** e use o Face ID, o Touch ID, a digital ou o código do aparelho. Abre o que você pediu.",
            "Ou toque em **Voltar ao Live**. Sem toques por 30 segundos ele volta sozinho."
          ]
        },
        {
          "type": "p",
          "text": "Fechar o app ou reiniciar o aparelho não tira o bloqueio. O Live volta sozinho enquanto aquela noite ainda estiver acontecendo. Quando o show ou o ensaio acabou, foi excluído ou cancelado, ou ninguém tocou no aparelho por seis horas, **O BandWith está bloqueado** oferece só **Desbloquear**, e depois o Início."
        },
        {
          "type": "list",
          "title": "Manter bloqueado o resto do aparelho",
          "items": [
            "iPhone e iPad, Acesso Guiado: Abra Ajustes, depois Acessibilidade e Acesso Guiado. Ative. Toque em Ajustes de Código e crie um código. Você pode adicionar o Face ID. Abra o BandWith, clique três vezes no botão lateral e toque em Iniciar. Se houver botão de Início, use esse; no tablet, o botão superior. Para sair, clique três vezes de novo e use esse código.",
            "Android, fixar apps: Abra as Configurações, procure “Fixar apps” e ative. Se oferecer pedir o PIN antes de liberar, ative também. Abra o BandWith e depois os apps recentes. Toque no ícone do BandWith e em Fixar. Para sair, deslize para cima e segure, ou segure Voltar e Recentes juntos. Depois digite o código. Os nomes mudam um pouco de um aparelho para outro."
          ]
        },
        {
          "type": "note",
          "tone": "warning",
          "text": "O BandWith só pode bloquear as próprias páginas. Não pode impedir o gesto de início, os outros apps nem a barra de notificações, nem ativar o bloqueio de app do próprio aparelho, nem saber se está ativo. Sem esse bloqueio, quem estiver com o aparelho pode sair do BandWith."
        }
      ]
    },
    {
      id: "lead-stage-mode",
      title: "Conduzir a banda",
      summary: "Como admin, comece cada música com Play, leve a banda para outra música, mude a ordem e pule uma música hoje.",
      roles: ["admin"],
      kind: "task",
      keywords: ["líder", "play", "próxima música", "reordenar ao vivo", "arrastar", "riscar", "pular uma música", "tirar uma música hoje", "a banda segue", "sincronização ao vivo", "sincronizar aqui", "desfazer"],
      related: ["stage-mode", "follow-in-stage-mode", "count-in", "follow-the-tempo", "stage-click", "stage-bluetooth-sync"],
      body: [
        {
          type: "steps",
          items: [
            "Toque em **Live** no show (num ensaio, **Ensaiar**). Ele abre na primeira música, ou naquela em que você estava se fechou a tela esta noite: **Começar do início** leva a banda de volta à primeira. O seu botão do meio, embaixo, diz **Play**.",
            "Toque em **Próximo** ou **Anterior**, ou deslize a música para o lado, para levar a banda à música seguinte ou à anterior. Depois de um deslize, **Banda movida para … · Desfazer** aparece por 3 segundos. Enquanto uma música toca, um deslize não move a banda. Enquanto uma música toca, segure o botão por meio segundo para trocar: um toque só diz **Segure para trocar de música**.",
            "Toque em **Play** para começar a música: todos os celulares fazem a contagem e depois seguem a música a partir do compasso 1. Para parar para todos, segure **Parar**, ao lado do botão do meio; durante a contagem basta um toque (veja [[count-in]] e [[follow-the-tempo]]).",
            "No ensaio o botão do meio vira **Pausar** enquanto a música toca. Ele para a música para todos, o áudio da cabine também, e deixa a linha acesa: os membros leem **Em pausa**. **Retomar** faz a contagem para a banda e continua do início desse compasso, escrito embaixo do botão (“Refrão · Compasso 2”); **Do início** recomeça do compasso 1. Para retomar de outro ponto, segure essa linha e toque em **Sim, daqui**. Uma seção em **Repetir** continua se repetindo depois de **Retomar**. Outra música, ou fechar a tela, esquece a pausa. No show só existe **Parar**.",
            "Para pular para qualquer música, toque na faixa no alto para abrir a setlist e toque na música (**Ir para …**).",
            "Para mudar a ordem, segure uma música na setlist até ela levantar, arraste-a para o novo lugar e solte. Um deslize rápido continua rolando a lista, e um toque continua tornando a música atual.",
            "Para pular uma música hoje, toque em **Pular uma música** acima da setlist e depois em **Pular** ao lado da música. O título fica riscado e **Anterior** / **Próximo** passam por cima dela. **Trazer de volta** ao lado a traz de volta. Depois de um ou de outro, **Desfazer** fica na tela por 8 segundos.",
          ],
        },
        {
          type: "table",
          head: ["Status na setlist", "Significado"],
          rows: [
            ["**Live**", "Você está conduzindo: pela internet ou, sem internet, por Bluetooth (apps de celular e tablet)."],
            ["**Offline**", "Sem internet e sem Bluetooth: nada chega à banda neste momento."],
            ["**Salvando…**, **Salvo**, **Não salvo**", "Depois de arrastar: a nova ordem é salva logo depois do seu último movimento. **Salvo** aparece por um instante e depois o status volta."],
          ],
        },
        {
          type: "list",
          items: [
            "Uma música sem BPM não pode ter contagem: o botão diz **Você conduz** e a banda continua seguindo você de música em música.",
            "Sem internet, uma linha na tela diz quem está conectado a você por Bluetooth: **1 celular conectado a você**, **3 celulares conectados a você** ou **Nenhum celular conectado ainda: peça à banda para entrar**. Enquanto a internet funciona, essa linha não aparece.",
            "Os membros que entram depois entram direto na música atual.",
            "Uma nova ordem vale para todos, inclusive os membros que estão por conta própria, e é salva na setlist do show. O show que está por trás a mostra na hora.",
            "Fechar a tela salva um movimento que ainda esperava para ser salvo.",
            "Fechar a tela também encerra a contagem, a luz do tempo e a música que você começou com **Play**, em todos os celulares, pela internet e por Bluetooth.",
            "Se vários admins conduzem ao mesmo tempo, vale o movimento mais recente.",
            "Pular uma música vale só para hoje: a setlist do show a mantém. Os membros que seguem você a veem riscada e também a pulam, pela internet ou por Bluetooth. O seu celular se lembra disso para aquele show se você fechar a tela e abrir de novo.",
          ],
        },
        { type: "note", tone: "tip", text: "Mantenha o celular desbloqueado: o app deixa a tela acesa, e um celular de líder bloqueado para a sincronização da banda." },
      ],
    },
    {
      id: "follow-in-stage-mode",
      title: "Seguir o líder",
      summary: "Como membro, deixe o celular do admin passar as suas músicas, espie outra música por um momento ou fique por conta própria.",
      roles: ["member"],
      kind: "task",
      keywords: ["seguir", "seguindo", "voltar já", "fico aqui", "espiando", "por conta própria", "sincronizar", "mesma música"],
      related: ["stage-mode", "lead-stage-mode", "stage-bluetooth-sync"],
      body: [
        {
          type: "steps",
          items: [
            "Toque em **Live** no show (num ensaio, **Ensaiar**). Você segue o líder: o botão do meio, embaixo, diz **Seguindo**. Até o líder chegar, ele diz **Aguardando o líder**.",
            "A sua música atual, a letra e os acordes mudam quando o admin avança. Enquanto a banda toca, o destaque anda com a música.",
            "Para espiar outra música, toque em **Anterior** ou **Próximo**, deslize a música para o lado, ou toque na faixa e escolha uma música. A faixa diz **Espiando** e o botão diz **Voltar já**, com os segundos que faltam embaixo.",
            "Depois de 8 segundos, a sua tela volta sozinha para a música do líder. Cada toque recomeça os 8 segundos. Toque em **Voltar já** para voltar na hora.",
            "Para ficar por conta própria, toque em **Fico aqui** na faixa enquanto espia, ou toque em **Seguindo** a qualquer momento. A faixa diz **Por conta própria** e nada move a sua tela. Toque em **Seguir** para voltar à banda.",
          ],
        },
        {
          type: "list",
          items: [
            "Espiar outra música muda só a sua tela. Os membros não podem mudar a música de mais ninguém nem a ordem.",
            "Na setlist (toque na faixa), o botão ao lado de **Setlist** diz **Aguardando o líder** até o celular do admin ser encontrado, depois **Com o líder**. Por conta própria, ele diz **Seguir o líder**: toque nele para seguir de novo.",
            "Sem internet, uma linha na tela diz como você está ligado ao líder: **Conectado ao celular do líder** quer dizer que você o segue por Bluetooth, **Sem conexão: peça ao líder para entrar** quer dizer que o seu celular ainda não o encontrou. Enquanto a internet funciona, essa linha não aparece.",
            "**Offline** quer dizer que nada consegue chegar ao seu celular neste momento.",
            "Se aparecer **O app do líder está desatualizado: peça para atualizar**, você continua seguindo: o líder só precisa da versão mais recente do BandWith.",
            "Se aparecer **A banda mudou quem pode conduzir: conecte-se à internet uma vez para seguir o líder.**, conecte-se uma vez (Wi-Fi ou dados móveis) com a tela da música aberta: o celular recebe a mudança e volta a seguir o líder.",
            "Se aparecer **Líder ainda não verificado: conecte-se à internet uma vez para confirmar.**, você está seguindo, mas seu telefone ainda não consegue confirmar que o líder é admin da banda: conecte-se uma vez (Wi-Fi ou dados) com a tela da música aberta. Até lá, a contagem não chega a você sem internet.",
            "Se aparecer **Líder ainda não verificado: peça ao líder para se conectar à internet uma vez.**, você está seguindo, mas o celular do líder não ficou online desde a nova proteção: o líder se conecta uma vez com a tela da música aberta. Até lá, a contagem não chega a você sem internet.",
            "Se você conduz e aparecer **Celulares com o app atualizado ainda não conseguem verificar você: conecte-se à internet uma vez com esta tela aberta.**, sem internet só os celulares com versões anteriores do BandWith podem seguir você: conecte-se uma vez (Wi-Fi ou dados móveis) com a tela da música aberta e os celulares da banda vão poder confirmar que é você.",
            "Se você conduz e aparecer **Você não é mais admin desta banda: outro admin precisa conduzir.**, seu papel na banda mudou: os celulares com a última versão do BandWith não seguem você. Peça a um admin para entrar e conduzir.",
            "Versões anteriores do app: quando o papel de um admin muda (vira membro ou sai da banda), um show cujos líderes já estavam verificados espera até um admin com a versão mais recente abri-lo online uma vez. Até lá, os celulares com a versão mais recente mostram **A banda mudou quem pode conduzir: conecte-se à internet uma vez para seguir o líder.** para esse show e não seguem ninguém sem internet. Shows que ninguém liderou ainda com a versão mais recente não mudam.",
          ],
        },
      ],
    },
    {
      id: "stage-click",
      title: "Usar a luz do tempo",
      summary: "Um metrônomo visual na borda da tela, no tempo em todos os celulares da banda.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["metrônomo", "luz do tempo", "clique", "contagem", "andamento", "bpm", "tempo"],
      related: ["stage-mode", "transpose-and-tempo"],
      body: [
        {
          type: "steps",
          items: [
            "Na tela da música, toque em **Opções**. Em **Para ensaios**, toque em **Luz do tempo** (**Iniciar a luz do tempo**). O membro também a tem na barra de baixo, nas músicas com andamento: é o botão com o andamento.",
            "Um brilho pisca na borda da tela a cada tempo, mais forte no primeiro tempo do compasso.",
            "Toque em **Luz do tempo** de novo (**Parar a luz do tempo**) para parar. Na setlist (toque na faixa) ela também está em **Opções**, com o BPM da música.",
          ],
        },
        {
          type: "table",
          head: ["Quem inicia", "O que acontece"],
          rows: [
            ["Admin", "A luz do tempo roda em todos os celulares que estão na tela da música, no tempo do celular do líder."],
            ["Membro", "A luz do tempo roda só no seu celular."],
            ["Membro, com a luz do tempo do líder rodando", "O botão esconde ou mostra a luz do tempo no seu celular (**Ocultar a luz do tempo neste dispositivo**, **Mostrar a luz do tempo**)."],
          ],
        },
        {
          type: "list",
          items: [
            "A luz do tempo é só visual: não tem som. Ela não bloqueia os toques na tela.",
            "Os tempos do compasso vêm do **Compasso** da música; se não houver, da grade de acordes; se não, 4/4. Em 6/8 e 12/8 ele pisca nos tempos pontuados. Para fazer a contagem da banda, veja [[count-in]].",
            "Uma música sem BPM não pode ligar a luz do tempo (**Sem BPM para esta música**). Adicione o BPM no editor da música, em **Detalhes**.",
            "Passar para outra música esconde a luz do tempo da música anterior.",
            "Quando o líder fecha a tela, a luz do tempo da banda para em todos os celulares, pela internet e por Bluetooth.",
            "Os celulares ficam no tempo com cerca de 20–40 ms de diferença: bom para uma contagem e como referência de andamento, não para um clique no ouvido.",
            "Sem internet, a luz do tempo do líder ainda chega aos celulares conectados ao dele por Bluetooth, nos apps de celular e tablet. Na tela, uma linha diz então **Conectado ao celular do líder**. Se o líder ficar fora de alcance por mais de 10 segundos, a luz do tempo para no seu celular. Ela volta no tempo quando o líder está de novo ao alcance. Na web, a luz do tempo da banda precisa de internet. Veja [[stage-bluetooth-sync]].",
          ],
        },
      ],
    },
    {
      id: "song-live-settings",
      title: "Preparar uma música para a contagem",
      summary: "Dê à música o compasso e o andamento, o arquivo sobre o qual a banda toca, a duração da contagem e os tempos antes do compasso 1.",
      roles: ["admin"],
      kind: "task",
      keywords: ["compasso", "fórmula de compasso", "métrica", "6/8", "7/8", "contagem", "anacruse", "contratempo", "playback", "backing track", "sequência"],
      related: ["count-in", "follow-the-tempo", "song-fields", "transpose-and-tempo"],
      body: [
        {
          type: "steps",
          items: [
            "Na página da música, abra **Opções** (•••) e toque em **Editar música**. Em **Detalhes**, defina o **BPM** (**Tap** pega de você) e o **Compasso**: 4/4, 3/4, 6/8, ou um dos outros: 2/4, 5/4, 9/8, 12/8, 5/8 e 7/8.",
            "No palco vocês tocam por cima de um arquivo? Em **Faixa**, toque em **Adicionar um playback**: ele fica ao lado da gravação, que continua para estudo. Com **Tocar por cima** ligado, **Tocar** inicia o playback. Ou toque em **Tocar por cima da gravação**.",
            "Toque em **Fazer a letra acompanhar**: abre **Faixa**, onde você confere o andamento e o compasso 1, as seções e onde cada linha entra. Uma música sem arquivo tem os compassos no seu andamento.",
            "Em **Contagem**, escolha **1 compasso** ou **2 compassos**, ou **Já no playback** quando o playback conta sozinho. Dois compassos combinam com músicas lentas: o primeiro conta em meio tempo.",
            "Toque em **Salvar** no topo: tudo aqui é salvo com a música.",
          ],
        },
        {
          type: "list",
          title: "Bom saber",
          items: [
            "Sem compasso escolhido, a música usa o da grade de acordes (o editor diz **Da grade de acordes.**); se não houver, 4/4.",
            "A luz do tempo e a contagem seguem o compasso: 6/8, 9/8 e 12/8 são contados em tempos pontuados, como os músicos contam.",
            "O **BPM** é o tempo que você conta: semínimas em 4/4, 3/4, 5/8 ou 7/8, os tempos pontuados em 6/8, 9/8 e 12/8. Nos compassos em /8 o editor diz isso embaixo do compasso. Uma música que pega o 6/8 da grade de acordes, sem compasso escolhido aqui, mantém o BPM em cada colcheia.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Define para a banda a faixa, o compasso e a contagem." },
            { role: "member", text: "Vê o resultado enquanto toca. Não pode mudá-lo." },
          ],
        },
        { type: "shot", id: "song-live-fields", caption: "O editor da música, Detalhes: Faixa com o playback, Fazer a letra acompanhar e a contagem." },
      ],
    },
    {
      id: "count-in",
      title: "Fazer a contagem para a banda",
      summary: "O líder toca em Play e cada celular conta 1 2 3 4 no andamento da música. A banda entra depois do 4.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["contagem", "contagem regressiva", "contar a entrada", "1 2 3 4", "começar juntos", "primeiro tempo", "vibração", "metrônomo"],
      related: ["song-live-settings", "follow-the-tempo", "stage-click", "lead-stage-mode"],
      body: [
        {
          type: "steps",
          title: "Conduzir a contagem",
          items: [
            "Na tela da música, vá até a música.",
            "Toque em **Play**, o botão do meio, embaixo. Sob o título da música você lê o andamento da contagem, por exemplo “Contagem · 100 BPM”.",
            "Após 1,5 segundo, cada celular na tela da música conta no andamento da música, na barra de baixo: o número toma o lugar do botão do meio. Nada cobre a música, e a primeira linha já está acesa.",
            "A banda entra depois do último número: no um não há mais nada para ler. No último tempo a tela mostra **Primeiro acorde** com o acorde para começar. Depois cada tela segue a música desde o compasso 1.",
            "Para parar antes do fim, toque em **Parar**, ao lado do botão do meio: durante a contagem basta um toque. Ela para em todos os celulares.",
          ],
        },
        {
          type: "table",
          head: ["Compasso", "O que você vê"],
          rows: [
            ["4/4", "1 2 3 4"],
            ["3/4", "1 2 3"],
            ["2/4", "1 2"],
            ["5/4", "1 2 3 4 5"],
            ["6/8, 12/8", "Os tempos pontuados: 1 2 em 6/8, 1 2 3 4 em 12/8."],
            ["5/8, 7/8", "Os tempos agrupados como na grade de acordes. Em 7/8 como 2+2+3: 1 2 3, o último mais longo."],
          ],
        },
        {
          type: "list",
          title: "Como ela conta",
          items: [
            "Com **2 compassos** definidos na música, o primeiro compasso conta em meio tempo e o segundo no tempo.",
            "Se alguém da banda conta em voz alta, o líder abre as opções da contagem e escolhe **Alguém da banda** em **Quem faz a contagem**. Depois aperta **Play** no um: a música começa na hora em cada celular, sem números. **O app** volta a 1 2 3 4. Acima da barra está escrito **Toque no um**.",
            "Quando a contagem termina, a música começa no compasso 1 em todos os celulares (depois de **Retomar**, no compasso em que foi pausada) e o destaque anda com a banda (veja [[follow-the-tempo]]). Se a luz do tempo estiver rodando, ela continua no tempo. A contagem nunca inicia a luz do tempo sozinha.",
          ],
        },
        {
          type: "list",
          title: "No seu próprio celular (opcional)",
          items: [
            "Na tela da música, toque em **Opções** e depois em **Contagem**, em **Para ensaios**, para abrir as opções. Na setlist (toque na faixa), **Contagem** também está em **Opções**. As opções ficam guardadas neste dispositivo.",
            "**Mostrar a contagem**: desligue para ouvir a contagem, ou olhar o baterista.",
            "**Vibrar em cada tempo**: mais forte no primeiro tempo do compasso, para quem não pode olhar para a tela.",
            "**Som nos fones de ouvido**: **Não** ou **Clique**. O clique só toca em fones ou in-ears. Para ouvi-lo em voz alta, ative **Também pelo alto-falante do celular**; num navegador é preciso ligar esse botão para ouvi-lo.",
          ],
        },
        {
          type: "list",
          title: "Playbacks e músicas sem BPM",
          items: [
            "Uma música tocada sobre um playback é contada como as outras: **Play** está ali, e o playback começa alinhado ao compasso 1 da banda. Com **Já no playback**, o app não adiciona cliques próprios.",
            "Enquanto a cabine toca o áudio das músicas, **Play** continua lá: o arquivo da cabine começa com a banda, depois da contagem.",
            "Uma música sem BPM não pode ter contagem: o botão de quem conduz diz **Você conduz**. Adicione o BPM no editor da música, em **Detalhes**.",
          ],
        },
        {
          type: "list",
          title: "Sem internet",
          items: [
            "Nos apps de celular e tablet a contagem também vai por Bluetooth: cada celular ligado ao do líder mostra o mesmo número no mesmo tempo. **Parar** a encerra em todos.",
            "Cada celular precisa do Bluetooth ativado e de ter aberto o show uma vez com internet antes: veja [[stage-bluetooth-sync]]. Num navegador, a contagem precisa de internet.",
            "Um celular que se conecta no meio da contagem entra no tempo certo, nunca do começo. Se ele se conecta tarde demais, não mostra nada.",
            "Se o líder sair do alcance durante a contagem, ela segue sozinha até o fim e a música começa. Uma contagem ainda na tela após 10 segundos fora de alcance some.",
            "Cada celular precisa da versão mais recente do BandWith. Um celular com versão antiga continua seguindo as músicas e a luz do tempo por Bluetooth, mas sem internet não mostra a contagem; se o líder estiver com a versão antiga, nenhum mostra.",
            "Se o líder perder a internet no meio de uma contagem, **Parar** não chega a um membro ainda online: esse celular conta até o fim.",
          ],
        },
        {
          type: "list",
          title: "Bom saber",
          items: [
            "Um celular que recebe a mensagem atrasado entra na contagem no tempo certo.",
            "Passar para outra música, ou fechar a tela, encerra em todos os celulares uma contagem ainda em andamento.",
            "Os celulares ficam no tempo com cerca de 20–40 ms de diferença.",
            "Um membro que não quer os números desliga **Mostrar a contagem** nas opções da contagem.",
            "Um celular que mostra a setlist quando a contagem começa vai sozinho para a música, se houver letra ou cifra para ler. Quem está por conta própria fica onde está, e a cabine continua na setlist.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Inicia e para a contagem para a banda toda, e escolhe quem faz a contagem: o app ou alguém da banda." },
            { role: "member", text: "Vê no celular, pode desligar os números ali, e escolhe vibração ou clique nos fones para o próprio dispositivo." },
          ],
        },
        { type: "shot", id: "stage-count-in", caption: "A contagem em cada celular: a música com a primeira linha acesa, o número na barra de baixo e, ao lado, o **Parar** do líder." },
      ],
    },
    {
      id: "follow-the-tempo",
      title: "Seguir o andamento",
      summary: "Enquanto a banda toca, a grade de acordes ou a letra andam com a música em todos os celulares, no tempo do celular do líder.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["seguir o andamento", "destaque em movimento", "rolagem automática", "auto scroll", "compasso atual", "próxima seção", "rolar a letra", "repetir", "vamp", "fermata", "sincronizar aqui"],
      related: ["count-in", "song-live-settings", "stage-click", "stage-mode"],
      body: [
        {
          type: "steps",
          title: "Como começa",
          items: [
            "O líder toca em **Play**. A banda recebe a contagem e a música começa no compasso 1 em todos os celulares (veja [[count-in]]).",
            "A sua tela anda com a banda sozinha: **Destaque em movimento** já começa ligado.",
            "Para escondê-lo neste dispositivo, toque em **Opções** e desligue **Destaque em movimento**. A escolha fica guardada neste dispositivo.",
          ],
        },
        {
          type: "table",
          head: ["Visualização", "O que anda"],
          rows: [
            ["**Grade de acordes**", "O acorde a tocar agora acende no tempo dele e o compasso dele fica com um destaque suave; a grade rola para mantê-lo à vista. Numa música sem grade compasso a compasso, acende a seção atual."],
            ["**Letra e acordes**, **Letra**", "A linha que está sendo cantada fica colorida e o texto rola para mantê-la à vista. Até um admin sincronizar as linhas, elas são distribuídas pela duração da música, então uma linha pode acender um pouco antes ou depois."],
            ["**Acordes grandes**", "Só o acorde a tocar agora e o próximo, bem grandes."],
            ["Telas largas", "Ao lado ou acima da música: o acorde de agora e o próximo em tamanho grande, e o ponto em que a banda está, por exemplo “Verso 1 · Compasso 7”."],
          ],
        },
        {
          type: "steps",
          title: "Conduzir",
          items: [
            "Toque em **Play**: depois da contagem, o compasso 1 começa em todos os celulares no mesmo momento.",
            "Se a banda tocar uma parte mais longa ou mais curta, mantenha pressionado o compasso, a linha ou a seção onde vocês estão e toque em **Sincronizar a banda aqui**: todos pulam para lá, no tempo mais próximo. Um toque simples não move ninguém, então um toque por engano não move a banda.",
            "Para repetir a seção atual (um vamp, um solo), toque em **Opções** e depois em **Repetir**, em **Enquanto a música toca**. Toque em **Soltar** para seguir em frente.",
            "Numa fermata a música espera e a linha diz **Aguardando o líder**: toque em **Continuar**.",
            "Segure **Parar** para terminar: um toque sem querer não corta a música. No ensaio, **Pausar** para a música e guarda o ponto. Passar para outra música também para, e fechar a tela também.",
          ],
        },
        {
          type: "list",
          title: "Bom saber",
          items: [
            "Só o líder move o lugar da banda. Os membros mostram ou escondem o destaque no próprio celular.",
            "Para ser seguida, uma música precisa de um BPM e de uma grade de acordes ou uma letra. Sem BPM não há **Play**: o botão do líder diz **Você conduz**.",
            "A barra fina da faixa tem um trecho para cada seção da música; a seção que está tocando fica acesa. Perto do fim da música, um cartão diz **A seguir** com o tom e o BPM da próxima música.",
            "Repetições, casas de final, D.C., D.S., segno e coda da grade são tocados em ordem.",
            "Depois que você rola à mão, a música fica onde você deixou por alguns segundos e depois volta a seguir.",
            "Sem internet, o lugar do líder ainda chega aos celulares conectados por Bluetooth, nos apps de celular e tablet.",
          ],
        },
        { type: "shot", id: "stage-follow-tempo", caption: "O destaque em movimento na grade de acordes: o compasso atual aceso enquanto a banda toca." },
      ],
    },
    {
      id: "stage-manager",
      title: "Tocar o áudio das músicas pela cabine",
      summary: "O notebook ou o tablet de um admin, ligado na mesa de som, toca a gravação de cada música, e as telas da banda passam para a música que está tocando.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["cabine", "playback", "backing track", "áudio", "mesa de som", "reprodução", "cabo", "usb-c", "entrada de fone", "adaptador", "pa", "offline", "sem internet", "baixar"],
      related: ["stage-mode", "lead-stage-mode", "follow-in-stage-mode", "play-a-song-recording"],
      body: [
        {
          type: "p",
          text: "O notebook ou o tablet de um admin, ligado na mesa de som, é a cabine: o único dispositivo que toca o áudio das músicas. Quando ele toca uma música, todas as telas que estão na música passam para essa música, mesmo fora da ordem da setlist. Os celulares dos membros nunca tocam som.",
        },
        {
          type: "p",
          text: "Um admin pode passar a cabine a um membro em um único show ou ensaio: abra o evento, toque em **Cabine** embaixo da setlist (no tablet ela também fica na primeira aba) e depois no nome do membro: ele recebe uma notificação no celular. Esse membro liga a cabine como um admin, só naquele evento, e sai da tela dela com **Voltar ao Live** (num ensaio, **Voltar ao ensaio**). Ele toca o áudio e move as telas de todos; tocar uma música fora da setlist e salvar uma nova ordem continuam com os admins. **Só os admins** pega de volta; ela também volta para os admins se esse membro sair da banda. Para mudar precisa de internet.",
        },
        {
          type: "steps",
          title: "Antes do show",
          items: [
            "Dê a cada música uma **Gravação** (um arquivo de áudio) no editor dela, em **Detalhes** › **Arquivos**. As que não têm ainda movem a banda, mas nada toca.",
            "Ligue o dispositivo na mesa (veja as dicas de cabo abaixo) e silencie-o: toque em **Permitir** ou **Como** na linha acima do player, ou ative o Não perturbe no computador. Um alarme ainda toca: desligue os seus para a noite. Depois peça para ligarem duas vezes para o dispositivo, antes de a banda começar.",
            "Nos dias antes, com internet, abra o show ou o ensaio: embaixo da setlist, **Áudio neste dispositivo** conta as músicas que já estão aqui (por exemplo 3/11). Toque em **Baixar o áudio** para baixar o resto. No app do celular começa sozinho quando você abre o app com internet nos 3 dias antes de um show confirmado ou de um ensaio. Com **Só com Wi-Fi** ativado, espera o Wi-Fi. Os arquivos ficam no dispositivo e não vão para o backup do celular.",
            "Abra o show com internet, abra a tela da música e toque em **Opções** › **Cabine: áudio daqui** (a primeira linha). O dispositivo baixa o áudio da noite: uma linha mostra o andamento, e na setlist cada música que ainda falta avisa, com o anel em volta do **Play** dela se enchendo enquanto chega.",
            "Espere até **Áudio pronto** contar todas as músicas (por exemplo 11/11): a partir daí ele toca sem internet. Se uma música não baixar, a cabine avisa (veja abaixo).",
          ],
        },
        {
          type: "steps",
          title: "No palco",
          items: [
            "Cada música da setlist com áudio tem o seu próprio **Play**, o botão redondo no fim da linha: toque nele e essa música começa para todos. Se outra pessoa conduz a banda, antes ele pergunta **Assumir a liderança?**. Embaixo, onde normalmente fica o **Play**, **Tocar em sincronia** faz o mesmo com a música da sua tela. Todas as telas passam para a música e mostram **Tocando agora** com o tempo.",
            "A tela da cabine é a da música, com a mesma setlist, a mesma barra e as mesmas **Opções**: a música que está tocando fica preenchida de limão e a próxima diz **A seguir**. No tablet ou no computador a setlist fica ao lado da letra, e **Letra**, **Letra e acordes**, **Grade de acordes** e **Acordes grandes** são abas em cima. No celular, toque no nome da música para ver a setlist; as visualizações ficam em **Opções**. **Voltar ao Live** (num ensaio, **Voltar ao ensaio**) deixa o áudio tocando e só pergunta antes se algo estiver tocando. Na tela da música a setlist tem o mesmo **Play** em cada linha, e **Cabine em tela cheia**, no cartão, reabre a tela.",
            "Para preparar uma música sem começar, toque no nome dela na setlist, deslize a música ou use **Anterior** e **Próximo**: só a sua tela muda. A linha dela diz **Preparado**, e acima da barra você lê qual música a banda está tocando, ou ainda vê. Depois **Tocar em sincronia** leva todos para a sua. Quando uma música acaba, a próxima já fica preparada.",
            "Em **Opções** também ficam **Minhas notas** e **Arranjo**, como sempre. Se outra pessoa conduz a banda, há o mesmo interruptor: **Seguindo**, ou **Seguir** para voltar para a banda.",
            "**Tocar em sincronia** funciona como o **Play**: a banda recebe a contagem, depois o áudio e todas as telas começam juntos no compasso 1, com os acordes e a linha cantada acesos no tempo. O **Play** de uma linha começa do mesmo jeito. Uma música sem BPM não pode ter contagem: o áudio dela toca sozinho. Para começar uma gravação na hora, toque em **Opções** › **Tocar sem contagem**.",
            "**Parar** fica sempre ao lado do botão grande, e apagado quando nada toca. Enquanto uma música toca, segure **Parar**: um toque sem querer não corta a música. Durante a contagem basta um toque. Se segurar for difícil, em **Opções** há **Parar a música para todos**, com um toque. Se outra pessoa conduz a banda, o seu **Parar** só para a gravação. No show o botão grande diz **Tocando** enquanto isso; no ensaio ele diz **Pausar**, depois **Retomar** e **Do início**, como sempre.",
            "Uma música **Sem áudio** não tem **Play** na linha: a banda toca ao vivo, e **Tocar em sincronia** dá a contagem para todos do mesmo jeito. Uma música que não dá para tocar aqui tem um aviso nesse lugar: toque nele para ler o motivo.",
            "Para uma música que não está na setlist, toque em **Tocar uma música fora da setlist** (embaixo da setlist e em **Opções**) e escolha no repertório. Ela entra na setlist logo depois da música atual, para todos.",
            "Para passar a cabine, o outro admin toca em **Cabine: áudio daqui** no próprio dispositivo e depois em **Assumir**: o seu áudio para. **Desativar** encerra a cabine no seu dispositivo. Enquanto uma música toca, é preciso segurar **Desativar** (**Segure para desativar**), como **Parar**. Sair da tela enquanto o áudio toca (**Sair do Live** ou **Sair do ensaio**, Voltar ou outra aba) pergunta antes **Parar o áudio da banda?**: **Ficar** deixa tocando, **Parar e sair** para.",
            "**Clique à direita**, ao lado de **Play** quando o clique está num lado, volta ao estéreo com um toque. Uma música que está tocando nunca é cortada: isso, como um tom novo na setlist, vale a partir do próximo **Play**.",
          ],
        },
        { type: "shot", id: "stage-manager", caption: "A tela da cabine: a setlist à esquerda com um Play em cada música, Paper Boats preparada à direita, e Tocar em sincronia." },
        {
          type: "table",
          head: ["Quem", "O que vê"],
          rows: [
            ["A cabine (um admin, ou o membro escolhido para o evento)", "A setlist com um **Play** em cada música, a música e **Tocar em sincronia**, por onde sai o som e quantas músicas estão prontas."],
            ["Os outros admins e os membros", "A música que está tocando, com **Tocando agora** ou **Em pausa** e o tempo. Se você estiver em outra música, **Ir** leva você até ela."],
            ["Todos, quando a cabine sai", "A faixa some. A tela funciona como antes."],
          ],
        },
        {
          type: "p",
          text: "Quando uma música não baixa, toque em **1 sem baixar** embaixo de **Áudio pronto**: uma página mostra as músicas e o motivo. Resolva e toque em **Tentar de novo**.",
        },
        {
          type: "table",
          head: ["O que aparece", "O que fazer"],
          rows: [
            ["O link não leva a um arquivo de áudio", "A gravação da música é um link que abre uma página, não o arquivo. No Google Drive, compartilhe o arquivo como “Qualquer pessoa com o link”, ou envie o arquivo para a música."],
            ["Sem internet", "Conecte-se: a música baixa sozinha assim que você voltar a ficar online."],
            ["Este dispositivo não consegue tocar este arquivo", "Use um arquivo MP3, M4A ou WAV."],
            ["O download parou", "Toque em **Tentar de novo**."],
          ],
        },
        {
          type: "list",
          title: "O cabo para a mesa",
          items: [
            "Notebooks, tablets e celulares com entrada de fone: um cabo P2 (3,5 mm) na entrada da mesa, por exemplo de P2 para dois P10 (6,3 mm) ou para dois RCA.",
            "Tablets e celulares sem entrada de fone (USB-C ou Lightning): um adaptador de USB-C (ou Lightning) para 3,5 mm, e depois o mesmo cabo. Para carregar ao mesmo tempo, use um adaptador com porta USB-C de carga (PD).",
            "Mesas com entrada USB (muitas mesas digitais): um cabo USB-C leva o som direto para dentro. O mesmo vale para uma interface de áudio USB class compliant.",
            "Nunca Bluetooth: chega atrasado e pode falhar. O app avisa quando o som vai por Bluetooth ou sai pelo alto-falante do dispositivo.",
            "Deixe o volume do dispositivo quase no máximo e ajuste o nível na mesa.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Se o cabo se soltar, o som pode parar ou passar para o alto-falante do dispositivo. O app mostra um aviso na hora: ligue o cabo de novo. Depois de uma chamada, de um cabo solto ou de um sinal fraco, a música continua para a banda: se a faixa não voltar sozinha, toque em **Voltar ao tempo** e ela toca de onde a banda está.",
        },
        {
          type: "devices",
          rows: [
            { devices: ["web"], text: "Num notebook pelo navegador, quem guarda o áudio é o navegador: use sempre o mesmo e não apague os dados dele antes do show. Links do Google Drive também baixam, se o arquivo estiver compartilhado como “Qualquer pessoa com o link”." },
          ],
        },
      ],
    },
    {
      id: "stage-bluetooth-sync",
      title: "No palco sem internet (Bluetooth)",
      summary: "Como a banda continua na mesma música por Bluetooth quando o local não tem sinal.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["bluetooth", "offline", "sem sinal", "sem wifi", "ble", "chave do palco"],
      related: ["stage-mode", "lead-stage-mode", "follow-in-stage-mode", "live-mode-offline"],
      body: [
        {
          type: "p",
          text: "Nos apps de celular e tablet, o celular do admin também envia por Bluetooth a música atual, a ordem, a luz do tempo, a contagem e o ponto da música. Os celulares dos membros por perto recebem sem pareamento e sem internet.",
        },
        {
          type: "steps",
          title: "Prepare-se antes do show",
          items: [
            "Todos colocam a setlist no celular: aceitando o download (veja [[live-mode-offline]]) ou abrindo o show uma vez enquanto estão online. A chave Bluetooth do show vem junto.",
            "Para a contagem, cada celular também abre o show uma vez com internet, o do líder primeiro: é assim que um celular consegue confirmar que a contagem vem de um admin da banda.",
            "Ative o Bluetooth e permita que o BandWith o use.",
            "No palco, todos abrem a tela da música. Sem internet, uma linha na tela diz como está a conexão: o líder vê, por exemplo, **3 celulares conectados a você**, os membros veem **Conectado ao celular do líder**. Enquanto a internet funciona, a linha não aparece.",
          ],
        },
        {
          type: "list",
          title: "Quando não conecta",
          items: [
            "**Permita o Bluetooth para continuar com a banda quando a internet cair.** (o líder vê **Permita o Bluetooth para a banda seguir você quando a internet cair.**): o BandWith não tem permissão para usar o Bluetooth. Toque no botão ao lado: **Abrir Ajustes** no iPhone e no iPad, **Permitir** no Android. Essa linha aparece também quando a internet funciona.",
            "**O Bluetooth está desligado: ative-o na Central de Controle para continuar sincronizado sem internet.** no iPhone e no iPad. No Android ela diz **O Bluetooth está desligado: ative-o para continuar sincronizado sem internet.**, com o botão **Ativar**.",
            "**Sem conexão: peça ao líder para entrar**: o seu celular ainda não encontrou o do líder. O líder vê **Nenhum celular conectado ainda: peça à banda para entrar**.",
            "**Este dispositivo e o líder têm setlists diferentes: conecte-se à internet uma vez para seguir o líder.** Isso aparece quando foram adicionadas ou removidas músicas depois que o celular carregou a setlist pela última vez. Só uma nova ordem não é problema. Até lá, este dispositivo não segue as músicas do líder. A luz do tempo, a contagem e o ponto da música do líder continuam chegando a ele por Bluetooth enquanto o celular do líder estiver ao alcance. Vá à música do líder manualmente: a luz do tempo e o destaque em movimento aparecem nessa música.",
            "**O horário deste dispositivo e o do líder estão muito diferentes: ative data e hora automáticas nos dois.** As mensagens do líder levam o horário dele; se estiver muito à frente do deste dispositivo, não são seguidas, porque um celular poderia falsificá-lo.",
            "**Este dispositivo não pode seguir o líder sem internet.** (o líder vê **Este dispositivo não pode conduzir a banda sem internet.**): o Bluetooth deste dispositivo não consegue fazer isso.",
            "Quando alguém sai da banda, cada show que vem ganha uma nova chave Bluetooth. Os celulares com uma versão antiga do BandWith ficam com a chave antiga e, sem internet, não encontram os outros: depois de atualizar o BandWith, abra o show uma vez com internet.",
            "Se uma linha disser que o líder ainda não foi verificado, ou que a banda mudou quem pode conduzir, veja [[follow-in-stage-mode]].",
          ],
        },
        {
          type: "p",
          text: "A contagem vai por Bluetooth só entre celulares com a versão mais recente do BandWith: um celular com versão antiga continua seguindo as músicas e a luz do tempo, e sem internet não mostra a contagem. Veja [[count-in]].",
        },
        {
          type: "note",
          tone: "privacy",
          text: "Cada show tem a sua chave secreta, entregue só aos membros ativos da banda. Só os celulares com a chave encontram o líder e aceitam as mensagens dele.",
        },
        {
          type: "devices",
          rows: [{ devices: ["web"], text: "Sem sincronização por Bluetooth, e os admins não veem um navegador como pronto. Nada é baixado sozinho, mas um show que você abriu com internet fica guardado: ele abre para tocar a partir dessa cópia sem sinal. Uma partitura com mais de 5 MB espera você tocar em **Baixar para offline** na página do show." }],
        },
      ],
    },
    // ─────────────────────────── Sem sinal ───────────────────────────
    {
      id: "live-mode-offline",
      title: "Tocar sem sinal",
      summary: "O seu celular guarda as setlists dos seus próximos 7 dias, com letras, acordes e as suas notas, para você tocar sem sinal.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["offline", "sem sinal", "sem internet", "baixar", "download", "setlist offline", "modo avião", "porão", "7 dias", "deixar automático"],
      related: ["offline-and-live-settings", "offline-members-ready", "changes-without-signal", "stage-mode", "stage-bluetooth-sync"],
      body: [
        {
          type: "p",
          text: "Muitos lugares não têm sinal. Nos apps de celular e tablet, o BandWith guarda no seu dispositivo as setlists dos seus próximos 7 dias, para você abrir e tocar sem internet.",
        },
        {
          type: "list",
          title: "O que fica no seu dispositivo",
          items: [
            "Todos os shows e ensaios dos próximos 7 dias de que você participa e que têm setlist. Os shows que você recusou ficam de fora.",
            "Para cada música: título, artista, tom, BPM, a letra com acordes e partes vocais, a grade de acordes e quem canta o quê.",
            "As suas próprias notas e arquivos nessas músicas. As notas dos outros, não.",
            "A partitura em PDF que a banda enviou para cada música, para que **Abrir a partitura** funcione sem sinal.",
            "Esse download nunca traz cachês, contratos nem orçamentos.",
          ],
        },
        {
          type: "steps",
          title: "Na primeira vez, diga sim uma vez",
          items: [
            "Cerca de uma semana antes do show, você recebe um push, por exemplo “A setlist de sábado, pronta sem sinal · Baixe letras, acordes e estruturas para The Loft, Brooklyn (11 músicas). Toque para ver o que inclui.”",
            "Toque nele. O show abre com uma janela: **Tenha a setlist com você, mesmo sem sinal.** Ela diz o que é guardado, onde e mais ou menos quanto espaço ocupa.",
            "Toque em **Baixar**, abaixo de **A partir de agora, baixa sozinha**. Esta setlist e as próximas são baixadas sozinhas, sem mais perguntas.",
            "Ou toque em **Só este show** (num ensaio, **Só este ensaio**) para guardar só esta.",
            "Ou toque em **Agora não**. Você recebe a pergunta mais uma vez, na véspera.",
          ],
        },
        {
          type: "list",
          title: "Na página do show",
          items: [
            "Embaixo da setlist, **Pronto offline · atualizado …** quer dizer que a setlist está neste dispositivo e em dia.",
            "**Ainda não está neste dispositivo** quer dizer que ela ainda não foi guardada. Toque em **Baixar para offline** enquanto tiver sinal. Na primeira vez, a mesma janela pergunta como você quer.",
            "Se o download falhar, aparece “Não foi possível baixar. Tente de novo com internet.”",
          ],
        },
        {
          type: "list",
          title: "No palco sem sinal",
          items: [
            "Abra o show ou o ensaio como sempre e toque em **Live** (num ensaio, **Ensaiar**) na página dele, ou no Início no dia do evento. Ele abre a partir da cópia no seu dispositivo.",
            "Uma etiqueta no alto diz **Offline · …**, com a hora em que a cópia foi salva.",
            "Nos apps de celular e tablet, um show que você nunca abriu também funciona: o app o monta com as músicas da banda guardadas no dispositivo, com letras e acordes. Suas notas e arquivos não estão nessa cópia.",
            "As mudanças de música do líder continuam chegando por Bluetooth: veja [[stage-bluetooth-sync]].",
            "As notas e mudanças que você faz esperam no seu dispositivo e saem quando o sinal voltar: veja [[changes-without-signal]].",
          ],
        },
        {
          type: "list",
          title: "Ela se atualiza sozinha",
          items: [
            "Quando um admin muda a setlist ou uma das músicas dela, a sua cópia se atualiza quando você abre o app, quando volta para ele e em segundo plano quando o celular permite.",
            "A cópia é apagada no dia seguinte ao show, quando você sai da banda ou o seu papel muda, e quando você sai da conta, com os arquivos dela.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "A cópia fica só no seu dispositivo e só para você. Os admins veem se o seu celular está pronto, nunca o que tem nele.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Recebe a mesma pergunta na primeira vez, e também vê quem na banda está pronto: veja [[offline-members-ready]]." },
            { role: "member", text: "Diz sim uma vez; depois as setlists são baixadas sozinhas." },
            { role: "deputy", text: "Nada é baixado antes para substitutos: um substituto contratado lê a setlist do show com conexão e pode reler sem sinal um show já aberto." },
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["web"], text: "Na web, o app também abre sem sinal, num computador onde você já o usou. Nada é baixado sozinho, mas um show que você abriu com internet fica guardado, e ele abre para tocar a partir dessa cópia. Uma partitura com mais de 5 MB espera você tocar em **Baixar para offline** na página do show. Os seus arquivos, a sincronização por Bluetooth e o download automático só existem nos apps de celular e tablet: use esses no palco." }],
        },
        { type: "shot", id: "live-pack-consent", caption: "A pergunta na primeira vez: Baixar, Só este show ou Agora não." },
        { type: "shot", id: "live-offline-ready", caption: "Embaixo da setlist: Pronto offline e, para os admins, quantos membros estão prontos." },
      ],
    },
    {
      id: "offline-and-live-settings",
      title: "Mudar a sua escolha offline",
      summary: "Ligue ou desligue os downloads automáticos, espere pelo Wi-Fi, veja o espaço usado e apague o que está guardado.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["ajustes", "configurações", "offline", "só wi-fi", "apagar offline", "armazenamento", "espaço", "download automático", "dados móveis", "ponto de acesso", "limitado"],
      related: ["live-mode-offline", "settings-overview"],
      body: [
        {
          type: "steps",
          items: [
            "Abra **Banda** › **Você e ajustes**, toque em **Configurações** e depois em **Offline e sincronia**.",
            "Ligue o **Download automático** para receber sozinho todas as setlists dos seus próximos 7 dias, com os arquivos. Desligue para receber a pergunta a cada show.",
            "Ative **Só com Wi-Fi** se o que é baixado sozinho deve esperar o Wi-Fi: as setlists com seus arquivos, as gravações, as músicas e os arquivos e gravações que chegam ao abrir um show. Dados móveis, um ponto de acesso pessoal e um Wi-Fi que o dispositivo marca como limitado não contam como Wi-Fi. Abrir um show com dados móveis ainda salva a letra, os acordes e as notas (poucos KB). O que você pede na mão sempre chega. No navegador nenhum arquivo é baixado com antecedência; quando ele não sabe dizer se você está no Wi-Fi, **Baixar o que falta** pergunta antes.",
            "Para liberar o espaço, toque em **Apagar tudo** e de novo em **Apagar tudo** para confirmar. As setlists voltam quando você abre o show com sinal. **Gravações** mostra o áudio das músicas salvo neste dispositivo; **Apagar gravações** remove só daqui.",
            "**Seus próximos 7 dias** lista os shows e ensaios que vêm aí, cada um com o que está neste dispositivo: por exemplo **Pronto sem sinal**, **Músicas ainda não baixadas** ou **Ainda sem setlist**. Toque em **Baixar o que falta** para pegar o resto: o tamanho aproximado fica embaixo do botão. Com **Só com Wi-Fi** ativado e sem um Wi-Fi certo, pergunta antes: **Baixar agora** ou **Esperar**.",
          ],
        },
        {
          type: "list",
          items: [
            "O **Download automático** segue a sua conta em todos os dispositivos. **Só com Wi-Fi** e o que está guardado valem só para este dispositivo.",
            "O texto de uma setlist é pequeno. Os seus próprios arquivos nas músicas ocupam a maior parte do espaço.",
            "O Repertório também abre sem sinal. Os apps de celular e tablet mantêm sozinhos em dia as músicas, letras e setlists das suas bandas, mesmo com o **Download automático** desligado; na web você encontra o que foi carregado da última vez neste dispositivo.",
            "Admins podem mudar uma música ou uma setlist sem sinal: a mudança fica no dispositivo e chega à banda quando o sinal volta.",
          ],
        },
        { type: "shot", id: "settings-offline-live", caption: "Banda › Você e ajustes › Configurações › Offline e sincronia: Download automático, Só com Wi-Fi e Espaço usado." },
      ],
    },
    {
      id: "offline-members-ready",
      title: "Ver quem tem a setlist para quando não há sinal",
      summary: "Num show ou ensaio, veja quantos membros têm a setlist no celular e lembre os outros.",
      roles: ["admin"],
      kind: "task",
      keywords: ["pronto", "pronto offline", "lembrar", "lembrete", "membros prontos", "baixar", "download", "4 de 5"],
      related: ["live-mode-offline", "lead-stage-mode"],
      body: [
        {
          type: "steps",
          items: [
            "Abra o show ou o ensaio. Embaixo da setlist, procure **Offline: … de … membros prontos**.",
            "Se todos estiverem prontos, aparece “Todos têm a setlist no celular.” Não há mais nada a fazer.",
            "Se não, toque na linha. Ela mostra quem ainda não está pronto.",
            "Toque em **Lembrar** ao lado de um nome. A pessoa recebe um push pedindo para baixar, e a linha diz quando, por exemplo **Lembrete enviado: 15:10**.",
          ],
        },
        {
          type: "list",
          items: [
            "Um membro está pronto quando o app de celular ou tablet dele tem a versão mais recente desta setlist. Depois que você muda a setlist, ele volta a contar quando o celular dele se atualizar.",
            "Cada membro recebe no máximo um lembrete a cada 6 horas para o mesmo show. Os lembretes funcionam a partir de 7 dias antes do show: antes disso, a linha diz a partir de que dia, por exemplo **Lembrar a partir de 8 de jan.**",
            "Os membros que só usam o app na web não podem ficar prontos: a cópia para quando não há sinal fica nos apps de celular e tablet.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Você vê só se um celular está pronto, nunca o que tem nele nem as notas de ninguém.",
        },
      ],
    },
    {
      id: "changes-without-signal",
      title: "Mudanças feitas sem sinal",
      summary: "O que você muda sem sinal espera no seu dispositivo e é enviado sozinho quando o sinal volta.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["mudanças offline", "alterações offline", "aguardando sinal", "enviar agora", "sincronizar", "fila", "pendente", "caixa de saída"],
      related: ["live-mode-offline", "my-notes-and-files", "lead-stage-mode", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Sem sinal você pode continuar trabalhando, no palco e no resto do app. O que você escreve é salvo na hora no dispositivo e enviado assim que o sinal voltar.",
        },
        {
          type: "list",
          title: "O que espera no seu dispositivo",
          items: [
            "As suas próprias notas numa música ([[my-notes-and-files]]).",
            "Uma **Nota para a banda** e sugestões de alteração numa música.",
            "Notas e marcas de ensaio.",
            "A nova ordem da setlist feita pelo líder enquanto vocês tocam.",
            "Músicas e setlists novas criadas no Repertório, e as alterações nas setlists: cada uma mostra **Aguardando envio** na lista até chegar à banda. Arquivos precisam de conexão: **Adicionar música**, abaixo de **Sem o arquivo**, adiciona a música agora e o arquivo depois. Sem sinal, o app não consegue verificar se uma música já está na sua biblioteca, e avisa.",
            "Mudanças numa música (no editor, nas cifras) e mudanças de setlist feitas na página de um show.",
            "Votos em datas de ensaio, uma despesa nova de um show, cancelar ou excluir um show e mudanças no mapa de palco e nos canais: veja [[offline-mode]].",
          ],
        },
        {
          type: "list",
          title: "O que você vê",
          items: [
            "Uma barra no alto conta tudo o que espera neste dispositivo, por exemplo **Você está offline · 2 alterações aguardando sinal** (com uma só, **Você está offline · 1 alteração aguardando sinal**). Sem nada esperando, ela diz quando o app foi atualizado pela última vez, por exemplo “Offline · atualizado 19:05”, ou **Offline · você vê a cópia salva** quando não dá para saber. Enquanto você toca, ela não aparece nem some, para nada se mexer: fica por cima da música só se já estava lá ao abrir. Se o sinal cair no meio do show, a tela avisa com a própria etiqueta.",
            "A barra conta essas mudanças junto com shows e ensaios criados ou alterados sem sinal (veja [[offline-mode]]). As mensagens de chat não entram no número: cada mensagem diz **Aguardando conexão** ou **Não enviada** no seu chat.",
            "Uma etiqueta conta só a parte do palco e dos ensaios, por exemplo **2 alterações aguardando sinal**: se uma alteração de show também espera, o número da barra é maior. Na tela da música a etiqueta fica na setlist (toque na faixa), abaixo do título; a própria faixa diz “Offline · …” com a hora em que as músicas foram salvas no dispositivo. Na página do show ou do ensaio ela fica abaixo da setlist, na linha do offline.",
            "Depois que o líder arrasta uma música sem sinal, o status diz **Salvo neste dispositivo** e depois **Salvo** quando chega à setlist da banda.",
            "Quando o sinal volta, a barra diz **Online de novo · enviando 2 alterações**, sem nada para tocar, depois **Online de novo · tudo em dia**, e a etiqueta some. Enquanto o servidor não responde, a etiqueta diz **2 alterações aguardando envio**.",
            "Se algo não sai, a barra diz **Ainda não enviado: 1 alteração**. Toque em **Enviar agora** para tentar de novo na hora (envia os dois tipos), ou no texto para ver a lista. Se você já estava online, a barra aparece depois de meio minuto. Se outra pessoa mudou a mesma coisa nesse meio-tempo, você escolhe: **Excluir mesmo assim** ou **Cancelar mesmo assim** para um show, **Usar o meu** ou **Manter a deles** para uma despesa.",
            "Uma nota, uma sugestão ou uma nova ordem que o servidor recusa fica no celular: a etiqueta diz **1 alteração não foi salva**. Toque nela para ver, com **Copiar** (diz **Copiado**), **Tentar de novo** e **Remover** (diz **Removida** com **Desfazer**).",
            "Uma nova ordem de músicas feita enquanto outra pessoa alterava a setlist (também se você toca em Sair logo depois de mover) diz “Sua nova ordem de músicas não foi salva. Alguém alterou a setlist.”: **Usar minha ordem** salva a sua, mantendo depois das suas as músicas que adicionaram; **Manter a deles** descarta a sua.",
            "Uma música ou setlist nova que o servidor recusa mostra **Não salvo** no Repertório: toque nela para ver o que era, com **Copiar**, **Tentar de novo** e **Remover**. Com sinal fraco, uma música ou setlist sem resposta em 4 segundos fica no celular, e a folha de adicionar música sempre pode ser fechada.",
          ],
        },
        {
          type: "list",
          title: "Quando é enviado",
          items: [
            "Assim que o sinal volta, quando você abre o app de novo, e a cada 30 segundos enquanto algo estiver esperando.",
            "Fechar o app mantém o que está esperando. Vai na próxima vez que você abrir o app com sinal.",
            "Se você sair da conta enquanto algo ainda espera, o app pergunta antes: **Enviar agora** envia. Veja [[sign-out]].",
            "Uma nota de ensaio que o servidor recusa não é jogada fora. A tela da música diz **Uma nota não foi salva**, e o texto da nota aparece nas notas do ensaio e em Banda › Você e ajustes › Configurações › Offline e sincronia, com **Copiar** e **Remover**.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Os membros por perto veem a nova ordem do líder na hora por Bluetooth, antes de ela ser salva.",
        },
        { type: "shot", id: "stage-offline-banner", caption: "A tela da música sem sinal: no alto, as alterações aguardando sinal, e a etiqueta que diz de quando é o conteúdo." },
      ],
    },
    {
      id: "stage-mode-on-devices",
      title: "A tela da música em celulares, tablets e dispositivos de duas telas",
      summary: "Como ela se organiza em cada dispositivo e posição.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["horizontal", "ipad", "surface duo", "retorno de chão", "posição laptop", "tela cheia", "barra lateral", "virador de página", "deck", "trilho"],
      related: ["stage-mode", "device-differences"],
      body: [
        {
          type: "devices",
          rows: [
            { devices: ["phone", "phoneLand", "duoClosed"], text: "Uma coluna: a faixa no alto, a música, e **Anterior**, o botão do meio e **Próximo** embaixo. Numa tela estreita, **Anterior** e **Próximo** são só setas. Toque na faixa para ver a setlist e o roteiro." },
            { devices: ["tablet", "web", "duoBook"], text: "Numa tela larga na horizontal e num dispositivo de duas telas aberto como livro, a música ocupa a tela inteira. Uma coluna ao lado da música traz o local, **Setlist** com todas as músicas (a atual destacada, a próxima com **A seguir**), o acorde a tocar agora e o próximo em tamanho grande, o ponto em que a banda está e um mapa das seções da música. Toque numa música da coluna para ir até ela. **Opções** passa para o fim da fileira de baixo." },
            { devices: ["tablet"], text: "Na vertical, um deck acima da música traz um ponto para cada música da setlist, o acorde de agora e o próximo em tamanho grande, o ponto em que a banda está, as seções pelo nome e a entrada da próxima música. A letra fica em duas colunas quando a tela é larga o bastante." },
            { devices: ["duoClosed"], text: "**Abrir o Live** fica na barra lateral; no dia do show, é **Live**, o botão grande embaixo. A própria tela da música esconde a barra." },
            { devices: ["duoLaptop"], text: "Retorno de chão: apoie o dispositivo no chão do palco como um monitor. A música fica na metade em pé. A metade deitada traz o acorde de agora e o próximo, o ponto em que a banda está, o mapa das seções, a entrada da próxima música e os botões. As setas e Page Up/Down também avançam, então pedais Bluetooth de virar página funcionam." },
            { devices: ["web"], text: "A sincronização ao vivo pela internet e a luz do tempo funcionam. Sem sincronização por Bluetooth, e nada é baixado sozinho: um show que você abriu com internet ainda abre para tocar a partir da cópia dele. Uma partitura com mais de 5 MB espera você tocar em **Baixar para offline** na página do show. **Tela cheia** também esconde as barras do próprio navegador, onde o navegador permite." },
          ],
        },
        { type: "p", text: "Uma setlist sem letras nem grades de acordes mantém um layout mais simples em todos os dispositivos: o roteiro e a setlist, com **Tela cheia** e **Sair da tela cheia**. O Voltar do Android e o Esc saem primeiro da tela da música, não do show que está por baixo." },
      ],
    },
  ],

  faq: [
    {
      q: "Os membros podem editar músicas ou setlists?",
      a: "Não. Os membros leem todas as músicas e setlists. Eles sugerem músicas novas e alterações na letra, nos acordes ou nas notas, e um admin revisa. Só os admins editam setlists.",
      roles: ["member"],
    },
    {
      q: "Quem vê as minhas notas numa música?",
      a: "Só você. Nem a banda, nem os admins. Para compartilhar uma, abra-a e toque em Sugerir à banda.",
    },
    {
      q: "Transpus uma música na minha tela. Mudou para todo mundo?",
      a: "Não. Meu tom, na página da música ou enquanto você toca, muda só a sua tela. Para mudar o tom da banda, um admin usa Tom e acordes no editor da música.",
    },
    {
      q: "Por que não consigo importar uma lista de músicas?",
      a: "Importar uma lista vai direto para a biblioteca da banda, então é só para admins. Os membros sugerem músicas uma por uma.",
      roles: ["member"],
    },
    {
      q: "Mudar a setlist de um show muda a setlist salva de onde eu a carreguei?",
      a: "Não. O show ganha uma cópia própria, com o nome do show. A setlist de origem fica como estava.",
      roles: ["admin"],
    },
    {
      q: "A banda recebe uma notificação para cada música que eu movo?",
      a: "Não. Nada é enviado até você salvar. Aí cada pessoa recebe um único push resumindo o que mudou.",
      roles: ["admin"],
    },
    {
      q: "Dá para tocar sem internet?",
      a: "Sim. Os apps de celular e tablet guardam as músicas e setlists da banda, então você as tem mesmo sem sinal; aceite o download uma vez para guardar também suas notas e arquivos dos próximos 7 dias. O celular do líder mantém a banda na mesma música por Bluetooth, com a luz do tempo e a contagem. Na web nada é baixado sozinho e não há sincronização por Bluetooth, mas o que você abriu com internet ainda abre para tocar. Uma partitura com mais de 5 MB espera você tocar em **Baixar para offline** na página do show.",
    },
    {
      q: "O meu celular baixa as setlists sem perguntar?",
      a: "Não. Na primeira vez, uma janela pergunta. Escolha Baixar e as próximas setlists são baixadas sozinhas. Você pode mudar isso quando quiser em Banda › Você e ajustes › Configurações › Offline e sincronia.",
    },
    {
      q: "As setlists no meu celular incluem cachês ou contratos?",
      a: "Não. Só letras, acordes, estruturas, partes vocais, as partituras em PDF da banda e as suas próprias notas e arquivos. Cachês, contratos, orçamentos e as notas dos outros membros nunca vão para o seu celular.",
    },
    {
      q: "Por que algumas linhas da letra estão esmaecidas?",
      a: "Minha parte está ligado: as linhas que você não canta ficam um pouco esmaecidas. Toque em Todos acima da letra para ver todas.",
    },
    {
      q: "Dá para ouvir a luz do tempo?",
      a: "Não. A luz do tempo é só visual: um brilho na borda da tela a cada tempo.",
    },
    {
      q: "Por que o meu celular para de seguir o líder?",
      a: "Espiar outra música (Anterior, Próximo, um deslize ou a setlist) dura 8 segundos: depois a sua tela volta sozinha para a música do líder, ou toque em Voltar já. Se você tocou em Fico aqui ou em Seguindo, fica por conta própria até tocar em Seguir.",
      roles: ["member"],
    },
    {
      q: "O que acontece com uma música sugerida que o admin recusa?",
      a: "Ela é apagada com os arquivos que você anexou, e você recebe um push com o motivo do admin, se ele tiver dado um.",
      roles: ["member"],
    },
    {
      q: "Por que não vejo o fórum do iReal Pro dentro do app na web?",
      a: "O fórum não pode ser mostrado dentro de uma página web, então abre numa janela própria. Copie um link ali e toque em Colar link, ou arraste o link para a caixa.",
    },
    {
      q: "Por que uma música não tem o botão Play enquanto toco?",
      a: "Play é o botão do líder: os membros veem Seguindo no lugar. Para o líder, uma música sem BPM não pode ter contagem, então o botão diz Você conduz: adicione o BPM no editor da música, em Detalhes. As músicas tocadas com playback têm contagem como as outras.",
    },
  ],

  glossary: [
    { term: "Repertório", definition: "A biblioteca de músicas da banda. Todos os membros ativos leem todas as músicas.", see: "repertoire-overview" },
    { term: "Pronta / Aprendendo / Sugerida", definition: "O status de uma música: tocada pela banda, em aprendizado, ou sugerida por um membro e à espera de um admin.", see: "song-menu-actions" },
    { term: "Setlist", definition: "Uma lista ordenada de músicas da banda para um show ou uma ocasião, feita pelos admins.", see: "build-a-setlist" },
    { term: "Set", definition: "Uma parte de uma setlist, por exemplo antes e depois de um intervalo (Set 1, Set 2).", see: "setlists-and-sets" },
    { term: "Setlist salva", definition: "Uma setlist do Repertório com a qual você começa um show; o show ganha uma cópia própria.", see: "setlists-and-sets" },
    { term: "Acordes no texto", definition: "Acordes escritos entre colchetes logo antes da palavra em que caem, como [Am]palavra.", see: "lyrics-and-chords-format" },
    { term: "ChordPro", definition: "Um formato de texto para letras com acordes entre colchetes. O BandWith importa arquivos .cho, .chordpro e .pro.", see: "import-chords-and-lyrics" },
    { term: "LRC", definition: "Um arquivo de letra com um tempo para cada linha. O BandWith importa arquivos .lrc, para as linhas se acenderem sem marcá-las à mão.", see: "import-chords-and-lyrics" },
    { term: "MusicXML", definition: "Um formato de arquivo para partituras. O BandWith lê as cifras e a letra dele.", see: "import-chords-and-lyrics" },
    { term: "Grade do iReal Pro", definition: "Uma grade de acordes compasso por compasso, com forma, tom, estilo e andamento, importada de um link do iReal Pro.", see: "import-from-ireal-pro" },
    { term: "Visualização da música", definition: "Como uma música é mostrada. Na página dela: Letra, Grade ou Partitura, com Acordes ligado ou não. Enquanto você toca: Letra, Letra e acordes, Grade de acordes, Partitura ou Acordes grandes. Lembrada por dispositivo.", see: "read-a-song" },
    { term: "Grade de acordes", definition: "Só os acordes: as seções da música com os acordes em caixas, ou a grade do iReal compasso por compasso.", see: "read-a-song" },
    { term: "Acordes grandes", definition: "Uma visualização da música enquanto você toca: só o acorde a tocar agora e o próximo, bem grandes.", see: "stage-mode" },
    { term: "Transpor para a banda", definition: "Mudar o tom, a grade e os acordes de uma música para todos, pelo editor da música, em Tom e acordes.", see: "transpose-and-tempo" },
    { term: "Minhas notas", definition: "Notas e arquivos privados numa música da banda, visíveis só para você.", see: "my-notes-and-files" },
    { term: "Sugestão", definition: "A proposta de um membro: uma música nova, uma correção de letra ou de acordes, ou uma nota para a banda.", see: "review-song-suggestions" },
    { term: "Live", definition: "A tela preta para tocar no show (num ensaio a mesma tela abre com **Ensaiar**): a música atual, a setlist e, no dia do show, o roteiro.", see: "stage-mode" },
    { term: "Líder", definition: "Enquanto se toca, o admin da banda cujas mudanças de música e de ordem chegam a todos os membros.", see: "lead-stage-mode" },
    { term: "Seguindo", definition: "O estado de um membro enquanto se toca: a tela fica na música e no ponto do líder. Depois de espiar outra música, Voltar já ou Seguir a traz de volta.", see: "follow-in-stage-mode" },
    { term: "Luz do tempo", definition: "O metrônomo visual do palco: um brilho a cada tempo, sincronizado entre os celulares.", see: "stage-click" },
    { term: "Roteiro", definition: "Os horários de Montagem, Passagem de som, Show e Fim, acima da setlist no Live.", see: "stage-mode" },
    { term: "Retorno de chão", definition: "A tela da música num dispositivo de duas telas dobrado como notebook: a música na metade em pé; os acordes, as seções e os botões na metade deitada.", see: "stage-mode-on-devices" },
    { term: "Setlist offline", definition: "A cópia da setlist de um show ou ensaio guardada no seu celular para quando não há sinal: letras, acordes, partes vocais e as suas próprias notas.", see: "live-mode-offline" },
    { term: "Parte vocal", definition: "Quem canta uma linha ou algumas palavras: Voz principal, Segunda voz, Coro, Todos ou Falado, cada uma com o seu visual.", see: "voice-parts" },
    { term: "Minha parte", definition: "A escolha acima da letra de uma música que deixa bem visíveis as linhas que você canta e esmaece um pouco as outras. Todos mostra todas as linhas iguais. Fica guardada em cada dispositivo.", see: "highlight-my-part" },
    { term: "Contagem", definition: "Os números em cada celular, no andamento e no compasso da música, antes de a banda entrar: 1 2 3 4 em 4/4.", see: "count-in" },
    { term: "Destaque em movimento", definition: "Enquanto você toca, o acorde a tocar agora e a linha que está sendo cantada acendem no tempo do líder. Começa ligado; cada dispositivo pode escondê-lo em Opções.", see: "follow-the-tempo" },
  ],
};

export default music;
