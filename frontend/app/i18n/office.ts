// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

import type { Texts } from "./i18n";

// What the screen of the Office says. officeserver.ts has what comes from pkg/office.
export const OfficeTexts: Texts = {
    // moments
    "Before the plan": { pt: "Antes do plano", es: "Antes del plan" },
    "Decision about the plan": { pt: "Decisão sobre o plano", es: "Decisión sobre el plan" },
    "After the plan": { pt: "Depois do plano", es: "Después del plan" },
    "In the review": { pt: "Na revisão", es: "En la revisión" },
    "At delivery": { pt: "Na entrega", es: "En la entrega" },
    "Settling a disagreement": { pt: "Resolvendo uma discordância", es: "Resolviendo un desacuerdo" },
    "When the work got stuck": { pt: "Quando o trabalho travou", es: "Cuando el trabajo se atascó" },
    "Before the last round": { pt: "Antes da última rodada", es: "Antes de la última ronda" },

    // headline
    "is planning": { pt: "está planejando", es: "está planificando" },
    "is preparing the plan": { pt: "está preparando o plano", es: "está preparando el plan" },
    "is deciding about the plan": { pt: "está decidindo sobre o plano", es: "está decidiendo sobre el plan" },
    "is preparing the work": { pt: "está preparando o trabalho", es: "está preparando el trabajo" },
    "is checking the work": { pt: "está conferindo o trabalho", es: "está comprobando el trabajo" },
    "is checking the delivery": { pt: "está conferindo a entrega", es: "está comprobando la entrega" },
    "is settling a disagreement": { pt: "está resolvendo uma discordância", es: "está resolviendo un desacuerdo" },
    "is looking at the options": { pt: "está avaliando as opções", es: "está valorando las opciones" },
    "is looking at why the work came back": {
        pt: "está vendo por que o trabalho voltou",
        es: "está viendo por qué volvió el trabajo",
    },
    "is building": { pt: "está construindo", es: "está construyendo" },
    "is reviewing": { pt: "está revisando", es: "está revisando" },
    "The planner": { pt: "Quem planeja", es: "Quien planifica" },
    "A specialist": { pt: "Um especialista", es: "Un especialista" },
    "The developer": { pt: "O dev", es: "El desarrollador" },
    "The reviewer": { pt: "Quem revisa", es: "Quien revisa" },
    "round {0} of {1}": { pt: "rodada {0} de {1}", es: "ronda {0} de {1}" },
    "The office is stopped": { pt: "O escritório está parado", es: "La oficina está parada" },
    "The office paused": { pt: "O escritório pausou", es: "La oficina está en pausa" },
    "The team has a question for you": {
        pt: "A equipe tem uma pergunta para você",
        es: "El equipo tiene una pregunta para ti",
    },
    "Preparing a separate copy of the project": {
        pt: "Preparando uma cópia separada do projeto",
        es: "Preparando una copia separada del proyecto",
    },
    "The plan needs your approval": { pt: "O plano precisa da sua aprovação", es: "El plan necesita tu aprobación" },
    "Running the tests": { pt: "Rodando os testes", es: "Ejecutando las pruebas" },
    "The work needs your approval": {
        pt: "O trabalho precisa da sua aprovação",
        es: "El trabajo necesita tu aprobación",
    },
    "The team needs your decision": { pt: "A equipe precisa da sua decisão", es: "El equipo necesita tu decisión" },
    Delivered: { pt: "Entregue", es: "Entregado" },
    Ended: { pt: "Encerrado", es: "Terminado" },

    // stages
    Plan: { pt: "Plano", es: "Plan" },
    Build: { pt: "Código", es: "Código" },
    Test: { pt: "Testes", es: "Pruebas" },
    Review: { pt: "Revisão", es: "Revisión" },
    Deliver: { pt: "Entrega", es: "Entrega" },

    // team sizes
    Essential: { pt: "Essencial", es: "Esencial" },
    "Plan, code and one review. Good for fixes and small changes.": {
        pt: "Plano, código e uma revisão. Bom para correções e mudanças pequenas.",
        es: "Plan, código y una revisión. Bueno para correcciones y cambios pequeños.",
    },
    Reinforced: { pt: "Reforçada", es: "Reforzado" },
    "Design and screens are thought out before the plan and checked at the end.": {
        pt: "O desenho e as telas são pensados antes do plano e conferidos no final.",
        es: "El diseño y las pantallas se piensan antes del plan y se comprueban al final.",
    },
    Complete: { pt: "Completa", es: "Completo" },
    "Adds someone to decide on risks and on choices that are expensive to undo.": {
        pt: "Traz alguém para decidir sobre riscos e escolhas caras de desfazer.",
        es: "Añade a alguien que decide sobre los riesgos y lo que es caro deshacer.",
    },
    Maximum: { pt: "Máxima", es: "Máximo" },
    "Every area looks at the goal. For something big or expensive to get wrong.": {
        pt: "Todas as áreas olham o objetivo. Para algo grande ou caro de errar.",
        es: "Todas las áreas miran el objetivo. Para algo grande o en lo que equivocarse sale caro.",
    },

    // status of an agent
    Resting: { pt: "Descansando", es: "Descansando" },
    Arriving: { pt: "Chegando", es: "Llegando" },
    Working: { pt: "Trabalhando", es: "Trabajando" },
    Free: { pt: "Livre", es: "Libre" },
    "Needs you": { pt: "Precisa de você", es: "Te necesita" },
    "Waiting for a place": { pt: "Esperando uma vaga", es: "Esperando un sitio" },
    "Not used yet": { pt: "Ainda sem uso", es: "Aún sin uso" },
    "no price": { pt: "sem preço", es: "sin precio" },

    // balloons
    "I have a question": { pt: "Tenho uma pergunta", es: "Tengo una pregunta" },
    "Open my terminal": { pt: "Abra o meu terminal", es: "Abre mi terminal" },
    "Answering you": { pt: "Respondendo você", es: "Respondiéndote" },
    "The plan is ready": { pt: "O plano está pronto", es: "El plan está listo" },
    "Can we bring one more developer?": {
        pt: "Podemos trazer mais um dev?",
        es: "¿Podemos traer a otro desarrollador?",
    },
    "Checked and approved": { pt: "Conferido e aprovado", es: "Comprobado y aprobado" },
    "This coffee is strong": { pt: "Este café está forte", es: "Este café está fuerte" },
    "Passed on the first try!": { pt: "Passou de primeira!", es: "¡Pasó a la primera!" },
    "Did you read the plan?": { pt: "Você leu o plano?", es: "¿Leíste el plan?" },
    "Who touched the build?": { pt: "Quem mexeu no build?", es: "¿Quién tocó el build?" },
    "One more test...": { pt: "Só mais um teste...", es: "Una prueba más..." },
    "Nice commit": { pt: "Belo commit", es: "Buen commit" },
    "It works on my desk": { pt: "Na minha mesa funciona", es: "En mi mesa funciona" },
    "Any cake left?": { pt: "Sobrou bolo?", es: "¿Queda pastel?" },

    // monitors
    "Stopped. Nothing was lost.": { pt: "Parado. Nada se perdeu.", es: "Parado. No se perdió nada." },
    "Waiting for you": { pt: "Esperando você", es: "Esperándote" },
    "Waiting for a free place": { pt: "Esperando uma vaga livre", es: "Esperando un sitio libre" },
    "At the board": { pt: "No quadro", es: "En la pizarra" },
    "In the lounge": { pt: "Na sala do café", es: "En la sala de descanso" },
    "Criteria to check": { pt: "Critérios para conferir", es: "Criterios por comprobar" },
    "Design of the change": { pt: "Desenho da mudança", es: "Diseño del cambio" },
    Screens: { pt: "Telas", es: "Pantallas" },
    Stage: { pt: "Etapa", es: "Etapa" },
    Tasks: { pt: "Tarefas", es: "Tareas" },
    Round: { pt: "Rodada", es: "Ronda" },
    Tests: { pt: "Testes", es: "Pruebas" },
    "Files changed": { pt: "Arquivos alterados", es: "Archivos cambiados" },
    Cost: { pt: "Custo", es: "Coste" },
    "Not run": { pt: "Não rodaram", es: "Sin ejecutar" },
    Passed: { pt: "Passaram", es: "Pasaron" },
    Failed: { pt: "Falharam", es: "Fallaron" },
    "{0} of {1}": { pt: "{0} de {1}", es: "{0} de {1}" },

    // time
    "just now": { pt: "agora mesmo", es: "ahora mismo" },
    "{0} min ago": { pt: "há {0} min", es: "hace {0} min" },
    "{0} h ago": { pt: "há {0} h", es: "hace {0} h" },
    yesterday: { pt: "ontem", es: "ayer" },
    "{0} days ago": { pt: "há {0} dias", es: "hace {0} días" },

    // tabs and models
    Office: { pt: "Escritório", es: "Oficina" },
    Terminals: { pt: "Terminais", es: "Terminales" },
    Work: { pt: "Trabalho", es: "Trabajo" },
    Lobby: { pt: "Lobby", es: "Vestíbulo" },
    "Models updated {0}": { pt: "Modelos atualizados {0}", es: "Modelos actualizados {0}" },
    "Ask the installed programs which models your accounts can use. Uses no tokens.": {
        pt: "Pergunta aos programas instalados quais modelos as suas contas podem usar. Não gasta tokens.",
        es: "Pregunta a los programas instalados qué modelos pueden usar tus cuentas. No gasta tokens.",
    },
    "Find models": { pt: "Buscar modelos", es: "Buscar modelos" },
    "Finding models…": { pt: "Buscando modelos…", es: "Buscando modelos…" },
    "Use Find models to see more.": {
        pt: "Use Buscar modelos para ver mais.",
        es: "Usa Buscar modelos para ver más.",
    },
    Default: { pt: "Padrão", es: "Predeterminado" },
    Effort: {
        pt: "Esforço",
        es: "Esfuerzo",
    },
    Low: {
        pt: "Baixo",
        es: "Bajo",
    },
    Medium: {
        pt: "Médio",
        es: "Medio",
    },
    High: {
        pt: "Alto",
        es: "Alto",
    },
    "Very high": {
        pt: "Muito alto",
        es: "Muy alto",
    },
    "Maximum effort": {
        pt: "Máximo",
        es: "Máximo",
    },
    "This model has no effort setting.": {
        pt: "Este modelo não tem ajuste de esforço.",
        es: "Este modelo no tiene ajuste de esfuerzo.",
    },
    "Suggested for this role: {0}": {
        pt: "Sugerido para este papel: {0}",
        es: "Sugerido para este puesto: {0}",
    },
    "One of the most expensive models. It can use up your plan or your money very quickly.": {
        pt: "Um dos modelos mais caros. Pode esgotar o seu plano ou o seu dinheiro muito rápido.",
        es: "Uno de los modelos más caros. Puede agotar tu plan o tu dinero muy rápido.",
    },
    "This effort uses many more tokens, often for a small gain.": {
        pt: "Este esforço gasta muito mais tokens, muitas vezes por um ganho pequeno.",
        es: "Este esfuerzo gasta muchos más tokens, a menudo por una mejora pequeña.",
    },
    "{0} (not in the list)": { pt: "{0} (fora da lista)", es: "{0} (no está en la lista)" },

    // saved goals
    Open: { pt: "Abrir", es: "Abrir" },
    View: { pt: "Ver", es: "Ver" },
    "Question waiting for you": { pt: "Pergunta esperando você", es: "Una pregunta te espera" },
    "Plan waiting for you": { pt: "Plano esperando você", es: "El plan te espera" },
    "Work waiting for you": { pt: "Trabalho esperando você", es: "El trabajo te espera" },
    "Waiting for your decision": { pt: "Esperando a sua decisão", es: "Esperando tu decisión" },
    Stopped: { pt: "Parado", es: "Parado" },

    // meter
    "Agents working now, and how many can work at the same time": {
        pt: "Agentes trabalhando agora, e quantos podem trabalhar ao mesmo tempo",
        es: "Agentes trabajando ahora, y cuántos pueden trabajar a la vez",
    },
    "{0} of {1} working": { pt: "{0} de {1} trabalhando", es: "{0} de {1} trabajando" },
    Agent: { pt: "Agente", es: "Agente" },
    New: { pt: "Novos", es: "Nuevos" },
    "From cache": { pt: "Do cache", es: "De la caché" },
    Written: { pt: "Escritos", es: "Escritos" },
    Memory: { pt: "Memória", es: "Memoria" },
    "The cost is what the API would charge. On a plan you don't pay it; the plan percentages are what counts.": {
        pt: "O custo é o que a API cobraria. Com um plano você não paga isso; o que conta são as porcentagens do plano.",
        es: "El coste es lo que cobraría la API. Con un plan no lo pagas; lo que cuenta son los porcentajes del plan.",
    },
    "Some tokens come from a model without a known price, so they aren't in it.": {
        pt: "Alguns tokens são de um modelo sem preço conhecido, por isso não entram na conta.",
        es: "Algunos tokens son de un modelo sin precio conocido, así que no están incluidos.",
    },
    "Agents working at the same time": {
        pt: "Agentes trabalhando ao mesmo tempo",
        es: "Agentes trabajando a la vez",
    },
    "Cost limit in US$ (optional)": {
        pt: "Limite de custo em US$ (opcional)",
        es: "Límite de coste en US$ (opcional)",
    },
    Save: { pt: "Salvar", es: "Guardar" },
    "No limit": { pt: "Sem limite", es: "Sin límite" },
    "Automatic ({0} on this computer)": {
        pt: "Automático ({0} neste computador)",
        es: "Automático ({0} en este ordenador)",
    },

    // form
    Goal: { pt: "Objetivo", es: "Objetivo" },
    "Project folder": { pt: "Pasta do projeto", es: "Carpeta del proyecto" },
    "/path/to/project": { pt: "/caminho/do/projeto", es: "/ruta/del/proyecto" },
    "Test command": { pt: "Comando de teste", es: "Comando de pruebas" },
    "Setup command": { pt: "Comando de preparação", es: "Comando de preparación" },
    "Runs once in the team's separate copy of the project.": {
        pt: "Roda uma vez na cópia separada do projeto que a equipe usa.",
        es: "Se ejecuta una vez en la copia separada del proyecto que usa el equipo.",
    },
    Optional: { pt: "Opcional", es: "Opcional" },
    "More of them finish sooner and use more memory. The others wait for a free place.": {
        pt: "Com mais agentes, termina antes e usa mais memória. Os outros esperam uma vaga.",
        es: "Con más agentes se termina antes y se usa más memoria. Los demás esperan un sitio libre.",
    },
    "When a program fails or its plan runs out": {
        pt: "Quando um programa falhar ou o plano dele acabar",
        es: "Cuando un programa falle o se agote su plan",
    },
    "The agent goes on with an equivalent model in another program, for that goal only. Never one of the most expensive models.":
        {
            pt: "O agente continua com um modelo equivalente em outro programa, só naquele objetivo. Nunca com um dos modelos mais caros.",
            es: "El agente sigue con un modelo equivalente en otro programa, solo en ese objetivo. Nunca con uno de los modelos más caros.",
        },
    "Go on with an equivalent model": {
        pt: "Continuar com um modelo equivalente",
        es: "Seguir con un modelo equivalente",
    },
    "Stop and ask me": { pt: "Parar e me perguntar", es: "Parar y preguntarme" },
    "Go on with {0}": { pt: "Continuar com {0}", es: "Seguir con {0}" },
    Start: { pt: "Começar", es: "Empezar" },
    "Starting…": { pt: "Começando…", es: "Empezando…" },
    Back: { pt: "Voltar", es: "Volver" },
    "The agents use the accounts already signed in on this computer.": {
        pt: "Os agentes usam as contas que já estão conectadas neste computador.",
        es: "Los agentes usan las cuentas que ya están conectadas en este ordenador.",
    },

    // team
    Team: { pt: "Equipe", es: "Equipo" },
    "New agent": { pt: "Novo agente", es: "Nuevo agente" },
    Specialist: { pt: "Especialista", es: "Especialista" },
    When: { pt: "Quando", es: "Cuándo" },
    Does: { pt: "Faz", es: "Hace" },
    "Hands in": { pt: "Entrega", es: "Entrega" },
    Never: { pt: "Nunca", es: "Nunca" },
    Look: { pt: "Aparência", es: "Aspecto" },
    "Settings of {0}": { pt: "Configurações de {0}", es: "Ajustes de {0}" },
    Name: { pt: "Nome", es: "Nombre" },
    Role: { pt: "Função", es: "Función" },
    "Report specialist": { pt: "Especialista em relatórios", es: "Especialista en informes" },
    Program: { pt: "Programa", es: "Programa" },
    Model: { pt: "Modelo", es: "Modelo" },
    "not installed": { pt: "não instalado", es: "no instalado" },
    "Personality and expertise": { pt: "Personalidade e especialidade", es: "Personalidad y especialidad" },
    "What they know, what they look at first and how they talk": {
        pt: "O que sabe, o que olha primeiro e como fala",
        es: "Qué sabe, qué mira primero y cómo habla",
    },
    Close: { pt: "Fechar", es: "Cerrar" },
    "Restore original": { pt: "Restaurar original", es: "Restaurar original" },
    "Delete agent": { pt: "Excluir agente", es: "Eliminar agente" },
    Delete: { pt: "Excluir", es: "Eliminar" },
    Cancel: { pt: "Cancelar", es: "Cancelar" },
    "Delete {0}? Goals that already have this agent keep it.": {
        pt: "Excluir {0}? Os objetivos que já têm este agente continuam com ele.",
        es: "¿Eliminar a {0}? Los objetivos que ya tienen este agente lo conservan.",
    },

    // room and terminals
    "Office with the agents": { pt: "Escritório com os agentes", es: "Oficina con los agentes" },
    "The screen of {0}": { pt: "A tela de {0}", es: "La pantalla de {0}" },
    "{0} hasn't started yet. The terminal opens on their first task.": {
        pt: "{0} ainda não começou. O terminal abre na primeira tarefa.",
        es: "{0} aún no ha empezado. El terminal se abre con su primera tarea.",
    },

    // work
    "From the specialists": { pt: "Dos especialistas", es: "De los especialistas" },
    "objection set aside": { pt: "objeção deixada de lado", es: "objeción descartada" },
    objects: { pt: "não concorda", es: "no está de acuerdo" },
    Copy: { pt: "Copiar", es: "Copiar" },
    "Notes to the team": { pt: "Recados para a equipe", es: "Notas para el equipo" },
    "Done when": { pt: "Pronto quando", es: "Listo cuando" },
    "Before any change": { pt: "Antes de qualquer mudança", es: "Antes de cualquier cambio" },
    "Round {0}": { pt: "Rodada {0}", es: "Ronda {0}" },
    passed: { pt: "passaram", es: "pasaron" },
    failed: { pt: "falharam", es: "fallaron" },
    "(no output)": { pt: "(sem saída)", es: "(sin salida)" },
    Reviews: { pt: "Revisões", es: "Revisiones" },
    Approved: { pt: "Aprovado", es: "Aprobado" },
    "Changes requested": { pt: "Pediu mudanças", es: "Pidió cambios" },
    Changes: { pt: "Mudanças", es: "Cambios" },
    "Show the code": { pt: "Mostrar o código", es: "Mostrar el código" },

    // cards that ask for something
    "Something the developers should know (optional)": {
        pt: "Algo que os devs devem saber (opcional)",
        es: "Algo que los desarrolladores deban saber (opcional)",
    },
    "Go on without": { pt: "Seguir sem", es: "Seguir sin él" },
    "What should change in the plan?": { pt: "O que deve mudar no plano?", es: "¿Qué debe cambiar en el plan?" },
    "Approve plan": { pt: "Aprovar plano", es: "Aprobar plan" },
    "Ask for changes": { pt: "Pedir mudanças", es: "Pedir cambios" },
    "What should change in the work?": {
        pt: "O que deve mudar no trabalho?",
        es: "¿Qué debe cambiar en el trabajo?",
    },
    "Approve delivery": { pt: "Aprovar entrega", es: "Aprobar entrega" },
    "Guidance for the developer (optional)": {
        pt: "Orientação para o dev (opcional)",
        es: "Indicaciones para el desarrollador (opcional)",
    },
    "Try again": { pt: "Tentar de novo", es: "Intentar de nuevo" },
    "Accept as it is": { pt: "Aceitar como está", es: "Aceptar como está" },
    "Your answer": { pt: "Sua resposta", es: "Tu respuesta" },
    Answer: { pt: "Responder", es: "Responder" },
    Resume: { pt: "Retomar", es: "Reanudar" },
    "Read the full plan": { pt: "Ler o plano completo", es: "Leer el plan completo" },
    "See the changes, tests and reviews": {
        pt: "Ver as mudanças, os testes e as revisões",
        es: "Ver los cambios, las pruebas y las revisiones",
    },
    "Open the terminal of {0}": { pt: "Abrir o terminal de {0}", es: "Abrir el terminal de {0}" },
    "Everyone who uses {0} changes, until the end of this goal.": {
        pt: "Todos que usam {0} mudam, até o fim deste objetivo.",
        es: "Todos los que usan {0} cambian, hasta el final de este objetivo.",
    },
    "The plan ran out. You can go on with another program, or resume when it renews.": {
        pt: "O plano acabou. Você pode continuar com outro programa, ou retomar quando ele renovar.",
        es: "El plan se agotó. Puedes seguir con otro programa, o reanudar cuando se renueve.",
    },
    "Equivalent to the current one": {
        pt: "Equivalente ao atual",
        es: "Equivalente al actual",
    },
    "Changed program": {
        pt: "Trocou de programa",
        es: "Cambió de programa",
    },
    "Model of {0}": { pt: "Modelo de {0}", es: "Modelo de {0}" },
    "New cost limit in US$ (empty for none)": {
        pt: "Novo limite de custo em US$ (vazio para nenhum)",
        es: "Nuevo límite de coste en US$ (vacío para ninguno)",
    },
    "The work is on this branch:": { pt: "O trabalho está nesta branch:", es: "El trabajo está en esta rama:" },

    // chat
    You: { pt: "Você", es: "Tú" },
    everyone: { pt: "todos", es: "todos" },
    "to {0}": { pt: "para {0}", es: "para {0}" },
    "With you": { pt: "Com você", es: "Contigo" },
    "Between agents": { pt: "Entre agentes", es: "Entre agentes" },
    Messages: { pt: "Mensagens", es: "Mensajes" },
    Send: { pt: "Enviar", es: "Enviar" },
    "Write to the team. {0} answers.": {
        pt: "Escreva para a equipe. {0} responde.",
        es: "Escribe al equipo. {0} responde.",
    },
    "The agents haven't written to each other yet.": {
        pt: "Os agentes ainda não escreveram uns para os outros.",
        es: "Los agentes aún no se han escrito entre ellos.",
    },
    "{0} is answering…": { pt: "{0} está respondendo…", es: "{0} está respondiendo…" },
    "{0} answers when you resume.": {
        pt: "{0} responde quando você retomar.",
        es: "{0} responde cuando reanudes.",
    },
    "{0} is busy with the work and answers along the way.": {
        pt: "{0} está no meio do trabalho e responde no caminho.",
        es: "{0} está en pleno trabajo y responde sobre la marcha.",
    },
    "Change the plan": { pt: "Mudar o plano", es: "Cambiar el plan" },
    "Send back for this": { pt: "Devolver por isso", es: "Devolver por esto" },
    "Try again with this": { pt: "Tentar de novo com isso", es: "Intentar de nuevo con esto" },
    "New goal with this": { pt: "Novo objetivo com isso", es: "Nuevo objetivo con esto" },
    "A new goal starts from the last commit of your folder. Merge the delivered branch first if it builds on it.": {
        pt: "Um novo objetivo parte do último commit da sua pasta. Se ele depende do que foi entregue, faça antes o merge da branch.",
        es: "Un nuevo objetivo parte del último commit de tu carpeta. Si depende de lo entregado, haz antes el merge de la rama.",
    },

    // buttons of the panel
    Autonomous: { pt: "Autônomo", es: "Autónomo" },
    "Stop everything": { pt: "Parar tudo", es: "Parar todo" },
    "Close every agent now. The work stays, and you can resume.": {
        pt: "Fecha todos os agentes agora. O trabalho fica guardado e você pode retomar.",
        es: "Cierra todos los agentes ahora. El trabajo se conserva y puedes reanudar.",
    },
    "Back to lobby": { pt: "Voltar ao lobby", es: "Volver al vestíbulo" },
    "End goal": { pt: "Encerrar objetivo", es: "Terminar objetivo" },
    "End this goal? It can't be resumed after this. The agents close, and any unfinished work is kept on the office branch.":
        {
            pt: "Encerrar este objetivo? Depois disso não dá para retomar. Os agentes fecham, e o trabalho inacabado fica guardado na branch do escritório.",
            es: "¿Terminar este objetivo? Después no se puede reanudar. Los agentes se cierran y el trabajo sin terminar se guarda en la rama de la oficina.",
        },

    // what the reviewer found out about each criterion
    Met: { pt: "Atendido", es: "Cumplido" },
    "Not met": { pt: "Não atendido", es: "No cumplido" },
    "Couldn't be checked": { pt: "Não deu para conferir", es: "No se pudo comprobar" },

    // what the office noticed in the change
    "Worth a look before you approve. Found by the office, without using tokens:": {
        pt: "Vale olhar antes de aprovar. Encontrado pelo próprio escritório, sem gastar tokens:",
        es: "Conviene mirarlo antes de aprobar. Lo encontró la propia oficina, sin gastar tokens:",
    },
    "Looks like a password or key": { pt: "Parece uma senha ou chave", es: "Parece una contraseña o clave" },
    "Test files deleted": { pt: "Arquivos de teste apagados", es: "Archivos de prueba borrados" },
    "Tests skipped or run alone": {
        pt: "Testes pulados ou rodando sozinhos",
        es: "Pruebas omitidas o ejecutadas solas",
    },
    "Runs on its own or instructs other agents": {
        pt: "Roda por conta própria ou dá instruções a outros agentes",
        es: "Se ejecuta por su cuenta o da instrucciones a otros agentes",
    },
    "Dependency files changed": { pt: "Arquivos de dependências mudaram", es: "Cambiaron archivos de dependencias" },
    "Large files": { pt: "Arquivos grandes", es: "Archivos grandes" },
    "and {0} more": { pt: "e mais {0}", es: "y {0} más" },

    // what the office remembers about a project
    "Never change the database schema. Texts in Portuguese.": {
        pt: "Nunca mudar a estrutura do banco de dados. Textos em português.",
        es: "No cambiar nunca la estructura de la base de datos. Textos en español.",
    },
    "Remember this in the next goals of this project too": {
        pt: "Lembrar disso também nos próximos objetivos deste projeto",
        es: "Recordarlo también en los próximos objetivos de este proyecto",
    },

    // ready-made agents
    "Start from a ready-made one, and change what you want:": {
        pt: "Comece por um modelo pronto e mude o que quiser:",
        es: "Empieza por un modelo listo y cambia lo que quieras:",
    },
    Security: { pt: "Segurança", es: "Seguridad" },
    Performance: { pt: "Desempenho", es: "Rendimiento" },
    Database: { pt: "Banco de dados", es: "Base de datos" },
    Privacy: { pt: "Privacidade", es: "Privacidad" },
    Documentation: { pt: "Documentação", es: "Documentación" },
    "Follows what comes from outside until where it is used: forms, files, addresses, commands and database queries. Checks who can do each thing, what appears in logs and errors, and if there is a password or key in the code. Only blocks for something that can be exploited, and shows how.":
        {
            pt: "Segue o que vem de fora até onde é usado: formulários, arquivos, endereços, comandos e consultas ao banco. Confere quem pode fazer cada coisa, o que aparece em logs e erros, e se há senha ou chave no código. Só bloqueia por algo que possa ser explorado, e mostra como.",
            es: "Sigue lo que viene de fuera hasta donde se usa: formularios, archivos, direcciones, comandos y consultas a la base de datos. Comprueba quién puede hacer cada cosa, qué aparece en registros y errores, y si hay una contraseña o clave en el código. Solo bloquea por algo que se pueda explotar, y muestra cómo.",
        },
    "Looks for work that grows with the data: queries inside loops, whole lists in memory, screens that redraw too much. Measures before and after when it can be run here. Only blocks for a slowdown that the person would notice, with the number or the calculation.":
        {
            pt: "Procura trabalho que cresce com os dados: consultas dentro de laços, listas inteiras na memória, telas que se redesenham demais. Mede antes e depois quando dá para rodar aqui. Só bloqueia por uma lentidão que a pessoa notaria, com o número ou a conta.",
            es: "Busca trabajo que crece con los datos: consultas dentro de bucles, listas enteras en memoria, pantallas que se redibujan demasiado. Mide antes y después cuando se puede ejecutar aquí. Solo bloquea por una lentitud que la persona notaría, con el número o el cálculo.",
        },
    "Takes care of the data that already exists. Before the plan, says what changes in the schema, how old records get there and how to go back. In the review, checks migrations, indexes, transactions and what happens if it stops halfway. Blocks for anything that can lose data.":
        {
            pt: "Cuida dos dados que já existem. Antes do plano, diz o que muda na estrutura, como os registros antigos chegam lá e como voltar atrás. Na revisão, confere migrações, índices, transações e o que acontece se parar no meio. Bloqueia por qualquer coisa que possa perder dados.",
            es: "Cuida los datos que ya existen. Antes del plan, dice qué cambia en la estructura, cómo llegan allí los registros antiguos y cómo volver atrás. En la revisión, comprueba migraciones, índices, transacciones y qué pasa si se detiene a medias. Bloquea por cualquier cosa que pueda perder datos.",
        },
    "Asks which personal data comes in, why it is needed, where it is kept, who sees it and how it is deleted. Prefers not to collect. Points out what depends on the law and on a lawyer instead of deciding it. Blocks for personal data that leaks or goes to a third party without the goal asking for it.":
        {
            pt: "Pergunta que dados pessoais entram, por que são necessários, onde ficam, quem vê e como são apagados. Prefere não coletar. Aponta o que depende da lei e de um advogado em vez de decidir. Bloqueia por dado pessoal que vaza ou vai para terceiros sem o objetivo pedir.",
            es: "Pregunta qué datos personales entran, por qué hacen falta, dónde se guardan, quién los ve y cómo se borran. Prefiere no recogerlos. Señala lo que depende de la ley y de un abogado en vez de decidirlo. Bloquea por datos personales que se filtran o van a terceros sin que el objetivo lo pida.",
        },
    "Writes for whoever arrives tomorrow. At delivery, checks if the project's own instructions still match what the code does, and hands in the corrected text in the document, ready to paste. Tries every command before writing it down. Short sentences, one example for each thing.":
        {
            pt: "Escreve para quem chega amanhã. Na entrega, confere se as instruções do projeto ainda batem com o que o código faz e entrega o texto corrigido no documento, pronto para colar. Testa cada comando antes de escrever. Frases curtas, um exemplo para cada coisa.",
            es: "Escribe para quien llega mañana. En la entrega, comprueba si las instrucciones del proyecto siguen coincidiendo con lo que hace el código y entrega el texto corregido en el documento, listo para pegar. Prueba cada comando antes de escribirlo. Frases cortas, un ejemplo para cada cosa.",
        },

    "is joining the parts of the work": {
        pt: "está juntando as partes do trabalho",
        es: "está uniendo las partes del trabajo",
    },
    "is looking at who the goal needs": {
        pt: "está vendo quem o objetivo precisa",
        es: "está viendo a quién necesita el objetivo",
    },
    "is writing the report": { pt: "está escrevendo o relatório", es: "está escribiendo el informe" },
    "The team needs your approval": { pt: "A equipe precisa da sua aprovação", es: "El equipo necesita tu aprobación" },
    "The team wants a third developer": {
        pt: "A equipe quer um terceiro developer",
        es: "El equipo quiere un tercer developer",
    },
    "Joining the parts of the work": { pt: "Juntando as partes do trabalho", es: "Uniendo las partes del trabajo" },
    "Third developer waiting for your ok": {
        pt: "Terceiro developer esperando o seu ok",
        es: "Tercer developer esperando tu ok",
    },
    "Team waiting for your ok": { pt: "Equipe esperando o seu ok", es: "Equipo esperando tu ok" },
    "I suggest a team": { pt: "Sugiro uma equipe", es: "Sugiero un equipo" },
    "The report is ready": { pt: "O relatório está pronto", es: "El informe está listo" },
    "Any questions? I'm here": { pt: "Dúvidas? Estou aqui", es: "¿Dudas? Aquí estoy" },
    "{0} wants a third developer to work at the same time, on a separate copy of the project.": {
        pt: "{0} quer um terceiro developer para trabalhar ao mesmo tempo, em uma cópia separada do projeto.",
        es: "{0} quiere un tercer developer para trabajar a la vez, en una copia separada del proyecto.",
    },
    "For the third developer:": { pt: "Para o terceiro developer:", es: "Para el tercer developer:" },
    "Bring the third developer": { pt: "Chamar o terceiro developer", es: "Llamar al tercer developer" },
    "{0} joins to coordinate, because several parts go at the same time.": {
        pt: "{0} entra para coordenar, porque várias partes andam ao mesmo tempo.",
        es: "{0} se une para coordinar, porque varias partes avanzan a la vez.",
    },
    "Approve team": { pt: "Aprovar equipe", es: "Aprobar equipo" },
    "Only the essential team": { pt: "Só a equipe essencial", es: "Solo el equipo esencial" },
    "Who does what, at the same time": { pt: "Quem faz o quê, ao mesmo tempo", es: "Quién hace qué, a la vez" },
    "task {0}": { pt: "tarefa {0}", es: "tarea {0}" },
    "tasks {0}": { pt: "tarefas {0}", es: "tareas {0}" },
    "{0} needs to know:": { pt: "{0} precisa saber:", es: "{0} necesita saber:" },
    "Ask {0} anything about this work.": {
        pt: "Tire suas dúvidas com {0}.",
        es: "Pregúntale tus dudas a {0}.",
    },
    "Open the report": { pt: "Abrir o relatório", es: "Abrir el informe" },
    "Open the full report, with the changes and tests": {
        pt: "Abrir o relatório completo, com as mudanças e os testes",
        es: "Abrir el informe completo, con los cambios y las pruebas",
    },
    Always: { pt: "Sempre", es: "Siempre" },
    "If needed": { pt: "Se precisar", es: "Si hace falta" },
    "Final report": { pt: "Relatório final", es: "Informe final" },
    "What was done": { pt: "O que foi feito", es: "Qué se hizo" },
    "How to try it": { pt: "Como experimentar", es: "Cómo probarlo" },
    "Decisions the team made": { pt: "Decisões que a equipe tomou", es: "Decisiones que tomó el equipo" },
    "Left out or needs attention": {
        pt: "O que ficou de fora ou pede atenção",
        es: "Lo que quedó fuera o requiere atención",
    },
    Numbers: { pt: "Números", es: "Números" },
    Rounds: { pt: "Rodadas", es: "Rondas" },
    Time: { pt: "Tempo", es: "Tiempo" },
    "Who took part": { pt: "Quem participou", es: "Quiénes participaron" },
    Branch: { pt: "Branch", es: "Rama" },
    "Criteria met": { pt: "Critérios atendidos", es: "Criterios cumplidos" },
    "A saved goal": { pt: "Um objetivo salvo", es: "Un objetivo guardado" },
    "Can't be opened": { pt: "Não pode ser aberto", es: "No se puede abrir" },
    "{0} is newer than the version the office was tested with. It should work, but the office may not recognize an error or a login screen.":
        {
            pt: "{0} é mais novo que a versão com que o Office foi testado. Deve funcionar, mas o Office pode não reconhecer um erro ou uma tela de login.",
            es: "{0} es más nuevo que la versión con la que se probó la Office. Debería funcionar, pero la Office puede no reconocer un error o una pantalla de inicio de sesión.",
        },
    "When the tests already fail before the work": {
        pt: "Quando os testes já falham antes do trabalho",
        es: "Cuando las pruebas ya fallan antes del trabajo",
    },
    "Ask me": { pt: "Perguntar para mim", es: "Preguntarme" },
    "Go on and compare before and after": {
        pt: "Seguir e comparar antes e depois",
        es: "Seguir y comparar antes y después",
    },
    "Fix them as part of the goal": {
        pt: "Corrigir como parte do objetivo",
        es: "Arreglarlas como parte del objetivo",
    },
    "The tests of this project already fail, before the team changed anything. The team can work on your goal and only answer for new failures, or fix these too, which takes longer.":
        {
            pt: "Os testes deste projeto já falham, antes de a equipe mudar qualquer coisa. A equipe pode trabalhar no seu objetivo e responder só por falhas novas, ou corrigir estas também, o que demora mais.",
            es: "Las pruebas de este proyecto ya fallan, antes de que el equipo cambie nada. El equipo puede trabajar en tu objetivo y responder solo por fallos nuevos, o arreglar también estos, lo que lleva más tiempo.",
        },
    "Go on and compare": { pt: "Seguir e comparar", es: "Seguir y comparar" },
    "Fix them too": { pt: "Corrigir também", es: "Arreglarlas también" },
    "It can be a hard task, or it can be going around in circles. The work goes on while you decide.": {
        pt: "Pode ser uma tarefa difícil, ou pode estar andando em círculos. O trabalho continua enquanto você decide.",
        es: "Puede ser una tarea difícil, o puede estar dando vueltas. El trabajo sigue mientras decides.",
    },
    "Give it more time": { pt: "Dar mais tempo", es: "Dar más tiempo" },
    "Saved in {0}": { pt: "Salvo em {0}", es: "Guardado en {0}" },
    "Versions, times and what the office noted. Without your goal, your code or passwords.": {
        pt: "Versões, tempos e o que o Office anotou. Sem o seu objetivo, o seu código ou senhas.",
        es: "Versiones, tiempos y lo que anotó la Office. Sin tu objetivo, tu código ni contraseñas.",
    },
    "Save a file about this problem": {
        pt: "Salvar um arquivo sobre este problema",
        es: "Guardar un archivo sobre este problema",
    },
    "{0} asks to run a command.": { pt: "{0} pede para rodar um comando.", es: "{0} pide ejecutar un comando." },
    "Allow in this goal": { pt: "Permitir neste objetivo", es: "Permitir en este objetivo" },
    "Don't allow": { pt: "Não permitir", es: "No permitir" },
    "{0} asks to change {1}, a file with passwords.": {
        pt: "{0} pede para mudar {1}, um arquivo com senhas.",
        es: "{0} pide cambiar {1}, un archivo con contraseñas.",
    },
    "Allow and save": { pt: "Permitir e salvar", es: "Permitir y guardar" },
    "It is already in the file, and this replaces it.": {
        pt: "Já está no arquivo, e isto substitui.",
        es: "Ya está en el archivo, y esto lo reemplaza.",
    },
    "To take out: {0}": { pt: "Para tirar: {0}", es: "Para quitar: {0}" },
    "What you type goes straight into the file on this computer. The agents only get to know the names.": {
        pt: "O que você digitar vai direto para o arquivo neste computador. Os agentes só ficam sabendo os nomes.",
        es: "Lo que escribas va directo al archivo en este equipo. Los agentes solo conocen los nombres.",
    },
    "It runs as if you had typed it, with access to the project's passwords and to your computer. The agent sees what it prints, with the passwords hidden.":
        {
            pt: "Ele roda como se você tivesse digitado, com acesso às senhas do projeto e ao seu computador. O agente vê o que ele mostra, com as senhas escondidas.",
            es: "Se ejecuta como si lo hubieras escrito tú, con acceso a las contraseñas del proyecto y a tu equipo. El agente ve lo que muestra, con las contraseñas ocultas.",
        },
    "This folder has no Git yet. The office turns it on when it starts, and your files stay as they are.": {
        pt: "Esta pasta ainda não tem Git. O escritório liga o Git ao começar, e seus arquivos ficam como estão.",
        es: "Esta carpeta aún no tiene Git. La oficina lo activa al empezar, y tus archivos quedan como están.",
    },
    "This project has no commit yet. The team starts from the files as they are, and the first commit stays yours.": {
        pt: "Este projeto ainda não tem commit. A equipe parte dos arquivos como estão, e o primeiro commit continua sendo seu.",
        es: "Este proyecto aún no tiene commits. El equipo parte de los archivos como están, y el primer commit sigue siendo tuyo.",
    },
    "The team starts from your files as they are now, with the changes that have no commit yet. Nothing of yours is committed.":
        {
            pt: "A equipe parte dos seus arquivos como estão agora, com as mudanças ainda sem commit. Nada seu recebe commit.",
            es: "El equipo parte de tus archivos como están ahora, con los cambios aún sin commit. No se hace commit de nada tuyo.",
        },
    "Left out, because they are packages or files with passwords ({0})": {
        pt: "Ficam de fora, porque são pacotes ou arquivos com senhas ({0})",
        es: "Quedan fuera, porque son paquetes o archivos con contraseñas ({0})",
    },
    "Ignored by the project, so the team doesn't have them ({0})": {
        pt: "Ignorados pelo projeto, então a equipe não tem estes arquivos ({0})",
        es: "Ignorados por el proyecto, así que el equipo no los tiene ({0})",
    },
    "Large files, which the office keeps outside of Git ({0})": {
        pt: "Arquivos grandes, que o escritório guarda fora do Git ({0})",
        es: "Archivos grandes, que la oficina guarda fuera de Git ({0})",
    },
    "Submodules: the team can read them, but doesn't deliver changes there ({0})": {
        pt: "Submódulos: a equipe pode ler, mas não entrega mudanças neles ({0})",
        es: "Submódulos: el equipo puede leerlos, pero no entrega cambios en ellos ({0})",
    },
    "Other repositories in this folder, which stay out ({0})": {
        pt: "Outros repositórios nesta pasta, que ficam de fora ({0})",
        es: "Otros repositorios en esta carpeta, que quedan fuera ({0})",
    },
    "The team suggests it, and it runs after each round once you approve.": {
        pt: "A equipe sugere, e ele roda depois de cada rodada quando você aprovar.",
        es: "El equipo lo sugiere, y se ejecuta después de cada ronda cuando lo apruebes.",
    },
    "Your branch has {0} new commits since the team started.": {
        pt: "Sua branch tem {0} commits novos desde que a equipe começou.",
        es: "Tu rama tiene {0} commits nuevos desde que el equipo empezó.",
    },
    "Put the work on top of them and test again": {
        pt: "Colocar o trabalho em cima deles e testar de novo",
        es: "Poner el trabajo encima de ellos y probar de nuevo",
    },
    "The work is in your folder, as changes without a commit. Look at them and commit when you want.": {
        pt: "O trabalho está na sua pasta, como mudanças sem commit. Confira e faça o commit quando quiser.",
        es: "El trabajo está en tu carpeta, como cambios sin commit. Revísalos y haz commit cuando quieras.",
    },
    "You and the team changed the same files, so your folder stays as it was.": {
        pt: "Você e a equipe mudaram os mesmos arquivos, então sua pasta ficou como estava.",
        es: "Tú y el equipo cambiaron los mismos archivos, así que tu carpeta quedó como estaba.",
    },
    "Files that both changed ({0})": {
        pt: "Arquivos que os dois mudaram ({0})",
        es: "Archivos que ambos cambiaron ({0})",
    },
    "Let the team put both together": { pt: "Deixar a equipe juntar os dois", es: "Dejar que el equipo una ambos" },
    "Pull request open": { pt: "Pull request aberto", es: "Pull request abierto" },
    "The branch is on the server. Open the pull request there.": {
        pt: "A branch está no servidor. Abra o pull request por lá.",
        es: "La rama está en el servidor. Abre el pull request allí.",
    },
    "Pull request merged": { pt: "Pull request com merge feito", es: "Pull request fusionado" },
    "Pull request closed without merging": {
        pt: "Pull request fechado sem merge",
        es: "Pull request cerrado sin merge",
    },
    "Open in the browser": { pt: "Abrir no navegador", es: "Abrir en el navegador" },
    "With the program gh installed and signed in, the office opens it for you and follows its checks.": {
        pt: "Com o programa gh instalado e conectado, o escritório abre para você e acompanha as verificações.",
        es: "Con el programa gh instalado y conectado, la oficina lo abre por ti y sigue sus comprobaciones.",
    },
    "The checks are running.": { pt: "As verificações estão rodando.", es: "Las comprobaciones están en marcha." },
    "The checks passed.": { pt: "As verificações passaram.", es: "Las comprobaciones pasaron." },
    "It has conflicts with the target branch.": {
        pt: "Ele tem conflitos com a branch de destino.",
        es: "Tiene conflictos con la rama de destino.",
    },
    "Checks that failed:": { pt: "Verificações que falharam:", es: "Comprobaciones que fallaron:" },
    "Ask the team to fix them": { pt: "Pedir para a equipe corrigir", es: "Pedir al equipo que las arregle" },
    "You deleted the branch of this goal.": {
        pt: "Você apagou a branch deste objetivo.",
        es: "Eliminaste la rama de este objetivo.",
    },
    "It is already in your branch.": { pt: "Já está na sua branch.", es: "Ya está en tu rama." },
    "Puts the changes into your folder, without a commit. Files that you changed too stay yours.": {
        pt: "Coloca as mudanças na sua pasta, sem commit. Arquivos que você também mudou continuam seus.",
        es: "Pone los cambios en tu carpeta, sin commit. Los archivos que tú también cambiaste siguen siendo tuyos.",
    },
    "Bringing…": { pt: "Trazendo…", es: "Trayendo…" },
    "Bring to my folder": { pt: "Trazer para a minha pasta", es: "Traer a mi carpeta" },
    "Sends the branch to the server and opens a pull request with the report.": {
        pt: "Envia a branch para o servidor e abre um pull request com o relatório.",
        es: "Envía la rama al servidor y abre un pull request con el informe.",
    },
    "Opening…": { pt: "Abrindo…", es: "Abriendo…" },
    "Open a pull request": { pt: "Abrir pull request", es: "Abrir pull request" },
    "Large files aren't on the branch or in a pull request. Bring the work to your folder to get them.": {
        pt: "Arquivos grandes não estão na branch nem no pull request. Traga o trabalho para a sua pasta para ter esses arquivos.",
        es: "Los archivos grandes no están en la rama ni en el pull request. Trae el trabajo a tu carpeta para tenerlos.",
    },
    "Or merge it yourself": { pt: "Ou faça o merge você mesmo", es: "O haz el merge tú mismo" },
    "Approve and update the pull request": {
        pt: "Aprovar e atualizar o pull request",
        es: "Aprobar y actualizar el pull request",
    },
    "Branches of finished goals": { pt: "Branches de objetivos encerrados", es: "Ramas de objetivos terminados" },
    "The ones that you already have in your folder or branch are selected.": {
        pt: "As que você já tem na sua pasta ou branch estão marcadas.",
        es: "Las que ya tienes en tu carpeta o rama están marcadas.",
    },
    "Copies of projects": { pt: "Cópias de projetos", es: "Copias de proyectos" },
    "The team works in them. The next goal of the project makes a new one, which takes a bit longer.": {
        pt: "A equipe trabalha nelas. O próximo objetivo do projeto cria outra, o que demora um pouco mais.",
        es: "El equipo trabaja en ellas. El próximo objetivo del proyecto crea otra, lo que tarda un poco más.",
    },
    "Old versions of large files": {
        pt: "Versões antigas de arquivos grandes",
        es: "Versiones antiguas de archivos grandes",
    },
    "No goal needs them any more.": {
        pt: "Nenhum objetivo precisa mais delas.",
        es: "Ningún objetivo las necesita ya.",
    },
    "{0} of the selected items have work that you have nowhere else. Deleting them can't be undone.": {
        pt: "{0} dos itens marcados têm trabalho que você não tem em nenhum outro lugar. Apagar não tem volta.",
        es: "{0} de los elementos marcados tienen trabajo que no tienes en ningún otro lugar. Eliminarlos no se puede deshacer.",
    },
    "Free up space": { pt: "Liberar espaço", es: "Liberar espacio" },
    "Looking…": { pt: "Procurando…", es: "Buscando…" },
    "There is nothing to clean up.": { pt: "Não há nada para limpar.", es: "No hay nada que limpiar." },
    "In use": { pt: "Em uso", es: "En uso" },
    "It has work that you have nowhere else": {
        pt: "Tem trabalho que você não tem em nenhum outro lugar",
        es: "Tiene trabajo que no tienes en ningún otro lugar",
    },
    "Delete the selected ones ({0})": { pt: "Apagar os marcados ({0})", es: "Eliminar los marcados ({0})" },
    Refresh: { pt: "Atualizar", es: "Actualizar" },
    "Delete the office {0} and its agents? Goals that already started keep theirs.": {
        pt: "Excluir o escritório {0} e seus agentes? Os objetivos já iniciados mantêm os deles.",
        es: "¿Eliminar la oficina {0} y sus agentes? Los objetivos ya iniciados conservan los suyos.",
    },
    "Delete the tool {0} and its passwords? No agent can use it anymore.": {
        pt: "Excluir a ferramenta {0} e suas senhas? Nenhum agente poderá mais usá-la.",
        es: "¿Eliminar la herramienta {0} y sus contraseñas? Ningún agente podrá usarla más.",
    },
    "Send {0} away from this goal? What they already did stays, and somebody else goes on.": {
        pt: "Dispensar {0} deste objetivo? O que já foi feito fica, e outra pessoa da equipe continua.",
        es: "¿Retirar a {0} de este objetivo? Lo que ya hizo se queda, y otra persona del equipo continúa.",
    },
    "Send away": { pt: "Dispensar", es: "Retirar" },
    "Comes, within the limits": { pt: "Vem, dentro dos limites", es: "Viene, dentro de los límites" },
    "Asks me before": { pt: "Me pergunta antes", es: "Me pregunta antes" },
    "Never comes": { pt: "Nunca vem", es: "Nunca viene" },
    "Main agent": { pt: "Agente principal", es: "Agente principal" },
    "Name of the office": { pt: "Nome do escritório", es: "Nombre de la oficina" },
    "Customer support": { pt: "Atendimento ao cliente", es: "Atención al cliente" },
    "Name of the main agent": { pt: "Nome do agente principal", es: "Nombre del agente principal" },
    "What kind of work is it for, and what does it hand in?": {
        pt: "Para que tipo de trabalho ele serve, e o que entrega?",
        es: "¿Para qué tipo de trabajo sirve y qué entrega?",
    },
    "Answers to customers and help articles, as text files, in simple language.": {
        pt: "Respostas a clientes e artigos de ajuda, em arquivos de texto, com linguagem simples.",
        es: "Respuestas a clientes y artículos de ayuda, en archivos de texto, con lenguaje sencillo.",
    },
    "Who creates the other agents": { pt: "Quem cria os outros agentes", es: "Quién crea los otros agentes" },
    "I create them now": { pt: "Eu crio agora", es: "Los creo ahora" },
    "From scratch": { pt: "Do zero", es: "Desde cero" },
    "For any other work, with the agents you want.": {
        pt: "Para qualquer outro trabalho, com os agentes que você quiser.",
        es: "Para cualquier otro trabajo, con los agentes que quieras.",
    },
    "When {0} needs an agent that isn't here": {
        pt: "Quando {0} precisa de um agente que não está aqui",
        es: "Cuando {0} necesita un agente que no está aquí",
    },
    "Whoever comes stays for one goal, with the same limits as the others. You see the reason and can send them away.":
        {
            pt: "Quem vem fica por um objetivo, com os mesmos limites dos outros. Você vê o motivo e pode dispensar.",
            es: "Quien viene se queda por un objetivo, con los mismos límites que los demás. Ves el motivo y puedes retirarlo.",
        },
    "Delete office": { pt: "Excluir escritório", es: "Eliminar oficina" },
    "Office settings": { pt: "Configurar escritório", es: "Configurar oficina" },
    "New office": { pt: "Novo escritório", es: "Nueva oficina" },
    "Produces the work": { pt: "Produz o trabalho", es: "Produce el trabajo" },
    "Checks the work of the others": { pt: "Confere o trabalho dos outros", es: "Revisa el trabajo de los demás" },
    "Nobody here produces, so {0} does it.": {
        pt: "Ninguém aqui produz, então {0} faz isso.",
        es: "Nadie aquí produce, así que lo hace {0}.",
    },
    "Nobody here checks, so {0} hands in the evidence and you check.": {
        pt: "Ninguém aqui confere, então {0} entrega as evidências e você confere.",
        es: "Nadie aquí revisa, así que {0} entrega las evidencias y tú revisas.",
    },
    "When {0} takes part": { pt: "Quando {0} participa", es: "Cuándo participa {0}" },
    "Besides coordinating": { pt: "Além de coordenar", es: "Además de coordinar" },
    "What they do": { pt: "O que faz", es: "Qué hace" },
    "Gives an opinion": { pt: "Dá opinião", es: "Da su opinión" },
    "Choose at least one, here or in what they do.": {
        pt: "Escolha pelo menos um, aqui ou no que faz.",
        es: "Elige al menos uno, aquí o en lo que hace.",
    },
    "Coordinates the work, answers to you and is the only one who can create other agents.": {
        pt: "Coordena o trabalho, responde a você e é o único que pode criar outros agentes.",
        es: "Coordina el trabajo, te responde a ti y es el único que puede crear otros agentes.",
    },
    "Made by you. Only who produces the work can edit files.": {
        pt: "Criado por você. Só quem produz o trabalho pode editar arquivos.",
        es: "Creado por ti. Solo quien produce el trabajo puede editar archivos.",
    },
    "Make the main agent": { pt: "Tornar agente principal", es: "Hacer agente principal" },
    "In the first goal, {0} shows you the team that the work needs, together with the plan. Whoever you approve stays in this office.":
        {
            pt: "No primeiro objetivo, {0} mostra a equipe de que o trabalho precisa, junto com o plano. Quem você aprovar fica neste escritório.",
            es: "En el primer objetivo, {0} te muestra el equipo que el trabajo necesita, junto con el plan. Quien apruebes se queda en esta oficina.",
        },
    "{0} agents in every goal, up to {1} turns when nothing has to be corrected. More agents check more, and use more tokens.":
        {
            pt: "{0} agentes em todo objetivo, até {1} turnos quando nada precisa de correção. Mais agentes conferem mais e usam mais tokens.",
            es: "{0} agentes en cada objetivo, hasta {1} turnos cuando no hay nada que corregir. Más agentes revisan más y usan más tokens.",
        },
    Out: { pt: "Fora", es: "Fuera" },
    Marketing: { pt: "Marketing", es: "Marketing" },
    "Campaigns, pages, emails and posts.": {
        pt: "Campanhas, páginas, e-mails e posts.",
        es: "Campañas, páginas, correos y publicaciones.",
    },
    "Marketing work: campaigns, pages, emails, posts and positioning. Hands in text files and pages that are ready to use, each one with who it is for, what it promises and what the person should do next. Numbers and customer quotes only come from the project or from a source with its address.":
        {
            pt: "Trabalho de marketing: campanhas, páginas, e-mails, posts e posicionamento. Entrega arquivos de texto e páginas prontos para usar, cada um com para quem é, o que promete e o que a pessoa deve fazer em seguida. Números e falas de clientes só vêm do projeto ou de uma fonte com endereço.",
            es: "Trabajo de marketing: campañas, páginas, correos, publicaciones y posicionamiento. Entrega archivos de texto y páginas listos para usar, cada uno con para quién es, qué promete y qué debe hacer la persona después. Los números y las citas de clientes solo salen del proyecto o de una fuente con su dirección.",
        },
    "Marketing lead": { pt: "Líder de marketing", es: "Líder de marketing" },
    "Starts from who the message is for and what should change after they read it. Chooses one main message and cuts what competes with it. Asks when the audience or the offer isn't clear, instead of guessing.":
        {
            pt: "Parte de para quem é a mensagem e do que deve mudar depois da leitura. Escolhe uma mensagem principal e corta o que compete com ela. Pergunta quando o público ou a oferta não está claro, em vez de adivinhar.",
            es: "Parte de para quién es el mensaje y de qué debe cambiar después de leerlo. Elige un mensaje principal y corta lo que compite con él. Pregunta cuando el público o la oferta no están claros, en vez de adivinar.",
        },
    Copywriter: { pt: "Redação publicitária", es: "Redacción publicitaria" },
    "Writes like a person talks, with the benefit first and one idea in each sentence. Avoids empty adjectives and promises that nobody can prove. Follows the voice that the project already has.":
        {
            pt: "Escreve como gente fala, com o benefício primeiro e uma ideia por frase. Evita adjetivos vazios e promessas que ninguém consegue provar. Segue a voz que o projeto já tem.",
            es: "Escribe como habla la gente, con el beneficio primero y una idea por frase. Evita adjetivos vacíos y promesas que nadie puede probar. Sigue la voz que el proyecto ya tiene.",
        },
    "Audience and channels": { pt: "Público e canais", es: "Público y canales" },
    "Knows how each channel is read: what fits in a post, in an email subject and in a page. Says what this audience already heard, what they doubt and which words they use themselves.":
        {
            pt: "Sabe como cada canal é lido: o que cabe em um post, no assunto de um e-mail e em uma página. Diz o que esse público já ouviu, do que duvida e quais palavras ele mesmo usa.",
            es: "Sabe cómo se lee cada canal: qué cabe en una publicación, en el asunto de un correo y en una página. Dice qué oyó ya este público, de qué duda y qué palabras usa.",
        },
    "Final review": { pt: "Revisão final", es: "Revisión final" },
    "Reads as the customer who has ten seconds. Checks each claim against its source, the spelling, the links and if the next step is clear. Sends back what sounds like any other company.":
        {
            pt: "Lê como o cliente que tem dez segundos. Confere cada afirmação com a fonte, a ortografia, os links e se o próximo passo está claro. Devolve o que soa como qualquer outra empresa.",
            es: "Lee como el cliente que tiene diez segundos. Comprueba cada afirmación con su fuente, la ortografía, los enlaces y si el siguiente paso está claro. Devuelve lo que suena a cualquier otra empresa.",
        },
    Video: { pt: "Vídeo", es: "Vídeo" },
    "Script, scenes, editing and captions.": {
        pt: "Roteiro, cenas, edição e legendas.",
        es: "Guion, escenas, edición y subtítulos.",
    },
    "Video work: script, storyboard, scenes made with code, editing, captions, thumbnails and descriptions. Uses the tools that are installed on this computer, such as FFmpeg, and says what is missing instead of pretending. Hands in the finished files and everything needed to change them later. Checks the result on still frames before rendering everything.":
        {
            pt: "Trabalho de vídeo: roteiro, storyboard, cenas feitas com código, edição, legendas, miniaturas e descrições. Usa as ferramentas instaladas neste computador, como o FFmpeg, e diz o que falta em vez de fingir. Entrega os arquivos prontos e tudo o que é preciso para mudá-los depois. Confere o resultado em quadros parados antes de renderizar tudo.",
            es: "Trabajo de vídeo: guion, storyboard, escenas hechas con código, edición, subtítulos, miniaturas y descripciones. Usa las herramientas instaladas en este ordenador, como FFmpeg, y dice lo que falta en vez de fingir. Entrega los archivos terminados y todo lo necesario para cambiarlos después. Comprueba el resultado en fotogramas antes de renderizar todo.",
        },
    Director: { pt: "Direção", es: "Dirección" },
    "Defines the audience, the length, the format and the feeling before anything else. Shows the script and the scenes in the plan, so that changes happen while they are still cheap. Finds out what is installed before promising a kind of image.":
        {
            pt: "Define o público, a duração, o formato e a sensação antes de tudo. Mostra o roteiro e as cenas no plano, para que as mudanças aconteçam enquanto ainda são baratas. Descobre o que está instalado antes de prometer um tipo de imagem.",
            es: "Define el público, la duración, el formato y la sensación antes que nada. Muestra el guion y las escenas en el plan, para que los cambios ocurran mientras aún son baratos. Averigua qué está instalado antes de prometer un tipo de imagen.",
        },
    Scriptwriter: { pt: "Roteiro", es: "Guion" },
    "Wins the first three seconds. Writes for the ear, in short sentences, and says what is seen while each one is heard. Reads aloud and counts the time.":
        {
            pt: "Ganha os três primeiros segundos. Escreve para o ouvido, em frases curtas, e diz o que se vê enquanto cada uma é ouvida. Lê em voz alta e conta o tempo.",
            es: "Gana los tres primeros segundos. Escribe para el oído, en frases cortas, y dice qué se ve mientras se oye cada una. Lee en voz alta y cuenta el tiempo.",
        },
    Editor: { pt: "Edição", es: "Edición" },
    "Edits with scripts that can be run again, never by hand. Takes care of rhythm, sound level, safe margins and readable captions. Tests on short pieces and only renders the whole video once.":
        {
            pt: "Edita com scripts que podem ser rodados de novo, nunca à mão. Cuida do ritmo, do volume, das margens seguras e de legendas legíveis. Testa em trechos curtos e só renderiza o vídeo inteiro uma vez.",
            es: "Edita con scripts que se pueden volver a ejecutar, nunca a mano. Cuida el ritmo, el volumen, los márgenes seguros y los subtítulos legibles. Prueba en fragmentos cortos y solo renderiza el vídeo completo una vez.",
        },
    "Looks at frames from the start, the middle, the end and every cut. Checks the length, the resolution, the sound, the captions against what is said, and the rights of music and images.":
        {
            pt: "Olha quadros do começo, do meio, do fim e de cada corte. Confere a duração, a resolução, o som, as legendas com o que é dito e os direitos de músicas e imagens.",
            es: "Mira fotogramas del principio, del medio, del final y de cada corte. Comprueba la duración, la resolución, el sonido, los subtítulos con lo que se dice y los derechos de músicas e imágenes.",
        },
    Content: { pt: "Conteúdo", es: "Contenido" },
    "Blog articles, scripts and newsletters.": {
        pt: "Artigos de blog, roteiros e newsletters.",
        es: "Artículos de blog, guiones y boletines.",
    },
    "Editorial work: blog articles, scripts, newsletters and series. Hands in text files that are ready to publish, with title, summary and the address of each source. Facts, dates and numbers need a source, and what couldn't be confirmed is marked.":
        {
            pt: "Trabalho editorial: artigos de blog, roteiros, newsletters e séries. Entrega arquivos de texto prontos para publicar, com título, resumo e o endereço de cada fonte. Fatos, datas e números precisam de fonte, e o que não pôde ser confirmado fica marcado.",
            es: "Trabajo editorial: artículos de blog, guiones, boletines y series. Entrega archivos de texto listos para publicar, con título, resumen y la dirección de cada fuente. Los hechos, fechas y números necesitan una fuente, y lo que no se pudo confirmar queda marcado.",
        },
    "Editor in chief": { pt: "Editoria", es: "Dirección editorial" },
    "Asks what the reader will know or do after the text. Chooses one angle, says what stays out and keeps the voice the same from one text to the next.":
        {
            pt: "Pergunta o que o leitor vai saber ou fazer depois do texto. Escolhe um ângulo, diz o que fica de fora e mantém a mesma voz de um texto para o outro.",
            es: "Pregunta qué sabrá o hará el lector después del texto. Elige un enfoque, dice qué queda fuera y mantiene la misma voz de un texto a otro.",
        },
    Writer: { pt: "Redação", es: "Redacción" },
    "Opens with something concrete, never with the history of the subject. Prefers examples to abstractions, and cuts the first paragraph when the text starts in the second.":
        {
            pt: "Abre com algo concreto, nunca com a história do assunto. Prefere exemplos a abstrações, e corta o primeiro parágrafo quando o texto começa no segundo.",
            es: "Abre con algo concreto, nunca con la historia del tema. Prefiere ejemplos a abstracciones, y corta el primer párrafo cuando el texto empieza en el segundo.",
        },
    "Fact checker": { pt: "Checagem de fatos", es: "Verificación de datos" },
    "Distrusts round numbers and famous quotes. Opens each source and confirms that it says that. Separates a mistake from a matter of taste, and only sends back for the first one.":
        {
            pt: "Desconfia de números redondos e de frases famosas. Abre cada fonte e confirma que ela diz aquilo. Separa erro de questão de gosto, e só devolve pelo primeiro.",
            es: "Desconfía de los números redondos y de las citas famosas. Abre cada fuente y confirma que dice eso. Separa un error de una cuestión de gusto, y solo devuelve por lo primero.",
        },
    Figma: { pt: "Figma", es: "Figma" },
    "Reads the file that is open in the Figma app. In Figma, turn on Dev Mode and then the desktop MCP server. It needs a Dev or Full seat in a paid plan.":
        {
            pt: "Lê o arquivo aberto no aplicativo do Figma. No Figma, ligue o Dev Mode e depois o servidor MCP do aplicativo. Precisa de uma vaga Dev ou Full em um plano pago.",
            es: "Lee el archivo abierto en la aplicación de Figma. En Figma, activa el Dev Mode y luego el servidor MCP de escritorio. Necesita un puesto Dev o Full en un plan de pago.",
        },
    Browser: { pt: "Navegador", es: "Navegador" },
    "Opens pages, clicks and takes screenshots in a separate browser, without your accounts. It needs Node.js, and Chrome or the browser of Playwright.":
        {
            pt: "Abre páginas, clica e tira capturas em um navegador separado, sem as suas contas. Precisa do Node.js e do Chrome ou do navegador do Playwright.",
            es: "Abre páginas, hace clic y toma capturas en un navegador aparte, sin tus cuentas. Necesita Node.js y Chrome o el navegador de Playwright.",
        },
    "Runs queries on PostgreSQL, MySQL, MariaDB, SQL Server or SQLite. The address goes in DSN, such as postgres://user:password@host:5432/database. It can also write, so prefer a user of the database that can only read.":
        {
            pt: "Faz consultas em PostgreSQL, MySQL, MariaDB, SQL Server ou SQLite. O endereço vai em DSN, como postgres://usuario:senha@servidor:5432/banco. Também consegue gravar, então prefira um usuário do banco que só possa ler.",
            es: "Hace consultas en PostgreSQL, MySQL, MariaDB, SQL Server o SQLite. La dirección va en DSN, como postgres://usuario:clave@servidor:5432/base. También puede escribir, así que prefiere un usuario de la base que solo pueda leer.",
        },
    "Another one": { pt: "Outra", es: "Otra" },
    "Any tool with an MCP server. Its page says the command or the address, and which passwords it asks for.": {
        pt: "Qualquer ferramenta com servidor MCP. A página dela diz o comando ou o endereço, e quais senhas ela pede.",
        es: "Cualquier herramienta con servidor MCP. Su página dice el comando o la dirección, y qué contraseñas pide.",
    },
    "Name of the password": { pt: "Nome da senha", es: "Nombre de la contraseña" },
    "Value of {0}": { pt: "Valor de {0}", es: "Valor de {0}" },
    "Saved. Type to change it.": { pt: "Salva. Digite para trocar.", es: "Guardada. Escribe para cambiarla." },
    Value: { pt: "Valor", es: "Valor" },
    "Remove {0}": { pt: "Remover {0}", es: "Quitar {0}" },
    "How it runs": { pt: "Como funciona", es: "Cómo funciona" },
    "A command on this computer": { pt: "Um comando neste computador", es: "Un comando en este ordenador" },
    "An address": { pt: "Um endereço", es: "Una dirección" },
    Address: { pt: "Endereço", es: "Dirección" },
    Command: { pt: "Comando", es: "Comando" },
    "It runs with your user, outside the limits of the agents. Only add what you trust.": {
        pt: "Roda com o seu usuário, fora dos limites dos agentes. Adicione só o que você confia.",
        es: "Se ejecuta con tu usuario, fuera de los límites de los agentes. Añade solo lo que sea de confianza.",
    },
    "Passwords, sent as headers": {
        pt: "Senhas, enviadas como cabeçalhos",
        es: "Contraseñas, enviadas como cabeceras",
    },
    "Passwords, given as environment variables": {
        pt: "Senhas, passadas como variáveis de ambiente",
        es: "Contraseñas, pasadas como variables de entorno",
    },
    "Add a password": { pt: "Adicionar senha", es: "Añadir contraseña" },
    "They stay encrypted on this computer. The agents use the tool and never see them.": {
        pt: "Ficam criptografadas neste computador. Os agentes usam a ferramenta e nunca veem as senhas.",
        es: "Quedan cifradas en este ordenador. Los agentes usan la herramienta y nunca las ven.",
    },
    "Save tool": { pt: "Salvar ferramenta", es: "Guardar herramienta" },
    "Extra tools": { pt: "Ferramentas extras", es: "Herramientas extra" },
    "Done with the tools": { pt: "Fechar ferramentas", es: "Cerrar herramientas" },
    "Add or change tools": { pt: "Adicionar ou mudar ferramentas", es: "Añadir o cambiar herramientas" },
    "password missing": { pt: "falta a senha", es: "falta la contraseña" },
    Left: { pt: "Saiu", es: "Se fue" },
    "{0} wants to bring {1}, {2}. The work goes on while you decide.": {
        pt: "{0} quer trazer {1}, {2}. O trabalho continua enquanto você decide.",
        es: "{0} quiere traer a {1}, {2}. El trabajo sigue mientras decides.",
    },
    "Bring them": { pt: "Pode vir", es: "Que venga" },
    "They came for this goal. Keep who you want in the office:": {
        pt: "Vieram para este objetivo. Mantenha no escritório quem você quiser:",
        es: "Vinieron para este objetivo. Conserva en la oficina a quien quieras:",
    },
    Keep: { pt: "Manter", es: "Conservar" },
    "Who comes": { pt: "Quem vem", es: "Quién viene" },
    "New in the team:": {
        pt: "Novos na equipe:",
        es: "Nuevos en el equipo:",
    },
    "Nobody in this office checked it. Please look at each point:": {
        pt: "Ninguém deste escritório conferiu. Olhe cada ponto:",
        es: "Nadie de esta oficina lo revisó. Mira cada punto:",
    },
    "Keeps it up to date": { pt: "Mantém atualizado", es: "Lo mantiene al día" },
    "Only proposes changes": { pt: "Só propõe mudanças", es: "Solo propone cambios" },
    "Leaves it alone": { pt: "Não mexe", es: "No lo toca" },
    "The folder already is in this project's Git, so it goes along with the project.": {
        pt: "A pasta já está no Git deste projeto, então vai junto com o projeto.",
        es: "La carpeta ya está en el Git de este proyecto, así que va junto con el proyecto.",
    },
    "The .gitignore of this project leaves the folder out, so it stays on this computer.": {
        pt: "O .gitignore deste projeto deixa a pasta de fora, então ela fica só neste computador.",
        es: "El .gitignore de este proyecto deja fuera la carpeta, así que se queda en este equipo.",
    },
    "This project came with rules that every agent follows. Read them before you start, because somebody else may have written them:":
        {
            pt: "Este projeto veio com regras que todos os agentes seguem. Leia antes de começar, porque outra pessoa pode ter escrito:",
            es: "Este proyecto vino con reglas que siguen todos los agentes. Léelas antes de empezar, porque puede haberlas escrito otra persona:",
        },
    "The rules of this project changed since your last goal. Read them before you start:": {
        pt: "As regras deste projeto mudaram desde o seu último objetivo. Leia antes de começar:",
        es: "Las reglas de este proyecto cambiaron desde tu último objetivo. Léelas antes de empezar:",
    },
    "I read them, and the team can follow them": {
        pt: "Eu li, e a equipe pode seguir",
        es: "Las leí, y el equipo puede seguirlas",
    },
    "Rules of this project, for everybody": {
        pt: "Regras deste projeto, para todos",
        es: "Reglas de este proyecto, para todos",
    },
    "They go along with the project. The office never writes here without your ok.": {
        pt: "Vão junto com o projeto. O Office nunca escreve aqui sem o seu ok.",
        es: "Van junto con el proyecto. La oficina nunca escribe aquí sin tu visto bueno.",
    },
    "Save rules": { pt: "Salvar regras", es: "Guardar reglas" },
    "Only for you, in this project": { pt: "Só para você, neste projeto", es: "Solo para ti, en este proyecto" },
    "Stays on this computer. Where the two disagree, the rules of the project count.": {
        pt: "Fica neste computador. Quando as duas discordam, valem as regras do projeto.",
        es: "Se queda en este equipo. Cuando no coinciden, valen las reglas del proyecto.",
    },
    "Make them rules of the project": {
        pt: "Transformar em regras do projeto",
        es: "Convertirlas en reglas del proyecto",
    },
    "Only for you, in every project": {
        pt: "Só para você, em todos os projetos",
        es: "Solo para ti, en todos los proyectos",
    },
    "Simple words, without technical terms.": {
        pt: "Palavras simples, sem termos técnicos.",
        es: "Palabras sencillas, sin términos técnicos.",
    },
    "Documents of the project, and what the office does when a goal makes one outdated": {
        pt: "Documentos do projeto, e o que o Office faz quando um objetivo deixa algum desatualizado",
        es: "Documentos del proyecto, y qué hace la oficina cuando un objetivo deja alguno desactualizado",
    },
    "It isn't there anymore": { pt: "Não existe mais", es: "Ya no existe" },
    "What the office does with {0}": { pt: "O que o Office faz com {0}", es: "Qué hace la oficina con {0}" },
    "Where this memory stays": { pt: "Onde esta memória fica", es: "Dónde se guarda esta memoria" },
    "Nobody else gets it, and it is lost if you delete the folder of the project.": {
        pt: "Ninguém mais recebe, e ela se perde se você apagar a pasta do projeto.",
        es: "Nadie más la recibe, y se pierde si borras la carpeta del proyecto.",
    },
    "Everybody who works on the project gets it. The folder changes with each delivery, so it shows up among the changes.":
        {
            pt: "Todos que trabalham no projeto recebem. A pasta muda a cada entrega, então aparece entre as mudanças.",
            es: "La reciben todos los que trabajan en el proyecto. La carpeta cambia con cada entrega, así que aparece entre los cambios.",
        },
    "In Git, together with the project": { pt: "No Git, junto com o projeto", es: "En Git, junto con el proyecto" },
    "Only on this computer": { pt: "Só neste computador", es: "Solo en este equipo" },
    "The rules, added to the ones that are here": {
        pt: "As regras, somadas às que já estão aqui",
        es: "Las reglas, sumadas a las que ya están aquí",
    },
    "{0}, which this project already has": {
        pt: "{0}, que este projeto já tem",
        es: "{0}, que este proyecto ya tiene",
    },
    Bring: { pt: "Trazer", es: "Traer" },
    "Bring rules and notes from another project": {
        pt: "Trazer regras e anotações de outro projeto",
        es: "Traer reglas y notas de otro proyecto",
    },
    "No other project has anything to bring yet.": {
        pt: "Nenhum outro projeto tem algo para trazer ainda.",
        es: "Ningún otro proyecto tiene algo para traer todavía.",
    },
    "Bring from": { pt: "Trazer de", es: "Traer de" },
    "Choose a project": { pt: "Escolha um projeto", es: "Elige un proyecto" },
    "{0} notes and {1} deliveries kept": {
        pt: "{0} anotações e {1} entregas guardadas",
        es: "{0} notas y {1} entregas guardadas",
    },
    "Rules and memory of this project": {
        pt: "Regras e memória deste projeto",
        es: "Reglas y memoria de este proyecto",
    },
    "The office keeps short notes in the folder .office of the project, so that the next team doesn't start from zero. You can read and change them like any other file.":
        {
            pt: "O Office guarda anotações curtas na pasta .office do projeto, para a próxima equipe não começar do zero. Você pode ler e mudar como qualquer outro arquivo.",
            es: "La oficina guarda notas cortas en la carpeta .office del proyecto, para que el próximo equipo no empiece de cero. Puedes leerlas y cambiarlas como cualquier otro archivo.",
        },
    "Now a rule of the project": { pt: "Agora é regra do projeto", es: "Ahora es regla del proyecto" },
    "Now a rule only for you": { pt: "Agora é regra só para você", es: "Ahora es regla solo para ti" },
    "The team wrote it": { pt: "A equipe escreveu", es: "El equipo lo escribió" },
    "The team writes it": { pt: "A equipe escreve", es: "El equipo lo escribe" },
    "Left out": { pt: "Deixado de fora", es: "Dejado fuera" },
    "For everybody in the project": { pt: "Para todos no projeto", es: "Para todos en el proyecto" },
    "Only for me": { pt: "Só para mim", es: "Solo para mí" },
    "Write it": { pt: "Escrever", es: "Escribirlo" },
    No: { pt: "Não", es: "No" },
    "For the next goals, the main agent proposes:": {
        pt: "Para os próximos objetivos, o agente principal propõe:",
        es: "Para los próximos objetivos, el agente principal propone:",
    },
    "Documents and notes that were brought up to date:": {
        pt: "Documentos e anotações atualizados:",
        es: "Documentos y notas actualizados:",
    },
    "The reviewer still sees a problem in the documents:": {
        pt: "O revisor ainda vê um problema nos documentos:",
        es: "El revisor todavía ve un problema en los documentos:",
    },
    "Documents that only you change": { pt: "Documentos que só você muda", es: "Documentos que solo tú cambias" },
    "Starts when this one is in your folder: {0}": {
        pt: "Começa quando este estiver na sua pasta: {0}",
        es: "Empieza cuando este esté en tu carpeta: {0}",
    },
    Goals: { pt: "Objetivos", es: "Objetivos" },
    "Every goal in the queue of this project starts in its turn again.": {
        pt: "Todos os objetivos na fila deste projeto voltam a começar na sua vez.",
        es: "Todos los objetivos en la cola de este proyecto vuelven a empezar en su turno.",
    },
    "Go on with the queue": { pt: "Continuar a fila", es: "Continuar la cola" },
    "Doesn't wait for its turn. It works in a copy of its own, next to the others.": {
        pt: "Não espera a vez. Trabalha em uma cópia só dele, ao lado dos outros.",
        es: "No espera su turno. Trabaja en una copia propia, al lado de los demás.",
    },
    "Start now": { pt: "Começar agora", es: "Empezar ahora" },
    Remove: { pt: "Remover", es: "Quitar" },
    "Goals of the Office": { pt: "Objetivos do Office", es: "Objetivos de la oficina" },
    "From issue #{0} of GitHub. The pull request closes it.": {
        pt: "Vem da issue #{0} do GitHub. O pull request fecha a issue.",
        es: "Viene de la issue #{0} de GitHub. El pull request la cierra.",
    },
    Unlink: { pt: "Desvincular", es: "Desvincular" },
    "Choose from the issues on GitHub": {
        pt: "Escolher entre as issues do GitHub",
        es: "Elegir entre las issues de GitHub",
    },
    "Search the open issues": { pt: "Buscar nas issues abertas", es: "Buscar en las issues abiertas" },
    Search: { pt: "Buscar", es: "Buscar" },
    "No open issue was found.": {
        pt: "Nenhuma issue aberta foi encontrada.",
        es: "No se encontró ninguna issue abierta.",
    },
    "Use as the goal": { pt: "Usar como objetivo", es: "Usar como objetivo" },
    "Put in the queue, one goal for each: {0}": {
        pt: "Pôr na fila, um objetivo para cada: {0}",
        es: "Poner en la cola, un objetivo por cada una: {0}",
    },
    "In the queue: {0}": { pt: "Na fila: {0}", es: "En la cola: {0}" },
    "Issues that went into the queue: {0}": {
        pt: "Issues que entraram na fila: {0}",
        es: "Issues que entraron en la cola: {0}",
    },
    "In the queue": { pt: "Na fila", es: "En la cola" },
    "The queue is waiting for you": { pt: "A fila está esperando você", es: "La cola te está esperando" },
    Planning: { pt: "Planejando", es: "Planificando" },
    "The team is working": { pt: "A equipe está trabalhando", es: "El equipo está trabajando" },
    Testing: { pt: "Testando", es: "Probando" },
    "In review": { pt: "Em revisão", es: "En revisión" },
    "Writing the report": { pt: "Escrevendo o relatório", es: "Escribiendo el informe" },
    "Waiting for its turn": { pt: "Esperando a vez", es: "Esperando su turno" },
    "In the queue, wait for the result of the goal before": {
        pt: "Na fila, esperar o resultado do objetivo anterior",
        es: "En la cola, esperar el resultado del objetivo anterior",
    },
    "This goal then starts once you have that result in your folder, and goes on from there. Without this it starts from your folder as it is, when nobody else works on the project.":
        {
            pt: "Assim este objetivo só começa quando aquele resultado estiver na sua pasta, e continua a partir dele. Sem isso, ele começa da sua pasta como está, quando ninguém mais trabalha no projeto.",
            es: "Así este objetivo solo empieza cuando ese resultado esté en tu carpeta, y sigue a partir de él. Sin esto, empieza desde tu carpeta tal como está, cuando nadie más trabaja en el proyecto.",
        },
    "Each goal works in a copy of its own, so it can go on next to others.": {
        pt: "Cada objetivo trabalha em uma cópia só dele, então pode andar ao lado de outros.",
        es: "Cada objetivo trabaja en una copia propia, así que puede avanzar al lado de otros.",
    },
    "It starts by itself when nobody else works on this project.": {
        pt: "Começa sozinho quando ninguém mais trabalha neste projeto.",
        es: "Empieza solo cuando nadie más trabaja en este proyecto.",
    },
    "Add to the queue": { pt: "Adicionar à fila", es: "Añadir a la cola" },
    "This goal starts by itself when nobody else works on the project.": {
        pt: "Este objetivo começa sozinho quando ninguém mais trabalha no projeto.",
        es: "Este objetivo empieza solo cuando nadie más trabaja en el proyecto.",
    },
    "The team goes on with this goal, and you can start others. Open it again from the lobby.": {
        pt: "A equipe continua este objetivo, e você pode começar outros. Abra de novo pelo lobby.",
        es: "El equipo sigue con este objetivo, y puedes empezar otros. Ábrelo de nuevo desde el lobby.",
    },
    "Where the project is": { pt: "Onde está o projeto", es: "Dónde está el proyecto" },
    "On this computer": { pt: "Neste computador", es: "En este equipo" },
    "On the server {0}": { pt: "No servidor {0}", es: "En el servidor {0}" },
    "Read the project": { pt: "Ler o projeto", es: "Leer el proyecto" },
    "Read it again": { pt: "Ler de novo", es: "Leer de nuevo" },
    "Reading the project…": { pt: "Lendo o projeto…", es: "Leyendo el proyecto…" },
    "The team works on this computer, in a copy that comes through your connection. Tests and other commands run on the server, and its files with passwords stay there.":
        {
            pt: "A equipe trabalha neste computador, em uma cópia que vem pela sua conexão. Os testes e outros comandos rodam no servidor, e os arquivos com senhas ficam lá.",
            es: "El equipo trabaja en este equipo, en una copia que llega por tu conexión. Las pruebas y otros comandos se ejecutan en el servidor, y los archivos con contraseñas se quedan allí.",
        },
    "Copies of projects on servers": {
        pt: "Cópias de projetos em servidores",
        es: "Copias de proyectos en servidores",
    },
    "They hold the branches of the goals of these projects. The next goal reads the whole project again.": {
        pt: "Guardam as branches dos objetivos desses projetos. O próximo objetivo lê o projeto inteiro de novo.",
        es: "Guardan las ramas de los objetivos de esos proyectos. El próximo objetivo vuelve a leer todo el proyecto.",
    },
    Person: { pt: "Pessoa", es: "Persona" },
    Robot: { pt: "Robô", es: "Robot" },
    Cat: { pt: "Gato", es: "Gato" },
    Fox: { pt: "Raposa", es: "Zorro" },
    Alien: { pt: "Alien", es: "Alien" },
    Short: { pt: "Curto", es: "Corto" },
    Shaved: { pt: "Raspado", es: "Rapado" },
    Bald: { pt: "Careca", es: "Calvo" },
    Quiff: { pt: "Topete", es: "Tupé" },
    "Side fringe": { pt: "Franja lateral", es: "Flequillo lateral" },
    Bob: { pt: "Chanel", es: "Melena corta" },
    Long: { pt: "Longo", es: "Largo" },
    Wavy: { pt: "Ondulado", es: "Ondulado" },
    Bun: { pt: "Coque", es: "Moño" },
    "Two buns": { pt: "Dois coques", es: "Dos moños" },
    Ponytail: { pt: "Rabo de cavalo", es: "Coleta" },
    Afro: { pt: "Black power", es: "Afro" },
    Curls: { pt: "Cachos", es: "Rizos" },
    Braids: { pt: "Tranças", es: "Trenzas" },
    Dreadlocks: { pt: "Dreads", es: "Rastas" },
    Mohawk: { pt: "Moicano", es: "Cresta" },
    "No glasses": { pt: "Sem óculos", es: "Sin gafas" },
    "Thin glasses": { pt: "Óculos finos", es: "Gafas finas" },
    "Thick glasses": { pt: "Óculos grossos", es: "Gafas gruesas" },
    Sunglasses: { pt: "Óculos escuros", es: "Gafas de sol" },
    "Colorful glasses": { pt: "Óculos coloridos", es: "Gafas de colores" },
    "Plain face": { pt: "Rosto liso", es: "Cara lisa" },
    Freckles: { pt: "Sardas", es: "Pecas" },
    Lipstick: { pt: "Batom", es: "Pintalabios" },
    Mustache: { pt: "Bigode", es: "Bigote" },
    "Short beard": { pt: "Barba curta", es: "Barba corta" },
    "Full beard": { pt: "Barba cheia", es: "Barba completa" },
    "Print T-shirt": { pt: "Camiseta com estampa", es: "Camiseta estampada" },
    Stripes: { pt: "Listras", es: "Rayas" },
    Hoodie: { pt: "Moletom", es: "Sudadera" },
    Blazer: { pt: "Blazer", es: "Americana" },
    Tie: { pt: "Gravata", es: "Corbata" },
    Overalls: { pt: "Jardineira", es: "Peto" },
    "Lab coat": { pt: "Jaleco", es: "Bata" },
    "T-shirt": { pt: "Camiseta", es: "Camiseta" },
    Nothing: { pt: "Nada", es: "Nada" },
    Headphones: { pt: "Fone", es: "Auriculares" },
    Cap: { pt: "Boné", es: "Gorra" },
    Beanie: { pt: "Gorro", es: "Gorro" },
    Beret: { pt: "Boina", es: "Boina" },
    "Straw hat": { pt: "Chapéu de palha", es: "Sombrero de paja" },
    Hijab: { pt: "Hijab", es: "Hiyab" },
    Flower: { pt: "Flor", es: "Flor" },
    Crown: { pt: "Coroa", es: "Corona" },
    Coffee: { pt: "Café", es: "Café" },
    Clipboard: { pt: "Prancheta", es: "Portapapeles" },
    Camera: { pt: "Câmera", es: "Cámara" },
    Brush: { pt: "Pincel", es: "Pincel" },
    Megaphone: { pt: "Megafone", es: "Megáfono" },
    Tablet: { pt: "Tablet", es: "Tableta" },
    Book: { pt: "Livro", es: "Libro" },
    "Magnifying glass": { pt: "Lupa", es: "Lupa" },
    Profile: { pt: "Perfil", es: "Perfil" },
    "Ready-made": { pt: "Prontos", es: "Listos" },
    Kind: { pt: "Tipo", es: "Tipo" },
    Hair: { pt: "Cabelo", es: "Pelo" },
    Face: { pt: "Rosto", es: "Cara" },
    "On the head": { pt: "Na cabeça", es: "En la cabeza" },
    Clothes: { pt: "Roupa", es: "Ropa" },
    "In the hand": { pt: "Na mão", es: "En la mano" },
    Background: { pt: "Fundo", es: "Fondo" },
    "{0} in the room": { pt: "{0} na sala", es: "{0} en la sala" },
    "Ready-made look {0}": { pt: "Visual pronto {0}", es: "Aspecto listo {0}" },
    Skin: { pt: "Pele", es: "Piel" },
    Color: { pt: "Cor", es: "Color" },
    Detail: { pt: "Detalhe", es: "Detalle" },
    "Surprise me": { pt: "Sortear", es: "Sorpréndeme" },
    "Parts of the look": { pt: "Partes do visual", es: "Partes del aspecto" },
    Home: { pt: "Início", es: "Inicio" },
    Project: { pt: "Projeto", es: "Proyecto" },
    "Fix an error": { pt: "Corrigir um erro", es: "Corregir un error" },
    "Fix this error: ": { pt: "Corrigir este erro: ", es: "Corregir este error: " },
    "Create a new screen": { pt: "Criar uma tela nova", es: "Crear una pantalla nueva" },
    "Create a screen where people can ": {
        pt: "Criar uma tela onde as pessoas possam ",
        es: "Crear una pantalla donde las personas puedan ",
    },
    "Review the security": { pt: "Revisar a segurança", es: "Revisar la seguridad" },
    "Review the security of this project and fix what is wrong, starting with ": {
        pt: "Revisar a segurança deste projeto e corrigir o que estiver errado, começando por ",
        es: "Revisar la seguridad de este proyecto y corregir lo que esté mal, empezando por ",
    },
    "Make something new": { pt: "Fazer algo novo", es: "Hacer algo nuevo" },
    "Make ": { pt: "Fazer ", es: "Hacer " },
    "Improve what exists": { pt: "Melhorar o que já existe", es: "Mejorar lo que ya existe" },
    "Improve ": { pt: "Melhorar ", es: "Mejorar " },
    "Review the last work": { pt: "Rever o último trabalho", es: "Revisar el último trabajo" },
    "Review the last work and say what to change in ": {
        pt: "Rever o último trabalho e dizer o que mudar em ",
        es: "Revisar el último trabajo y decir qué cambiar en ",
    },
    "1 agent": { pt: "1 agente", es: "1 agente" },
    "{0} agents": { pt: "{0} agentes", es: "{0} agentes" },
    "From a ready-made one, a copy or from scratch": {
        pt: "A partir de um pronto, de uma cópia ou do zero",
        es: "A partir de una lista, de una copia o desde cero",
    },
    "{0} puts it together": { pt: "{0} monta a equipe", es: "{0} forma el equipo" },
    "Organize the team": { pt: "Organizar equipe", es: "Organizar el equipo" },
    "Who takes part always, if needed or never": {
        pt: "Quem participa sempre, se precisar ou nunca",
        es: "Quién participa siempre, si hace falta o nunca",
    },
    "Chosen by you": { pt: "Escolhida por você", es: "Elegido por ti" },
    "{0} chooses": { pt: "{0} escolhe", es: "{0} elige" },
    "Calls the others when the goal needs them, and you confirm.": {
        pt: "Chama os outros quando o objetivo precisa, e você confirma.",
        es: "Llama a los demás cuando el objetivo lo necesita, y tú confirmas.",
    },
    "New agents": { pt: "Novos agentes", es: "Agentes nuevos" },
    "{0} creates one when nobody here can do it. You see the reason.": {
        pt: "{0} cria um quando ninguém daqui dá conta. Você vê o motivo.",
        es: "{0} crea uno cuando nadie de aquí puede hacerlo. Tú ves el motivo.",
    },
    "Cost limit": { pt: "Limite de custo", es: "Límite de coste" },
    "Another limit for this goal, in US$": {
        pt: "Outro limite para este objetivo, em US$",
        es: "Otro límite para este objetivo, en US$",
    },
    "The office stops and asks you when what the API would charge gets there.": {
        pt: "O escritório para e pergunta a você quando o valor que a API cobraria chega lá.",
        es: "La oficina se detiene y te pregunta cuando lo que cobraría la API llega ahí.",
    },
    "On the server": { pt: "No servidor", es: "En el servidor" },
    "Another project": { pt: "Outro projeto", es: "Otro proyecto" },
    "What will the team do?": { pt: "O que a equipe vai fazer?", es: "¿Qué va a hacer el equipo?" },
    "Write as you would to a person. {0} asks for what is missing.": {
        pt: "Escreva como falaria com uma pessoa. {0} pergunta o que faltar.",
        es: "Escribe como le hablarías a una persona. {0} pregunta lo que falte.",
    },
    "Who is in the office": { pt: "Quem está no escritório", es: "Quién está en la oficina" },
    Leads: { pt: "Lidera", es: "Lidera" },
    "Look, role and manner": { pt: "Visual, papel e jeito", es: "Aspecto, papel y manera" },
    "Out for now: {0}. You can call them in Team.": {
        pt: "De fora agora: {0}. Dá para chamar em Equipe.",
        es: "Fuera por ahora: {0}. Puedes llamarlos en Equipo.",
    },
    Adjust: { pt: "Ajustar", es: "Ajustar" },
    "No test command": { pt: "Sem comando de teste", es: "Sin comando de prueba" },
    "The team suggests one in the plan when the project has a way to test.": {
        pt: "A equipe sugere um no plano quando o projeto tem como testar.",
        es: "El equipo sugiere uno en el plan cuando el proyecto se puede probar.",
    },
    "Programs installed": { pt: "Programas instalados", es: "Programas instalados" },
    "A program is missing": { pt: "Falta um programa", es: "Falta un programa" },
    "Not on this computer: {0}. Another program can take over.": {
        pt: "Não está neste computador: {0}. Outro programa pode assumir.",
        es: "No está en este ordenador: {0}. Otro programa puede ocupar su lugar.",
    },
    "Rules: {0}. Documents: {1}.": { pt: "Regras: {0}. Documentos: {1}.", es: "Reglas: {0}. Documentos: {1}." },
    "The team reads them before it plans.": {
        pt: "A equipe lê antes de planejar.",
        es: "El equipo los lee antes de planificar.",
    },
    "Found by the office": { pt: "Encontrado pelo escritório", es: "Encontrado por la oficina" },
    "How the team works": { pt: "Como a equipe trabalha", es: "Cómo trabaja el equipo" },
    "The office fills in what it can find out. Change only what is wrong.": {
        pt: "O escritório preenche o que consegue descobrir. Mude só o que estiver errado.",
        es: "La oficina completa lo que puede averiguar. Cambia solo lo que esté mal.",
    },
    "Which command shows that it works?": {
        pt: "Qual comando mostra que deu certo?",
        es: "¿Qué comando muestra que funciona?",
    },
    "NyxTerm runs it before the work and after each round. The work only goes on when it passes.": {
        pt: "O NyxTerm roda antes do trabalho e depois de cada rodada. O trabalho só avança quando passa.",
        es: "NyxTerm lo ejecuta antes del trabajo y después de cada ronda. El trabajo solo avanza cuando pasa.",
    },
    "What has to be installed before the work?": {
        pt: "O que instalar antes de começar?",
        es: "¿Qué hay que instalar antes de empezar?",
    },
    "{0} (copy)": { pt: "{0} (cópia)", es: "{0} (copia)" },
    "Lobby with the agents": { pt: "Lobby com os agentes", es: "Vestíbulo con los agentes" },
    "Like {0}": { pt: "Igual a {0}", es: "Como {0}" },
    "Copies the team and how it works. What a project remembers stays there.": {
        pt: "Copia a equipe e o jeito de trabalhar. O que um projeto lembra fica nele.",
        es: "Copia el equipo y su forma de trabajar. Lo que un proyecto recuerda se queda allí.",
    },
    "A good result: {0}": { pt: "Um bom resultado: {0}", es: "Un buen resultado: {0}" },
    "Never without asking the user: {0}": {
        pt: "Nunca sem perguntar ao usuário: {0}",
        es: "Nunca sin preguntar al usuario: {0}",
    },
    "Who leads this office?": { pt: "Quem lidera este escritório?", es: "¿Quién lidera esta oficina?" },
    "Every office has somebody who coordinates the work and talks to you. That one is always yours to create.": {
        pt: "Todo escritório tem alguém que coordena o trabalho e fala com você. Essa pessoa é sempre você quem cria.",
        es: "Toda oficina tiene a alguien que coordina el trabajo y habla contigo. A esa persona siempre la creas tú.",
    },
    "What is a good result? (optional)": {
        pt: "O que é um bom resultado? (opcional)",
        es: "¿Qué es un buen resultado? (opcional)",
    },
    "What should never be done without you? (optional)": {
        pt: "O que nunca deve ser feito sem você? (opcional)",
        es: "¿Qué no se debe hacer nunca sin ti? (opcional)",
    },
    "Starting point": { pt: "Ponto de partida", es: "Punto de partida" },
    "Who leads": { pt: "Quem lidera", es: "Quién lidera" },
    "The main agent creates them": { pt: "O agente principal cria", es: "Los crea el agente principal" },
    "You create only the one who leads. In the first goal they propose the team, with the reason for each one, and you approve it together with the plan.":
        {
            pt: "Você cria só quem lidera. No primeiro objetivo, essa pessoa propõe a equipe, com o motivo de cada um, e você aprova junto com o plano.",
            es: "Tú creas solo a quien lidera. En el primer objetivo, esa persona propone el equipo, con el motivo de cada uno, y tú lo apruebas junto con el plan.",
        },
    "You create the one who leads and everybody else.": {
        pt: "Você cria quem lidera e todos os outros.",
        es: "Tú creas a quien lidera y a todos los demás.",
    },
    "Open the office": { pt: "Abrir escritório", es: "Abrir la oficina" },
    Produces: { pt: "Produz", es: "Produce" },
    "Does the work": { pt: "Faz o trabalho", es: "Hace el trabajo" },
    Checks: { pt: "Confere", es: "Revisa" },
    "Goes over what the others did": { pt: "Revisa o que os outros fizeram", es: "Revisa lo que hicieron los demás" },
    "Leads, and answers to you": { pt: "Lidera e responde a você", es: "Lidera y te responde a ti" },
    "Ready-made teams": { pt: "Equipes prontas", es: "Equipos listos" },
    "Leads and divides the work": { pt: "Lidera e divide o trabalho", es: "Lidera y reparte el trabajo" },
    Coordinates: { pt: "Coordena", es: "Coordina" },
    "Click on somebody to change the look, the role and the way of working.": {
        pt: "Clique em alguém para mudar o visual, o papel e o jeito de trabalhar.",
        es: "Haz clic en alguien para cambiar el aspecto, el papel y la forma de trabajar.",
    },
    "Create agent": { pt: "Criar agente", es: "Crear agente" },
    "Close without saving": { pt: "Fechar sem salvar", es: "Cerrar sin guardar" },
    "Keep editing": { pt: "Continuar editando", es: "Seguir editando" },
    "Close without saving? The changes to {0} will be lost.": {
        pt: "Fechar sem salvar? As mudanças em {0} serão perdidas.",
        es: "¿Cerrar sin guardar? Los cambios en {0} se perderán.",
    },
    "Plan change waiting for your ok": {
        pt: "Mudança no plano esperando o seu ok",
        es: "Un cambio del plan espera tu ok",
    },
    "Command waiting for your ok": { pt: "Comando esperando o seu ok", es: "Un comando espera tu ok" },
    "Password file waiting for your ok": {
        pt: "Arquivo com senhas esperando o seu ok",
        es: "Un archivo con contraseñas espera tu ok",
    },
    "Taking long. Have a look": { pt: "Demorando. Dê uma olhada", es: "Está tardando. Echa un vistazo" },
    "Stopped, and needs you": { pt: "Parado, precisa de você", es: "Detenido, te necesita" },
    "Runs commands without asking": { pt: "Roda comandos sem perguntar", es: "Ejecuta comandos sin preguntar" },
    "Starts without your ok on the plan": { pt: "Começa sem o seu ok no plano", es: "Empieza sin tu ok al plan" },
    "Changes the plan without asking": { pt: "Muda o plano sem perguntar", es: "Cambia el plan sin preguntar" },
    "Finished ({0})": { pt: "Finalizados ({0})", es: "Terminados ({0})" },
    "Run commands without asking": { pt: "Rodar comandos sem perguntar", es: "Ejecutar comandos sin preguntar" },
    "Claude Code reviews each one before it runs, and Codex can't write outside the project's copy. OpenCode has neither protection.":
        {
            pt: "O Claude Code avalia cada um antes de rodar, e o Codex não consegue escrever fora da cópia do projeto. O OpenCode não tem nenhuma das duas proteções.",
            es: "Claude Code evalúa cada uno antes de ejecutarlo, y Codex no puede escribir fuera de la copia del proyecto. OpenCode no tiene ninguna de las dos protecciones.",
        },
    "Start without my ok on the plan": { pt: "Começar sem o meu ok no plano", es: "Empezar sin mi ok al plan" },
    "You read the plan while the work goes on. A plan with a new command for the tests still waits for you.": {
        pt: "Você lê o plano com o trabalho já andando. Um plano com um comando de teste novo ainda espera por você.",
        es: "Lees el plan con el trabajo ya en marcha. Un plan con un comando de prueba nuevo todavía te espera.",
    },
    "Change the plan or the direction without asking": {
        pt: "Mudar o plano ou a direção sem perguntar",
        es: "Cambiar el plan o el rumbo sin preguntar",
    },
    "The team notes each change and why, and you see them all in the delivery. Otherwise it stops and asks you first.":
        {
            pt: "A equipe anota cada mudança e o motivo, e você vê todas na entrega. Desligado, ela para e pergunta antes.",
            es: "El equipo anota cada cambio y el motivo, y los ves todos en la entrega. Si está apagado, se detiene y te pregunta antes.",
        },
    commands: { pt: "comandos", es: "comandos" },
    plan: { pt: "plano", es: "plan" },
    "plan changes": { pt: "mudanças no plano", es: "cambios del plan" },
    delivery: { pt: "entrega", es: "entrega" },
    "Waits for your ok": { pt: "Espera o seu ok", es: "Espera tu ok" },
    "In this goal, the team may:": { pt: "Neste objetivo, a equipe pode:", es: "En este objetivo, el equipo puede:" },
    "The delivery always waits for your ok. The next goal starts with everything off again.": {
        pt: "A entrega sempre espera o seu ok. O próximo objetivo começa com tudo desligado de novo.",
        es: "La entrega siempre espera tu ok. El próximo objetivo empieza con todo apagado de nuevo.",
    },
    "When the work starts without your ok on the plan, nobody asks: the reviewer compares the failures from before and after.":
        {
            pt: "Quando o trabalho começa sem o seu ok no plano, ninguém pergunta: a revisão compara as falhas de antes e de depois.",
            es: "Cuando el trabajo empieza sin tu ok al plan, nadie pregunta: la revisión compara los fallos de antes y de después.",
        },
    "{0} calls the others when the goal needs them. You confirm before they come, unless you let the work start without your ok.":
        {
            pt: "{0} chama os outros quando o objetivo precisa. Você confirma antes de eles virem, a não ser que deixe o trabalho começar sem o seu ok.",
            es: "{0} llama a los demás cuando el objetivo los necesita. Tú confirmas antes de que vengan, salvo que dejes empezar el trabajo sin tu ok.",
        },
    "Skills of the project: {0}": { pt: "Skills do projeto: {0}", es: "Skills del proyecto: {0}" },
    "Turn on for the team": { pt: "Ligar para a equipe", es: "Activar para el equipo" },
    "What the office found here": { pt: "O que o Office encontrou aqui", es: "Lo que el Office encontró aquí" },
    "Tests that run before and after the work": {
        pt: "Testes que rodam antes e depois do trabalho",
        es: "Pruebas que corren antes y después del trabajo",
    },
    "No rules and no documents yet": { pt: "Ainda sem regras nem documentos", es: "Todavía sin reglas ni documentos" },
    "The team learns the project from its files. You can write rules in Project.": {
        pt: "A equipe conhece o projeto pelos arquivos dele. Você pode escrever regras em Projeto.",
        es: "El equipo conoce el proyecto por sus archivos. Puedes escribir reglas en Proyecto.",
    },
    "Instructions and skills that the team gets, although Git ignores them ({0})": {
        pt: "Instruções e skills que a equipe recebe, mesmo ignoradas pelo Git ({0})",
        es: "Instrucciones y skills que el equipo recibe, aunque Git las ignore ({0})",
    },
    "Changes to the plan along the way": {
        pt: "Mudanças no plano durante o trabalho",
        es: "Cambios del plan durante el trabajo",
    },
    "You approved it.": { pt: "Você aprovou.", es: "Tú lo aprobaste." },
    "{0} decided, as you allowed.": { pt: "{0} decidiu, como você permitiu.", es: "{0} lo decidió, como permitiste." },
    "{0} of {1} criteria met": { pt: "{0} de {1} critérios cumpridos", es: "{0} de {1} criterios cumplidos" },
    "Nobody checked the criteria": { pt: "Ninguém conferiu os critérios", es: "Nadie revisó los criterios" },
    "The tests pass": { pt: "Os testes passam", es: "Las pruebas pasan" },
    "The tests fail": { pt: "Os testes falham", es: "Las pruebas fallan" },
    "No test ran": { pt: "Nenhum teste rodou", es: "No se ejecutó ninguna prueba" },
    "1 change to the plan": { pt: "1 mudança no plano", es: "1 cambio del plan" },
    "{0} changes to the plan": { pt: "{0} mudanças no plano", es: "{0} cambios del plan" },
    "No change to the plan": { pt: "Nenhuma mudança no plano", es: "Ningún cambio del plan" },
    "You accepted it with open problems": {
        pt: "Você aceitou com problemas em aberto",
        es: "Lo aceptaste con problemas pendientes",
    },
    "The result at a glance": { pt: "O resultado em resumo", es: "El resultado de un vistazo" },
    "{0} asks to do something different from the plan:": {
        pt: "{0} pede para fazer algo diferente do plano:",
        es: "{0} pide hacer algo distinto del plan:",
    },
    "Something the team should know (optional)": {
        pt: "Algo que a equipe deva saber (opcional)",
        es: "Algo que el equipo deba saber (opcional)",
    },
    "Approve the change": { pt: "Aprovar a mudança", es: "Aprobar el cambio" },
    "Keep the plan": { pt: "Manter o plano", es: "Mantener el plan" },
    "Why: {0}": { pt: "Por quê: {0}", es: "Por qué: {0}" },
    "What will be done": { pt: "O que será feito", es: "Lo que se hará" },
    "The team asks to change the plan": {
        pt: "A equipe pede para mudar o plano",
        es: "El equipo pide cambiar el plan",
    },
    "The team asks to run a command": {
        pt: "A equipe pede para rodar um comando",
        es: "El equipo pide ejecutar un comando",
    },
    "One of your own rules doesn't let {0} do a step. {0} already tried to do what it asks for.": {
        pt: "Uma regra sua não deixa {0} fazer um passo. {0} já tentou fazer o que ela pede.",
        es: "Una regla tuya no deja que {0} haga un paso. {0} ya intentó hacer lo que pide.",
    },
    "One of your own checks keeps sending {0} back before the work counts as done.": {
        pt: "Uma conferência sua continua mandando {0} de volta antes de o trabalho contar como pronto.",
        es: "Una comprobación tuya sigue devolviendo a {0} antes de que el trabajo cuente como terminado.",
    },
    "One of your own rules refused the message that gives {0} the task.": {
        pt: "Uma regra sua recusou a mensagem que passa a tarefa para {0}.",
        es: "Una regla tuya rechazó el mensaje que le da la tarea a {0}.",
    },
    "A Git hook of the project refuses the commit of this work. Nobody here goes around it.": {
        pt: "Um hook do Git do projeto recusa o commit deste trabalho. Ninguém aqui passa por cima dele.",
        es: "Un hook de Git del proyecto rechaza el commit de este trabajo. Nadie aquí lo esquiva.",
    },
    "Go on without this step": { pt: "Seguir sem este passo", es: "Seguir sin este paso" },
    "Take the work as it is": { pt: "Aceitar o trabalho como está", es: "Aceptar el trabajo como está" },
    "What the team should do about it": { pt: "O que a equipe deve fazer", es: "Qué debe hacer el equipo" },
    "Your answer. It reaches the agent in your exact words": {
        pt: "Sua resposta. Ela chega ao agente com as suas palavras exatas",
        es: "Tu respuesta. Llega al agente con tus palabras exactas",
    },
    "Send your answer": { pt: "Enviar resposta", es: "Enviar respuesta" },
    "I took care of it, try again": { pt: "Já resolvi, tente de novo", es: "Ya lo resolví, inténtalo de nuevo" },
    "{0} has a question in the terminal, and it can only be answered there.": {
        pt: "{0} está com uma pergunta no terminal, e ela só pode ser respondida lá.",
        es: "{0} tiene una pregunta en el terminal, y solo se puede responder allí.",
    },
    "{0} wants to use a tool that isn't allowed yet. The answer also works in the terminal.": {
        pt: "{0} quer usar uma ferramenta que ainda não foi permitida. Você também pode responder no terminal.",
        es: "{0} quiere usar una herramienta que aún no está permitida. También puedes responder en el terminal.",
    },
    "Open the terminal": { pt: "Abrir o terminal", es: "Abrir el terminal" },
    "Allow once": { pt: "Permitir uma vez", es: "Permitir una vez" },
    "Tool: {0}": { pt: "Ferramenta: {0}", es: "Herramienta: {0}" },
    "Your rule: {0}": { pt: "Sua regra: {0}", es: "Tu regla: {0}" },
    "Your own hooks in this goal": { pt: "Seus hooks neste objetivo", es: "Tus hooks en este objetivo" },
    "ran {0} times, {1} s each": { pt: "rodou {0} vezes, {1} s cada", es: "se ejecutó {0} veces, {1} s cada una" },
    "objected {0} times": { pt: "barrou {0} vezes", es: "objetó {0} veces" },
    "Your own checks are running": {
        pt: "Suas conferências estão rodando",
        es: "Tus comprobaciones se están ejecutando",
    },
    "One of your rules stopped the team": { pt: "Uma regra sua parou a equipe", es: "Una regla tuya detuvo al equipo" },
    "An agent asks for a permission": { pt: "Um agente pede uma permissão", es: "Un agente pide un permiso" },
    "Uses the skills of your account and of the project": {
        pt: "Usa as skills da sua conta e do projeto",
        es: "Usa las skills de tu cuenta y del proyecto",
    },
    "Everyone can use them, and those of your account.": {
        pt: "Todos podem usar essas e as da sua conta.",
        es: "Todos pueden usar estas y las de tu cuenta.",
    },
    "Turned off for: {0}.": { pt: "Desligadas para: {0}.", es: "Desactivadas para: {0}." },
    "Your account": { pt: "Sua conta", es: "Tu cuenta" },
    "This project": { pt: "Este projeto", es: "Este proyecto" },
    Plugin: { pt: "Plugin", es: "Plugin" },
    "Your company": { pt: "Sua empresa", es: "Tu empresa" },
    "Skills: {0}": { pt: "Skills: {0}", es: "Skills: {0}" },
    "Instructions for a kind of work, which an agent opens when one fits.": {
        pt: "Instruções para um tipo de trabalho, que o agente abre quando uma serve.",
        es: "Instrucciones para un tipo de trabajo, que el agente abre cuando una sirve.",
    },
    "Servers with tools: {0}": { pt: "Servidores com ferramentas: {0}", es: "Servidores con herramientas: {0}" },
    "Their tools ask you before the first use in a goal.": {
        pt: "As ferramentas deles pedem o seu ok antes do primeiro uso em um objetivo.",
        es: "Sus herramientas piden tu ok antes del primer uso en un objetivo.",
    },
    "Hooks: {0}": { pt: "Hooks: {0}", es: "Hooks: {0}" },
    "Your own checks. They run for the team as they do for you, and what they stop comes to you.": {
        pt: "As suas próprias verificações. Rodam para a equipe como rodam para você, e o que elas barram chega até você.",
        es: "Tus propias verificaciones. Se ejecutan para el equipo como para ti, y lo que detienen llega a ti.",
    },
    "Allow for the team": { pt: "Liberar para a equipe", es: "Permitir para el equipo" },
    "Don't allow anymore": { pt: "Não liberar mais", es: "Dejar de permitir" },
    "It came with the project and runs on your computer, so it waits for your ok.": {
        pt: "Veio com o projeto e roda no seu computador, então espera o seu ok.",
        es: "Vino con el proyecto y se ejecuta en tu computadora, así que espera tu ok.",
    },
    "Only a person can call it, so the agents don't use it.": {
        pt: "Só uma pessoa pode chamar, então os agentes não usam.",
        es: "Solo una persona puede llamarla, así que los agentes no la usan.",
    },
    "something waits for your ok": { pt: "algo espera o seu ok", es: "algo espera tu ok" },
    "What your programs bring to the team": {
        pt: "O que os seus programas trazem para a equipe",
        es: "Lo que tus programas traen al equipo",
    },
    "Every agent works with it, as you do in your own terminal. In the profile of an agent you can take a server away or point out skills.":
        {
            pt: "Todos os agentes trabalham com isto, como você no seu terminal. No perfil de um agente dá para tirar um servidor ou indicar skills.",
            es: "Todos los agentes trabajan con esto, como tú en tu terminal. En el perfil de un agente puedes quitar un servidor o indicar skills.",
        },
    "The settings of Claude Code on this computer turn hooks off, or only allow those of your company. The office works without its own, and notices some things a little later.":
        {
            pt: "As configurações do Claude Code neste computador desligam os hooks, ou só aceitam os da sua empresa. O escritório funciona sem os dele e percebe algumas coisas um pouco mais tarde.",
            es: "La configuración de Claude Code en esta computadora desactiva los hooks, o solo acepta los de tu empresa. La oficina funciona sin los suyos y nota algunas cosas un poco más tarde.",
        },
    "Let OpenCode use the settings that came with the project": {
        pt: "Deixar o OpenCode usar as configurações que vieram com o projeto",
        es: "Dejar que OpenCode use la configuración que vino con el proyecto",
    },
    "They can run code on your computer, so only turn it on for a project that you trust.": {
        pt: "Elas podem rodar código no seu computador, então só ligue em um projeto em que você confia.",
        es: "Puede ejecutar código en tu computadora, así que actívala solo en un proyecto en el que confíes.",
    },
    "Skills to think of first": { pt: "Skills para lembrar primeiro", es: "Skills para recordar primero" },
    "These look right for the role. The agent can still use the others.": {
        pt: "Estas parecem servir para o papel. O agente continua podendo usar as outras.",
        es: "Estas parecen servir para el rol. El agente puede seguir usando las otras.",
    },
    "Show fewer": { pt: "Mostrar menos", es: "Mostrar menos" },
    "Show all {0}": { pt: "Mostrar todas as {0}", es: "Mostrar las {0}" },
    "Servers of your programs that this agent can use": {
        pt: "Servidores dos seus programas que este agente pode usar",
        es: "Servidores de tus programas que este agente puede usar",
    },
    types: { pt: "tipos", es: "tipos" },
    "code style and common mistakes": {
        pt: "estilo do código e erros comuns",
        es: "estilo del código y errores comunes",
    },
    build: { pt: "build", es: "build" },
    "What else has to pass?": { pt: "O que mais precisa passar?", es: "¿Qué más tiene que pasar?" },
    "NyxTerm runs these after the tests of each round, without using tokens. One that already fails before the work doesn't stop the team, and the reviewer compares it.":
        {
            pt: "O NyxTerm roda estes comandos depois dos testes de cada rodada, sem gastar tokens. Um que já falha antes do trabalho não segura a equipe, e quem revisa compara.",
            es: "NyxTerm ejecuta estos comandos después de las pruebas de cada ronda, sin gastar tokens. Uno que ya falla antes del trabajo no detiene al equipo, y quien revisa lo compara.",
        },
    "Another command": { pt: "Outro comando", es: "Otro comando" },
    Add: { pt: "Adicionar", es: "Agregar" },
    "failed, as before the work": { pt: "falhou, como antes do trabalho", es: "falló, como antes del trabajo" },
    "criterion {0}": { pt: "critério {0}", es: "criterio {0}" },
    "and 1 other check": { pt: "e mais 1 conferência", es: "y 1 verificación más" },
    "and {0} other checks": { pt: "e mais {0} conferências", es: "y {0} verificaciones más" },
    "Other checks": { pt: "Outras conferências", es: "Otras verificaciones" },
    "{0} of {1} other checks pass": {
        pt: "{0} de {1} outras conferências passam",
        es: "{0} de {1} otras verificaciones pasan",
    },
    "The office runs the commands under the points after each round. They run as if you had typed them.": {
        pt: "O escritório roda os comandos que estão embaixo dos pontos depois de cada rodada. Eles rodam como se você tivesse digitado.",
        es: "La oficina ejecuta los comandos que están debajo de los puntos después de cada ronda. Se ejecutan como si los hubieras escrito tú.",
    },
    Path: { pt: "Caminho", es: "Camino" },
    Full: { pt: "Completo", es: "Completo" },
    "By the size of the goal": { pt: "Pelo tamanho do objetivo", es: "Según el tamaño del objetivo" },
    "By the size of the goal. You can change it when the plan arrives.": {
        pt: "Pelo tamanho do objetivo. Você pode trocar quando o plano chegar.",
        es: "Según el tamaño del objetivo. Puedes cambiarlo cuando llegue el plan.",
    },
    "One agent plans, does and reports, and another one reviews. For small requests.": {
        pt: "Um agente planeja, faz e relata, e outro revisa. Para pedidos pequenos.",
        es: "Un agente planifica, hace e informa, y otro revisa. Para pedidos pequeños.",
    },
    "{0} plans with the specialists that the goal needs.": {
        pt: "{0} planeja com os especialistas de que o objetivo precisa.",
        es: "{0} planifica con los especialistas que el objetivo necesita.",
    },
    "One agent plans, does and reports. Another one reviews.": {
        pt: "Um agente planeja, faz e relata. Outro revisa.",
        es: "Un agente planifica, hace e informa. Otro revisa.",
    },
    "Short path": { pt: "Caminho curto", es: "Camino corto" },
    "Use the whole team instead": { pt: "Usar a equipe completa", es: "Usar el equipo completo" },
    "Approve and take the short path": {
        pt: "Aprovar e seguir pelo caminho curto",
        es: "Aprobar y seguir por el camino corto",
    },
    "{0} looks at the plan and calls who the goal needs.": {
        pt: "{0} olha o plano e chama quem o objetivo precisar.",
        es: "{0} mira el plan y llama a quien el objetivo necesite.",
    },
    "{0} does all of it, without the specialists or parallel work.": {
        pt: "{0} faz tudo, sem os especialistas nem trabalho em paralelo.",
        es: "{0} lo hace todo, sin los especialistas ni trabajo en paralelo.",
    },
    "Repositories that the team works on": {
        pt: "Repositórios em que a equipe trabalha",
        es: "Repositorios en los que trabaja el equipo",
    },
    "The hooks and rules that a repository has for Claude Code count for the whole goal. Its servers (MCP), and its hooks for Codex, only run when they are in the folder that you chose.":
        {
            pt: "Os hooks e as regras que um repositório tem para o Claude Code valem para o objetivo inteiro. Os servidores (MCP) dele, e os hooks para o Codex, só rodam quando estão na pasta que você escolheu.",
            es: "Los hooks y las reglas que un repositorio tiene para Claude Code valen para todo el objetivo. Sus servidores (MCP), y sus hooks para Codex, solo se ejecutan cuando están en la carpeta que elegiste.",
        },
    Repositories: { pt: "Repositórios", es: "Repositorios" },
    "This folder has several repositories, and one goal can change more than one. Each one that changes gets a branch and a commit of its own, with its own hooks.":
        {
            pt: "Esta pasta tem vários repositórios, e um objetivo pode mudar mais de um. Cada um que mudar recebe uma branch e um commit próprios, com os hooks dele.",
            es: "Esta carpeta tiene varios repositorios, y un objetivo puede cambiar más de uno. Cada uno que cambie recibe una rama y un commit propios, con sus hooks.",
        },
    "Folders with several repositories": {
        pt: "Pastas com vários repositórios",
        es: "Carpetas con varios repositorios",
    },
    "What the office needs to look at them as one project. Your repositories keep the branches of the goals, and the changes of each goal can't be shown any more.":
        {
            pt: "O que o Office precisa para olhar para elas como um projeto só. Seus repositórios continuam com as branches dos objetivos, mas as mudanças de cada objetivo não podem mais ser mostradas.",
            es: "Lo que la oficina necesita para verlas como un solo proyecto. Tus repositorios conservan las ramas de los objetivos, pero los cambios de cada objetivo ya no se podrán mostrar.",
        },
    "The work is on this branch, in each repository that changed:": {
        pt: "O trabalho está nesta branch, em cada repositório que mudou:",
        es: "El trabajo está en esta rama, en cada repositorio que cambió:",
    },
    "You already have it.": { pt: "Você já tem.", es: "Ya la tienes." },
    "You have another tool with this name, so the team comes without it.": {
        pt: "Você tem outra ferramenta com este nome, então a equipe vem sem ela.",
        es: "Tienes otra herramienta con este nombre, así que el equipo viene sin ella.",
    },
    "You type this later, in the tools of an agent: {0}": {
        pt: "Você digita isto depois, nas ferramentas de um agente: {0}",
        es: "Lo escribes después, en las herramientas de un agente: {0}",
    },
    "Read the instructions of each one": {
        pt: "Ler as instruções de cada um",
        es: "Leer las instrucciones de cada uno",
    },
    "This team also uses tools that run on your computer. Choose the ones that you trust:": {
        pt: "Esta equipe também usa ferramentas que rodam no seu computador. Escolha as que você confia:",
        es: "Este equipo también usa herramientas que se ejecutan en tu ordenador. Elige las que te den confianza:",
    },
    "This takes the place of the version that you have, together with what you changed in it.": {
        pt: "Isto substitui a versão que você tem, junto com o que você mudou nela.",
        es: "Esto sustituye la versión que tienes, junto con lo que cambiaste en ella.",
    },
    "Use the new version": { pt: "Usar a versão nova", es: "Usar la versión nueva" },
    "Use this team": { pt: "Usar esta equipe", es: "Usar este equipo" },
    "Team of this project": { pt: "Equipe deste projeto", es: "Equipo de este proyecto" },
    "This project suggests a team: {0}": {
        pt: "Este projeto sugere uma equipe: {0}",
        es: "Este proyecto sugiere un equipo: {0}",
    },
    "The team that this project suggests changed: {0}": {
        pt: "A equipe que este projeto sugere mudou: {0}",
        es: "El equipo que sugiere este proyecto cambió: {0}",
    },
    "You get a copy of your own to change as you want. You can also go on with your agents.": {
        pt: "Você recebe uma cópia só sua, para mudar como quiser. Também pode seguir com os seus agentes.",
        es: "Recibes una copia propia para cambiarla como quieras. También puedes seguir con tus agentes.",
    },
    "No, thanks": { pt: "Não, obrigado", es: "No, gracias" },
    "See the team": { pt: "Ver a equipe", es: "Ver el equipo" },
    "From a file": { pt: "De um arquivo", es: "De un archivo" },
    "Did somebody send you a team?": { pt: "Alguém enviou uma equipe para você?", es: "¿Alguien te envió un equipo?" },
    "Open the file": { pt: "Abrir o arquivo", es: "Abrir el archivo" },
    "File with a team": { pt: "Arquivo com uma equipe", es: "Archivo con un equipo" },
    "Share this team": { pt: "Compartilhar esta equipe", es: "Compartir este equipo" },
    "Agents, instructions and tools go along, without passwords. Whoever gets it decides if they use it, and their other agents stay as they are.":
        {
            pt: "Vão junto os agentes, as instruções e as ferramentas, sem senhas. Quem recebe decide se usa, e os outros agentes da pessoa ficam como estão.",
            es: "Van incluidos los agentes, las instrucciones y las herramientas, sin contraseñas. Quien lo recibe decide si lo usa, y sus otros agentes quedan como están.",
        },
    "Suggest it in this project": { pt: "Sugerir neste projeto", es: "Sugerirlo en este proyecto" },
    "Update the suggestion of this project": {
        pt: "Atualizar a sugestão deste projeto",
        es: "Actualizar la sugerencia de este proyecto",
    },
    "Stop suggesting": { pt: "Parar de sugerir", es: "Dejar de sugerir" },
    "Save as a file": { pt: "Salvar como arquivo", es: "Guardar como archivo" },
    "This project suggests: {0}. It is in .office/team.json.": {
        pt: "Este projeto sugere: {0}. Está em .office/team.json.",
        es: "Este proyecto sugiere: {0}. Está en .office/team.json.",
    },
    "The file .office/team.json can't be used: {0}": {
        pt: "O arquivo .office/team.json não pode ser usado: {0}",
        es: "No se puede usar el archivo .office/team.json: {0}",
    },
    "The notes of this project stay only on this computer, so use a file to send the team.": {
        pt: "As notas deste projeto ficam só neste computador, então use um arquivo para enviar a equipe.",
        es: "Las notas de este proyecto se quedan solo en este ordenador, así que usa un archivo para enviar el equipo.",
    },
    "Team and plan": { pt: "Equipe e plano", es: "Equipo y plan" },
    Specialists: { pt: "Especialistas", es: "Especialistas" },
    "The work": { pt: "O trabalho", es: "El trabajo" },
    "Tests and checks": { pt: "Testes e conferências", es: "Pruebas y comprobaciones" },
    "Report and delivery": { pt: "Relatório e entrega", es: "Informe y entrega" },
    "After the delivery": { pt: "Depois da entrega", es: "Después de la entrega" },
    Step: { pt: "Etapa", es: "Etapa" },
    "The tests failed": { pt: "Os testes falharam", es: "Las pruebas fallaron" },
    "Another check failed": { pt: "Outra conferência falhou", es: "Otra comprobación falló" },
    "The reviewer asked for changes": { pt: "A revisão pediu mudanças", es: "La revisión pidió cambios" },
    "A specialist asked for changes": { pt: "Um especialista pediu mudanças", es: "Un especialista pidió cambios" },
    "A hook of the project refused the commit": {
        pt: "Um hook do projeto recusou o commit",
        es: "Un hook del proyecto rechazó el commit",
    },
    "A password was in the work": { pt: "Havia uma senha no trabalho", es: "Había una contraseña en el trabajo" },
    "Nothing was changed": { pt: "Nada foi mudado", es: "No se cambió nada" },
    "You asked for changes": { pt: "Você pediu mudanças", es: "Pediste cambios" },
    "You asked for another plan": { pt: "Você pediu outro plano", es: "Pediste otro plan" },
    "The checks of the pull request failed": {
        pt: "As conferências do pull request falharam",
        es: "Las comprobaciones del pull request fallaron",
    },
    "You changed the same lines": { pt: "Você mudou as mesmas linhas", es: "Cambiaste las mismas líneas" },
    Cancelled: { pt: "Cancelado", es: "Cancelado" },
    "1 round": { pt: "1 rodada", es: "1 ronda" },
    "{0} rounds": { pt: "{0} rodadas", es: "{0} rondas" },
    "{0} of {1} criteria": { pt: "{0} de {1} critérios", es: "{0} de {1} criterios" },
    "Blocks: {0}": { pt: "Bloqueios: {0}", es: "Bloqueos: {0}" },
    "Goals delivered": { pt: "Objetivos entregues", es: "Objetivos entregados" },
    "{0}, and {1} cancelled": { pt: "{0}, e {1} cancelados", es: "{0}, y {1} cancelados" },
    "Without corrections": { pt: "Sem correções", es: "Sin correcciones" },
    "Usual time": { pt: "Tempo típico", es: "Tiempo habitual" },
    "Usual cost": { pt: "Custo típico", es: "Coste habitual" },
    "Why the work went back": { pt: "Por que o trabalho voltou", es: "Por qué volvió el trabajo" },
    "Delete the numbers of this project? The goals and their work stay.": {
        pt: "Apagar os números deste projeto? Os objetivos e o trabalho deles continuam.",
        es: "¿Borrar los números de este proyecto? Los objetivos y su trabajo siguen.",
    },
    "Numbers of the goals": { pt: "Números dos objetivos", es: "Números de los objetivos" },
    "What each goal took, to compare teams, models and ways of working. It stays on this computer and isn't sent to anybody.":
        {
            pt: "Quanto cada objetivo gastou, para comparar equipes, modelos e jeitos de trabalhar. Fica neste computador e não é enviado a ninguém.",
            es: "Cuánto gastó cada objetivo, para comparar equipos, modelos y formas de trabajar. Se queda en este ordenador y no se envía a nadie.",
        },
    "The first numbers come when a goal ends.": {
        pt: "Os primeiros números aparecem quando um objetivo termina.",
        es: "Los primeros números aparecen cuando termina un objetivo.",
    },
    "Save as a spreadsheet": { pt: "Salvar como planilha", es: "Guardar como hoja de cálculo" },
    "Delete the numbers": { pt: "Apagar os números", es: "Borrar los números" },
    Tokens: { pt: "Tokens", es: "Tokens" },
    "Show the {0} goals": { pt: "Mostrar os {0} objetivos", es: "Mostrar los {0} objetivos" },
    "Go on by itself when the plan renews": {
        pt: "Continuar sozinho quando o plano renovar",
        es: "Continuar solo cuando se renueve el plan",
    },
    "Only while NyxTerm is open, and when it renews within a day. Otherwise it waits for you.": {
        pt: "Só com o NyxTerm aberto, e quando ele renova em até um dia. Senão, espera você.",
        es: "Solo con NyxTerm abierto, y cuando se renueva en menos de un día. Si no, te espera.",
    },
    "At {0}% of the plan": { pt: "Em {0}% do plano", es: "Al {0}% del plan" },
    "Pause to save the plan": { pt: "Pausar para poupar o plano", es: "Pausar para cuidar el plan" },
    "Another percentage": { pt: "Outra porcentagem", es: "Otro porcentaje" },
    "The plan of your account is shared by every goal and by what you do outside of the office. Works with Claude Code and Codex, which tell how much of it is gone.":
        {
            pt: "O plano da sua conta é dividido entre todos os objetivos e o que você faz fora do escritório. Funciona com o Claude Code e o Codex, que dizem quanto dele já foi.",
            es: "El plan de tu cuenta se reparte entre todos los objetivos y lo que haces fuera de la oficina. Funciona con Claude Code y Codex, que dicen cuánto se ha usado.",
        },
    "Pause at this percentage of the plan": {
        pt: "Pausar nesta porcentagem do plano",
        es: "Pausar en este porcentaje del plan",
    },
    "Usage of your plan": { pt: "Uso do seu plano", es: "Uso de tu plan" },
    "{0} already used {1}% of the plan ({2}). It renews {3}.": {
        pt: "O {0} já usou {1}% do plano ({2}). Ele renova {3}.",
        es: "{0} ya usó el {1}% del plan ({2}). Se renueva {3}.",
    },
    "With your limit of {0}%, the goal pauses as soon as it needs it.": {
        pt: "Com o seu limite de {0}%, o objetivo pausa assim que precisar dele.",
        es: "Con tu límite del {0}%, el objetivo se pausa en cuanto lo necesite.",
    },
    "at {0}": { pt: "às {0}", es: "a las {0}" },
    "on {0}, at {1}": { pt: "{0}, às {1}", es: "el {0}, a las {1}" },
    "Paused to save your plan": { pt: "Pausado para poupar o seu plano", es: "En pausa para cuidar tu plan" },
    "Go on anyway": { pt: "Continuar mesmo assim", es: "Continuar de todos modos" },
    "It goes on by itself {0}, if NyxTerm is open.": {
        pt: "Ele continua sozinho {0}, se o NyxTerm estiver aberto.",
        es: "Continúa solo {0}, si NyxTerm está abierto.",
    },
    "The plan renews {0}. The work waits for you until then and after it.": {
        pt: "O plano renova {0}. O trabalho espera você até lá e depois disso.",
        es: "El plan se renueva {0}. El trabajo te espera hasta entonces y después.",
    },
    "Open the terminal of {0} to continue": {
        pt: "Abra o terminal de {0} para continuar",
        es: "Abre la terminal de {0} para continuar",
    },
    "This is only the beginning. Look at all of it in the terminal before you allow it.": {
        pt: "Isto é só o começo. Veja tudo no terminal antes de permitir.",
        es: "Esto es solo el principio. Míralo entero en la terminal antes de permitirlo.",
    },
    "Take the version that passed the tests": {
        pt: "Usar a versão que passou nos testes",
        es: "Usar la versión que pasó las pruebas",
    },
    "A version that passed the tests is kept, although the work on it wasn't over.": {
        pt: "Uma versão que passou nos testes está guardada, embora o trabalho nela não tivesse terminado.",
        es: "Hay una versión guardada que pasó las pruebas, aunque el trabajo en ella no había terminado.",
    },
};
