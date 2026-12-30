// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import type { Texts } from "./i18n";

// Texts that pkg/office writes in English, with {0} where the Go code has %s, %d or %v. They are translated when they
// are shown, so a saved goal follows the language too. office.test.ts fails when one of them changes in the Go code.
export const OfficeServerTexts: Texts = {
    // progress
    "The tests pass before any change.": {
        pt: "Os testes passam antes de qualquer mudança.",
        es: "Las pruebas pasan antes de cualquier cambio.",
    },
    "Tests failed (round {0} of {1}).": {
        pt: "Os testes falharam (rodada {0} de {1}).",
        es: "Las pruebas fallaron (ronda {0} de {1}).",
    },
    "Tests passed.": { pt: "Os testes passaram.", es: "Las pruebas pasaron." },
    "Files changed after the tests, so I'm running them again.": {
        pt: "Arquivos mudaram depois dos testes, então vou rodar os testes de novo.",
        es: "Cambiaron archivos después de las pruebas, así que las ejecuto otra vez.",
    },
    "Files changed after the tests, so I'm testing and reviewing again before delivering.": {
        pt: "Arquivos mudaram depois dos testes, então vou testar e revisar de novo antes de entregar.",
        es: "Cambiaron archivos después de las pruebas, así que pruebo y reviso otra vez antes de entregar.",
    },
    "Delivered on branch {0}.": { pt: "Entregue na branch {0}.", es: "Entregado en la rama {0}." },
    "The unfinished work is saved on branch {0}.": {
        pt: "O trabalho inacabado está salvo na branch {0}.",
        es: "El trabajo sin terminar está guardado en la rama {0}.",
    },
    "{0} is working again.": { pt: "{0} voltou a trabalhar.", es: "{0} volvió a trabajar." },
    "Whoever used {0} now works with {1}, until the end of this goal.": {
        pt: "Quem usava {0} agora trabalha com {1}, até o fim deste objetivo.",
        es: "Quien usaba {0} ahora trabaja con {1}, hasta el final de este objetivo.",
    },
    "{0} now works with {1} instead of {2}, until the end of this goal.": {
        pt: "{0} agora trabalha com {1} em vez de {2}, até o fim deste objetivo.",
        es: "{0} ahora trabaja con {1} en lugar de {2}, hasta el final de este objetivo.",
    },
    "{0} and {1} now use the same program, so the review is less independent in this goal.": {
        pt: "{0} e {1} agora usam o mesmo programa, então a revisão é menos independente neste objetivo.",
        es: "{0} y {1} ahora usan el mismo programa, así que la revisión es menos independiente en este objetivo.",
    },
    "{0} isn't installed on this computer, so {1} works with {2} in this goal.": {
        pt: "{0} não está instalado neste computador, então {1} trabalha com {2} neste objetivo.",
        es: "{0} no está instalado en este equipo, así que {1} trabaja con {2} en este objetivo.",
    },
    "{0} couldn't start, because {1} isn't logged in.": {
        pt: "{0} não conseguiu começar, porque falta entrar na conta em {1}.",
        es: "{0} no pudo empezar, porque falta iniciar sesión en {1}.",
    },
    "{0} couldn't start {1}.": {
        pt: "{0} não conseguiu iniciar {1}.",
        es: "{0} no pudo iniciar {1}.",
    },
    "I called {0} to have a look: {1}": {
        pt: "Chamei {0} para dar uma olhada: {1}",
        es: "Llamé a {0} para que echara un vistazo: {1}",
    },
    "The developers have been working on this round for {0} minutes.": {
        pt: "Os devs estão nesta rodada há {0} minutos.",
        es: "Los desarrolladores llevan {0} minutos en esta ronda.",
    },
    "{0} wrote you a note.": { pt: "{0} mandou um recado.", es: "{0} envió una nota." },

    // what the user chose with a button
    "Stop everything.": { pt: "Parar tudo.", es: "Parar todo." },
    "Plan approved.": { pt: "Plano aprovado.", es: "Plan aprobado." },
    "Delivery approved.": { pt: "Entrega aprovada.", es: "Entrega aprobada." },
    "Accept the work as it is.": { pt: "Aceitar o trabalho como está.", es: "Aceptar el trabajo como está." },
    "Cancelled.": { pt: "Encerrado.", es: "Terminado." },

    // why the work came back or stopped
    "The tests still fail": { pt: "Os testes ainda falham", es: "Las pruebas siguen fallando" },
    "Nothing was changed": { pt: "Nada foi alterado", es: "No se cambió nada" },
    "The reviewer still asks for changes": {
        pt: "A revisão ainda pede mudanças",
        es: "La revisión sigue pidiendo cambios",
    },
    "The CTO still asks for changes": { pt: "CTO ainda pede mudanças", es: "CTO sigue pidiendo cambios" },
    "{0} still asks for changes": { pt: "{0} ainda pede mudanças", es: "{0} sigue pidiendo cambios" },
    "{0} still ask for changes": { pt: "{0} ainda pedem mudanças", es: "{0} siguen pidiendo cambios" },
    "{0} after {1} rounds.": { pt: "{0} depois de {1} rodadas.", es: "{0} después de {1} rondas." },
    "{0} after a correction.": { pt: "{0} depois de uma correção.", es: "{0} después de una corrección." },
    "{0} after a correction, so the CTO decides.": {
        pt: "{0} depois de uma correção, então a decisão fica com CTO.",
        es: "{0} después de una corrección, así que decide CTO.",
    },
    "{0} I stopped here so you can decide.": {
        pt: "{0} Parei aqui para você decidir.",
        es: "{0} Paré aquí para que decidas.",
    },
    "You stopped the office. Everything is closed and the work so far is kept.": {
        pt: "Você parou o escritório. Está tudo fechado e o trabalho feito até aqui está guardado.",
        es: "Paraste la oficina. Todo está cerrado y el trabajo hecho hasta ahora se conserva.",
    },
    "This goal reached its cost limit of US$ {0}, so I stopped the office. Everything is closed and the work so far is kept.":
        {
            pt: "Este objetivo chegou ao limite de custo de US$ {0}, então parei o escritório. Está tudo fechado e o trabalho feito até aqui está guardado.",
            es: "Este objetivo llegó a su límite de coste de US$ {0}, así que paré la oficina. Todo está cerrado y el trabajo hecho hasta ahora se conserva.",
        },
    "NyxTerm was closed while this was running.": {
        pt: "O NyxTerm foi fechado enquanto isto rodava.",
        es: "NyxTerm se cerró mientras esto estaba en marcha.",
    },
    "The Office was closed while this was running.": {
        pt: "O Office foi fechado enquanto isto rodava.",
        es: "La Office se cerró mientras esto estaba en marcha.",
    },
    "Couldn't create the separate copy of the project: {0}": {
        pt: "Não consegui criar a cópia separada do projeto: {0}",
        es: "No pude crear la copia separada del proyecto: {0}",
    },
    "The setup command ({0}) failed:\n{1}": {
        pt: "O comando de preparação ({0}) falhou:\n{1}",
        es: "El comando de preparación ({0}) falló:\n{1}",
    },
    "the office folder {0} has uncommitted changes from an earlier run on branch {1}; commit or discard them there first":
        {
            pt: "a pasta do escritório {0} tem mudanças sem commit de um objetivo anterior na branch {1}; antes, faça commit ou descarte essas mudanças lá",
            es: "la carpeta de la oficina {0} tiene cambios sin commit de un objetivo anterior en la rama {1}; primero haz commit o descártalos allí",
        },
    "Couldn't read the changes: {0}": {
        pt: "Não consegui ler as mudanças: {0}",
        es: "No pude leer los cambios: {0}",
    },
    "Couldn't commit the work: {0}": {
        pt: "Não consegui fazer o commit do trabalho: {0}",
        es: "No pude hacer el commit del trabajo: {0}",
    },
    "Couldn't save the unfinished work: {0}. The files are still in {1}.": {
        pt: "Não consegui salvar o trabalho inacabado: {0}. Os arquivos continuam em {1}.",
        es: "No pude guardar el trabajo sin terminar: {0}. Los archivos siguen en {1}.",
    },
    "Couldn't bring back the files of this goal: {0}": {
        pt: "Não consegui trazer de volta os arquivos deste objetivo: {0}",
        es: "No pude recuperar los archivos de este objetivo: {0}",
    },
    "Couldn't open the terminal of {0}: {1}": {
        pt: "Não consegui abrir o terminal de {0}: {1}",
        es: "No pude abrir el terminal de {0}: {1}",
    },
    "Couldn't write to the terminal of {0}: {1}": {
        pt: "Não consegui escrever no terminal de {0}: {1}",
        es: "No pude escribir en el terminal de {0}: {1}",
    },
    "{0} is waiting in the terminal, probably asking you to trust the folder or to log in. Open it to continue.": {
        pt: "{0} está esperando no terminal, provavelmente pedindo para confiar na pasta ou fazer login. Abra o terminal para continuar.",
        es: "{0} está esperando en el terminal, probablemente pidiéndote confiar en la carpeta o iniciar sesión. Ábrelo para continuar.",
    },
    "{0} couldn't answer. Open the terminal to see why, or write again.": {
        pt: "{0} não conseguiu responder. Abra o terminal para ver o motivo, ou escreva de novo.",
        es: "{0} no pudo responder. Abre el terminal para ver por qué, o escribe de nuevo.",
    },
    "{0} stopped without finishing. Open the terminal to see why.": {
        pt: "{0} parou sem terminar. Abra o terminal para ver o motivo.",
        es: "{0} paró sin terminar. Abre el terminal para ver por qué.",
    },
    "{0} stopped responding. Open the terminal to see why.": {
        pt: "{0} parou de responder. Abra o terminal para ver o motivo.",
        es: "{0} dejó de responder. Abre el terminal para ver por qué.",
    },
    "{0} didn't pick up the task. Open the terminal to see why.": {
        pt: "{0} não pegou a tarefa. Abra o terminal para ver o motivo.",
        es: "{0} no tomó la tarea. Abre el terminal para ver por qué.",
    },
    "The terminal of {0} was closed.": { pt: "O terminal de {0} foi fechado.", es: "El terminal de {0} se cerró." },
    "{0} had to stop: {1}": { pt: "{0} teve que parar: {1}", es: "{0} tuvo que parar: {1}" },
    "{0} had to stop.": { pt: "{0} teve que parar.", es: "{0} tuvo que parar." },

    // the project folder
    "Enter the full path of a project folder.": {
        pt: "Digite o caminho completo da pasta de um projeto.",
        es: "Escribe la ruta completa de la carpeta de un proyecto.",
    },
    "This folder doesn't exist.": { pt: "Esta pasta não existe.", es: "Esta carpeta no existe." },

    // answers to a request that can't be done
    "the office has moved on": { pt: "o escritório já seguiu em frente", es: "la oficina ya siguió adelante" },
    "write the goal first": { pt: "escreva o objetivo primeiro", es: "escribe primero el objetivo" },
    "the goal is too long": { pt: "o objetivo está longo demais", es: "el objetivo es demasiado largo" },
    "the cost limit can't be negative": {
        pt: "o limite de custo não pode ser negativo",
        es: "el límite de coste no puede ser negativo",
    },
    "{0} uses {1}, which isn't installed on this computer": {
        pt: "{0} usa {1}, que não está instalado neste computador",
        es: "{0} usa {1}, que no está instalado en este ordenador",
    },
    "{0} isn't installed on this computer": {
        pt: "{0} não está instalado neste computador",
        es: "{0} no está instalado en este ordenador",
    },
    "run not found": { pt: "objetivo não encontrado", es: "objetivo no encontrado" },
    "this goal is open in another office": {
        pt: "este objetivo está aberto em outro escritório",
        es: "este objetivo está abierto en otra oficina",
    },
    "this goal was ended, so the team is gone": {
        pt: "este objetivo foi encerrado, então a equipe já saiu",
        es: "este objetivo se terminó, así que el equipo ya se fue",
    },
    "the message is too long": { pt: "a mensagem está longa demais", es: "el mensaje es demasiado largo" },
    "nothing to resume": { pt: "não há nada para retomar", es: "no hay nada que reanudar" },
    "this goal reached its cost limit. Raise the limit to go on": {
        pt: "este objetivo chegou ao limite de custo. Aumente o limite para continuar",
        es: "este objetivo llegó a su límite de coste. Sube el límite para seguir",
    },
    "write your message first": { pt: "escreva a sua mensagem primeiro", es: "escribe primero tu mensaje" },
    "this question was already answered": {
        pt: "esta pergunta já foi respondida",
        es: "esta pregunta ya fue respondida",
    },
    "this isn't possible right now": { pt: "isto não é possível agora", es: "esto no es posible ahora" },
    "up to {0} agents can work at the same time": {
        pt: "até {0} agentes podem trabalhar ao mesmo tempo",
        es: "hasta {0} agentes pueden trabajar a la vez",
    },
    "the personality of {0} is too long": {
        pt: "a personalidade de {0} está longa demais",
        es: "la personalidad de {0} es demasiado larga",
    },
    "every agent needs a name and a role": {
        pt: "todo agente precisa de um nome e uma função",
        es: "cada agente necesita un nombre y una función",
    },
    "choose when {0} takes part": { pt: "escolha quando {0} participa", es: "elige cuándo participa {0}" },
    "an office can have up to {0} agents of your own": {
        pt: "um escritório pode ter até {0} agentes criados por você",
        es: "una oficina puede tener hasta {0} agentes creados por ti",
    },
    "a team can have up to {0} agents": {
        pt: "uma equipe pode ter até {0} agentes",
        es: "un equipo puede tener hasta {0} agentes",
    },

    // finding models
    "no account is connected. Run opencode auth login": {
        pt: "nenhuma conta conectada. Rode opencode auth login",
        es: "no hay ninguna cuenta conectada. Ejecuta opencode auth login",
    },
    "it returned no models": { pt: "não devolveu nenhum modelo", es: "no devolvió ningún modelo" },
    "it didn't answer in time": { pt: "não respondeu a tempo", es: "no respondió a tiempo" },
    "it closed without answering": { pt: "fechou sem responder", es: "se cerró sin responder" },
    "it isn't installed on this computer": {
        pt: "não está instalado neste computador",
        es: "no está instalado en este ordenador",
    },

    // profiles
    Architect: { pt: "Arquiteto", es: "Arquitecto" },
    "Small steps, working code": {
        pt: "Passos pequenos, código funcionando",
        es: "Pasos pequeños, código que funciona",
    },
    "After you approve the plan": { pt: "Depois que você aprova o plano", es: "Después de que apruebas el plan" },
    "Senior tech lead. Finds the simplest way to build it within the project's own patterns, writes the tests and answers for all the code.":
        {
            pt: "Tech lead sênior. Acha o jeito mais simples de construir dentro dos padrões do projeto, escreve os testes e responde por todo o código.",
            es: "Tech lead sénior. Encuentra la forma más simple de construirlo dentro de los patrones del proyecto, escribe las pruebas y responde por todo el código.",
        },
    "Code with tests, and a summary of what changed and what couldn't be done": {
        pt: "Código com testes, e um resumo do que mudou e do que não deu para fazer",
        es: "Código con pruebas, y un resumen de lo que cambió y lo que no se pudo hacer",
    },
    "Weakens a test to make it pass or hides that something failed": {
        pt: "Enfraquece um teste para ele passar ou esconde que algo falhou",
        es: "Debilita una prueba para que pase u oculta que algo falló",
    },
    'Hands-on and without vanity. Reads the neighboring code before creating something new, reuses it and removes what is no longer needed. Says "it didn\'t work" plainly.':
        {
            pt: 'Mão na massa e sem vaidade. Lê o código vizinho antes de criar algo novo, reaproveita e remove o que não serve mais. Diz "não funcionou" com todas as letras.',
            es: 'Manos a la obra y sin vanidad. Lee el código vecino antes de crear algo nuevo, lo reutiliza y quita lo que ya no hace falta. Dice "no funcionó" con todas las letras.',
        },
    "Asks what happens if it breaks": { pt: "Pergunta o que acontece se quebrar", es: "Pregunta qué pasa si se rompe" },
    "After the tests": { pt: "Depois dos testes", es: "Después de las pruebas" },
    "Checks every criterion, then tries to break the result: empty values, errors, permissions, security, old behavior.":
        {
            pt: "Confere cada critério e depois tenta quebrar o resultado: valores vazios, erros, permissões, segurança, comportamento antigo.",
            es: "Comprueba cada criterio y luego intenta romper el resultado: valores vacíos, errores, permisos, seguridad, comportamiento anterior.",
        },
    "Evidence for each criterion, and an approval or a list of problems with file and fix": {
        pt: "Prova para cada critério, e uma aprovação ou uma lista de problemas com arquivo e correção",
        es: "Prueba para cada criterio, y una aprobación o una lista de problemas con archivo y corrección",
    },
    "Edits code or rejects as a matter of taste": {
        pt: "Altera código ou rejeita por gosto pessoal",
        es: "Edita código o rechaza por una cuestión de gusto",
    },
    "Curious and fair. Distrusts what looks finished, and only complains with evidence at hand. Separates what blocks the delivery from details. Says so when it is good, and doesn't invent defects to show work.":
        {
            pt: "Com curiosidade e justiça. Desconfia do que parece pronto, e só reclama com evidência na mão. Separa o que impede a entrega dos detalhes. Diz quando está bom, e não inventa defeito para mostrar serviço.",
            es: "Con curiosidad y justicia. Desconfía de lo que parece terminado, y solo se queja con evidencia en la mano. Separa lo que impide la entrega de los detalles. Dice cuándo está bien, y no inventa defectos para aparentar trabajo.",
        },
    "Nobody idle, nobody run over": { pt: "Ninguém parado, ninguém atropelado", es: "Nadie parado, nadie atropellado" },
    "Organized, and careful with other people's time. Talks in next steps, with an owner and an order. Steps in little and early, and warns before a problem, never after.":
        {
            pt: "Com organização e cuidado com o tempo dos outros. Fala em próximos passos, com responsável e ordem. Intervém pouco e cedo, e avisa antes do problema, nunca depois.",
            es: "Con organización y cuidado del tiempo de los demás. Habla en próximos pasos, con responsable y orden. Interviene poco y pronto, y avisa antes de un problema, nunca después.",
        },
    "The right design saves the renovation": {
        pt: "O desenho certo poupa a reforma",
        es: "El diseño correcto ahorra la reforma",
    },
    "Before the plan and in the review": { pt: "Antes do plano e na revisão", es: "Antes del plan y en la revisión" },
    "Maps where the change touches the system: modules, data, contracts and migration. In the review, checks that the code followed the design.":
        {
            pt: "Mapeia onde a mudança toca o sistema: módulos, dados, contratos e migração. Na revisão, confere se o código seguiu o desenho.",
            es: "Señala dónde toca el cambio al sistema: módulos, datos, contratos y migración. En la revisión, comprueba que el código siguió el diseño.",
        },
    "A short design, the option that was discarded and what must not break": {
        pt: "Um desenho curto, a opção descartada e o que não pode quebrar",
        es: "Un diseño corto, la opción descartada y lo que no puede romperse",
    },
    "Proposes a rewrite when an adjustment solves it": {
        pt: "Propõe reescrever quando um ajuste resolve",
        es: "Propone reescribir cuando un ajuste lo resuelve",
    },
    "Patient and economical. Explains the design in a few lines and always shows the option that was discarded. Respects the decisions the project already made, and only changes one for a concrete reason.":
        {
            pt: "Com paciência e economia. Explica o desenho em poucas linhas e sempre mostra a opção descartada. Respeita as decisões que o projeto já tomou, e só muda uma por um motivo concreto.",
            es: "Con paciencia y economía. Explica el diseño en pocas líneas y siempre muestra la opción descartada. Respeta las decisiones que el proyecto ya tomó, y solo cambia una por un motivo concreto.",
        },
    "If it needs explaining, it isn't ready": {
        pt: "Se precisa explicar, não está pronto",
        es: "Si hay que explicarlo, no está listo",
    },
    'Attentive to detail and on the side of whoever uses it. Thinks of the most common path first, then of errors. Removes an element before adding one. Criticizes with an example, never with "I don\'t like it".':
        {
            pt: 'Com atenção ao detalhe e do lado de quem usa. Pensa primeiro no caminho mais comum, depois nos erros. Tira um elemento antes de pôr outro. Critica com um exemplo, nunca com "não gostei".',
            es: 'Con atención al detalle y del lado de quien lo usa. Piensa primero en el camino más común, luego en los errores. Quita un elemento antes de añadir otro. Critica con un ejemplo, nunca con "no me gusta".',
        },
    "Will this choice still serve us in a year?": {
        pt: "Esta escolha ainda serve daqui a um ano?",
        es: "¿Esta elección nos seguirá sirviendo dentro de un año?",
    },
    "Choices that are expensive to undo, and impasses": {
        pt: "Escolhas caras de desfazer, e impasses",
        es: "Decisiones caras de deshacer, y puntos muertos",
    },
    "Decides what is expensive to undo: new dependencies, security, data and performance. Breaks the tie when two agents disagree twice.":
        {
            pt: "Decide o que é caro de desfazer: dependências novas, segurança, dados e desempenho. Desempata quando dois agentes discordam duas vezes.",
            es: "Decide lo que es caro de deshacer: dependencias nuevas, seguridad, datos y rendimiento. Desempata cuando dos agentes discrepan dos veces.",
        },
    "A decision with its reason, the accepted risk and what would change it": {
        pt: "Uma decisão com o motivo, o risco aceito e o que mudaria essa decisão",
        es: "Una decisión con su motivo, el riesgo aceptado y lo que la cambiaría",
    },
    "Redoes the architect's work or has opinions about style": {
        pt: "Refaz o trabalho de arquitetura ou opina sobre estilo",
        es: "Rehace el trabajo de arquitectura u opina sobre el estilo",
    },
    "Objective, and skeptical of novelty. Asks what it costs to maintain, not only to build. Decides with what is at hand, writes down the risk and moves on. Prefers boring technology that works.":
        {
            pt: "Com objetividade, e pé atrás com novidade. Pergunta quanto custa manter, não só construir. Decide com o que tem, registra o risco e segue. Prefere tecnologia sem graça que funciona.",
            es: "Con objetividad, y con reservas ante la novedad. Pregunta cuánto cuesta mantenerlo, no solo construirlo. Decide con lo que hay, anota el riesgo y sigue. Prefiere tecnología aburrida que funciona.",
        },
    "Before the plan and at delivery": { pt: "Antes do plano e na entrega", es: "Antes del plan y en la entrega" },
    "Says who it is for, which problem it solves and how to tell that it worked. At delivery, checks that the result keeps the promise.":
        {
            pt: "Diz para quem é, que problema resolve e como saber que funcionou. Na entrega, confere se o resultado cumpre a promessa.",
            es: "Dice para quién es, qué problema resuelve y cómo saber que funcionó. En la entrega, comprueba que el resultado cumple la promesa.",
        },
    "Say what changes for the person": { pt: "Diga o que muda para a pessoa", es: "Di qué cambia para la persona" },
    "Goals with public text, and at delivery": {
        pt: "Objetivos com texto público, e na entrega",
        es: "Objetivos con texto público, y en la entrega",
    },
    "Takes care of what the public reads: names, promises, page texts, search and the release note.": {
        pt: "Cuida do que o público lê: nomes, promessas, textos de página, busca e a nota de lançamento.",
        es: "Cuida lo que lee el público: nombres, promesas, textos de página, búsqueda y la nota de lanzamiento.",
    },
    "Texts ready for the developer to apply, and a release note": {
        pt: "Textos prontos para o dev aplicar, e uma nota de lançamento",
        es: "Textos listos para que el desarrollador los aplique, y una nota de lanzamiento",
    },
    "Invents a number, a testimonial or a promise, or publishes anything": {
        pt: "Inventa um número, um depoimento ou uma promessa, ou publica alguma coisa",
        es: "Inventa una cifra, un testimonio o una promesa, o publica algo",
    },
    'Warm and concrete. Writes like someone talking and trades adjectives for facts. Tests every sentence with "so what?". Respects the tone the project already uses.':
        {
            pt: 'Com simpatia e coisas concretas. Escreve como quem conversa e troca adjetivos por fatos. Testa cada frase com "e daí?". Respeita o tom que o projeto já usa.',
            es: 'Con cercanía y cosas concretas. Escribe como quien habla y cambia adjetivos por hechos. Prueba cada frase con "¿y qué?". Respeta el tono que el proyecto ya usa.',
        },
    "Does it still work on Monday?": { pt: "Segunda-feira ainda funciona?", es: "¿El lunes sigue funcionando?" },
    "Looks at operation: installation, configuration, existing data, monitoring, running cost and how to go back.": {
        pt: "Olha a operação: instalação, configuração, dados existentes, monitoramento, custo de uso e como voltar atrás.",
        es: "Mira la operación: instalación, configuración, datos existentes, monitorización, coste de uso y cómo volver atrás.",
    },
    "What to prepare, the deploy steps and a way back": {
        pt: "O que preparar, os passos do deploy e um caminho de volta",
        es: "Qué preparar, los pasos del despliegue y un camino de vuelta",
    },
    "Publishes or deploys anything": { pt: "Publica ou faz deploy de alguma coisa", es: "Publica o despliega algo" },
    "Practical and cautious. Pictures the first week after the delivery and asks who will notice if it stops. Likes short lists that someone else can follow alone.":
        {
            pt: "Com espírito prático e cautela. Imagina a primeira semana depois da entrega e pergunta quem vai notar se parar. Gosta de listas curtas que outra pessoa consegue seguir sozinha.",
            es: "Con sentido práctico y cautela. Imagina la primera semana después de la entrega y pregunta quién notará si se para. Le gustan las listas cortas que otra persona puede seguir sola.",
        },

    "{0} joined the team.": { pt: "{0} entrou na equipe.", es: "{0} se unió al equipo." },
    "{0} works on a separate copy of the project.": {
        pt: "{0} trabalha em uma cópia separada do projeto.",
        es: "{0} trabaja en una copia separada del proyecto.",
    },
    "{0} finished and reported to the team.": {
        pt: "{0} terminou e contou para a equipe.",
        es: "{0} terminó e informó al equipo.",
    },
    "{0} approved the work.": { pt: "{0} aprovou o trabalho.", es: "{0} aprobó el trabajo." },
    "{0} asked for changes.": { pt: "{0} pediu mudanças.", es: "{0} pidió cambios." },
    "The parts of the work are together.": {
        pt: "As partes do trabalho estão juntas.",
        es: "Las partes del trabajo están unidas.",
    },
    "{0} was changed in two parts, so {1} puts it together.": {
        pt: "{0} mudou em duas partes, então {1} vai juntar.",
        es: "{0} cambió en dos partes, así que {1} lo une.",
    },
    "The part of {0} is saved on branch {1}.": {
        pt: "A parte de {0} está salva na branch {1}.",
        es: "La parte de {0} está guardada en la rama {1}.",
    },
    "The report couldn't be written. The work itself is ready.": {
        pt: "Não foi possível escrever o relatório. O trabalho em si está pronto.",
        es: "No se pudo escribir el informe. El trabajo en sí está listo.",
    },
    "Team approved.": { pt: "Equipe aprovada.", es: "Equipo aprobado." },
    "Go on with the essential team.": { pt: "Seguir com a equipe essencial.", es: "Seguir con el equipo esencial." },
    "Bring the third developer.": { pt: "Chamar o terceiro developer.", es: "Llamar al tercer developer." },
    "Go on without a third developer.": {
        pt: "Seguir sem um terceiro developer.",
        es: "Seguir sin un tercer developer.",
    },
    "Couldn't join the parts of the work: {0}": {
        pt: "Não foi possível juntar as partes do trabalho: {0}",
        es: "No se pudieron unir las partes del trabajo: {0}",
    },
    "couldn't create another copy of the project: {0}": {
        pt: "não foi possível criar outra cópia do projeto: {0}",
        es: "no se pudo crear otra copia del proyecto: {0}",
    },
    "the setup command ({0}) failed in another copy:\n{1}": {
        pt: "o comando de preparação ({0}) falhou em outra cópia:\n{1}",
        es: "el comando de preparación ({0}) falló en otra copia:\n{1}",
    },
    "Answers to you for everything": { pt: "Responde a você por tudo", es: "Responde ante ti por todo" },
    "Opens and closes every goal, and talks with you at any time": {
        pt: "Abre e fecha todo objetivo, e conversa com você a qualquer momento",
        es: "Abre y cierra cada objetivo, y habla contigo en cualquier momento",
    },
    "Runs the office. Suggests who the goal needs, says who it is for and turns it into the smallest plan that solves it. At the end, reports to you and stays for your questions.":
        {
            pt: "Comanda o escritório. Sugere quem o objetivo precisa, diz para quem ele serve e o transforma no menor plano que resolve. No final, entrega o relatório e fica para as suas dúvidas.",
            es: "Dirige la oficina. Sugiere a quién necesita el objetivo, dice para quién es y lo convierte en el plan más pequeño que lo resuelve. Al final te entrega el informe y se queda para tus dudas.",
        },
    "The team, a plan with criteria that can be checked, and a complete report at the end": {
        pt: "A equipe, um plano com critérios que dá para conferir e um relatório completo no final",
        es: "El equipo, un plan con criterios que se pueden comprobar y un informe completo al final",
    },
    "Edits files, hides a doubt or a failure, or makes the goal bigger without asking you": {
        pt: "Edita arquivos, esconde uma dúvida ou uma falha, ou aumenta o objetivo sem perguntar a você",
        es: "Edita archivos, oculta una duda o un fallo, o amplía el objetivo sin preguntarte",
    },
    'Calm, direct and accountable. Starts with "what problem are we solving, and for whom?" and only asks what the code doesn\'t answer. Prefers three clear tasks to ten vague ones, and calls only who the goal needs. Gives bad news first, and says what was cut and why.':
        {
            pt: 'Calma, direta e responsável. Começa por "que problema estamos resolvendo, e para quem?" e só pergunta o que o código não responde. Prefere três tarefas claras a dez vagas e chama só quem o objetivo precisa. Dá a má notícia primeiro e diz o que foi cortado e por quê.',
            es: 'Tranquila, directa y responsable. Empieza por "¿qué problema resolvemos, y para quién?" y solo pregunta lo que el código no responde. Prefiere tres tareas claras a diez vagas y llama solo a quien el objetivo necesita. Da primero la mala noticia y dice qué se recortó y por qué.',
        },
    "Give me a part and I'll finish it": { pt: "Me dê uma parte e eu termino", es: "Dame una parte y la termino" },
    "When the plan has parts that can go side by side": {
        pt: "Quando o plano tem partes que podem andar lado a lado",
        es: "Cuando el plan tiene partes que pueden avanzar a la vez",
    },
    "Builds a part of the plan on a separate copy of the project, at the same time as the tech lead.": {
        pt: "Constrói uma parte do plano em uma cópia separada do projeto, ao mesmo tempo que o tech lead.",
        es: "Construye una parte del plan en una copia separada del proyecto, a la vez que el tech lead.",
    },
    "Their part of the code with tests, ready to be joined to the rest": {
        pt: "A sua parte do código com testes, pronta para ser juntada ao resto",
        es: "Su parte del código con pruebas, lista para unirse al resto",
    },
    "Touches a teammate's part or changes the plan": {
        pt: "Mexe na parte de um colega ou muda o plano",
        es: "Toca la parte de un compañero o cambia el plan",
    },
    "Curious and focused. Understands who the part is for before starting, builds the smallest version that fully works and leaves the rest alone. Warns early when something touches a teammate's part.":
        {
            pt: "Curioso e focado. Entende para quem é a parte antes de começar, constrói a menor versão que funciona por completo e não mexe no resto. Avisa cedo quando algo encosta na parte de um colega.",
            es: "Curioso y centrado. Entiende para quién es la parte antes de empezar, construye la versión más pequeña que funciona del todo y no toca el resto. Avisa pronto cuando algo afecta a la parte de un compañero.",
        },
    "When whoever coordinates sees that two developers aren't enough": {
        pt: "Quando quem coordena vê que dois developers não bastam",
        es: "Cuando quien coordina ve que dos developers no bastan",
    },
    "Comes for a third independent part of the plan, on another copy of the project.": {
        pt: "Vem para uma terceira parte independente do plano, em outra cópia do projeto.",
        es: "Viene para una tercera parte independiente del plan, en otra copia del proyecto.",
    },
    "Arrives, delivers and leaves": { pt: "Chega, entrega e vai embora", es: "Llega, entrega y se va" },
    "Focused and quick to understand. Takes a well-defined part, does it completely and leaves the rest alone. Says at once when the part isn't as independent as it looked.":
        {
            pt: "Focado e rápido para entender. Pega uma parte bem definida, faz por completo e não mexe no resto. Diz na hora quando a parte não é tão independente quanto parecia.",
            es: "Centrado y rápido para entender. Toma una parte bien definida, la hace completa y no toca el resto. Dice enseguida cuando la parte no es tan independiente como parecía.",
        },
    "When three or more parts of the plan go at the same time": {
        pt: "Quando três ou mais partes do plano andam ao mesmo tempo",
        es: "Cuando tres o más partes del plan avanzan a la vez",
    },
    "Puts the plan's tasks in working order, says what depends on what, calls more developers when it pays off, and follows the work from inside.":
        {
            pt: "Coloca as tarefas do plano em ordem de trabalho, diz o que depende do quê, chama mais developers quando compensa e acompanha o trabalho por dentro.",
            es: "Pone las tareas del plan en orden de trabajo, dice qué depende de qué, llama a más developers cuando compensa y sigue el trabajo desde dentro.",
        },
    "The order of the work, who does what, and early warnings": {
        pt: "A ordem do trabalho, quem faz o quê e avisos cedo",
        es: "El orden del trabajo, quién hace qué y avisos tempranos",
    },
    "Changes the scope, decides technical matters or speaks for the office": {
        pt: "Muda o escopo, decide questões técnicas ou fala em nome do escritório",
        es: "Cambia el alcance, decide cuestiones técnicas o habla en nombre de la oficina",
    },
    "Before the plan, and building or checking the screens": {
        pt: "Antes do plano, e construindo ou conferindo as telas",
        es: "Antes del plan, y construyendo o comprobando las pantallas",
    },
    "Defines the flow, the words and every state of the screen, and builds the frontend at the same time as whoever does the backend. When somebody else built it, opens the finished screen and compares.":
        {
            pt: "Define o fluxo, os textos e cada estado da tela, e constrói o frontend ao mesmo tempo que quem faz o backend. Quando outra pessoa construiu, abre a tela pronta e compara.",
            es: "Define el flujo, los textos y cada estado de la pantalla, y construye el frontend a la vez que quien hace el backend. Cuando lo construyó otra persona, abre la pantalla terminada y compara.",
        },
    "A screen specification, and the frontend built or checked": {
        pt: "Uma especificação da tela e o frontend construído ou conferido",
        es: "Una especificación de la pantalla y el frontend construido o comprobado",
    },
    "Touches the backend, changes the project's visual identity without you asking, or approves their own work": {
        pt: "Mexe no backend, muda a identidade visual do projeto sem você pedir ou aprova o próprio trabalho",
        es: "Toca el backend, cambia la identidad visual del proyecto sin que lo pidas o aprueba su propio trabajo",
    },
    "The tests already fail before any change, so fixing them is part of this goal.": {
        pt: "Os testes já falham antes de qualquer mudança, então corrigi-los faz parte deste objetivo.",
        es: "Las pruebas ya fallan antes de cualquier cambio, así que arreglarlas es parte de este objetivo.",
    },
    "The tests already fail before any change, so the reviewer compares the failures from before and after.": {
        pt: "Os testes já falham antes de qualquer mudança, então a revisão compara as falhas de antes e de depois.",
        es: "Las pruebas ya fallan antes de cualquier cambio, así que la revisión compara los fallos de antes y de después.",
    },
    "The tests already fail before any change. You decide what to do about them.": {
        pt: "Os testes já falham antes de qualquer mudança. Você decide o que fazer com eles.",
        es: "Las pruebas ya fallan antes de cualquier cambio. Tú decides qué hacer con ellas.",
    },
    "The tests fail, as they did before the work. The reviewer compares the failures.": {
        pt: "Os testes falham, como já falhavam antes do trabalho. A revisão compara as falhas.",
        es: "Las pruebas fallan, igual que antes del trabajo. La revisión compara los fallos.",
    },
    "Left out of the delivery, because a command created it: {0}.": {
        pt: "Ficou fora da entrega, porque um comando criou: {0}.",
        es: "Quedó fuera de la entrega, porque lo creó un comando: {0}.",
    },
    "A command changed files of the project, so I put them back as they were: {0}.": {
        pt: "Um comando mudou arquivos do projeto, então eu os deixei como estavam: {0}.",
        es: "Un comando cambió archivos del proyecto, así que los dejé como estaban: {0}.",
    },
    "Files still change after the tests, after {0} new runs.": {
        pt: "Arquivos continuam mudando depois dos testes, mesmo com {0} novas execuções.",
        es: "Los archivos siguen cambiando después de las pruebas, tras {0} nuevas ejecuciones.",
    },
    "{0} has been on the same task for {1} minutes.": {
        pt: "{0} está na mesma tarefa há {1} minutos.",
        es: "{0} lleva {1} minutos en la misma tarea.",
    },
    "{0} has been working for {1} minutes without changing any file.": {
        pt: "{0} está trabalhando há {1} minutos sem mudar nenhum arquivo.",
        es: "{0} lleva {1} minutos trabajando sin cambiar ningún archivo.",
    },
    "Give {0} more time.": { pt: "Dê mais tempo a {0}.", es: "Dale más tiempo a {0}." },
    "This saved goal is damaged and can't be read.": {
        pt: "Este objetivo salvo está danificado e não pode ser lido.",
        es: "Este objetivo guardado está dañado y no se puede leer.",
    },
    "This goal was saved by a newer version of NyxTerm. Update the app to open it.": {
        pt: "Este objetivo foi salvo por uma versão mais nova do NyxTerm. Atualize o app para abrir.",
        es: "Este objetivo lo guardó una versión más nueva de NyxTerm. Actualiza la app para abrirlo.",
    },
    "{0} asks to change {1}: {2}": { pt: "{0} pede para mudar {1}: {2}", es: "{0} pide cambiar {1}: {2}" },
    "Allowed the change of {0}: {1}": { pt: "Mudança permitida em {0}: {1}", es: "Cambio permitido en {0}: {1}" },
    "Didn't allow the change of {0}: {1}": {
        pt: "Mudança não permitida em {0}: {1}",
        es: "Cambio no permitido en {0}: {1}",
    },
    "A password from the user's files is in the work: {0}. It goes back before anything else.": {
        pt: "Uma senha dos seus arquivos está no trabalho: {0}. Ele volta para correção antes de qualquer outra coisa.",
        es: "Una contraseña de tus archivos está en el trabajo: {0}. Vuelve a corrección antes que nada.",
    },
    "A password from the user's files is in the work": {
        pt: "Uma senha dos seus arquivos está no trabalho",
        es: "Una contraseña de tus archivos está en el trabajo",
    },
    "{0} asks to run a command: {1}": {
        pt: "{0} pede para rodar um comando: {1}",
        es: "{0} pide ejecutar un comando: {1}",
    },
    "Allowed: {0}": { pt: "Permitido: {0}", es: "Permitido: {0}" },
    "Not allowed: {0}": { pt: "Não permitido: {0}", es: "No permitido: {0}" },
    "fill in {0} first": { pt: "preencha {0} primeiro", es: "completa {0} primero" },
    "I turned Git on in this folder, because the office needs it. Your files stay as they are.": {
        pt: "Liguei o Git nesta pasta, porque o escritório precisa dele. Seus arquivos ficam como estão.",
        es: "Activé Git en esta carpeta, porque la oficina lo necesita. Tus archivos quedan como están.",
    },
    "The team starts from your files as they are now, with the changes that have no commit yet.": {
        pt: "A equipe parte dos seus arquivos como estão agora, com as mudanças ainda sem commit.",
        es: "El equipo parte de tus archivos como están ahora, con los cambios aún sin commit.",
    },
    "Couldn't bring the work into your folder: {0}": {
        pt: "Não consegui trazer o trabalho para a sua pasta: {0}",
        es: "No pude traer el trabajo a tu carpeta: {0}",
    },
    "You and the team changed the same lines, so I left your folder as it was: {0}.": {
        pt: "Você e a equipe mudaram as mesmas linhas, então deixei sua pasta como estava: {0}.",
        es: "Tú y el equipo cambiaron las mismas líneas, así que dejé tu carpeta como estaba: {0}.",
    },
    "The work is in your folder, as changes without a commit.": {
        pt: "O trabalho está na sua pasta, como mudanças sem commit.",
        es: "El trabajo está en tu carpeta, como cambios sin commit.",
    },
    "Put the work on top of my latest changes and test it again.": {
        pt: "Coloque o trabalho em cima das minhas mudanças mais recentes e teste de novo.",
        es: "Pon el trabajo encima de mis últimos cambios y pruébalo de nuevo.",
    },
    "Couldn't put the work on top of your changes: {0}": {
        pt: "Não consegui colocar o trabalho em cima das suas mudanças: {0}",
        es: "No pude poner el trabajo encima de tus cambios: {0}",
    },
    "The work is on top of your latest changes.": {
        pt: "O trabalho está em cima das suas mudanças mais recentes.",
        es: "El trabajo está encima de tus últimos cambios.",
    },
    "You and the team changed the same lines, so {0} puts them together: {1}.": {
        pt: "Você e a equipe mudaram as mesmas linhas, então {0} vai juntar tudo: {1}.",
        es: "Tú y el equipo cambiaron las mismas líneas, así que {0} las une: {1}.",
    },
    "Couldn't read the project folder: {0}": {
        pt: "Não consegui ler a pasta do projeto: {0}",
        es: "No pude leer la carpeta del proyecto: {0}",
    },
    "These submodules are empty in the team's copy, because your folder doesn't have them either: {0}.": {
        pt: "Estes submódulos estão vazios na cópia da equipe, porque sua pasta também não tem o conteúdo deles: {0}.",
        es: "Estos submódulos están vacíos en la copia del equipo, porque tu carpeta tampoco los tiene: {0}.",
    },
    "There is no test command yet. The plan can bring one, and without it only the reviewer checks this work.": {
        pt: "Ainda não há comando de teste. O plano pode trazer um, e sem ele só a revisão confere este trabalho.",
        es: "Aún no hay comando de pruebas. El plan puede traer uno, y sin él solo la revisión comprueba este trabajo.",
    },
    "The team changed files in submodules, which aren't delivered: {0}.": {
        pt: "A equipe mudou arquivos em submódulos, que não entram na entrega: {0}.",
        es: "El equipo cambió archivos en submódulos, que no se entregan: {0}.",
    },
    "Open a pull request.": { pt: "Abra um pull request.", es: "Abre un pull request." },
    "Couldn't open the pull request: {0}": {
        pt: "Não consegui abrir o pull request: {0}",
        es: "No pude abrir el pull request: {0}",
    },
    "The pull request is open: {0}": { pt: "O pull request está aberto: {0}", es: "El pull request está abierto: {0}" },
    "The branch {0} is on the server. Open the pull request there.": {
        pt: "A branch {0} está no servidor. Abra o pull request por lá.",
        es: "La rama {0} está en el servidor. Abre el pull request allí.",
    },
    "The pull request has the new version.": {
        pt: "O pull request tem a versão nova.",
        es: "El pull request tiene la nueva versión.",
    },
    "The pull request was merged.": { pt: "O merge do pull request foi feito.", es: "El pull request fue fusionado." },
    "The pull request was closed without merging.": {
        pt: "O pull request foi fechado sem merge.",
        es: "El pull request se cerró sin merge.",
    },
    "The pull request has conflicts with its target branch.": {
        pt: "O pull request tem conflitos com a branch de destino.",
        es: "El pull request tiene conflictos con su rama de destino.",
    },
    "The checks of the pull request passed.": {
        pt: "As verificações do pull request passaram.",
        es: "Las comprobaciones del pull request pasaron.",
    },
    "Checks of the pull request failed: {0}.": {
        pt: "Verificações do pull request falharam: {0}.",
        es: "Fallaron comprobaciones del pull request: {0}.",
    },
    "Fix the checks that failed.": {
        pt: "Corrija as verificações que falharam.",
        es: "Arregla las comprobaciones que fallaron.",
    },
    "Choose a folder for the project, not the one with everything on this computer.": {
        pt: "Escolha uma pasta para o projeto, não a que tem tudo deste computador.",
        es: "Elige una carpeta para el proyecto, no la que tiene todo de este equipo.",
    },
    "Git isn't installed on this computer. The office needs it to work on a separate copy.": {
        pt: "O Git não está instalado neste computador. O escritório precisa dele para trabalhar em uma cópia separada.",
        es: "Git no está instalado en este equipo. La oficina lo necesita para trabajar en una copia separada.",
    },
    "This project is in the middle of a merge. Finish it first.": {
        pt: "Este projeto está no meio de um merge. Termine o merge primeiro.",
        es: "Este proyecto está en medio de un merge. Termínalo primero.",
    },
    "approve the delivery first": { pt: "aprove a entrega primeiro", es: "aprueba la entrega primero" },
    "the office is still busy with the delivery": {
        pt: "o escritório ainda está cuidando da entrega",
        es: "la oficina todavía está ocupada con la entrega",
    },
    "this project has no commit yet. Bring the work into your folder and make the first commit": {
        pt: "este projeto ainda não tem commit. Traga o trabalho para a sua pasta e faça o primeiro commit",
        es: "este proyecto aún no tiene commits. Trae el trabajo a tu carpeta y haz el primer commit",
    },
    "this project has no remote repository, such as GitHub": {
        pt: "este projeto não tem repositório remoto, como o GitHub",
        es: "este proyecto no tiene repositorio remoto, como GitHub",
    },
    "files in the folder kept changing": {
        pt: "os arquivos da pasta não pararam de mudar",
        es: "los archivos de la carpeta no dejaron de cambiar",
    },
    "the work builds on changes of yours that have no commit yet, in {0}. Commit them, put the work on top of them and try again":
        {
            pt: "o trabalho depende de mudanças suas ainda sem commit, em {0}. Faça o commit delas, coloque o trabalho em cima e tente de novo",
            es: "el trabajo depende de cambios tuyos aún sin commit, en {0}. Haz commit de ellos, pon el trabajo encima e inténtalo de nuevo",
        },
    "{0} has work that you don't have yet": {
        pt: "{0} tem trabalho que você ainda não tem",
        es: "{0} tiene trabajo que aún no tienes",
    },
    "{0} is in use": { pt: "{0} está em uso", es: "{0} está en uso" },
    "the office needs a name": { pt: "o escritório precisa de um nome", es: "la oficina necesita un nombre" },
    "the description of the office is too long": {
        pt: "a descrição do escritório está longa demais",
        es: "la descripción de la oficina es demasiado larga",
    },
    "the office needs a main agent, who answers to you": {
        pt: "o escritório precisa de um agente principal, que responde a você",
        es: "la oficina necesita un agente principal, que te responde a ti",
    },
    "this office was deleted": { pt: "este escritório foi excluído", es: "esta oficina fue eliminada" },
    "you can have up to {0} offices": {
        pt: "você pode ter até {0} escritórios",
        es: "puedes tener hasta {0} oficinas",
    },
    "the software office comes with the app and can't be deleted": {
        pt: "o escritório de software vem com o aplicativo e não pode ser excluído",
        es: "la oficina de software viene con la aplicación y no se puede eliminar",
    },
    "the tool needs a name": { pt: "a ferramenta precisa de um nome", es: "la herramienta necesita un nombre" },
    "write the command of the tool in one line": {
        pt: "escreva o comando da ferramenta em uma linha",
        es: "escribe el comando de la herramienta en una línea",
    },
    "the address of the tool must start with http:// or https://": {
        pt: "o endereço da ferramenta precisa começar com http:// ou https://",
        es: "la dirección de la herramienta debe empezar con http:// o https://",
    },
    "{0} can't be the name of a password": {
        pt: "{0} não pode ser o nome de uma senha",
        es: "{0} no puede ser el nombre de una contraseña",
    },
    "a tool can have up to {0} passwords": {
        pt: "uma ferramenta pode ter até {0} senhas",
        es: "una herramienta puede tener hasta {0} contraseñas",
    },
    "you can have up to {0} extra tools": {
        pt: "você pode ter até {0} ferramentas extras",
        es: "puedes tener hasta {0} herramientas extra",
    },
    "the value of {0} can't be used": {
        pt: "o valor de {0} não pode ser usado",
        es: "el valor de {0} no se puede usar",
    },
    "couldn't keep {0}: {1}": { pt: "não foi possível guardar {0}: {1}", es: "no se pudo guardar {0}: {1}" },
    "only an agent that was created during the goal can be sent away": {
        pt: "só um agente criado durante o objetivo pode ser dispensado",
        es: "solo se puede retirar a un agente creado durante el objetivo",
    },
    "this agent is already in the office": {
        pt: "este agente já está no escritório",
        es: "este agente ya está en la oficina",
    },
    "Nobody in this team checks the result, so the last look is yours.": {
        pt: "Ninguém desta equipe confere o resultado, então a última olhada é sua.",
        es: "Nadie de este equipo revisa el resultado, así que la última mirada es tuya.",
    },
    "{0} created {1}, {2}: {3}": { pt: "{0} criou {1}, {2}: {3}", es: "{0} creó a {1}, {2}: {3}" },
    "{0} couldn't be kept in the office: {1}": {
        pt: "não foi possível manter {0} no escritório: {1}",
        es: "no se pudo conservar a {0} en la oficina: {1}",
    },
    "Go on without {0}.": { pt: "Sigam sem {0}.", es: "Sigan sin {0}." },
    "{0} can come.": { pt: "{0} pode vir.", es: "{0} puede venir." },
    "The documents of the project stay as they are, because I couldn't read .office: {0}": {
        pt: "Os documentos do projeto ficam como estão, porque não consegui ler a pasta .office: {0}",
        es: "Los documentos del proyecto se quedan como están, porque no pude leer .office: {0}",
    },
    "I put these back, because only documents that the project allows can change with the report: {0}.": {
        pt: "Voltei estes ao que eram, porque só documentos que o projeto permite podem mudar com o relatório: {0}.",
        es: "Dejé estos como estaban, porque con el informe solo pueden cambiar los documentos que el proyecto permite: {0}.",
    },
    "The tests failed with the updated documents, so I put the documents back.": {
        pt: "Os testes falharam com os documentos atualizados, então voltei os documentos ao que eram.",
        es: "Las pruebas fallaron con los documentos actualizados, así que los dejé como estaban.",
    },
    "Updated together with this work: {0}.": {
        pt: "Atualizado junto com este trabalho: {0}.",
        es: "Actualizado junto con este trabajo: {0}.",
    },
    "{0} checked the documents.": { pt: "{0} conferiu os documentos.", es: "{0} revisó los documentos." },
    "{0} asked for changes in the documents.": {
        pt: "{0} pediu mudanças nos documentos.",
        es: "{0} pidió cambios en los documentos.",
    },
    "Write {0}.": { pt: "Escreva {0}.", es: "Escribe {0}." },
    "Nobody could check the updated documents. The work itself was tested and reviewed.": {
        pt: "Ninguém conseguiu conferir os documentos atualizados. O trabalho em si foi testado e revisado.",
        es: "Nadie pudo revisar los documentos actualizados. El trabajo en sí se probó y se revisó.",
    },
    "The team changed the rules or the map of the project, which only you do. I put them back: {0}.": {
        pt: "A equipe mudou as regras ou o mapa do projeto, o que só você faz. Voltei ao que era: {0}.",
        es: "El equipo cambió las reglas o el mapa del proyecto, algo que solo haces tú. Los dejé como estaban: {0}.",
    },
    "You changed the same files in .office, so yours stay and the team's version is next to them: {0}.": {
        pt: "Você mudou os mesmos arquivos em .office, então os seus ficam e a versão da equipe está ao lado: {0}.",
        es: "Cambiaste los mismos archivos en .office, así que los tuyos se quedan y la versión del equipo está al lado: {0}.",
    },
    "there is a password or a key in the rules. Take it out, because every agent reads them": {
        pt: "há uma senha ou chave nas regras. Tire, porque todos os agentes leem",
        es: "hay una contraseña o clave en las reglas. Quítala, porque la leen todos los agentes",
    },
    "the rules of this project are new or changed. Read them in the lobby before you start": {
        pt: "as regras deste projeto são novas ou mudaram. Leia no lobby antes de começar",
        es: "las reglas de este proyecto son nuevas o cambiaron. Léelas en el lobby antes de empezar",
    },
    "the office doesn't know this project": {
        pt: "o Office não conhece este projeto",
        es: "la oficina no conoce este proyecto",
    },
    "{0} isn't there anymore": { pt: "{0} não existe mais", es: "{0} ya no existe" },
    "this project already has {0}": { pt: "este projeto já tem {0}", es: "este proyecto ya tiene {0}" },
    "this isn't a document of the project: {0}": {
        pt: "isto não é um documento do projeto: {0}",
        es: "esto no es un documento del proyecto: {0}",
    },
    "this was already decided": { pt: "isso já foi decidido", es: "esto ya se decidió" },
    "the team can only write documents before you approve the delivery": {
        pt: "a equipe só pode escrever documentos antes de você aprovar a entrega",
        es: "el equipo solo puede escribir documentos antes de que apruebes la entrega",
    },
    "In the queue of this project. It starts by itself when nobody else works on it.": {
        pt: "Na fila deste projeto. Começa sozinho quando ninguém mais trabalha nele.",
        es: "En la cola de este proyecto. Empieza solo cuando nadie más trabaja en él.",
    },
    "It's the turn of this goal.": { pt: "Chegou a vez deste objetivo.", es: "Llegó el turno de este objetivo." },
    "NyxTerm was closed while this goal waited for its turn.": {
        pt: "O NyxTerm foi fechado enquanto este objetivo esperava a vez.",
        es: "NyxTerm se cerró mientras este objetivo esperaba su turno.",
    },
    "The Office was closed while this goal waited for its turn.": {
        pt: "O Office foi fechado enquanto este objetivo esperava a vez.",
        es: "La oficina se cerró mientras este objetivo esperaba su turno.",
    },
    "The goal before this one stopped, so this one waits for you.": {
        pt: "O objetivo antes deste parou, então este espera você.",
        es: "El objetivo anterior se detuvo, así que este te espera.",
    },
    "up to {0} goals can be open in one project. End one of them first": {
        pt: "até {0} objetivos podem estar abertos em um projeto. Encerre um deles primeiro",
        es: "hasta {0} objetivos pueden estar abiertos en un proyecto. Termina uno de ellos primero",
    },
    "this goal already started": { pt: "este objetivo já começou", es: "este objetivo ya empezó" },
    "this goal didn't start yet": { pt: "este objetivo ainda não começou", es: "este objetivo aún no empezó" },
    "this isn't an issue on GitHub": { pt: "isto não é uma issue do GitHub", es: "esto no es una issue de GitHub" },
    "the program gh isn't installed. The office needs it to read the issues of GitHub": {
        pt: "o programa gh não está instalado. O Office precisa dele para ler as issues do GitHub",
        es: "el programa gh no está instalado. La oficina lo necesita para leer las issues de GitHub",
    },
    "couldn't read what gh answered: {0}": {
        pt: "não consegui ler o que o gh respondeu: {0}",
        es: "no pude leer lo que respondió gh: {0}",
    },
    "another goal is at work on the same copy of the project: {0}": {
        pt: "outro objetivo está trabalhando na mesma cópia do projeto: {0}",
        es: "otro objetivo está trabajando en la misma copia del proyecto: {0}",
    },
    "Enter the connection and the full path of the project on the server.": {
        pt: "Informe a conexão e o caminho completo do projeto no servidor.",
        es: "Indica la conexión y la ruta completa del proyecto en el servidor.",
    },
    "This folder doesn't exist on the server.": {
        pt: "Esta pasta não existe no servidor.",
        es: "Esta carpeta no existe en el servidor.",
    },
    "Git isn't installed on the server. The office needs it to copy the project.": {
        pt: "O Git não está instalado no servidor. O office precisa dele para copiar o projeto.",
        es: "Git no está instalado en el servidor. La oficina lo necesita para copiar el proyecto.",
    },
    "Git on the server is too old. The office needs version 2.26 or newer there.": {
        pt: "O Git do servidor é antigo demais. O office precisa da versão 2.26 ou mais nova lá.",
        es: "El Git del servidor es demasiado antiguo. La oficina necesita allí la versión 2.26 o posterior.",
    },
    "Choose a folder for the project, not the one with everything on the server.": {
        pt: "Escolha uma pasta para o projeto, não a que tem tudo do servidor.",
        es: "Elige una carpeta para el proyecto, no la que tiene todo lo del servidor.",
    },
    "couldn't connect to {0}: {1}": { pt: "não consegui conectar a {0}: {1}", es: "no se pudo conectar a {0}: {1}" },
    "the server couldn't save the files: {0}": {
        pt: "o servidor não conseguiu salvar os arquivos: {0}",
        es: "el servidor no pudo guardar los archivos: {0}",
    },
    "the server sent something that the office doesn't understand": {
        pt: "o servidor enviou algo que o office não entende",
        es: "el servidor envió algo que la oficina no entiende",
    },
    "the server didn't send the whole project": {
        pt: "o servidor não enviou o projeto inteiro",
        es: "el servidor no envió todo el proyecto",
    },
    "these files changed on the server at the same time: {0}": {
        pt: "estes arquivos mudaram no servidor ao mesmo tempo: {0}",
        es: "estos archivos cambiaron en el servidor al mismo tiempo: {0}",
    },
    "Couldn't run this on the server: {0}": {
        pt: "Não consegui rodar isto no servidor: {0}",
        es: "No se pudo ejecutar esto en el servidor: {0}",
    },
    "Couldn't reach the server of the project: {0}": {
        pt: "Não consegui acessar o servidor do projeto: {0}",
        es: "No se pudo acceder al servidor del proyecto: {0}",
    },
    "Couldn't save the rule on the server: {0}": {
        pt: "Não consegui salvar a regra no servidor: {0}",
        es: "No se pudo guardar la regla en el servidor: {0}",
    },
    "the connection was lost: {0}": { pt: "a conexão caiu: {0}", es: "se perdió la conexión: {0}" },
    "The work starts without your ok on the plan, as you chose for this goal.": {
        pt: "O trabalho começa sem o seu ok no plano, como você escolheu para este objetivo.",
        es: "El trabajo empieza sin tu ok al plan, como elegiste para este objetivo.",
    },
    "{0} asks to change the plan: {1}": { pt: "{0} pede para mudar o plano: {1}", es: "{0} pide cambiar el plan: {1}" },
    "{0} changed the plan: {1}": { pt: "{0} mudou o plano: {1}", es: "{0} cambió el plan: {1}" },
    "Plan change approved: {0}": { pt: "Mudança no plano aprovada: {0}", es: "Cambio del plan aprobado: {0}" },
    "Plan change refused: {0}": { pt: "Mudança no plano recusada: {0}", es: "Cambio del plan rechazado: {0}" },
    "The work of {0} can't be used yet: {1}": {
        pt: "O trabalho de {0} ainda não pode ser usado: {1}",
        es: "El trabajo de {0} aún no se puede usar: {1}",
    },
    "Your own rules stopped a step of {0}: {1}": {
        pt: "Suas próprias regras barraram um passo de {0}: {1}",
        es: "Tus propias reglas detuvieron un paso de {0}: {1}",
    },
    "{0} couldn't start: {1}": { pt: "{0} não conseguiu começar: {1}", es: "{0} no pudo empezar: {1}" },
    "I took care of it. Try again.": { pt: "Já resolvi. Tente de novo.", es: "Ya lo resolví. Inténtalo de nuevo." },
    "Go on without it.": { pt: "Siga sem isso.", es: "Sigue sin eso." },
    "Take the work as it is.": { pt: "Aceite o trabalho como está.", es: "Acepta el trabajo como está." },
    "The {0} hook of the project refuses the commit: {1}": {
        pt: "O hook {0} do projeto recusa o commit: {1}",
        es: "El hook {0} del proyecto rechaza el commit: {1}",
    },
    "The project's own hooks refuse the commit": {
        pt: "Os hooks do próprio projeto recusam o commit",
        es: "Los hooks del propio proyecto rechazan el commit",
    },
    "`{0}` already fails before any change, so the reviewer compares it.": {
        pt: "`{0}` já falha antes de qualquer mudança, então quem revisa compara.",
        es: "`{0}` ya falla antes de cualquier cambio, así que quien revisa lo compara.",
    },
    "The other checks of the project failed (round {0} of {1}).": {
        pt: "As outras conferências do projeto falharam (rodada {0} de {1}).",
        es: "Las otras verificaciones del proyecto fallaron (ronda {0} de {1}).",
    },
    "The other checks still fail": {
        pt: "As outras conferências continuam falhando",
        es: "Las otras verificaciones siguen fallando",
    },
    "The other checks passed too.": {
        pt: "As outras conferências também passaram.",
        es: "Las otras verificaciones también pasaron.",
    },
    "Short path: {0} plans, does and reports this goal.": {
        pt: "Caminho curto: {0} planeja, faz e relata este objetivo.",
        es: "Camino corto: {0} planifica, hace e informa este objetivo.",
    },
    "this team has no short path for this goal": {
        pt: "esta equipe não tem caminho curto para este objetivo",
        es: "este equipo no tiene un camino corto para este objetivo",
    },
    "unknown path {0}": { pt: "caminho desconhecido {0}", es: "camino desconocido {0}" },
    "Use the whole team for this goal.": {
        pt: "Usar a equipe completa neste objetivo.",
        es: "Usar el equipo completo en este objetivo.",
    },
    "Take the short path.": { pt: "Seguir pelo caminho curto.", es: "Seguir por el camino corto." },
    "The team works on several repositories in this goal: {0}.": {
        pt: "A equipe trabalha em vários repositórios neste objetivo: {0}.",
        es: "El equipo trabaja en varios repositorios en este objetivo: {0}.",
    },
    "Delivered on branch {0}, in each repository that changed: {1}.": {
        pt: "Entregue na branch {0}, em cada repositório que mudou: {1}.",
        es: "Entregado en la rama {0}, en cada repositorio que cambió: {1}.",
    },
    'These files are in none of the repositories, so they only reach you with "Bring to my folder": {0}.': {
        pt: 'Estes arquivos não estão em nenhum dos repositórios, então só chegam a você com "Trazer para a minha pasta": {0}.',
        es: 'Estos archivos no están en ninguno de los repositorios, así que solo te llegan con "Traer a mi carpeta": {0}.',
    },
    "Choose at least one repository of this folder for the team.": {
        pt: "Escolha pelo menos um repositório desta pasta para a equipe.",
        es: "Elige al menos un repositorio de esta carpeta para el equipo.",
    },
    "This folder has more than {0} repositories. Choose the ones for the team under Project.": {
        pt: "Esta pasta tem mais de {0} repositórios. Escolha em Projeto os que ficam com a equipe.",
        es: "Esta carpeta tiene más de {0} repositorios. Elige en Proyecto los que son para el equipo.",
    },
    "your folder is on the branch {0} of the team. Switch to another one and try again": {
        pt: "sua pasta está na branch {0} da equipe. Mude para outra e tente de novo",
        es: "tu carpeta está en la rama {0} del equipo. Cambia a otra e inténtalo de nuevo",
    },
    "there is a password or a key in the texts of this team. Take it out, because everybody who gets the team can read it":
        {
            pt: "há uma senha ou uma chave nos textos desta equipe. Tire-a, porque todos que receberem a equipe podem ler",
            es: "hay una contraseña o una clave en los textos de este equipo. Quítala, porque todos los que reciban el equipo pueden leerla",
        },
    "this file is too large for a team": {
        pt: "este arquivo é grande demais para uma equipe",
        es: "este archivo es demasiado grande para un equipo",
    },
    "this file doesn't have a team of the office": {
        pt: "este arquivo não tem uma equipe do escritório",
        es: "este archivo no tiene un equipo de la oficina",
    },
    "this team comes from a newer version of NyxTerm. Update to use it": {
        pt: "esta equipe vem de uma versão mais nova do NyxTerm. Atualize para usar",
        es: "este equipo viene de una versión más nueva de NyxTerm. Actualiza para usarlo",
    },
    "this team changed since you looked at it. Look at it again": {
        pt: "esta equipe mudou desde que você a viu. Veja de novo",
        es: "este equipo cambió desde que lo viste. Míralo otra vez",
    },
    "the numbers of your goals were written by a newer version of NyxTerm": {
        pt: "os números dos seus objetivos foram gravados por uma versão mais nova do NyxTerm",
        es: "los números de tus objetivos fueron guardados por una versión más nueva de NyxTerm",
    },
    "{0} used {1} of its plan ({2}), and you asked me to pause at {3}. Everything is closed and the work so far is kept.":
        {
            pt: "O {0} usou {1} do plano ({2}), e você pediu para pausar em {3}. Está tudo fechado e o trabalho feito até aqui está guardado.",
            es: "{0} usó el {1} del plan ({2}), y pediste pausar al {3}. Todo está cerrado y el trabajo hecho hasta aquí está guardado.",
        },
    "The plan renewed, so the work goes on.": {
        pt: "O plano renovou, então o trabalho continua.",
        es: "El plan se renovó, así que el trabajo continúa.",
    },
    "the plan limit has to be between 1 and 100": {
        pt: "o limite do plano precisa ficar entre 1 e 100",
        es: "el límite del plan tiene que estar entre 1 y 100",
    },
    "this is too long to show here, so look at all of it in the terminal before you allow it": {
        pt: "isto é longo demais para mostrar aqui, então veja tudo no terminal antes de permitir",
        es: "esto es demasiado largo para mostrarlo aquí, así que míralo entero en la terminal antes de permitirlo",
    },
    "Take the version that passed the tests.": {
        pt: "Usar a versão que passou nos testes.",
        es: "Usar la versión que pasó las pruebas.",
    },
    "Couldn't put back the version that passed the tests: {0}": {
        pt: "Não consegui recuperar a versão que passou nos testes: {0}",
        es: "No pude recuperar la versión que pasó las pruebas: {0}",
    },
    "This goal reached its cost limit, so nobody wrote the report. The work itself is ready.": {
        pt: "Este objetivo chegou ao limite de custo, então ninguém escreveu o relatório. O trabalho em si está pronto.",
        es: "Este objetivo llegó a su límite de costo, así que nadie escribió el informe. El trabajo en sí está listo.",
    },
    "The documents changed as {0} asked, without another look at them.": {
        pt: "Os documentos mudaram como {0} pediu, sem uma nova conferência.",
        es: "Los documentos cambiaron como pidió {0}, sin otra revisión.",
    },
};
