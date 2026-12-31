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
      summary: "Uma página só: o dia, os horários, o lugar e quem vem. O resto só se precisar.",
      roles: ["admin"],
      kind: "task",
      keywords: ["novo ensaio", "agendar ensaio", "marcar ensaio", "ensaio da banda", "sessão"],
      related: ["rehearsal-songs-and-prep-tasks", "create-a-rehearsal-poll", "propose-a-rehearsal", "recurring-rehearsals", "rehearsal-drafts"],
      body: [
        { type: "p", text: "Os admins criam um ensaio quando o dia já está definido. Não tem certeza do dia? Pergunte à banda: veja [[create-a-rehearsal-poll]]." },
        {
          type: "steps",
          title: "No celular",
          items: [
            "Toque em **Criar** (o + da barra de baixo) e escolha **Novo ensaio**. Ou toque em um dia livre no **Calendário**.",
            "A página propõe o próximo dia sem nada e diz quantos membros estão livres. Toque em **Data**, **Começa** ou **Termina** para mudar.",
            "Digite o **Local**, ou toque em um onde a banda ensaiou há pouco. Ainda sem sala? Toque em **Ainda não reservado**: a página do ensaio pede depois.",
            "**Quem vem** começa com a banda toda. Toque para só uma parte: **Vozes**, **Ritmo**, **Acústico**, ou pessoas uma a uma.",
            "Toque em **Criar ensaio**. A linha acima diz quantas pessoas recebem uma notificação.",
          ],
        },
        { type: "shot", id: "shot-rehearsal-wizard", caption: "Um ensaio novo: dia, horários, lugar e quem vem, em uma página só." },
        {
          type: "list",
          title: "Adicione só se precisar",
          items: [
            "**Repete**: **Uma vez**, **Semanal**, **Quinzenal** ou **Mensal** ([[recurring-rehearsals]]).",
            "**O que ensaiar** e **Tarefas e notas** ([[rehearsal-songs-and-prep-tasks]]).",
            "**Para um show**: o show que ele prepara. Os substitutos dele também podem ser chamados.",
            "**Custo da sala**: **Grátis** ou **Pago**. Se a sala for paga, a página mostra quanto dá por pessoa.",
          ],
        },
        { type: "p", text: "Quem vem recebe uma notificação, e o ensaio aparece no calendário da pessoa com **Você vem?** ([[answer-a-rehearsal-invite]]). Você fica como presente, a não ser que saia da lista: você continua cuidando do ensaio. **Nome** pode ficar vazio: o ensaio tira o nome de quem vem." },
        { type: "note", tone: "tip", text: "Sem conexão, o ensaio fica neste dispositivo e é enviado quando você voltar a ficar online." },
        {
          type: "devices",
          rows: [
            { devices: ["tablet"], text: "Uma tela: as mesmas linhas do celular, em colunas, com a **Prévia** ao lado." },
            { devices: ["duoClosed", "duoBook", "duoLaptop", "duoLand"], text: "Um celular de tela dupla usa a página do celular. Fechar e Voltar vão para a barra lateral quando ela aparece." },
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Cria, edita e exclui ensaios." },
            { role: "member", text: "Não pode criar: **Criar** mostra **Propor ensaio** ([[propose-a-rehearsal]])." },
            { role: "deputy", text: "Nunca vê esta página. Os substitutos de um show são chamados a partir de um ensaio feito para esse show." },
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
          text: "Adicione músicas e tarefas ao criar o ensaio, em **Adicione só se precisar**, ou depois na página dele ([[edit-a-rehearsal]]). Os membros veem as músicas na página do ensaio.",
        },
        {
          type: "steps",
          title: "Músicas",
          items: [
            "Abra **O que ensaiar**, toque em **Adicionar músicas** e escolha no seu repertório.",
            "Ou toque em **Modelo de setlist** para partir de uma das setlists salvas da banda. No editor de setlist, você pode buscar na biblioteca, adicionar uma música à mão (**Nova música** abre a mesma janela de **Adicionar música**: **Título da música \\***, **Artista original**, tom, BPM e duração) e tocar em **Pronto**. Numa setlist nova, o **Nome da setlist** começa vazio, com “Nova setlist” em cinza: toque em :check: à direita do campo para usá-lo, ou digite o seu.",
            "Para remover uma música, toque no X ao lado dela em **Músicas selecionadas**.",
          ],
        },
        {
          type: "steps",
          title: "Tarefas de preparação",
          items: [
            "Abra **Tarefas e notas**, escreva em **Adicionar uma tarefa** e toque em **+**, ou use uma das suas listas.",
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
          text: "Só os admins escolhem e mudam as músicas do ensaio. Os membros abrem a lista com **SETLIST**, mas não podem editar.",
        },
      ],
    },
    {
      id: "edit-a-rehearsal",
      title: "Editar um ensaio",
      summary: "Mude o dia, os horários, o lugar, as pessoas, o custo, as músicas, as notas ou as tarefas direto na página do ensaio.",
      roles: ["admin"],
      kind: "task",
      keywords: ["mudar ensaio", "remarcar ensaio", "reagendar", "atualizar ensaio"],
      related: ["create-a-rehearsal", "delete-a-rehearsal", "rehearsal-and-chat-notifications"],
      body: [
        {
          type: "steps",
          items: [
            "Abra o ensaio pelo **Calendário** ou pela tela Início.",
            "Toque no que quer mudar: o dia e os horários, o lápis ao lado do lugar, **Quem vai**, ou **EDITAR** ao lado das músicas, de **NOTAS PARA A BANDA** ou de **CUSTO DO ESTÚDIO**. As tarefas são escritas na própria página, em **TAREFAS**.",
            "Abre um painel só com essa parte. **Título, data e horários** também tem **Repete**; **Elenco** tem **Selecionar todos**.",
            "Toque em **Salvar**. O botão fica desativado até algo mudar.",
          ],
        },
        {
          type: "p",
          text: "Fechar o painel com :x:, Voltar ou deslizando para baixo deixa o ensaio como estava. Se você mudou algo, **Salvar as alterações?** pergunta antes: **Salvar**, **Descartar** ou **Continuar editando**. Abrir outra parte do ensaio pergunta o mesmo. As músicas têm o próprio **Salvar** no painel da setlist.",
        },
        {
          type: "list",
          title: "Quem é avisado",
          items: [
            "Uma nova data ou horário de início pergunta de novo: quem disse sim volta a «sem resposta» e recebe “Ensaio remarcado” com a pergunta. Quem recusou só recebe a nova data.",
            "Um ensaio que se repete tem uma só resposta por membro para toda a série: mover a série (outro dia ou horário de início) pergunta de novo a todos; mover **Só esta data** pergunta de novo só para essa data, e a série mantém as respostas. Um membro também pode dizer não a uma só data ([[answer-a-rehearsal-invite]]).",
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
            "Toque em **Sim, excluir**, ou em **Cancelar** para mantê-lo. Um ensaio que se repete pergunta, em vez disso, quais datas: **Cancelar esta data** remove só a data que você abriu e diz quem é avisado, **Excluir toda a série** diz quantas datas são e quem é avisado, e depois remove todas com as notas delas. Os substitutos sem conta convidados para essa data que não recebem um email sobre isso aparecem na hora numa lista, com a mensagem pronta para enviar.",
          ],
        },
        {
          type: "note",
          tone: "warning",
          text: "A exclusão de um ensaio ou de uma série inteira não pode ser desfeita. Uma única data cancelada pode voltar: um admin abre a série e toca em **RESTAURAR** ao lado dela, em **Datas canceladas**. Os substitutos que sabiam que não ia acontecer são então avisados de que está de pé de novo, ou aparecem na lista com a mensagem pronta.",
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
      summary: "Deixe um ensaio novo pela metade e termine depois.",
      roles: ["admin"],
      kind: "task",
      keywords: ["rascunho", "inacabado", "salvar para depois"],
      related: ["create-a-rehearsal"],
      body: [
        {
          type: "steps",
          items: [
            "Em um ensaio novo, feche a página (:x: ou Voltar) depois de escrever algo.",
            "Em **Salvar este ensaio como rascunho?**, toque em **Salvar rascunho**. **Descartar** joga fora, :x: (**Continuar editando**) volta ao assistente.",
            "Para terminar, abra o rascunho em Rascunhos na tela Início ou pelo dia dele no calendário.",
            "Para descartar um rascunho que você reabriu, feche e toque em **Excluir rascunho**.",
          ],
        },
        {
          type: "note",
          tone: "privacy",
          text: "Só você vê os seus rascunhos. Os membros não recebem nada até você criar o ensaio.",
        },
        {
          type: "p",
          text: "Se não der para salvar, a página continua aberta e o ensaio também fica como rascunho: nada do que você escreveu se perde.",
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
          text: "Quando **Repete** não é **Uma vez**, o BandWith salva um único ensaio com uma regra de repetição. A lista **Próximos** mostra a série uma vez só: um cartão com :refresh: e a frequência, a data **PRÓXIMA** em destaque e as duas seguintes. Uma data movida sozinha (**MOVIDA PARA …**) ou cancelada (**DATA CANCELADA**) tem seu próprio cartão. O Início mostra só a próxima data. A grade do mês mostra todas as datas, até dois anos à frente: a próxima na cor dos ensaios, as seguintes contornadas com :refresh: (**repetição** na legenda). Na página do ensaio, **PRÓXIMAS DATAS** lista as próximas 8 (**VER MAIS** para o resto); toque numa data para abri-la. Os admins tocam ⋯ numa data para **Mover esta data** ou **Cancelar esta data** sozinha, ou tocam **EDITAR TODA A SÉRIE**. Em **Repete**, **Termina** diz quando a série para: **Nunca**, **Numa data** ou **Após…** um número de vezes. Uma série nova termina após 3 meses, e a linha abaixo diz o que isso dá, por exemplo 13 ensaios · TODA TERÇA · 22 dez – 16 mar. Duas semanas antes do fim, os admins veem «Esta série termina em …» no Início: **Prolongar** acrescenta 3 meses.",
        },
        {
          type: "table",
          head: ["Repete", "O que o ensaio mostra"],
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
          text: "Todas as datas de uma série compartilham o mesmo ensaio: um elenco, uma resposta por membro, uma setlist. Duas coisas podem ser feitas com uma data só: cancelá-la (**Cancelar esta data**, veja [[delete-a-rehearsal]]) e alterá-la: ao mudar o título, a data, um horário, o local, as notas ou o custo, **Quais datas alterar?** oferece **Esta data** ou **Todas as datas**. Uma data alterada sozinha vira um ensaio próprio. A formação e as músicas valem para todas as datas. Mesmo assim, cada membro pode dizer não a uma só data ([[answer-a-rehearsal-invite]]).",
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
          text: "Abra um ensaio pelo **Calendário** ou pela tela Início. De cima para baixo, a página tem:",
        },
        {
          type: "list",
          items: [
            "**Você vem?** na barra de baixo, até você responder; depois **Sua resposta**, com **Trocar** ([[answer-a-rehearsal-invite]]).",
            "**Praticar**, o botão grande de baixo: as músicas, para passar por conta própria (no alto à direita enquanto **Você vem?** está embaixo). A partir de meia hora antes do ensaio, ou assim que alguém o começa, o botão é **Ensaiar**: letra, acordes e luz do tempo, com o admin conduzindo ([[stage-mode]]). Antes, **Ensaiar** fica em **Opções**. Sem músicas no dia do ensaio, o admin vê **Escolher músicas**.",
            "O dia, os horários e a duração, juntos. Os admins tocam para mudar. O lugar fica sob o título, com **Como chegar**.",
            "**Cabine**, sob as músicas (admins): um membro pode tocar o áudio e mover a tela de todos só neste ensaio ([[stage-manager]]).",
            "**Quem vai**, **Notas** e **Tarefas**: a um toque, quem vem e o que respondeu, as notas das músicas e o que preparar.",
            "As músicas do dia. Toque em uma para abrir e praticar; **EDITAR** (admins) ou **SETLIST** abre a lista toda.",
            "**NOTAS PARA A BANDA**: o objetivo ou a nota do ensaio, quando houver (as notas por música ficam em **NOTAS DO ENSAIO**).",
            "**TAREFAS**: o que preparar, quem faz e quantas estão feitas. Toque numa tarefa para marcá-la.",
            "**CUSTO DO ESTÚDIO**: a sala, as horas, o total e **Dividido entre {count} presentes**, com o valor **CADA**.",
            "No fim: **CHAT DO ENSAIO** para os admins e para os membros que disseram que vão. **Opções** (…) tem **Adicionar ao calendário deste dispositivo** e **Adicionar ao Google Agenda**; os admins veem também **Editar título, data e horários** e **Excluir este ensaio**, os membros **Desistir deste ensaio**.",
          ],
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Vê tudo o que está acima, inclusive **CUSTO DO ESTÚDIO**, e pode editar ou excluir o ensaio." },
            { role: "member", text: "Vê o ensaio só se o admin colocou a pessoa: horários, lugar, quem vem, músicas, notas e tarefas. O custo do estúdio não aparece para os membros. Para sair, use **Opções**." },
            { role: "deputy", text: "Um substituto reservado para o show vê os ensaios feitos para ele: o convite, uma nova data, hora ou local e o cancelamento, no app ou por e-mail. Se o ensaio se repete, ele vê com que frequência e até quando, e todas as datas vão para o calendário dele. As músicas ficam na página dele; músicas novas chegam aos substitutos no BandWith como notificação, sem e-mail. Responde **Estou dentro** ou **Não posso**. Se ele disse não e a data mudar, a banda pode perguntar de novo. Se o show for cancelado, os ensaios dele também são cancelados para ele; quando o show é retomado, ele é consultado de novo sobre os ensaios que ainda vão acontecer antes do show. Os outros ensaios da banda continuam ocultos." },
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
            "Na tela Início, em **Sua vez**, ou nos avisos (o sino), toque em **Estou dentro** ou **Não posso** na linha do ensaio. Ou abra o ensaio pelo **Calendário**.",
            "Na página dele, **Você vem?** fica na barra de baixo, com **Estou dentro** e **Não posso**. Ela diz até quando responder, para o admin confirmar a sala.",
            "Para mudar, toque em **Trocar** ao lado de **Sua resposta** e escolha de novo. Se o app disser que os admins ainda não foram avisados, a resposta está salva: toque em **Tentar de novo** para enviar o aviso.",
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
        { type: "p", text: "Num ensaio que se repete, **Não posso** e **Desistir deste ensaio** perguntam **Quais datas você não pode?** Toque em **Só …** para aquela data apenas: nas outras você continua dentro, a banda vê **Não pode em …** ao lado do seu nome, e **Posso ir** naquela data desfaz. **Todas as datas** tira você de todas." },
        { type: "note", tone: "tip", text: "Depois de **Não posso** ou de sair, a data continua no seu Calendário, em cinza, com **Você não pode ir**. Se der para ir, toque ali em **Posso ir**: os admins da banda são avisados." },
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
            "Toque em **Enviar**, abaixo de **Para os admins**.",
          ],
        },
        {
          type: "p",
          text: "Os admins da banda recebem uma notificação. No **Calendário**, junto da sua próxima data, a proposta aparece como **Sua proposta de ensaio**, com **Aguarda admin**. Ela fica até um admin transformá-la em enquete ou recusar, ou até o último dos seus dias preferidos (7 dias se você não escolheu nenhum): depois sai de todas as listas. Se o aviso não saiu, o app diz: toque em **Enviar de novo**. Isso nunca cria uma segunda proposta.",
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
            "Ainda sem banda: você vê **Banda necessária**, com **Criar banda**.",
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
            "Encontre a proposta na tela Início, em **Sua vez**, no **Calendário**, junto da sua próxima data (**Proposta de ensaio**, com quem pediu) ou na notificação dela.",
            "Toque em **Criar enquete**. **Perguntar à banda** abre com o tema como nome, a nota e os dias preferidos já escolhidos.",
            "Confira os dias e publique como em [[create-a-rehearsal-poll]].",
            "Ou abra a proposta e toque em **Recusar**. Em **Recusar esta proposta?**, dê um motivo se quiser e toque em **Recusar**. Quem propôs é avisado, com o seu motivo.",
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
      title: "Perguntar à banda qual dia",
      summary: "Ofereça alguns dias e deixe a banda votar nos que funcionam.",
      roles: ["admin"],
      kind: "task",
      keywords: ["enquete", "votar", "disponibilidade", "encontrar uma data", "doodle", "enquete de datas"],
      related: ["poll-who-votes-and-deadline", "vote-in-a-rehearsal-poll", "lock-in-a-poll-date", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          title: "No celular",
          items: [
            "Toque em **Criar**, escolha **Novo ensaio** e depois toque em **Não sabe o dia?**",
            "Em **Quais dias?**, toque nos dias que quer oferecer. Cada um mostra quantos membros estão livres. Defina **Começa** e **Termina**.",
            "**A banda vota em** mostra o que você oferece. Toque em **Remover horário** para tirar um. **Outro dia ou outros horários** adiciona um dia com horários próprios.",
            "Se quiser, defina **Local**, **Quem vota** e **Votar até** ([[poll-who-votes-and-deadline]]). O resto está em **Adicione só se precisar**.",
            "Toque em **Publicar enquete**. A linha acima diz quantos membros recebem uma notificação para votar.",
          ],
        },
        { type: "shot", id: "shot-poll-builder", caption: "Perguntar à banda: os dias oferecidos, com quantos membros estão livres." },
        { type: "p", text: "Quem deve votar recebe uma notificação. A enquete fica na tela Início, em **Sua vez**, e no **Calendário**, junto da sua próxima data até uma data ser fechada." },
        { type: "p", text: "O que você já tinha colocado no ensaio novo vem junto: dia, horários, lugar, pessoas, músicas e custo da sala. **Voltar** volta com tudo no lugar. Se você sair depois de mudar algo, **Descartar esta enquete?** pergunta antes: enquetes não têm rascunho." },
        { type: "p", text: "Se o aviso não saiu, o app diz: toque em **Enviar de novo**. Isso nunca cria uma segunda enquete." },
        {
          type: "devices",
          rows: [
            { devices: ["tablet"], text: "Uma tela com quatro cartões: **Sessão e elenco**, **Dias para votar**, **Local, custo e músicas** e **Prazo de votação e nota**. **Prévia** mostra os dias como os membros votam. **Já definido** lista o que veio do ensaio novo." },
          ],
        },
        { type: "note", tone: "privacy", text: "O número de livres vem dos calendários de todos, mas só o número aparece, nunca quem está ocupado nem por quê." },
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
          text: "No horário do prazo, a enquete fecha: a enquete mostra **Votação encerrada** e “A enquete foi encerrada. Um admin vai fixar uma data.” O servidor recusa votos posteriores. Os admins ainda podem fixar uma data.",
        },
      ],
    },
    {
      id: "vote-in-a-rehearsal-poll",
      title: "Votar numa enquete de disponibilidade",
      summary: "Toque nos dias que funcionam para você, já na tela Início, ou diga que nenhum funciona.",
      roles: ["member", "admin"],
      kind: "task",
      keywords: ["votar", "disponibilidade", "escolher datas", "nenhuma dá", "enquete"],
      related: ["poll-who-votes-and-deadline", "lock-in-a-poll-date", "rehearsal-polls-explained"],
      body: [
        {
          type: "steps",
          title: "Na tela Início ou nos avisos",
          items: [
            "Encontre a enquete em **Sua vez**, na tela Início, ou nos avisos (o sino). Os dias já estão ali.",
            "Toque em cada data que funciona para você. Toque de novo para tirar o voto.",
            "Nenhuma funciona? Toque em **Nenhuma destas datas**.",
          ],
        },
        {
          type: "steps",
          title: "Na própria enquete",
          items: [
            "Toque no nome da enquete, ou em **Votar** ao lado, no **Calendário**, junto da sua próxima data.",
            "Em **Escolha as datas em que você pode**, toque nas datas em que você pode. **Respostas** mostra quem votou em quê, com a **Favorita**.",
            "Toque em **Pronto**, ou em **Nenhuma destas datas**. Para mudar, toque em **Trocar** ao lado da enquete no **Calendário**.",
          ],
        },
        {
          type: "p",
          text: "**Nenhuma destas datas** apaga os seus votos nas datas que ainda não passaram e avisa o admin que nenhuma data funciona. Votar depois em uma data substitui essa resposta. Se não der para enviar, os votos ficam como estavam, com **Tentar de novo**.",
        },
        {
          type: "list",
          title: "O que você vê ao votar",
          items: [
            "Se o ensaio se repete, como: por exemplo “Repete toda semana até 16 de mar.”. Seu voto vale só para a primeira data.",
            "O lugar e a sua parte da sala (“Blackbox Studios · $12 cada um”) e as músicas do ensaio.",
            "“{answered} de {total} responderam” e o prazo de votação, quando houver.",
            "Em **Respostas**, quem votou em qual data, assim que alguém tiver votado.",
          ],
        },
        {
          type: "note",
          tone: "tip",
          text: "Os votos se atualizam ao vivo para todos. Sem sinal, seu voto fica no dispositivo (**Salvo neste dispositivo, enviado quando você voltar a ficar online.**) e é enviado quando a conexão volta. Se a enquete fechou nesse meio-tempo, ele não conta e o app avisa.",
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
            "Abra a enquete: **Fixar** ao lado, no **Calendário**, junto da sua próxima data, ou o nome dela na tela Início. Veja em **Respostas · Fixe uma data**.",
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
            "O custo da sala vira o custo do estúdio do ensaio, e as músicas viram a setlist dele. Se as músicas não puderam ser salvas, a página do ensaio diz quantas faltam, com **Tentar de novo**.",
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
            "Abra a enquete pela tela Início, pelo **Calendário** ou pela notificação.",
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
          text: "Se a enquete ainda estava aberta, quem votou ou devia votar é avisado do cancelamento, e a pergunta sai dos avisos.",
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
            ["Enquete (**Enquete de ensaio · Ativa**)", "Um admin publicou datas para enquete.", "Os membros convidados e os admins."],
            ["Confirmado (**Ensaio · Confirmado**)", "Uma data foi fixada; o ensaio está no calendário.", "Todos que estão no ensaio."],
            ["Recusada, expirada ou excluída", "Fechada sem ensaio (uma proposta expira depois do dia em **Aberta até**).", "Ninguém: sai das listas."],
          ],
        },
        {
          type: "p",
          text: "As enquetes que faltam ficam na tela Início, em **Sua vez**; os admins também veem ali as propostas dos membros. A sua proposta não está na tela Início: está no **Calendário**, junto da sua próxima data, com todas as propostas e enquetes abertas. Elas seguem o filtro de bandas.",
        },
        {
          type: "roles",
          rows: [
            { role: "admin", text: "Publica enquetes, transforma propostas em enquetes, fixa datas, recusa e exclui. Qualquer admin da banda pode fazer isso, não só quem publicou." },
            { role: "member", text: "Propõe (uma vez por semana), vota, responde **Nenhuma destas datas** e vê quem votou em quê." },
            { role: "deputy", text: "Não participa da enquete da banda. Quando uma enquete é para um show, as datas também são pedidas aos substitutos reservados." },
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
            "As conversas com mensagens não lidas vêm primeiro. Uma linha mostra o nome, o horário, a última mensagem e o número de não lidas ou os tiques da sua última mensagem. Embaixo, do que trata a conversa: **Banda**, ou o tipo e o dia do evento.",
            "Cada banda em que você está tem a conversa da banda na lista desde o início, mesmo antes de alguém escrever (“Diga olá à banda”): toque nela para abrir.",
            "Se você está em duas bandas ou mais, a linha também mostra a qual banda ela pertence.",
            "Um ponto verde numa conversa direta indica que a pessoa está online.",
            "Digite pelo menos duas letras em **Buscar conversas…** para encontrar conversas, pessoas e palavras nas mensagens: os resultados são agrupados em **CONVERSAS**, **PESSOAS** e **MENSAGENS**. Toque em uma mensagem para abrir a conversa nessa mensagem, destacada, mesmo que esteja bem para trás. Toque em **Limpar busca** para voltar. Se não há nenhum resultado, a página avisa, e **Limpar** esvazia a busca.",
            "Deslize uma conversa para a esquerda e toque em **Remover** para tirá-la da sua lista. Os outros ficam com a conversa ([[delete-a-chat]]).",
            "Comece uma nova conversa com **Nova conversa** no alto ([[start-a-chat]]). Se ainda não há conversas, a própria página é **Comece uma conversa**.",
          ],
        },
        { type: "shot", id: "shot-chat-inbox", caption: "A caixa de conversas com os filtros por tipo." },
        {
          type: "devices",
          rows: [
            { devices: ["tablet", "web", "duoBook", "duoLand"], text: "A lista fica à esquerda e a conversa que você toca abre à direita, com a linha marcada. Até você tocar em uma, à direita está **Comece uma conversa**: **Uma pessoa da banda**, **A banda toda**, **O pessoal de um show** e **Nova conversa**." },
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
            "Em **Chat**, toque em **Nova conversa** no alto. Num tablet em paisagem, num computador ou num celular de duas telas aberto, sem conversa aberta, é o botão grande à direita.",
            "Escolha o **Tipo de conversa**: **DIRETOS**, **BANDA** ou **EVENTO**. A folha abre em **BANDA**.",
            "Busque uma pessoa (**Buscar admins…** ou **Buscar membros…**), uma banda (**Buscar bandas…**) ou um evento (**Buscar eventos…**).",
            "Toque na linha: a conversa se abre.",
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
            "Digite a mensagem e toque em **Enviar mensagem**. O campo cresce enquanto você escreve e mantém as quebras de linha, então um endereço ou um repertório colado fica como está. Num teclado, Enter envia e Shift+Enter começa uma nova linha; num celular ou tablet é igual com um teclado externo, enquanto o da tela começa uma nova linha.",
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
            "O campo de texto mostra **Respondendo a {name}**. Digite e envie. Toque em **Cancelar resposta** para desistir.",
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
            "Para nos denunciar uma mensagem ou um arquivo de outra pessoa, mantenha pressionado (com mouse, clique com o botão direito) e toque em **Denunciar**: ninguém na banda sabe quem denunciou. Para não receber mais as mensagens de uma pessoa, abra a ficha dela em **Membros** e toque em **Bloquear**. Para desfazer: Banda › Você e ajustes › **Privacidade e conta** › **Pessoas bloqueadas**.",
            "Sem conexão, mensagens, fotos e arquivos ficam na conversa marcados como **Aguardando conexão** e são enviados sozinhos quando você volta a ficar online, mesmo que feche a conversa ou o app. O que não pôde ser enviado diz **Não enviada**: toque em **Tentar de novo** ou **Excluir**. As últimas mensagens de uma conversa que você abriu podem ser lidas de novo sem sinal. Uma mensagem que você abre pela busca ou por uma notificação pode não estar salva neste dispositivo: então a conversa diz **Não foi possível abrir essa mensagem**, e ela abre quando o sinal volta.",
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
          text: "Uma faixa no alto mostra o evento: título, **Hoje** / **Amanhã** ou a data, **Montagem {time}** (ou **Início {time}**) e o lugar, mais **Cancelado** ou **Evento passado** quando for o caso. Toque nela para abrir o evento.",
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
              devices: ["tablet", "web", "duoBook", "duoLand"],
              text: "Numa tela grande (1400 px de largura ou mais) ou num celular de duas telas aberto, um painel de contexto ao lado da conversa mostra os horários (**Montagem**, **Passagem de som**, **Show**, **Fim**), o lugar, o status, **Neste chat · Formação {count}/{total}** e quem está online, com **Abrir o show**.",
            },
          ],
        },
        { type: "shot", id: "shot-event-chat", caption: "Uma conversa de evento com a faixa do evento. Numa tela larga, o painel de contexto fica ao lado." },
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
          text: "O cabeçalho de uma conversa direta mostra **Online** ou **Offline**. As conversas em grupo mostram “{count} membros · {count} online”: toque nele (ou em **Opções**, depois **Pessoas nesta conversa**) para ver todos na conversa, quem é admin e quem está online. Numa conversa de evento, cada pessoa também mostra a resposta ao show.",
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
            ["Só o nome ou as notas mudam", "As pessoas do ensaio e os admins da banda", "Não, só nos avisos"],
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
            "Desative todos os pushes em **Banda › Você e ajustes › Notificações**, com **Notificações push** (“Convites para shows, enquetes, mensagens do chat”). Só as conversas? Desligue ali **Mensagens das conversas**. O sino guarda todas as notificações: abrir uma a marca como lida, só **Excluir** em uma, ou **Excluir** ao lado da lista, a remove.",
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
      a: "Sim, para a enquete: depois do prazo, a enquete mostra **Votação encerrada** e ninguém mais pode votar. Aí um admin fixa uma data ou exclui a enquete.",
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
      a: "Os membros veem **CHAT DO ENSAIO** depois de dizer que vão. Se você disse que não pode, perde o acesso.",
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
    { term: "Enquete de ensaio", definition: "Os dias em que a banda vota antes de um admin escolher um.", see: "create-a-rehearsal-poll" },
    { term: "Quem vota", definition: "Os membros chamados a votar numa enquete. Deixar alguém de fora cria uma lista de convidados.", see: "poll-who-votes-and-deadline" },
    { term: "Votar até", definition: "O dia e o horário em que a enquete para de aceitar votos. Depois disso, a enquete mostra Votação encerrada.", see: "poll-who-votes-and-deadline" },
    { term: "Favorita", definition: "A data da enquete que ainda não passou com mais votos até agora.", see: "vote-in-a-rehearsal-poll" },
    { term: "Nenhuma destas datas", definition: "Uma resposta em uma enquete: nenhum dia oferecido funciona. Apaga os seus votos nas datas que ainda não passaram e avisa o admin.", see: "vote-in-a-rehearsal-poll" },
    { term: "Fixar", definition: "Escolher a data vencedora de uma enquete, o que cria o ensaio.", see: "lock-in-a-poll-date" },
    { term: "Número de livres", definition: "Quantos membros não têm nada no calendário num horário, por exemplo “4 de 5 livres”. Só aparece o número.", see: "create-a-rehearsal-poll" },
    { term: "Músicas de um ensaio", definition: "As músicas a trabalhar naquele dia. Na página do ensaio, o título diz o dia, como **MÚSICAS DE AMANHÃ**.", see: "rehearsal-songs-and-prep-tasks" },
    { term: "Tipo de sessão", definition: "Banda completa, Vozes, Ritmo, Acústico ou Outro: dá o nome ao ensaio e pré-seleciona o elenco.", see: "create-a-rehearsal" },
    { term: "Conversa da banda", definition: "A conversa única de que todos os membros ativos de uma banda participam.", see: "start-a-chat" },
    { term: "Conversa do evento", definition: "A conversa de um show ou ensaio, para a formação e os admins.", see: "event-and-rehearsal-chats" },
    { term: "Faixa do evento", definition: "A barra no alto de uma conversa de evento com a data, o horário de montagem ou de início e o lugar.", see: "event-and-rehearsal-chats" },
    { term: "Tiques de confirmação", definition: "Os sinais ao lado das suas mensagens: enviando, enviado, entregue, lido.", see: "message-receipts-and-online-status" },
  ],
};

export default together;
