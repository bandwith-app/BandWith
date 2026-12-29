import type { AreaText } from '../../types';

/** Paid plans (docs switch plans): the texts of ../../plans.ts, same ids and block order. */
export const plansTexts: AreaText['articles'] = [
  {
    id: "plans-overview",
    title: "Planos: Free, Pro e Bandleader",
    summary: "O que cada plano dá a uma banda, o que nunca tem limite e quem paga.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["plano", "planos", "preços", "preço", "assinatura", "grátis", "free", "pro", "bandleader", "limites", "upgrade", "pago"],
    related: ["plan-screen", "plan-limits", "pro-trial", "choose-a-plan", "bandleader-plan", "founding-band"],
    body: [
      {
        type: "p",
        text: "O plano é da banda, não de uma pessoa. Toda banda começa no **Free**: a música, o palco, as pessoas e o dinheiro da banda são grátis em todos os planos. O **Pro** é para uma banda que trabalha com clientes, ou que quer o clique separado do playback. O **Bandleader** dá o Pro a várias bandas administradas pela mesma pessoa, com um só pagamento. Quando um plano pode ser escolhido, um admin vê os preços e os números exatos em **Plano**.",
      },
      {
        type: "table",
        head: ["Plano", "Para"],
        rows: [
          ["**Free**", "Toda banda: tudo o que você precisa para tocar, com um limite na quantidade de algumas coisas"],
          ["**Pro**", "Uma banda que trabalha com clientes com frequência, ou que quer o clique separado do playback: mais eventos com clientes, admins, armazenamento e histórico nos gráficos, e sem a marca BandWith nos documentos"],
          ["**Bandleader**", "Uma pessoa que administra duas ou mais bandas: Pro em cada uma delas, até um certo número de bandas"],
        ],
      },
      {
        type: "list",
        title: "O que um plano conta",
        items: [
          "**Eventos com clientes este mês**: um show conta uma vez, na primeira vez que um orçamento ou um contrato chega ao cliente. O mês segue o fuso horário da banda.",
          "**Admins**: quantas pessoas administram a banda.",
          "**Armazenamento**: os arquivos da própria banda. As notas e os arquivos pessoais dos membros nunca contam.",
          "O histórico nos gráficos de **Estatísticas**.",
          "O clique separado do playback, de um lado: com o Pro.",
          "A marca “Feito com BandWith” nos PDFs de orçamento e de setlist.",
          "Quantas bandas Free uma pessoa administra como admin.",
        ],
      },
      {
        type: "list",
        title: "Nunca tem limite, em nenhum plano",
        items: [
          "Músicas, setlists, a tela da música e a Cabine, com o playback como está.",
          "Setlists guardadas no dispositivo para quando não há sinal.",
          "Membros e substitutos.",
          "Ensaios, enquetes, chat, listas de tarefas e equipamento.",
          "Cachês, pagamentos aos músicos, o resumo do dinheiro, as exportações e os documentos de fim de ano.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Vê o plano, o que a banda usa, e escolhe ou troca o plano. Um admin paga; os outros admins nunca pagam." },
          { role: "member", text: "Vê em que plano a banda está. Os membros nunca pagam e nunca veem preços: um aviso sobre o plano diz para falarem com um admin da banda." },
        ],
      },
      { type: "note", tone: "tip", text: "Voltar para o Free nunca apaga nada. O que passa de um limite do Free continua lá, para ler e usar; só as coisas novas acima do limite esperam por espaço." },
    ],
  },
  {
    id: "plan-screen",
    title: "Ver o plano da sua banda",
    summary: "O cartão do plano na página Banda mostra aos admins o plano da banda; toque nele para ver o que a banda usa e o que você pode fazer em seguida. Os membros o veem como uma linha.",
    roles: ["admin", "member"],
    kind: "task",
    keywords: ["plano", "ajustes", "configurações", "uso", "medidor", "armazenamento usado", "eventos com clientes", "admins", "assinatura"],
    related: ["plans-overview", "plan-limits", "choose-a-plan"],
    body: [
      {
        type: "steps",
        items: [
          "Abra **Banda** (a última aba). Os admins veem o cartão escuro **O plano da sua banda** depois das coisas deles, com o plano da banda em que estão. Os membros veem, em vez disso, uma linha depois das coisas deles: o plano da banda e que o admin cuida dele.",
          "Toque no cartão. Para um admin de uma banda Free, ele mostra **Mudar para Pro**.",
        ],
      },
      { type: "shot", id: "plans-screen", caption: "O plano para um admin no Free: o teste, o pagamento e o que a banda usa." },
      {
        type: "list",
        title: "O que a tela mostra",
        items: [
          "O nome da banda, o plano (**Free**, **Pro** ou **Bandleader**) e uma linha sobre ele: os dias que faltam de um teste, até quando dura um plano oferecido pela BandWith, ou quem paga.",
          "Para os admins, **O que sua banda usa**: **Eventos com clientes este mês**, **Admins** e **Armazenamento**, cada um com um medidor. O medidor fica vermelho quando a banda passa do número.",
          "Quando a banda pode testar o Pro: **Testar o Pro grátis por … dias** ([[pro-trial]]).",
          "Quando dá para escolher um plano aqui: **Escolher Pro para esta banda** e, para um admin de duas ou mais bandas, **Escolher Bandleader** ([[choose-a-plan]]).",
          "Para um admin de duas ou mais bandas: o cartão **Bandleader** ([[bandleader-plan]]).",
          "Para uma banda fundadora: o cartão **Banda fundadora** ([[founding-band]]).",
          "Para quem paga, admin ou não: **Gerenciar pagamento** ou **Gerenciar assinatura**.",
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "Tudo o que está acima." },
          { role: "member", text: "O nome do plano e “Sua banda está no … O admin cuida do plano: você nunca paga pela banda.” Sem medidores, preços nem botões. Um membro que paga pela banda lê “Pago por você.” e tem **Gerenciar pagamento** ou **Gerenciar assinatura**." },
        ],
      },
      { type: "p", text: "O mesmo cartão está na página **Banda**. Antes de os planos começarem, os admins também veem na tela Início um cartão com o dia em que eles começam. Toque nele para abrir o plano, ou toque no X para escondê-lo." },
    ],
  },
  {
    id: "plan-limits",
    title: "Quando a banda chega a um limite",
    summary: "O que acontece quando uma banda no Free não tem espaço para um novo evento com cliente, admin, arquivo ou banda.",
    roles: ["admin", "member"],
    kind: "reference",
    keywords: ["limite", "sem espaço", "armazenamento cheio", "evento com cliente", "tornar admin", "upgrade", "aviso do plano", "histórico das estatísticas"],
    related: ["plans-overview", "plan-screen", "pro-trial", "choose-a-plan"],
    body: [
      {
        type: "p",
        text: "Quando uma ação precisa de mais espaço do que o plano tem, um painel com o título **Seu plano** diz o que está cheio. Nada do que já existe é tocado, e o que você estava escrevendo fica salvo.",
      },
      { type: "shot", id: "plans-limit", caption: "O aviso de limite para um admin, quando o evento com cliente do mês já foi usado." },
      {
        type: "table",
        head: ["O que está cheio", "O que acontece"],
        rows: [
          ["Eventos com clientes este mês", "**Sem espaço para um novo evento com cliente este mês**. O orçamento ou o contrato fica como rascunho. Revisões, reenvios e os documentos seguintes do mesmo show nunca contam de novo."],
          ["Armazenamento", "**O armazenamento da banda está cheio**. Os arquivos que já estão lá continuam disponíveis para ler, tocar e baixar; um novo envio espera por espaço."],
          ["Admins", "**Sem espaço para outro admin**. Em **Membros**, **Tornar admin** fica apagado, com o número de admins para os quais o plano tem espaço."],
          ["Bandas Free que você administra", "Uma conta administra como admin um número limitado de bandas Free. Para administrar mais uma, passe uma das suas para o Pro, ou deixe que outra pessoa a crie e convide você."],
          ["Histórico dos gráficos", "**Estatísticas** mostra os últimos dias que o plano inclui, com uma linha que diz isso. As exportações e o resumo do dinheiro nunca são cortados."],
        ],
      },
      {
        type: "roles",
        rows: [
          { role: "admin", text: "O painel tem **Ver seu plano** e **Agora não**, e **Testar o Pro** quando a banda pode testar o Pro." },
          { role: "member", text: "O painel mostra o nome do admin, por exemplo “Alex Kim, o admin, cuida do plano.”, com um botão para mandar uma mensagem, e **Fechar**." },
        ],
      },
      { type: "note", tone: "tip", text: "O painel nunca abre por cima da tela da música nem da Cabine. Uma contagem que se renova a cada mês recomeça no primeiro dia do mês da banda." },
    ],
  },
  {
    id: "pro-trial",
    title: "Testar o Pro grátis",
    summary: "Comece um teste do Pro para a sua banda: sem cartão, uma vez por conta.",
    roles: ["admin"],
    kind: "task",
    keywords: ["teste", "teste grátis", "período de teste", "testar o pro", "experimentar o pro", "sem cartão", "fim do teste do pro"],
    related: ["plans-overview", "plan-screen", "choose-a-plan"],
    body: [
      {
        type: "steps",
        items: [
          "Abra **Banda** (a última aba) e toque no cartão **O plano da sua banda**.",
          "Em **Testar o Pro grátis por … dias**, toque em **Testar o Pro**. A banda passa para o Pro na hora.",
        ],
      },
      { type: "p", text: "Um painel de limite também oferece o teste: toque ali em **Testar o Pro**." },
      {
        type: "list",
        items: [
          "Não é preciso cartão, e nada é cobrado quando o teste termina.",
          "Cada conta pode começar um teste. Uma banda que já teve um plano não tem teste.",
          "Na última semana, um cartão na tela Início diz quando o teste termina (um toque nele abre o plano), e um aviso chega em Avisos 7 dias e 1 dia antes.",
          "Quando termina, a banda volta para o Free: nada é apagado. Para continuar no Pro, escolha-o antes do fim ([[choose-a-plan]]).",
        ],
      },
    ],
  },
  {
    id: "choose-a-plan",
    title: "Escolher o Pro ou o Bandleader",
    summary: "Pague um plano na web ou nos apps para celular e tablet, troque-o ou cancele-o.",
    roles: ["admin"],
    kind: "task",
    keywords: ["comprar", "pagar", "assinar", "upgrade", "mensal", "anual", "cancelar", "gerenciar pagamento", "gerenciar assinatura", "restaurar compras", "fatura", "recibo"],
    related: ["plans-overview", "plan-screen", "bandleader-plan", "founding-band"],
    body: [
      {
        type: "steps",
        items: [
          "Na banda que precisa do plano, abra **Banda** (a última aba) e toque no cartão **O plano da sua banda** (**Mudar para Pro** no Free).",
          "Em **Escolher Pro para esta banda** (ou **Escolher Bandleader**), toque no botão mensal ou no anual. Cada um mostra seu preço; na web o anual também diz quanto você economiza. Impostos, se houver, aparecem antes de pagar. Enquanto o preço carrega, os botões dizem **Mensal** e **Anual**.",
          "Pague na janela que abre. O preço e os eventuais impostos aparecem ali antes de você pagar.",
          "De volta ao app, **Pagamento recebido, estamos ativando seu plano** fica na tela até o plano chegar, em geral em poucos instantes. Enquanto isso não há nada para comprar, e você pode sair da página.",
        ],
      },
      {
        type: "devices",
        rows: [
          { devices: ["web"], text: "O pagamento é um checkout seguro no navegador. Os recibos chegam por e-mail." },
          { devices: ["phone", "tablet"], text: "O pagamento passa pela sua conta da App Store ou do Google Play. Abaixo dos botões: quando o plano se renova, **Termos de Serviço**, **Política de Privacidade** e **Restaurar compras** (para um plano comprado em outro dispositivo com a mesma conta da loja)." },
        ],
      },
      {
        type: "list",
        title: "Trocar ou cancelar",
        items: [
          "Quem paga vê **Gerenciar pagamento** (planos pagos na web) ou **Gerenciar assinatura** (planos pagos numa loja). Ali você troca o cartão, passa de mensal para anual ou o contrário, ou cancela.",
          "Do Pro para o Bandleader: na App Store começa na hora. Na web e no Google Play, cancele primeiro o Pro e depois escolha o Bandleader: ele cobre a banda quando o Pro termina.",
          "Numa loja, uma descida ou uma troca entre mensal e anual começa na renovação seguinte; a loja diz quando.",
          "Um plano cancelado dura até o fim do período já pago. Depois a banda fica no Free: nada é apagado.",
          "Quando um pagamento não passa, quem paga vê isso no alto do Início e em **Plano**, com o último dia para atualizar o cartão. A banda mantém o plano até esse dia. Escolha **Atualizar o cartão**: não há nada para comprar de novo.",
          "Quando dois admins pagam pela mesma banda, cada um lê em **Plano** e em Avisos qual plano está em uso. A banda só precisa de um: o outro deve ser cancelado.",
        ],
      },
      { type: "note", tone: "privacy", text: "Um admin paga pela banda. Os outros admins e os membros nunca pagam, e os membros nunca veem preços." },
    ],
  },
  {
    id: "bandleader-plan",
    title: "Bandleader: Pro em todas as bandas que você administra",
    summary: "Um só plano para quem administra duas ou mais bandas, e como ele as cobre.",
    roles: ["admin"],
    kind: "reference",
    keywords: ["bandleader", "várias bandas", "múltiplas bandas", "duas bandas", "um só pagamento", "bandas que você administra"],
    related: ["plans-overview", "choose-a-plan", "several-bands"],
    body: [
      {
        type: "p",
        text: "O **Bandleader** é oferecido só a um admin de duas ou mais bandas. Ele dá o Pro às bandas que você administra como admin, até um certo número de bandas, com um só pagamento. Cada banda continua separada: nome, músicas, documentos, admins e armazenamento próprios.",
      },
      { type: "shot", id: "plans-bandleader", caption: "O cartão Bandleader para um admin de duas bandas." },
      {
        type: "list",
        title: "O cartão Bandleader em Plano",
        items: [
          "Uma linha que compara com o que você precisa: quando só uma banda precisa do Pro, ela diz que o Pro nessa banda custa menos.",
          "**Bandas que você administra**: cada banda com uma linha, por exemplo **Coberta pelo seu plano Bandleader.**, **No Free, num limite do Free.** ou **No Pro, pago por outro admin.** com o dia em que ela pode entrar.",
        ],
      },
      {
        type: "list",
        title: "Como as bandas entram e saem",
        items: [
          "Uma banda no Pro que você paga na App Store entra na hora, com o tempo não usado creditado pela Apple. Um Pro pago na web ou no Google Play é cancelado antes, e a banda entra quando ele termina. Uma banda no Pro paga por outro admin só entra quando esse plano termina: ninguém paga duas vezes e nada é cancelado no lugar de outra pessoa.",
          "Uma banda com o Pro oferecido pela BandWith fica com ele e não ocupa uma vaga.",
          "Quando você deixa de ser admin de uma banda coberta, ela continua coberta até o fim do período pago e depois volta para o Free.",
          "Quando você volta para o Pro, uma banda que você administra fica com o Pro e as outras voltam para o Free quando a mudança começa. Nada é apagado.",
          "Os outros admins das bandas nunca pagam.",
        ],
      },
    ],
  },
  {
    id: "founding-band",
    title: "Bandas fundadoras",
    summary: "As bandas que criaram um ensaio ou um show antes do início dos planos recebem o Pro por um tempo e mantêm um preço mais baixo.",
    roles: ["admin"],
    kind: "reference",
    keywords: ["fundadora", "fundador", "primeiras bandas", "desconto", "preço de fundador"],
    related: ["plans-overview", "choose-a-plan"],
    body: [
      {
        type: "p",
        text: "Uma banda que criou pelo menos um ensaio ou um show antes do início dos planos é uma banda fundadora. Desde esse dia, ela fica no Pro de graça por alguns meses, e os seus admins veem o cartão **Banda fundadora** em **Plano**, com a data final.",
      },
      {
        type: "list",
        items: [
          "Escolha o Pro ou o Bandleader antes dessa data e o preço de fundador fica enquanto o plano continuar ativo.",
          "Você pode assinar a qualquer momento nesses meses grátis. O primeiro pagamento é no dia em que você assina, e os meses grátis terminam aí. Se o plano terminar antes deles, a banda volta aos meses grátis até a data deles.",
          "Trocar entre mensal e anual mantém o preço. Um pagamento recuperado a tempo também.",
          "Voltar para o Free acaba com ele.",
          "Um admin de uma banda fundadora também tem o preço de fundador no Bandleader.",
        ],
      },
    ],
  },
];
