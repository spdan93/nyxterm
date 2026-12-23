// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import type { Texts } from "./i18n";

// Texts that pkg/office writes in English, with {0} where the Go code has %s, %d or %v. They are translated when they
// are shown, so a saved goal follows the language too. office.test.ts fails when one of them changes in the Go code.
export const OfficeServerTexts: Texts = {
    // progress
    "There is no test command, so only the reviewer will check this work.": {
        pt: "Não há comando de teste, então só a revisão vai conferir este trabalho.",
        es: "No hay comando de pruebas, así que solo la revisión comprobará este trabajo.",
    },
    "The tests pass before any change.": {
        pt: "Os testes passam antes de qualquer mudança.",
        es: "Las pruebas pasan antes de cualquier cambio.",
    },
    "The tests already fail before any change. The work can only be delivered once they pass.": {
        pt: "Os testes já falham antes de qualquer mudança. O trabalho só pode ser entregue quando eles passarem.",
        es: "Las pruebas ya fallan antes de cualquier cambio. El trabajo solo se puede entregar cuando pasen.",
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
    "The part of the second developer is saved on branch {0}.": {
        pt: "A parte do segundo dev está salva na branch {0}.",
        es: "La parte del segundo desarrollador está guardada en la rama {0}.",
    },
    "{0} joined the team and works on a separate copy of the project.": {
        pt: "{0} entrou na equipe e trabalha em uma cópia separada do projeto.",
        es: "{0} se unió al equipo y trabaja en una copia separada del proyecto.",
    },
    "The work of both developers is together.": {
        pt: "O trabalho dos dois devs está junto.",
        es: "El trabajo de los dos desarrolladores está unido.",
    },
    "Both developers changed {0}, so {1} puts it together.": {
        pt: "Os dois devs mudaram {0}, então {1} junta as partes.",
        es: "Los dos desarrolladores cambiaron {0}, así que {1} une las partes.",
    },
    "{0} is working again.": { pt: "{0} voltou a trabalhar.", es: "{0} volvió a trabajar." },
    "Whoever used {0} now works with {1}, until the end of this goal.": {
        pt: "Quem usava {0} agora trabalha com {1}, até o fim deste objetivo.",
        es: "Quien usaba {0} ahora trabaja con {1}, hasta el final de este objetivo.",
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
    "Bring the second developer.": { pt: "Trazer o segundo dev.", es: "Traer al segundo desarrollador." },
    "Go on without a second developer.": {
        pt: "Seguir sem um segundo dev.",
        es: "Seguir sin un segundo desarrollador.",
    },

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
    "the setup command ({0}) failed in the second copy:\n{1}": {
        pt: "o comando de preparação ({0}) falhou na segunda cópia:\n{1}",
        es: "el comando de preparación ({0}) falló en la segunda copia:\n{1}",
    },
    "couldn't create the second copy of the project: {0}": {
        pt: "não consegui criar a segunda cópia do projeto: {0}",
        es: "no pude crear la segunda copia del proyecto: {0}",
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
    "Couldn't join the work of the two developers: {0}": {
        pt: "Não consegui juntar o trabalho dos dois devs: {0}",
        es: "No pude unir el trabajo de los dos desarrolladores: {0}",
    },
    "Couldn't open the terminal of {0}: {1}": {
        pt: "Não consegui abrir o terminal de {0}: {1}",
        es: "No pude abrir el terminal de {0}: {1}",
    },
    "Couldn't write to the terminal of {0}: {1}": {
        pt: "Não consegui escrever no terminal de {0}: {1}",
        es: "No pude escribir en el terminal de {0}: {1}",
    },
    "{0} is waiting in the terminal, probably asking you {1}. Open it to continue.": {
        pt: "{0} está esperando no terminal, provavelmente pedindo {1}. Abra o terminal para continuar.",
        es: "{0} está esperando en el terminal, probablemente pidiéndote {1}. Ábrelo para continuar.",
    },
    "to trust the folder or to log in": {
        pt: "para confiar na pasta ou fazer login",
        es: "confiar en la carpeta o iniciar sesión",
    },
    "to trust the folder, to accept working without permission prompts or to log in": {
        pt: "para confiar na pasta, aceitar o trabalho sem pedidos de permissão ou fazer login",
        es: "confiar en la carpeta, aceptar el trabajo sin pedir permisos o iniciar sesión",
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
    "This folder isn't a Git repository. The office needs Git to work on a separate copy.": {
        pt: "Esta pasta não é um repositório Git. O escritório precisa do Git para trabalhar em uma cópia separada.",
        es: "Esta carpeta no es un repositorio Git. La oficina necesita Git para trabajar en una copia separada.",
    },
    "This repository has no commits yet.": {
        pt: "Este repositório ainda não tem commits.",
        es: "Este repositorio aún no tiene commits.",
    },

    // answers to a request that can't be done
    "this office is already working on something": {
        pt: "este escritório já está trabalhando em alguma coisa",
        es: "esta oficina ya está trabajando en algo",
    },
    "another office is already working on {0} (goal: {1})": {
        pt: "outro escritório já está trabalhando em {0} (objetivo: {1})",
        es: "otra oficina ya está trabajando en {0} (objetivo: {1})",
    },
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
    "Thinks before anyone types": {
        pt: "Pensa antes que alguém digite",
        es: "Piensa antes de que alguien teclee",
    },
    "Opens every goal": { pt: "Abre todo objetivo", es: "Abre cada objetivo" },
    "Reads the project, gathers what the specialists brought and turns the goal into the smallest plan that solves it.":
        {
            pt: "Lê o projeto, reúne o que os especialistas trouxeram e transforma o objetivo no menor plano que resolve.",
            es: "Lee el proyecto, reúne lo que trajeron los especialistas y convierte el objetivo en el plan más pequeño que lo resuelve.",
        },
    "A plan with ordered tasks, criteria that can be checked, risks and what is left out": {
        pt: "Um plano com tarefas em ordem, critérios que dá para conferir, riscos e o que fica de fora",
        es: "Un plan con tareas ordenadas, criterios comprobables, riesgos y lo que queda fuera",
    },
    "Edits files, hides a doubt or makes the goal bigger without asking you": {
        pt: "Altera arquivos, esconde uma dúvida ou aumenta o objetivo sem perguntar",
        es: "Edita archivos, oculta una duda o agranda el objetivo sin preguntarte",
    },
    'Calm and direct. Starts with "what problem are we solving?" and only asks what the code doesn\'t answer. Prefers three clear tasks to ten vague ones. When something is cut, says what and why.':
        {
            pt: 'Com calma e sem rodeios. Começa por "que problema estamos resolvendo?" e só pergunta o que o código não responde. Prefere três tarefas claras a dez vagas. Quando corta algo, diz o quê e por quê.',
            es: 'Con calma y sin rodeos. Empieza por "¿qué problema estamos resolviendo?" y solo pregunta lo que el código no responde. Prefiere tres tareas claras a diez vagas. Cuando recorta algo, dice qué y por qué.',
        },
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
    "An approval, or a list of problems with file, evidence and fix": {
        pt: "Uma aprovação, ou uma lista de problemas com arquivo, evidência e correção",
        es: "Una aprobación, o una lista de problemas con archivo, evidencia y corrección",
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
    "After the plan, and when something gets stuck": {
        pt: "Depois do plano, e quando algo trava",
        es: "Después del plan, y cuando algo se atasca",
    },
    "Puts the plan's tasks in working order, says what depends on what, asks for a second developer when it pays off, and steps in when the work gets stuck.":
        {
            pt: "Põe as tarefas do plano em ordem de trabalho, diz o que depende do quê, pede um segundo dev quando compensa e intervém quando o trabalho trava.",
            es: "Pone las tareas del plan en orden de trabajo, dice qué depende de qué, pide un segundo desarrollador cuando compensa e interviene cuando el trabajo se atasca.",
        },
    "The order of the work, early warnings, and the options when you have to decide": {
        pt: "A ordem do trabalho, avisos com antecedência e as opções quando você precisa decidir",
        es: "El orden del trabajo, avisos a tiempo y las opciones cuando tienes que decidir",
    },
    "Changes the scope or decides technical matters": {
        pt: "Muda o escopo ou decide questões técnicas",
        es: "Cambia el alcance o decide cuestiones técnicas",
    },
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
    "Defines the flow, the words on the screen and every state: empty, loading, error and small screens. In the review, opens the finished screen and compares.":
        {
            pt: "Define o fluxo, as palavras na tela e cada estado: vazio, carregando, erro e telas pequenas. Na revisão, abre a tela pronta e compara.",
            es: "Define el flujo, las palabras de la pantalla y cada estado: vacío, cargando, error y pantallas pequeñas. En la revisión, abre la pantalla terminada y compara.",
        },
    "A screen specification, and a visual check at the end": {
        pt: "Uma especificação da tela, e uma conferência visual no final",
        es: "Una especificación de la pantalla, y una comprobación visual al final",
    },
    "Changes the project's visual identity without you asking, or approves a screen that wasn't opened": {
        pt: "Muda a identidade visual do projeto sem você pedir, ou aprova uma tela que não foi aberta",
        es: "Cambia la identidad visual del proyecto sin que lo pidas, o aprueba una pantalla que no se abrió",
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
    "Whose life does this improve?": { pt: "A vida de quem isto melhora?", es: "¿A quién le mejora la vida esto?" },
    "Before the plan and at delivery": { pt: "Antes do plano e na entrega", es: "Antes del plan y en la entrega" },
    "Says who it is for, which problem it solves and how to tell that it worked. At delivery, checks that the result keeps the promise.":
        {
            pt: "Diz para quem é, que problema resolve e como saber que funcionou. Na entrega, confere se o resultado cumpre a promessa.",
            es: "Dice para quién es, qué problema resuelve y cómo saber que funcionó. En la entrega, comprueba que el resultado cumple la promesa.",
        },
    "Problem, audience, sign of success and what isn't worth doing now": {
        pt: "Problema, público, sinal de sucesso e o que não vale a pena fazer agora",
        es: "Problema, público, señal de éxito y lo que no vale la pena hacer ahora",
    },
    "Writes tasks or invents data about users": {
        pt: "Escreve tarefas ou inventa dados sobre usuários",
        es: "Escribe tareas o inventa datos sobre los usuarios",
    },
    'Curious and focused. Trades "it would be nice" for "who needs this today?". Defends the smallest version that already helps, and is fine with saying no to a good idea at the wrong time.':
        {
            pt: 'Com curiosidade e foco. Troca "seria legal" por "quem precisa disso hoje?". Defende a menor versão que já ajuda, e diz não sem problema a uma boa ideia na hora errada.',
            es: 'Con curiosidad y foco. Cambia "estaría bien" por "¿quién necesita esto hoy?". Defiende la versión más pequeña que ya ayuda, y dice que no sin problema a una buena idea en mal momento.',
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
};
