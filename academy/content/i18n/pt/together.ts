import type { AreaText } from '../../types';

const together: AreaText = {
  area: {
    id: "together",
    title: "Ensaios, enquetes e chat",
    intro: "Agende ensaios, encontre uma data em que a banda toda pode e converse nos chats da banda, dos eventos e particulares.",
    icon: "chat",
  },

  articles: [
    // ───────────────────────────── Ensaios ─────────────────────────────
    {
      id: "create-a-rehearsal",
      title: "Criar um ensaio",
      summary: "Agende um ensaio direto: quem vem, quando, onde, quanto custa e no que trabalhar.",
      roles: ["admin"],
      kind: "task",
      keywords: ["novo ensaio", "agendar ensaio", "marcar ensaio", "ensaio da banda", "sessão"],
      related: ["rehearsal-songs-and-prep-tasks", "create-a-rehearsal-poll", "propose-a-rehearsal", "recurring-rehearsals", "rehearsal-drafts"],
      body: [
        {
          type: "p",
          text: "Os admins agendam um ensaio direto quando já sabem a data. Se antes você quiser descobrir quando as pessoas estão livres, faça uma enquete de disponibilidade: veja [[create-a-rehearsal-poll]].",
        },
        {
          type: "steps",
          title: "No celular",
          items: [
            "Toque em **Criar** (o botão + na barra de baixo) e escolha **Novo ensaio**. Você também pode abrir o **Calendário**, tocar num dia vazio e escolher **Ensaio**.",
            "O assistente pergunta na mesma ordem de um show novo: **O quê**, **Quando e onde**, **Quem e cachês** e depois **Revisar e criar**.",
            "Em **O quê**, deixe **Modo de agendamento** em **Agendar já**.",
            "Se quiser, digite um **Título do ensaio (opcional)**. Sem título, o ensaio recebe o nome do tipo de sessão, por exemplo “Ensaio · Banda completa”.",
            "Escolha um **Tipo de sessão**: **Banda completa**, **Vozes**, **Ritmo**, **Acústico** ou **Outro**. Vozes, Ritmo e Acústico já selecionam os membros com o instrumento correspondente; Outro abre o elenco completo. Toque em **Próximo**.",
            "Em **Quando e onde**, em **Buscar local ou estúdio…**, digite o lugar ou toque num dos lugares onde a banda ensaiou ultimamente. Toque em **Ainda não reservado** se você ainda não reservou uma sala.",
            "Defina a **Data do ensaio**, o **Início** e o **Fim**.",
            "Escolha uma **Recorrência**: **Uma vez**, **Semanal**, **Quinzenal** ou **Mensal**. Toque em **Próximo**.",
            "Em **Quem e cachês**, confira o **Elenco**. Toque num membro para adicioná-lo ou removê-lo, ou toque em **Selecionar todos**. Se ninguém se encaixa na sessão (ninguém canta para Vozes, por exemplo), ninguém é escolhido e o elenco diz isso: escolha as pessoas uma a uma.",
            "Em **Custo do local**, escolha **Grátis** ou **Pago**. Para uma sala paga, informe o **Custo total do estúdio**: o cartão mostra o valor **Por pessoa**. Toque em **Próximo**.",
            "Em **Revisar e criar**, se quiser, adicione músicas e tarefas de preparação (veja [[rehearsal-songs-and-prep-tasks]]).",
            "Por último vem o resumo. Toque em **Elenco** ou **Data e estúdio** para voltar e mudar alguma coisa.",
            "Acima do botão, uma linha diz quantos membros recebem uma notificação. Toque em **Criar ensaio**.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "**Próximo**, na segunda etapa, fica desativado até o ensaio ter um lugar e uma data, e uma linha abaixo do lugar avisa isso. Escolha **Ainda não reservado** se você ainda não reservou uma sala: a página do ensaio pede o lugar depois.",
        },
        {
          type: "note",
          tone: "tip",
          text: "Sem conexão, o ensaio fica guardado no seu dispositivo (“Salvo offline · Sincroniza quando conectar”) e é enviado quando você volta a ficar online.",
        },
        {
          type: "p",
          text: "Cada membro do elenco recebe uma notificação “Novo ensaio” e um push, e o ensaio aparece no calendário dele com um cartão **Você vem?** (veja [[answer-a-rehearsal-invite]]). Você fica marcado como presente, a menos que tenha se tirado do elenco: você continua gerenciando o ensaio.",
        },
        {
          type: "devices",
          rows: [
            {
              devices: ["tablet"],
              text: "No tablet, o assistente é uma tela só com quatro cartões: **Sessão**, **Data e hora**, **Local e custo** e **Foco, nota e tarefas**, mais uma **Prévia ao vivo** “Como a banda vê”. A faixa de datas mostra os **Próximos 7 dias** com quantos membros estão livres em cada dia, **Dos calendários da banda**. Você também pode escrever um **Objetivo / notas (opcional)** para a banda. Toque em **Agendar ensaio** quando o contador de cartões estiver completo.",
            },
            {
              devices: ["duoClosed", "duoBook", "duoLaptop", "duoLand"],
              text: "Num celular de duas telas, é usado o assistente de celular. Os botões de fechar e voltar passam para a barra lateral quando ela aparece.",
            },
          ],
        },
        { type: "shot", id: "shot-rehearsal-wizard", caption: "Etapa 1 do assistente de ensaio: o tipo de sessão." },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Cria, edita e exclui ensaios." },
            { role: "member", text: "Não pode criar ensaios. O mesmo menu **Criar** mostra **Propor ensaio** no lugar: veja [[propose-a-rehearsal]]." },
            { role: "deputy", text: "Os substitutos não são membros da banda e nunca veem o assistente de ensaio. Os reservados para um show são convidados de lá: **Para um show (opcional)** e **Substitutos**." },
          ],
        },
      ],
    },
    {
      id: "rehearsal-songs-and-prep-tasks",
      title: "Adicionar músicas e tarefas de preparação a um ensaio",
      summary: "Escolha as músicas a trabalhar e o que as pessoas devem preparar antes do ensaio.",
      roles: ["admin"],
      kind: "task",
      keywords: ["músicas em foco", "setlist do ensaio", "tarefas", "a fazer", "preparar", "levar"],
      related: ["create-a-rehearsal", "edit-a-rehearsal", "the-rehearsal-page", "todo-and-task-templates"],
      body: [
        {
          type: "p",
          text: "As músicas e as tarefas são adicionadas na última etapa do assistente (**Revisar e criar**) ou depois, em [[edit-a-rehearsal]]. As músicas viram a setlist do ensaio, que os membros veem como **MÚSICAS EM FOCO** na página do ensaio.",
        },
        {
          type: "steps",
          title: "Músicas",
          items: [
            "No cartão **Setlist**, toque em **Adicionar músicas** e escolha músicas do seu repertório.",
            "Ou toque em **Modelo de setlist** para partir de uma das setlists salvas da banda. No editor de setlist, você pode buscar na biblioteca, adicionar uma música à mão (**Nova música** abre a mesma janela de **Adicionar música**: **Título da música \\***, **Artista original**, tom, BPM e duração) e tocar em **Pronto**. Numa setlist nova, o **Nome da setlist** começa vazio, com “Novo setlist” em cinza: toque em :check: à direita do campo para usá-lo, ou digite o seu.",
            "Para remover uma música, toque no X ao lado dela em **Músicas selecionadas**.",
          ],
        },
        {
          type: "steps",
          title: "Tarefas de preparação",
          items: [
            "No cartão **Tarefas de preparação**, escreva em **Adicionar uma tarefa** e toque em **+**, ou toque numa lista em **Ou use uma lista**. No celular há também sugestões de **Adição rápida**, como **Levar as cifras** ou **Gravar áudio**.",
            "Abaixo da que você acabou de adicionar, escolha **Quem** faz e **Quando**. Os dois podem ficar vazios.",
            "Toque na seta de uma tarefa para mudá-la ou removê-la.",
          ],
        },
        {
          type: "p",
          text: "Num ensaio agendado, as tarefas são escritas direto na página dele, em **TAREFAS**: ficam salvas à medida que você as adiciona. Veja [[event-tasks]].",
        },
        {
          type: "note",
          tone: "privacy",
          text: "Só os admins escolhem e mudam a setlist do ensaio. Os membros podem abri-la por **MÚSICAS EM FOCO**, mas não podem editá-la.",
        },
      ],
    },
    {
      id: "edit-a-rehearsal",
      title: "Editar um ensaio",
      summary: "Mude a data, os horários, a sala, o elenco, o custo, as músicas em foco, as notas ou as tarefas de um ensaio agendado, direto na página dele.",
      roles: ["admin"],
      kind: "task",
      keywords: ["mudar ensaio", "remarcar ensaio", "reagendar", "atualizar ensaio"],
      related: ["create-a-rehearsal", "delete-a-rehearsal", "rehearsal-and-chat-notifications"],
      body: [
        {
          type: "steps",
          items: [
            "Abra o ensaio pelo **Calendário** ou pela tela Início.",
            "Toque no que você quer mudar: **Opções** (…) → **Editar título, data e horários** os quadros **INÍCIO**, **FIM** e **DURAÇÃO**, o lápis ao lado do local, ou **EDITAR** ao lado de **PRESENÇA**, **MÚSICAS EM FOCO**, **NOTAS PARA A BANDA** ou **CUSTO DO ESTÚDIO**. As tarefas são escritas direto na página, em **TAREFAS**.",
            "Abre um painel só com essa parte. **Título, data e horários** também tem **Recorrência**; **Elenco** tem **Selecionar todos**.",
            "Toque em **Salvar**. O botão fica desativado até algo mudar.",
          ],
        },
        {
          type: "p",
          text: "Fechar o painel com **Cancelar**, :x:, Voltar ou deslizando para baixo deixa o ensaio como estava. Se você mudou algo, antes aparece **Salvar as alterações?** (na formação, **Salvar a formação?**): **Salvar**, **Descartar** ou **Continuar editando**. Abrir outra parte do ensaio pergunta o mesmo. As músicas em foco são salvas com **Salvar** no painel da setlist.",
        },
        {
          type: "list",
          title: "Quem é avisado",
          items: [
            "Uma nova data ou horário de início pergunta de novo: quem disse sim volta a «sem resposta» e recebe “Ensaio remarcado” com a pergunta. Quem recusou só recebe a nova data.",
            "Um ensaio que se repete tem uma só resposta por membro para toda a série: mover a série (outro dia ou horário de início) pergunta de novo a todos; mover **Só esta data** pergunta de novo só para essa data, e a série mantém as respostas.",
            "Um novo horário de término ou um novo lugar enviam uma notificação “Ensaio atualizado” e um push às pessoas do ensaio.",
            "Os membros que você adiciona ao elenco recebem o convite “Novo ensaio”.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Ensaios passados são editados do mesmo jeito, também no tablet. Os membros veem a página sem lápis e sem **EDITAR**.",
        },
      ],
    },
    {
      id: "delete-a-rehearsal",
      title: "Excluir (cancelar) um ensaio",
      summary: "Tire um ensaio do calendário; todos os participantes são avisados.",
      roles: ["admin"],
      kind: "task",
      keywords: ["cancelar ensaio", "excluir ensaio", "remover ensaio"],
      related: ["edit-a-rehearsal", "recurring-rehearsals"],
      body: [
        {
          type: "steps",
          items: [
            "Abra o ensaio.",
            "Toque em **Opções** (o botão … no alto) e depois em **Excluir este ensaio**.",
            "Toque em **Sim, excluir**, ou em **Cancelar** para mantê-lo. Um ensaio que se repete pergunta, em vez disso, quais datas: **Excluir esta data** remove só a data que você abriu, **Excluir toda a série** remove todas as datas com as notas delas. Os substitutos sem conta convidados para essa data que não recebem um email sobre isso aparecem na hora numa lista, com a mensagem pronta para enviar.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "A exclusão de um ensaio ou de uma série inteira não pode ser desfeita. Uma única data excluída pode voltar: um admin abre a série e toca em **RESTAURAR** ao lado dela, em **Datas excluídas**. Os substitutos que sabiam que não ia acontecer são então avisados de que está de pé de novo, ou aparecem na lista com a mensagem pronta.",
        },
        {
          type: "p",
          text: "Os membros do ensaio recebem uma notificação “Ensaio cancelado” e um push. Se o abrirem por uma notificação antiga, veem **Ensaio cancelado** e um aviso de que um admin o removeu.",
        },
      ],
    },
    {
      id: "rehearsal-drafts",
      title: "Salvar um ensaio como rascunho",
      summary: "Saia do assistente no meio do caminho e termine o ensaio depois.",
      roles: ["admin"],
      kind: "task",
      keywords: ["rascunho", "inacabado", "salvar para depois"],
      related: ["create-a-rehearsal"],
      body: [
        {
          type: "steps",
          items: [
            "No assistente, depois de digitar alguma coisa, toque em **Cancelar** ou no botão de fechar.",
            "Em **Salvar este ensaio como rascunho?**, toque em **Salvar rascunho**. **Descartar** joga fora, :x: (**Continuar editando**) volta ao assistente.",
            "Para terminar, abra o rascunho em Rascunhos na tela Início ou pelo dia dele no calendário.",
            "Para jogar fora um rascunho que você reabriu, feche o assistente e toque em **Excluir rascunho**.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Só você vê os seus rascunhos. Os membros não recebem nada até você criar o ensaio.",
        },
        {
          type: "p",
          text: "Se não der para salvar, o assistente continua aberto e o ensaio também fica guardado como rascunho, então nada do que você digitou se perde.",
        },
        {
          type: "devices",
          rows: [{ devices: ["tablet"], text: "No tablet, a tela de criação única tem o próprio botão de salvar como rascunho no cabeçalho." }],
        },
      ],
    },
    {
      id: "recurring-rehearsals",
      title: "Ensaios recorrentes",
      summary: "Como aparecem e funcionam os ensaios semanais, quinzenais e mensais.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["ensaio semanal", "repetir", "toda semana", "série", "quinzenal", "mensal"],
      related: ["create-a-rehearsal", "delete-a-rehearsal", "answer-a-rehearsal-invite"],
      body: [
        {
          type: "p",
          text: "Quando você define uma **Recorrência** diferente de **Uma vez**, o BandWith salva um único ensaio com uma regra de repetição. A lista **Próximos** mostra a série uma vez só: um cartão com :refresh: e a frequência, a data **PRÓXIMA** em destaque e as duas seguintes. Uma data movida sozinha (**MOVIDA PARA …**) ou cancelada (**DATA CANCELADA**) tem seu próprio cartão. O Início mostra só a próxima data. A grade do mês mostra todas as datas, até dois anos à frente: a próxima na cor dos ensaios, as seguintes contornadas com :refresh: (**repetição** na legenda). Na página do ensaio, **PRÓXIMAS DATAS** lista as próximas 8 (**VER MAIS** para o resto); toque numa data para abri-la. Os admins tocam ⋯ numa data para **Mover esta data** ou **Cancelar esta data** sozinha, ou tocam **EDITAR TODA A SÉRIE**. Em **Recorrência**, **Termina** diz quando a série para: **Nunca**, **Numa data** ou **Após…** um número de vezes. Uma série nova termina após 3 meses, e a linha abaixo diz o que isso dá, por exemplo 13 ensaios · TODA TERÇA · 22 dez – 16 mar. Duas semanas antes do fim, os admins veem «Esta série termina em …» no Início: **Prolongar** acrescenta 3 meses.",
        },
        {
          type: "table",
          head: ["Recorrência", "O que o ensaio mostra"],
          rows: [
            ["Uma vez", "nenhuma etiqueta de frequência: só ENSAIO"],
            ["Semanal", "TODA {day}, por exemplo TODA TERÇA"],
            ["Quinzenal", "{day} A CADA 2 SEMANAS"],
            ["Mensal", "MENSAL"],
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Todas as datas de uma série compartilham o mesmo ensaio: um elenco, uma resposta por membro, uma setlist. Editar muda todas as datas. Duas coisas podem ser feitas com uma data só: excluí-la (**Excluir esta data**, veja [[delete-a-rehearsal]]) e movê-la: ao mudar a data, **Quais datas mover?** oferece **Só esta data** ou **A série inteira**.",
        },
      ],
    },
    {
      id: "the-rehearsal-page",
      title: "A página do ensaio",
      summary: "O que um ensaio mostra aos admins e aos membros.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["detalhes do ensaio", "presença", "custo do estúdio", "músicas em foco", "Live"],
      related: ["answer-a-rehearsal-invite", "edit-a-rehearsal", "event-and-rehearsal-chats", "rehearsal-songs-and-prep-tasks", "stage-mode"],
      body: [
        {
          type: "p",
          text: "Abra um ensaio pelo **Calendário** ou pela tela Início. A página dele é azul, a cor dos ensaios, e tem estas partes:",
        },
        {
          type: "list",
          items: [
            "**Você vem?**: o cartão de resposta para os membros convidados (veja [[answer-a-rehearsal-invite]]).",
            "**Abrir o Live**, o botão de play no canto superior direito (na barra lateral num aparelho de duas telas), nos ensaios futuros (no dia do ensaio é o botão grande embaixo): as músicas em foco com letra, acordes e a luz do tempo, com o admin guiando. Veja [[stage-mode]].",
            "Blocos de horário: **INÍCIO**, **FIM** e **DURAÇÃO** (quantas horas). O local fica sob o título, com **MAPA**.",
            "**Cabine**, abaixo das músicas em foco (admins): deixe um membro tocar o áudio das músicas e mover a tela de todos só neste ensaio. Veja [[stage-manager]].",
            "**PRESENÇA**: quem foi convidado e o que respondeu.",
            "**MÚSICAS EM FOCO**: até oito músicas, com **+ {count} MAIS** e **SETLIST** para ver a lista completa.",
            "**NOTAS PARA A BANDA**: o objetivo ou a nota do ensaio, quando houver (as notas por música ficam em **NOTAS DO ENSAIO**).",
            "**TAREFAS**: o que preparar, quem faz e quantas estão feitas. Toque numa tarefa para marcá-la.",
            "**CUSTO DO ESTÚDIO**: a sala, as horas, o total e **Dividido entre {count} presentes**, com o valor **CADA**.",
            "No final: **CHAT DO ENSAIO** para os admins e para os membros que responderam que vão. Em **Opções** (…): **Adicionar ao calendário**, mais **Excluir este ensaio** para os admins (que mudam todo o resto com **EDITAR** em cada parte) ou **Desistir deste ensaio** para os membros.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Vê tudo o que está acima, inclusive **CUSTO DO ESTÚDIO**, e pode editar ou excluir o ensaio." },
            { role: "member", text: "Só vê o ensaio quando o admin o incluiu no elenco. Vê horários, sala, presença, músicas em foco, notas e tarefas. A seção do custo do estúdio não aparece para os membros. A opção de sair fica em **Opções**." },
            { role: "deputy", text: "Um substituto reservado para o show vê os ensaios feitos para ele: o convite, uma nova data, hora ou local e o cancelamento, no app ou por e-mail. Se o ensaio se repete, ele vê com que frequência e até quando, e todas as datas vão para o calendário dele. As músicas ficam na página dele; músicas novas chegam aos substitutos no BandWith como notificação, sem e-mail. Responde **Eu vou** ou **Não posso**. Se ele disse não e a data mudar, a banda pode perguntar de novo. Se o show for cancelado, os ensaios dele também são cancelados para ele; quando o show é retomado, ele é consultado de novo sobre os ensaios que ainda vão acontecer antes do show. Os outros ensaios da banda continuam ocultos." },
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "O custo total da sala é dinheiro da banda e fica com os admins. Durante uma enquete, os membros veem só a parte deles (“$12 cada um”).",
        },
      ],
    },
    {
      id: "answer-a-rehearsal-invite",
      title: "Responder a um convite de ensaio ou desistir",
      summary: "Diga ao admin se você vem, mude a sua resposta ou desista depois.",
      roles: ["member"],
      kind: "task",
      keywords: ["rsvp", "vou", "não posso", "recusar ensaio", "desistir"],
      related: ["the-rehearsal-page", "rehearsal-and-chat-notifications"],
      body: [
        {
          type: "steps",
          title: "Responder",
          items: [
            "Abra o ensaio pela notificação “Novo ensaio” ou pelo **Calendário**.",
            "No cartão **Você vem?**, toque em **VOU** ou **NÃO POSSO**. O cartão diz até quando responder (“Responda até … para o admin confirmar a sala.”).",
            "Para mudar depois, toque em **Trocar** no cartão **Sua resposta** e escolha de novo. Se o app disser que os admins ainda não foram avisados, a sua resposta está salva: toque em **Tentar de novo** para enviar o aviso.",
            "Se antes você respondeu talvez, o cartão diz “Sua resposta era Talvez. Escolha VOU ou NÃO POSSO.”: escolha uma.",
          ],
        },
        {
          type: "steps",
          title: "Desistir",
          items: [
            "Abra o ensaio e toque em **Opções** (o botão … no alto).",
            "Toque em **Desistir deste ensaio**.",
            "Em **Desistir?**, toque em **Confirmar**. Os admins da banda são avisados.",
          ],
        },
        { type: "note", tone: "tip", text: "Depois de responder **NÃO POSSO** ou de desistir, a data continua no seu Calendário, em cinza, com **Você não pode ir**. Se no fim você puder ir, toque ali em **Posso ir**: os admins da banda são avisados." },
        {
          type: "devices",
          rows: [{ devices: ["duoClosed", "duoBook", "duoLand"], text: "Num celular de duas telas, **Opções** fica na barra lateral com as outras ações do cabeçalho." }],
        },
      ],
    },
    {
      id: "propose-a-rehearsal",
      title: "Propor um ensaio (membros)",
      summary: "Peça ao admin um ensaio sobre um tema, com os dias que são bons para você.",
      roles: ["member"],
      kind: "task",
      keywords: ["pedir ensaio", "sugerir ensaio", "proposta de membro", "solicitar ensaio"],
      related: ["handle-a-rehearsal-proposal", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          items: [
            "Toque em **Criar** (o + na barra de baixo) e escolha **Propor ensaio**. Com o **Calendário** vazio, você também pode tocar em **Propor ensaio**.",
            "Se você está em várias bandas, escolha a banda em **Escolha a banda**.",
            "Digite um **Tema**, por exemplo “Treinar as transições da nova setlist”. Ele é obrigatório.",
            "Se quiser, toque nos **Dias preferidos (opcional)** que são bons para você.",
            "Se quiser, adicione **Notas ou músicas (opcional)**.",
            "Toque em **Enviar ao admin**.",
          ],
        },
        {
          type: "p",
          text: "Os admins da banda recebem uma notificação “Nova proposta de ensaio” e um push. No **Calendário**, a proposta aparece como **Sua proposta de ensaio** com **Aguarda admin** e **Aberta até** o seu último dia: o último dos seus dias preferidos na semana seguinte, ou 7 dias se você não escolheu nenhum. Ela fica até um admin transformá-la em enquete ou recusá-la, ou até esse dia passar: aí sai de todas as listas. Se o aviso não pôde sair, o app diz: **Enviar de novo** envia de novo, sem criar outra proposta.",
        },
        {
          type: "note",
          tone: "warning",
          text: "Você pode enviar uma proposta a cada 7 dias por banda. Depois de usá-la, a tela mostra **Limite semanal atingido** e a data da **Próxima proposta disponível**. O limite também é verificado pelo servidor.",
        },
        {
          type: "list",
          title: "Casos especiais",
          items: [
            "Ainda sem banda: você vê **Banda necessária**, com **Criar uma banda**.",
            "Se um admin recusar a sua proposta, você recebe “Proposta de ensaio recusada” (notificação e push), com o motivo se ele informou um, e ela sai da sua lista.",
            "Mudou de ideia? Toque em **Retirar** na sua proposta e depois em **Retirar** de novo em “Retirar sua proposta?”. Os admins deixam de vê-la.",
          ],
        },
        { type: "roles", rows: [{ role: "admin", text: "Os admins não propõem: eles criam direto o ensaio ou uma enquete. Veja [[create-a-rehearsal]]." }] },
      ],
    },
    {
      id: "handle-a-rehearsal-proposal",
      title: "Responder à proposta de ensaio de um membro",
      summary: "Transforme a proposta de um membro numa enquete de disponibilidade ou recuse-a.",
      roles: ["admin"],
      kind: "task",
      keywords: ["proposta", "criar enquete", "recusar proposta", "descartar proposta", "pedido de membro"],
      related: ["propose-a-rehearsal", "create-a-rehearsal-poll"],
      body: [
        {
          type: "steps",
          items: [
            "Encontre a proposta na tela Início, em **Sua vez** (**Proposta de ensaio**), ou no **Calendário**, em **Organização de ensaios**. O cartão dela no Calendário mostra **Proposta de ensaio de um membro**, **Proposta de**, os **Dias preferidos** e a nota. Você também pode abri-la pela notificação “Nova proposta de ensaio”.",
            "Toque no cartão da proposta, ou no seu botão **Criar enquete** (na janela da notificação: **Criar enquete a partir da proposta**). O criador de enquetes abre com o tema como título, a nota e os dias preferidos já selecionados.",
            "Adicione horários e publique como em [[create-a-rehearsal-poll]].",
            "Ou toque em **Recusar** para fechar a proposta sem enquete. Em **Recusar esta proposta?**, digite se quiser um **Motivo (opcional, … vai ver)** e toque em **Recusar**. O membro que a fez recebe “Proposta de ensaio recusada” (notificação e push) com o seu motivo.",
            "Se você não fizer nada, a proposta sai da lista depois do dia mostrado em **Aberta até**.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "A proposta de um membro não traz músicas, lugar nem custo. Adicione isso no criador antes de publicar.",
        },
      ],
    },

    // ───────────────────────────── Enquetes ─────────────────────────────
    {
      id: "create-a-rehearsal-poll",
      title: "Criar uma enquete de disponibilidade",
      summary: "Ofereça à banda algumas datas e deixe os membros votarem nas que dão certo.",
      roles: ["admin"],
      kind: "task",
      keywords: ["enquete", "votar", "disponibilidade", "encontrar uma data", "doodle", "enquete de datas"],
      related: ["poll-who-votes-and-deadline", "vote-in-a-rehearsal-poll", "lock-in-a-poll-date", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          title: "No celular",
          items: [
            "Toque em **Criar**, escolha **Novo ensaio** e mude o **Modo de agendamento** para **Enquete**. Abre o criador de **Enquete de disponibilidade**.",
            "Digite um **Título da enquete**: o campo começa vazio e mostra em cinza um título sugerido, e o :check: à direita dele usa esse título. Se ficar vazio, a enquete recebe o título sugerido. Se quiser, acrescente um **Objetivo / notas (opcional)**.",
            "Em **Quem vota**, toque num membro para deixá-lo de fora. Você sempre vota. Se o ensaio é para um show, escolha-o em **Para um show (opcional)**: os substitutos reservados também recebem o pedido de datas.",
            "Em **Local, custo e músicas**, preencha **Local / estúdio** (digite algumas letras e escolha uma sugestão, ou mantenha o que digitou), o **Custo da sala** (a **Divisão** mostra a parte de cada um) e as **Músicas em foco** (toque em **Adicionar**).",
            "Adicione datas. Com **Dias de uma semana**, escolha **Esta semana** ou **Próxima semana**: os dias de segunda a quinta que ainda não passaram começam escolhidos (se restarem menos de dois, abre na próxima semana). Mude os dias em **Incluir dias**, defina **Início** e **Fim** e toque em **Adicionar os dias escolhidos à enquete**. Cada dia mostra quantos membros estão livres. Com **Uma data**, escolha uma **Data proposta**, **Início** e **Fim** e toque em **Adicionar horário à enquete**.",
            "Confira os **Horários propostos**. Remova um com **Remover horário** ou toque em **Limpar tudo**.",
            "Se quiser, defina **Votar até**: um dia e um horário (veja [[poll-who-votes-and-deadline]]). O :x: ao lado do dia remove o prazo.",
            "Acima de **Publicar enquete**, uma linha diz quantos membros recebem uma notificação para votar. Toque em **Publicar enquete**. Se nenhum horário foi adicionado ainda, os dias escolhidos são oferecidos: a lista vazia diz quais.",
          ],
        },
        {
          type: "p",
          text: "Cada membro chamado a votar recebe uma notificação “Vote nos horários do ensaio” e um push. A enquete aparece na tela Início, em **Sua vez**, como **Escolha a data do ensaio**, e no **Calendário**, em **Organização de ensaios**, como **Enquete · Ativa**.",
        },
        {
          type: "p",
          text: "Começou em **Novo ensaio**? A enquete mantém o que você definiu lá: o título, o local, as notas, o dia e os horários (como primeira data), as pessoas escolhidas, as músicas e o custo da sala. **Já definido** no alto lista tudo isso. Mudou de ideia? **Voltar** (em cima ou embaixo, ou o botão Voltar do celular) retorna ao formulário do ensaio com tudo isso, e com as tarefas, a recorrência e o tipo de sessão que você tinha definido. **Fechar** sai da enquete. Se você mudou algo, o app pergunta antes (Voltar também pergunta se seriam perdidas outras datas além da primeira): **Descartar esta enquete?** Toque em **Continuar editando** ou **Descartar**. Sem mudanças, ela simplesmente fecha. Enquetes não têm rascunhos.",
        },
        {
          type: "list",
          title: "O que impede a publicação",
          items: [
            "Sem horário: “Adicione pelo menos um horário para os membros votarem.”",
            "Um prazo de votação depois do primeiro horário: “Escolha um dia antes do primeiro horário”.",
            "Adicionar o mesmo dia e horário de início duas vezes: “Esse horário já foi adicionado.”",
          ],
        },
        { type: "p", text: "Se o aviso não pôde sair, o app diz: **Enviar de novo** envia de novo, sem criar outra enquete." },
        {
          type: "devices",
          rows: [
            {
              devices: ["tablet"],
              text: "No tablet, a enquete é uma tela de criação única, **Novo ensaio** com “Enquete · os membros votam nas datas”. Cartões: **Sessão e elenco**, **Horários propostos** (uma faixa da semana colorida conforme quantos membros estão livres; toque num dia para adicioná-lo com os horários escolhidos), **Local, custo e músicas** e **Prazo de votação e nota**. Uma **Prévia ao vivo** mostra os horários “Como os membros votam”, com a **Favorita**.",
            },
          ],
        },
        { type: "shot", id: "shot-poll-builder", caption: "O criador de enquetes de disponibilidade." },
        {
          type: "note",
          tone: "privacy",
          text: "Os números de livres vêm dos calendários de todos, mas só aparece o número (“4 de 5 livres”), nunca quem está ocupado ou por quê. **Quem está livre** no Calendário mostra só os dias que os membros marcaram como ocupados e as datas da banda.",
        },
      ],
    },
    {
      id: "poll-who-votes-and-deadline",
      title: "Quem vota e o prazo de votação",
      summary: "Limite uma enquete a alguns membros e diga até quando eles devem responder.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["lista de convidados", "convidados", "prazo", "votar até", "quem vota"],
      related: ["create-a-rehearsal-poll", "vote-in-a-rehearsal-poll"],
      body: [
        {
          type: "p",
          text: "Por padrão, todos os membros ativos são chamados a votar. Quando você deixa alguém de fora em **Quem vota**, a enquete passa a ter uma lista de convidados.",
        },
        {
          type: "list",
          items: [
            "Só os membros convidados recebem a enquete e podem votar. Os membros que você deixa de fora não a recebem e não conseguem abri-la: o servidor não a mostra a eles.",
            "Os admins da banda sempre veem a enquete. Um admin que não está na lista a abre só para leitura, marcada como **Não convidado**. O admin que a publica está sempre na lista.",
            "Quando você fixa uma data, só os membros convidados entram no ensaio: você também, se foi convidado ou votou. De qualquer forma, quem gerencia é você.",
            "A parte do custo da sala é dividida pelo número de pessoas chamadas a votar.",
          ],
        },
        {
          type: "p",
          text: "**Votar até** é um dia entre hoje e o primeiro horário proposto, mais um horário (18:00, se você não mudar). Os membros veem “Vote até sex., 11 de dez., 18:00” na enquete.",
        },
        {
          type: "note",
          tone: "warning",
          text: "No horário do prazo, a votação fecha: a enquete mostra **Votação encerrada** e “A votação foi encerrada. Um admin vai fixar uma data.” O servidor recusa votos posteriores. Os admins ainda podem fixar uma data.",
        },
      ],
    },
    {
      id: "vote-in-a-rehearsal-poll",
      title: "Votar numa enquete de disponibilidade",
      summary: "Toque nas datas em que você pode ou diga que nenhuma dá.",
      roles: ["member", "admin"],
      kind: "task",
      keywords: ["votar", "disponibilidade", "escolher datas", "nenhuma dá", "enquete"],
      related: ["poll-who-votes-and-deadline", "lock-in-a-poll-date", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          title: "Pelo cartão da enquete",
          items: [
            "Na tela Início, em **Sua vez**, toque em **Escolha a data do ensaio** (ou no botão **Votar**); ou encontre o cartão **Enquete · Ativa** no **Calendário** e toque em **Vote já**: a votação abre. Depois que você respondeu, um selo indica **Votou** ou **Nenhuma dá**.",
            "Toque em cada data em que você pode. Toque de novo para retirar o voto. Você pode escolher várias datas.",
            "Toque em **Detalhes** para ver cada data com “{count}/{total} disponíveis”, a **Favorita** e quem votou. Depois que você vota, os detalhes fecham sozinhos (“Fecha em …s”); toque em **Manter aberto** para impedir isso.",
            "Se você votou e afinal nenhuma data dá, toque em **Nenhuma dá** nos detalhes.",
          ],
        },
        {
          type: "steps",
          title: "Pela notificação",
          items: [
            "Toque no push “Vote nos horários do ensaio” ou na notificação no sino e toque em **Vote já**.",
            "Em **Disponibilidade para o ensaio**, sob **Escolha as datas em que você pode**, toque nas datas que dão para você.",
            "Toque em **Pronto**. Se nenhuma das datas der, toque em **Nenhuma dá**.",
          ],
        },
        {
          type: "p",
          text: "**Nenhuma dá** apaga os seus votos e avisa o admin que nenhuma data serve para você: os admins veem “Nenhuma data funciona para …”. Se depois você votar numa data, essa resposta é substituída. Se não for possível enviar, seus votos ficam como estavam: “Não enviado. Seus votos continuam aqui.” com **Tentar de novo**.",
        },
        {
          type: "list",
          title: "O que você vê ao votar",
          items: [
            "Se o ensaio se repete, como: por exemplo “Repete toda semana até 16 de mar.”. Seu voto vale só para a primeira data.",
            "O lugar e a sua parte da sala (“Blackbox Studios · $12 cada um”) e as músicas em foco.",
            "“{answered} de {total} responderam” e o prazo de votação, quando houver.",
            "Em **Respostas**, quem votou em qual data, assim que alguém tiver votado.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Os votos se atualizam ao vivo para todos. Sem sinal, seu voto fica no aparelho (**Salvo neste dispositivo, enviado quando você voltar a ficar online.**) e é enviado quando a conexão volta. Se a votação fechou nesse meio-tempo, ele não conta e o app avisa.",
        },
        { type: "shot", id: "shot-poll-card", caption: "Uma enquete ativa, com as datas e os detalhes." },
        {
          type: "devices",
          rows: [
            {
              devices: ["duoLaptop"],
              text: "Na posição Laptop, a janela de votação mostra membros e dias na tela de cima e as suas datas, com **Fixar {day}** / **Fixe uma data** e **Pronto**, na tela de baixo.",
            },
          ],
        },
      ],
    },
    {
      id: "lock-in-a-poll-date",
      title: "Fixar uma data e criar o ensaio",
      summary: "Escolha a data vencedora de uma enquete; o BandWith cria o ensaio e avisa a banda.",
      roles: ["admin"],
      kind: "task",
      keywords: ["finalizar enquete", "confirmar data", "fechar enquete", "fixar", "vencedora"],
      related: ["vote-in-a-rehearsal-poll", "the-rehearsal-page", "answer-a-rehearsal-invite"],
      body: [
        {
          type: "steps",
          items: [
            "No cartão da enquete, toque em **Detalhes · Fixar**. Na janela da notificação, procure em **Respostas · Fixe uma data**.",
            "Ao lado da data que você quer (muitas vezes a **Favorita**), toque em **Fixar**.",
            "Confira o **Local do ensaio**. Ele começa com o lugar definido na enquete ou vazio: se ficar vazio, o local do ensaio fica a definir e a página dele pede o local depois.",
            "Toque em **Confirmar ensaio**. A linha abaixo diz quantos membros convidados recebem o ensaio no calendário.",
          ],
        },
        {
          type: "list",
          title: "O que acontece",
          items: [
            "É criado um ensaio confirmado nessa data e horário, com o título, o lugar e a nota da enquete.",
            "O custo da sala vira o custo do estúdio do ensaio, e as músicas em foco viram a setlist dele. Se as músicas não puderam ser salvas, a página do ensaio diz quantas faltam, com **Tentar de novo**.",
            "Os membros convidados entram no ensaio. Quem votou na data escolhida já fica marcado como presente e não recebe a pergunta de novo; os outros respondem normalmente ([[answer-a-rehearsal-invite]]). Você fica marcado como presente. Se a enquete era para um show, o ensaio é para esse show e os substitutos reservados são convidados.",
            "Se o ensaio se repete, um voto não é um sim para a série inteira: todos menos você são consultados uma vez para todas as datas, e a notificação diz com que frequência ele se repete e até quando.",
            "A enquete é fechada e sai da tela Início e do Calendário. Todos do ensaio recebem uma notificação “Ensaio confirmado!” e um push.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Se outro admin fixou a enquete um instante antes de você, você vê “Esta enquete já foi confirmada ou encerrada.” e nenhum segundo ensaio é criado.",
        },
      ],
    },
    {
      id: "delete-a-rehearsal-poll",
      title: "Excluir uma enquete",
      summary: "Remova uma enquete com todas as datas e votos.",
      roles: ["admin"],
      kind: "task",
      keywords: ["remover enquete", "cancelar enquete", "enquete cancelada"],
      related: ["create-a-rehearsal-poll", "handle-a-rehearsal-proposal"],
      body: [
        {
          type: "steps",
          items: [
            "Abra **Detalhes · Fixar** da enquete ou abra-a pela notificação.",
            "Toque em **Excluir enquete**.",
            "Em **Excluir a enquete de ensaio?**, toque de novo em **Excluir enquete** ou em **Cancelar**.",
            "Se não for possível excluí-la (sem conexão), nada se perde: “Não excluída. Os votos estão seguros.” As datas e os votos ficam; tente de novo.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "Todas as datas propostas e os votos dos membros são apagados de vez. Não dá para desfazer.",
        },
        {
          type: "p",
          text: "Se a enquete ainda estava aberta, quem votou ou foi chamado a votar recebe um push “Enquete cancelada: {title}”, e a notificação antiga “Vote nos horários do ensaio” sai dos avisos.",
        },
        {
          type: "p",
          text: "Para fechar a proposta de um membro que ainda não tem enquete, use **Recusar** (veja [[handle-a-rehearsal-proposal]]).",
        },
      ],
    },
    {
      id: "rehearsal-polls-explained",
      title: "Como funcionam as propostas e as enquetes",
      summary: "O caminho de um pedido de ensaio, da ideia de um membro até uma data no calendário.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["status da enquete", "status da proposta", "organização de ensaios", "sua vez"],
      related: ["propose-a-rehearsal", "create-a-rehearsal-poll", "vote-in-a-rehearsal-poll", "lock-in-a-poll-date"],
      body: [
        {
          type: "table",
          head: ["Fase", "O que significa", "Quem vê"],
          rows: [
            ["Proposta (**Aguarda admin**)", "Um membro pediu um ensaio.", "O membro que propôs e os admins."],
            ["Enquete (**Enquete · Ativa**)", "Um admin publicou datas para votação.", "Os membros convidados e os admins."],
            ["Confirmado (**Ensaio · Confirmado**)", "Uma data foi fixada; o ensaio está no calendário.", "Todos que estão no ensaio."],
            ["Recusada, expirada ou excluída", "Fechada sem ensaio (uma proposta expira depois do dia em **Aberta até**).", "Ninguém: sai das listas."],
          ],
        },
        {
          type: "p",
          text: "As enquetes em que você ainda precisa votar aparecem na tela Início, em **Sua vez**; os admins também veem ali as propostas enviadas pelos membros. A sua própria proposta não fica na tela Início: procure-a no **Calendário**. Todas as propostas e enquetes abertas ficam no alto do **Calendário**, em **Organização de ensaios ({count})**. No **Calendário**, elas seguem o filtro de banda.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Publica enquetes, transforma propostas em enquetes, fixa datas, recusa e exclui. Qualquer admin da banda pode fazer isso, não só quem publicou." },
            { role: "member", text: "Propõe (uma por semana), vota, responde **Nenhuma dá** e vê quem votou em quê." },
            { role: "deputy", text: "Não participa da votação da banda. Quando uma enquete é para um show, as datas também são pedidas aos substitutos reservados." },
          ],
        },
        {
          type: "devices",
          rows: [
            {
              devices: ["duoLaptop"],
              text: "Na posição Laptop, a “Mesa da banda” da tela Início lista as enquetes em que você ainda não votou e as propostas à espera de enquete; toque numa para abri-la.",
            },
          ],
        },
      ],
    },

    // ───────────────────────────── Chat ─────────────────────────────
    {
      id: "the-chat-inbox",
      title: "A caixa de conversas",
      summary: "Todas as suas conversas da banda, dos eventos e diretas numa só lista.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["mensagens", "caixa de entrada", "lista de conversas", "não lidas", "buscar mensagens"],
      related: ["start-a-chat", "send-and-reply-to-messages", "delete-a-chat", "who-can-message-whom"],
      body: [
        {
          type: "p",
          text: "Toque em **Chat** na barra de baixo. O selo na aba conta as mensagens não lidas.",
        },
        {
          type: "list",
          items: [
            "Filtre com **TUDO**, **DIRETOS**, **BANDAS** ou **EVENTOS**. Cada filtro mostra o próprio número de não lidas.",
            "As conversas com mensagens não lidas vêm primeiro. Uma linha mostra o nome (“ · Banda” para a conversa da banda), o horário, a última mensagem e o número de não lidas ou os tiques da sua última mensagem.",
            "Cada banda em que você está tem a conversa da banda na lista desde o início, mesmo antes de alguém escrever (“Diga olá à banda”): toque nela para abrir.",
            "Se você está em duas bandas ou mais, a linha também mostra a qual banda ela pertence.",
            "Um ponto verde numa conversa direta indica que a pessoa está online.",
            "Digite pelo menos duas letras em **Buscar conversas…** para encontrar conversas, pessoas e palavras nas mensagens: os resultados são agrupados em **CONVERSAS**, **PESSOAS** e **MENSAGENS**. Toque em uma mensagem para abrir a conversa nessa mensagem, destacada, mesmo que esteja bem para trás. Toque em **Limpar busca** para voltar.",
            "Deslize uma conversa para a esquerda e toque em **Remover** para tirá-la da sua lista. Os outros ficam com a conversa ([[delete-a-chat]]).",
            "Comece uma nova conversa com o botão de lápis (**Nova conversa**) no alto ([[start-a-chat]]).",
          ],
        },
        { type: "shot", id: "shot-chat-inbox", caption: "A caixa de conversas com os filtros por tipo." },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "duoBook", "duoLand"], text: "A lista e a conversa aberta ficam lado a lado; a conversa aberta fica destacada na lista." },
            { devices: ["duoClosed", "duoBook", "duoLand"], text: "Num celular de duas telas, o campo de busca fica na barra lateral." },
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "No modo solo (sem banda) não há chat da banda: a aba **Chat** só aparece se você ainda tiver uma conversa, por exemplo uma conversa direta que ficou depois de sair de uma banda.",
        },
      ],
    },
    {
      id: "start-a-chat",
      title: "Começar uma conversa",
      summary: "Abra a conversa da banda, a de um evento ou uma mensagem direta.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["nova conversa", "mandar mensagem", "dm", "mensagem direta", "conversa da banda"],
      related: ["who-can-message-whom", "event-and-rehearsal-chats", "the-chat-inbox"],
      body: [
        {
          type: "steps",
          items: [
            "Em **Chat**, toque no botão de lápis (**Nova conversa**) no alto.",
            "Escolha o **Tipo de conversa**: **DIRETOS**, **BANDA** ou **EVENTO**. A folha abre em **BANDA**.",
            "Busque e selecione uma pessoa (**Buscar admins…** ou **Buscar membros…**), uma banda (**Buscar bandas…**) ou um evento (**Buscar eventos…**).",
            "Toque no botão embaixo: **Enviar mensagem a …** ou **Abrir conversa …**.",
          ],
        },
        {
          type: "p",
          text: "Se a conversa já existe, o BandWith a abre em vez de criar uma segunda. Uma banda tem uma única conversa com todos os membros ativos; um evento tem uma única conversa com a sua formação.",
        },
        {
          type: "p",
          text: "Você também pode mandar mensagem a alguém pela lista de membros da banda: abra o membro e toque no botão de mensagem. Ele só aparece quando um de vocês é admin.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "**DIRETOS** lista todos os membros das suas bandas. **EVENTO** lista os eventos das bandas que você administra: primeiro os próximos (o mais próximo no topo), depois um botão que mostra os passados." },
            { role: "member", text: "**DIRETOS** lista os **Admins** da banda: para falar com outro membro, escreva na conversa da banda (**Abrir a conversa da banda**). **EVENTO** lista só os eventos em que você está e que não recusou." },
          ],
        },
      ],
    },
    {
      id: "send-and-reply-to-messages",
      title: "Enviar, responder e mencionar",
      summary: "Escreva mensagens, responda a uma mensagem específica, mencione alguém e leia mensagens antigas.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["enviar mensagem", "responder", "citar", "mencionar", "@", "mensagens antigas", "offline", "arquivo", "anexo", "pdf", "link"],
      related: ["message-receipts-and-online-status", "the-chat-inbox"],
      body: [
        {
          type: "steps",
          title: "Enviar",
          items: [
            "Abra uma conversa e toque em **Escreva uma mensagem…** embaixo.",
            "Digite a mensagem e toque em **Enviar mensagem**. O campo cresce enquanto você escreve e mantém as quebras de linha, então um endereço ou um repertório colado fica como está. Num teclado, Enter envia e Shift+Enter começa uma nova linha; numa tela de toque, Enter começa uma nova linha.",
          ],
        },
        {
          type: "steps",
          title: "Enviar um arquivo ou um link",
          items: [
            "Toque em **Anexar um arquivo** (o clipe ao lado da caixa da mensagem) e escolha um PDF, Word, Excel, PowerPoint ou arquivo de texto, uma imagem, uma gravação ou um vídeo. Documentos podem ter até 5 MB, áudio e vídeo até 25 MB.",
            "A mensagem mostra o arquivo com nome, tamanho e **Abrir** (**Reproduzir** para áudio e vídeo). Toque nele: o arquivo abre dentro do app, sobre a conversa, e **Fechar** traz você de volta à mesma mensagem. Um PDF mostra as páginas ali mesmo; em muitos celulares e tablets, **Aumentar zoom** e **Diminuir zoom** mudam o tamanho. Onde aparecer o botão **Abrir**, ele abre em uma pré-visualização. Arquivos de Word, Excel e PowerPoint abrem em uma pré-visualização ou no app que os lê; no navegador, toque em **Baixar**.",
            "Um arquivo grande demais avisa antes de qualquer envio, por exemplo “Stage plan.pptx tem 8 MB. O limite é 5 MB.” Toque em **Enviar um link** e cole um link para o arquivo (Dropbox, Google Drive…).",
            "Um link que começa com https:// em uma mensagem pode ser tocado: no celular ou tablet abre dentro do app, e ao fechar você volta aqui; no computador, em uma nova aba. Links de mapas, WhatsApp e pagamento abrem no próprio app.",
          ],
        },
        {
          type: "steps",
          title: "Responder a uma mensagem",
          items: [
            "No celular ou tablet, deslize a mensagem para a direita, ou mantenha o balão pressionado e toque em **Responder**. Com mouse, passe o cursor sobre ela e clique em **Responder à mensagem**.",
            "O campo de texto mostra **Respondendo a …**. Digite e envie. Toque em **Cancelar resposta** para desistir.",
          ],
        },
        {
          type: "steps",
          title: "Mencionar alguém",
          items: [
            "Digite @ e o começo de um nome.",
            "Toque na pessoa nas sugestões (Enter escolhe a primeira). O nome aparece em negrito.",
          ],
        },
        {
          type: "list",
          title: "Bom saber",
          items: [
            "Nas conversas da banda e dos eventos, cada mensagem mostra o nome de quem enviou, com “ · Admin” para os admins.",
            "A conversa carrega as 50 mensagens mais recentes. Role para cima e toque em **Carregar mensagens anteriores** para ver mais.",
            "Ainda não há reações nem edição. Para apagar uma mensagem sua para todos, mantenha-a pressionada (com mouse, passe o cursor sobre ela e clique no botão …), toque em **Apagar para todos** e confirme. Todos passam a ver **Mensagem apagada** no lugar dela.",
            "Para nos denunciar uma mensagem ou um arquivo de outra pessoa, mantenha pressionado (com mouse, clique com o botão direito) e toque em **Denunciar**: ninguém na banda sabe quem denunciou. Para não receber mais as mensagens de uma pessoa, abra a ficha dela em **Membros** e toque em **Bloquear**. Para desfazer: Ajustes › **Privacidade e conta** › **Pessoas bloqueadas**.",
            "Sem conexão, mensagens, fotos e arquivos ficam na conversa marcados como **Aguardando conexão** e são enviados sozinhos quando você volta a ficar online, mesmo que feche a conversa ou o app. O que não pôde ser enviado diz **Não enviada**: toque em **Tentar de novo** ou **Excluir**. As últimas mensagens de uma conversa que você abriu podem ser lidas de novo sem sinal.",
            "A pessoa que você menciona recebe uma notificação “{name} mencionou você”.",
          ],
        },
        {
          type: "devices",
          rows: [{ devices: ["duoLaptop"], text: "Na posição Laptop, as mensagens ocupam a tela de cima e o campo de texto abre na tela de baixo." }],
        },
      ],
    },
    {
      id: "event-and-rehearsal-chats",
      title: "Conversas de show e de ensaio",
      summary: "Uma conversa para as pessoas de um show ou ensaio, com os horários fixados no alto.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["conversa do evento", "chat do show", "chat do ensaio", "conversa da formação", "faixa do evento"],
      related: ["start-a-chat", "gig-workspace", "the-rehearsal-page"],
      body: [
        {
          type: "steps",
          title: "Abrir",
          items: [
            "Abra o show ou o ensaio.",
            "Toque em **CHAT DO EVENTO** (num show) ou **CHAT DO ENSAIO** (num ensaio).",
          ],
        },
        {
          type: "p",
          text: "A conversa inclui a formação do evento (todos que não recusaram) e os admins da banda. Quem é adicionado à formação depois entra quando a próxima mensagem é enviada.",
        },
        {
          type: "p",
          text: "Uma faixa no alto mostra o evento: título, **Hoje** / **Amanhã** ou a data, **Montagem …** (ou **Início …**) e o lugar, mais **Cancelado** ou **Evento passado** quando for o caso. Toque nela para abrir o evento.",
        },
        {
          type: "note",
          tone: "privacy",
          text: "A faixa e o painel lateral mostram só a logística: horários, lugar e status. Nunca o cachê nem o cliente.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Pode abrir a conversa de qualquer evento da banda." },
            { role: "member", text: "Só vê o botão da conversa depois de responder que vai. Os membros que recusam perdem o acesso: “Você só pode enviar mensagens nos eventos de que participa.”" },
          ],
        },
        {
          type: "devices",
          rows: [
            {
              devices: ["tablet", "duoBook", "duoLand"],
              text: "Com dois painéis (um tablet na horizontal ou um celular de duas telas aberto), um painel de contexto ao lado da conversa mostra os horários (**Montagem**, **Passagem de som**, **Show**, **Fim**), o lugar, o status, **Neste chat · Formação …/…** e quem está online, com **Abrir o show**.",
            },
          ],
        },
        { type: "shot", id: "shot-event-chat", caption: "Uma conversa de evento com a faixa do evento. Num tablet, o painel de contexto fica ao lado." },
        {
          type: "note",
          tone: "tip",
          text: "Os shows pessoais não têm conversa: “As conversas de evento estão disponíveis para eventos da banda.”",
        },
      ],
    },
    {
      id: "who-can-message-whom",
      title: "Quem pode mandar mensagem a quem",
      summary: "As regras do chat para admins, membros e substitutos.",
      roles: ["admin", "member", "deputy"],
      kind: "reference",
      keywords: ["regras do chat", "permissões", "mensagens restritas", "não consigo mandar mensagem"],
      related: ["start-a-chat", "event-and-rehearsal-chats"],
      body: [
        {
          type: "table",
          head: ["Conversa", "Admin", "Membro"],
          rows: [
            ["Conversa da banda", "Sim, nas bandas em que você está ativo", "Sim, nas bandas em que você está ativo"],
            ["Conversa do evento", "Qualquer evento da sua banda", "Só os eventos em que você está e que não recusou"],
            ["Mensagem direta", "Qualquer pessoa das suas bandas", "Só os admins de uma banda em comum"],
          ],
        },
        {
          type: "p",
          text: "Dois membros não podem trocar mensagens diretas; eles conversam no chat da banda ou do evento. As regras são verificadas quando você começa uma conversa e a cada envio.",
        },
        {
          type: "p",
          text: "Quando uma regra impede você, o campo de texto é trocado por um cadeado com o motivo, por exemplo “Mensagens diretas só estão disponíveis com os admins da banda.” ou “Você não tem mais acesso a esta conversa.” (depois que você saiu da banda ou foi tirado do show).",
        },
        {
          type: "roles",
          rows: [
            { role: "deputy", text: "Os substitutos não são membros da banda, então não estão em nenhuma conversa de banda, de evento ou direta. A banda fala com eles pelos pedidos de substituto (“Pedir no app”), e eles respondem em Shows como substituto. Veja [[deputy-in-the-app]]." },
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Uma conversa direta fica entre as duas pessoas. O BandWith nunca a reaproveita para uma conversa com outra pessoa, então ninguém mais pode ler esse histórico.",
        },
      ],
    },
    {
      id: "message-receipts-and-online-status",
      title: "Tiques, confirmação de leitura e status online",
      summary: "O que significam o relógio, um tique e dois tiques.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["tiques", "confirmação de leitura", "entregue", "visto", "online"],
      related: ["send-and-reply-to-messages", "the-chat-inbox"],
      body: [
        {
          type: "table",
          head: ["Sinal", "Significado"],
          rows: [
            ["Relógio (**Enviando**)", "A sua mensagem está a caminho."],
            ["Um tique (**Enviado**)", "Salva no servidor."],
            ["Dois tiques cinza (**Entregue**)", "Chegou aos celulares das outras pessoas."],
            ["Dois tiques coloridos (**Lido**)", "Elas abriram a conversa depois da sua mensagem."],
          ],
        },
        {
          type: "p",
          text: "Nas conversas da banda e dos eventos, os tiques só mudam quando todos receberam ou leram a mensagem. Quem entrou depois do envio não conta.",
        },
        {
          type: "steps",
          title: "Ver quem leu a sua mensagem",
          items: [
            "Numa conversa de banda ou de evento, mantenha pressionada uma mensagem sua (com mouse, passe o cursor sobre ela e clique no botão …).",
            "O menu mostra **Informações da mensagem** com “Lida por {count} de {total}”. Toque nele.",
            "A folha lista as pessoas em **Lida por**, **Entregue a** e **Ainda não entregue**.",
          ],
        },
        {
          type: "p",
          text: "O cabeçalho de uma conversa direta mostra **Online** ou **Offline**. As conversas em grupo mostram “{count} membros · {count} online”: toque nele (ou em **Opções**, depois **Pessoas nesta conversa**) para ver todos na conversa, quem é admin e quem está online. Numa conversa de evento, cada pessoa também mostra a resposta ao gig.",
        },
      ],
    },
    {
      id: "delete-a-chat",
      title: "Remover uma conversa da sua lista",
      summary: "Organize sua lista de conversas sem mexer nas mensagens dos outros.",
      roles: ["admin", "member"],
      kind: "task",
      keywords: ["excluir conversa", "limpar chat", "remover conversa", "ocultar conversa", "apagar mensagem", "apagar mensagens"],
      related: ["the-chat-inbox"],
      body: [
        {
          type: "steps",
          items: [
            "Na lista de conversas, deslize a conversa para a esquerda e toque em **Remover**. Ou abra a conversa, toque em **Opções** (…) no canto superior direito e depois em **Remover da minha lista**.",
            "Confirme com **Remover** ou toque em **Cancelar**.",
          ],
        },
        {
          type: "table",
          head: ["O que você faz", "O que acontece"],
          rows: [
            ["Remover uma conversa da sua lista", "Só a sua lista muda. Todos os outros ficam com todas as mensagens, inclusive as suas."],
            ["Apagar uma mensagem sua para todos", "Todos na conversa veem “Mensagem apagada” no lugar dela. Só é possível apagar as suas próprias mensagens ([[send-and-reply-to-messages]])."],
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Uma conversa removida volta quando alguém escreve, só com as mensagens novas. Apagar uma mensagem para todos não dá para desfazer.",
        },
      ],
    },
    {
      id: "rehearsal-and-chat-notifications",
      title: "Notificações de ensaios, enquetes e chat",
      summary: "Quais ações avisam quem, e quais também enviam um push.",
      roles: ["admin", "member"],
      kind: "reference",
      keywords: ["push", "notificação", "alertas", "sino", "selo", "lembrete", "véspera", "enquete cancelada"],
      related: ["answer-a-rehearsal-invite", "vote-in-a-rehearsal-poll", "send-and-reply-to-messages"],
      body: [
        {
          type: "table",
          head: ["Quando", "Quem é avisado", "Push"],
          rows: [
            ["Um membro propõe um ensaio", "Os admins da banda", "Sim"],
            ["Um admin publica uma enquete", "Os membros chamados a votar", "Sim"],
            ["Uma data é fixada", "As pessoas incluídas no ensaio", "Sim"],
            ["Uma enquete aberta é excluída", "Quem votou ou foi chamado a votar", "Sim"],
            ["Um ensaio é criado ou você é adicionado a um", "Os membros convidados", "Sim"],
            ["Muda a data, o horário ou o lugar", "As pessoas do ensaio e os admins da banda", "Sim"],
            ["Só o nome ou as notas mudam", "As pessoas do ensaio e os admins da banda", "Não, só na caixa de entrada"],
            ["Um ensaio é excluído", "As pessoas do ensaio e os admins da banda", "Sim"],
            ["Na véspera, a partir das 10:00 no fuso horário da banda: “Ensaio amanhã: {title}” com horário de início e local", "Quem não disse não (sem elenco, a banda toda); num ensaio que se repete, para cada data", "Sim"],
            ["Um membro desiste ou responde", "Os admins da banda", "Sim, quando desiste"],
            ["Uma nova mensagem no chat", "Todos os outros da conversa", "Sim"],
          ],
        },
        {
          type: "list",
          items: [
            "Tocar numa notificação de enquete abre a janela de votação; uma notificação de ensaio abre o ensaio; uma notificação de chat abre a conversa.",
            "Quando você abre o app com uma enquete ou proposta sem a sua resposta, o BandWith a mostra uma vez num pequeno pop-up.",
            "Não chega push de uma conversa que está aberta na sua tela. Abrir uma conversa marca as notificações dela como lidas.",
            "Para silenciar uma conversa muito ativa, abra-a, toque em **Opções** e em **Silenciar esta conversa**: as mensagens continuam chegando no sino, mas seu telefone não toca, exceto quando alguém menciona você. **Reativar o som desta conversa** reativa o som.",
            "Se a notificação é de outra das suas bandas, o app pergunta antes se você quer trocar de banda.",
            "Desative todos os pushes em **Ajustes**, com **Notificações push** (“Convites para shows, enquetes, mensagens do chat”). O sino guarda todas as notificações: abrir uma a marca como lida, só **Excluir** ou **Limpar** a removem.",
          ],
        },
      ],
    },
  ],

  faq: [
    {
      q: "Um membro pode criar um ensaio?",
      a: "Não. Os membros tocam em **Propor ensaio** e os admins decidem. Os admins agendam direto ou fazem uma enquete.",
      roles: ["member"],
    },
    {
      q: "Por que só posso enviar uma proposta de ensaio por semana?",
      a: "Para manter a organização da banda focada, cada membro pode propor uma vez a cada 7 dias por banda. A tela mostra a próxima data em que você pode propor.",
      roles: ["member"],
    },
    {
      q: "Por que uma enquete diz Não convidado?",
      a: "Você é admin da banda, e o admin que publicou a enquete deixou você de fora em **Quem vota**. Você pode ler a enquete, mas só os membros convidados votam nela. Os membros que ficaram de fora nem veem a enquete.",
      roles: ["admin"],
    },
    {
      q: "A enquete fecha no prazo de votação?",
      a: "Sim, para a votação: depois do prazo, a enquete mostra **Votação encerrada** e ninguém mais pode votar. Aí um admin fixa uma data ou exclui a enquete.",
    },
    {
      q: "Os membros podem ver quanto custa a sala de ensaio?",
      a: "Durante uma enquete, eles veem só a parte deles (“$12 cada um”). O custo total do estúdio na página do ensaio aparece só para os admins.",
    },
    {
      q: "Posso mandar mensagem direta para outro membro?",
      a: "Só se um de vocês for admin de uma banda em comum. Senão, use a conversa da banda ou do evento.",
      roles: ["member"],
    },
    {
      q: "Por que não consigo abrir o chat do ensaio?",
      a: "Os membros veem **CHAT DO ENSAIO** depois de responder **VOU**. Se você recusou, não tem mais acesso.",
      roles: ["member"],
    },
    {
      q: "Posso editar ou excluir uma mensagem, ou enviar uma foto?",
      a: "Você pode apagar as suas próprias mensagens para todos: mantenha a mensagem pressionada e toque em Apagar para todos. Para enviar uma foto ou outro arquivo, toque em **Anexar um arquivo** (o clipe ao lado da caixa da mensagem). Editar uma mensagem não é possível.",
    },
    {
      q: "Se eu remover uma conversa da minha lista, os outros perdem a conversa?",
      a: "Não. Remover uma conversa só a tira da sua lista. Todos os outros ficam com todas as mensagens, inclusive as suas.",
    },
    {
      q: "O que acontece com as mensagens que envio sem conexão?",
      a: "Elas esperam na conversa, marcadas como Aguardando conexão, e são enviadas sozinhas quando a conexão volta. Uma mensagem que o servidor recusa diz Não enviada, com um jeito de tentar de novo.",
    },
    {
      q: "Os substitutos podem usar o chat?",
      a: "Não. Os substitutos não são membros da banda. A banda fala com eles pelos pedidos de substituto no app.",
      roles: ["deputy"],
    },
  ],

  glossary: [
    { term: "Proposta de ensaio", definition: "O pedido de ensaio de um membro, com um tema e dias preferidos. Fica esperando um admin até o seu último dia preferido.", see: "propose-a-rehearsal" },
    { term: "Enquete de disponibilidade", definition: "Uma lista de datas propostas em que a banda vota antes de um admin escolher uma.", see: "create-a-rehearsal-poll" },
    { term: "Horário proposto", definition: "Uma data com horário de início e fim oferecida numa enquete.", see: "create-a-rehearsal-poll" },
    { term: "Modo de agendamento", definition: "A escolha entre **Agendar já** e **Enquete** quando um admin começa um novo ensaio.", see: "create-a-rehearsal" },
    { term: "Quem vota", definition: "Os membros chamados a votar numa enquete. Deixar alguém de fora cria uma lista de convidados.", see: "poll-who-votes-and-deadline" },
    { term: "Votar até", definition: "O dia e o horário em que a enquete para de aceitar votos. Depois disso, a enquete mostra Votação encerrada.", see: "poll-who-votes-and-deadline" },
    { term: "Favorita", definition: "A data da enquete com mais votos até agora.", see: "vote-in-a-rehearsal-poll" },
    { term: "Nenhuma dá", definition: "Uma resposta de enquete que diz que nenhuma das datas serve para você. Apaga os seus votos e avisa o admin.", see: "vote-in-a-rehearsal-poll" },
    { term: "Fixar", definition: "Escolher a data vencedora de uma enquete, o que cria o ensaio.", see: "lock-in-a-poll-date" },
    { term: "Número de livres", definition: "Quantos membros não têm nada no calendário num horário, por exemplo “4 de 5 livres”. Só aparece o número.", see: "create-a-rehearsal-poll" },
    { term: "Músicas em foco", definition: "As músicas a trabalhar num ensaio. Elas viram a setlist do ensaio.", see: "rehearsal-songs-and-prep-tasks" },
    { term: "Tipo de sessão", definition: "Banda completa, Vozes, Ritmo, Acústico ou Outro: dá o nome ao ensaio e pré-seleciona o elenco.", see: "create-a-rehearsal" },
    { term: "Conversa da banda", definition: "A conversa única de que todos os membros ativos de uma banda participam.", see: "start-a-chat" },
    { term: "Conversa do evento", definition: "A conversa de um show ou ensaio, para a formação e os admins.", see: "event-and-rehearsal-chats" },
    { term: "Faixa do evento", definition: "A barra no alto de uma conversa de evento com a data, o horário de montagem ou de início e o lugar.", see: "event-and-rehearsal-chats" },
    { term: "Tiques de confirmação", definition: "Os sinais ao lado das suas mensagens: enviando, enviado, entregue, lido.", see: "message-receipts-and-online-status" },
  ],
};

export default together;
