import type { AreaText } from '../../types';

export const scoresTexts: AreaText['articles'] = [
  {
    id: "read-a-digital-score",
    title: "Ler a sua parte numa partitura digital",
    summary: "Abra uma música com partitura digital e veja a sua parte; enquanto você toca, o compasso tocado se acende.",
    roles: ["admin","member","deputy"],
    kind: "task",
    keywords: ["partitura","notas","partes","MusicXML","minha parte","ler música"],
    related: ["read-a-song","follow-the-tempo","offline-mode"],
    body: [
      { type: "steps", items: [
        "Abra uma música que tenha partitura digital. Se você tem uma parte, ela está em **Partitura**.",
        "Se o app perguntar **Qual parte você toca?**, escolha a sua.",
        "Toque no nome da parte para abrir outra ou, se houver mais de uma, a **Partitura completa**.",
      ] },
      { type: "list", title: "Acompanhar a banda", items: [
        "Na página da música também, sua parte anda com a música quando você toca em **Reproduzir**.",
        "Na sua parte, **Meu lápis** escreve em uma nota ou no compasso inteiro. Uma marca em uma nota fica naquela parte; uma em um compasso aparece na grade e em todas as partes. Veja [[my-pencil]].",
        "Uma tablatura em outro tom também se move: as casas são escolhidas de novo para uma mão, e uma nota que as cordas não tocam aparece como “?”.",
        "Enquanto você toca, quando a música é acompanhada (veja [[follow-the-tempo]]), o compasso tocado se acende na sua parte. Numa pausa longa, você vê a contagem dos compassos.",
        "Se os compassos da partitura não são os que a música segue, a partitura fica parada.",
        "Sem sinal: com **Download automático** ativado, os apps de celular e tablet guardam as partituras das setlists da banda. Prepare o show enquanto há internet e a sua parte abre no local. Com **Só com Wi-Fi** ativado, elas esperam o Wi-Fi. Na web, abra a partitura uma vez com conexão.",
        "**Banda** › **Você e ajustes** › **Configurações** › **Offline e sincronia** mostra o espaço que as partituras ocupam neste dispositivo.",
      ] },
    ],
  },
  {
    id: "add-a-digital-score",
    title: "Adicionar uma partitura digital a uma música",
    summary: "Escolha um arquivo MusicXML, confira quem toca o quê e distribua as partes.",
    roles: ["admin"],
    kind: "task",
    keywords: ["adicionar partitura","importar partitura","MusicXML","mxl","MuseScore","Sibelius","Finale","Dorico","partes","arranjador"],
    related: ["read-a-digital-score","song-menu-actions","edit-or-delete-a-song"],
    body: [
      { type: "steps", items: [
        "Abra a música e, em **Arquivos**, toque em **Adicionar uma partitura digital**.",
        "Toque em **Escolher um arquivo** e pegue um arquivo MusicXML (.musicxml ou .mxl). MuseScore, Sibelius, Finale e Dorico conseguem exportar. Os arquivos próprios deles (.mscz, .sib) não funcionam.",
        "Confira quem toca o quê. O app preenche pelo instrumento de cada membro, e você pode mudar. Mais de uma pessoa pode dividir uma parte.",
        "Toque em **Distribuir as partes**. Quem recebe uma parte recebe uma notificação.",
      ] },
      { type: "list", title: "Depois", items: [
        "Em **Arquivos**, **Partes** muda quem toca o quê.",
        "**Substituir o arquivo** coloca uma versão corrigida. Cada um fica com a parte que continua nela.",
        "**Remover a partitura** a tira de toda a banda. A música fica.",
        "Só um PDF? Adicione com **Adicionar um arquivo**. Ele não é dividido em partes, mas as páginas podem seguir a música se ela também tem a letra ou a grade: veja [[score-pages]].",
        "Um arquivo pode ter até 20 MB. Para adicionar é preciso conexão.",
      ] },
    ],
  },
  {
    id: "lead-with-a-digital-score",
    title: "Levar todos a um compasso da partitura",
    summary: "Quem conduz a banda pode levar todas as partes a uma letra ou a um número de compasso.",
    roles: ["admin","member"],
    kind: "task",
    keywords: ["salto","número do compasso","letra","levar todos","comandar","partitura"],
    related: ["read-a-digital-score","follow-the-tempo"],
    body: [
      { type: "steps", items: [
        "Na tela da música, abra a sua parte da partitura.",
        "Toque em **Levar todos para…**.",
        "Escolha uma letra ou digite um **Número do compasso** e toque no botão para ir: a parte de todos vai para lá.",
      ] },
      { type: "list", title: "Bom saber", items: [
        "Só quem conduz a banda vê **Levar todos para…**.",
        "Funciona quando a partitura acompanha a música.",
      ] },
    ],
  },
];
