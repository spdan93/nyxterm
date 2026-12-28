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
    "Saved goals": { pt: "Objetivos salvos", es: "Objetivos guardados" },
    Open: { pt: "Abrir", es: "Abrir" },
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
    "What should the team deliver? Say how you will know it is right.": {
        pt: "O que a equipe deve entregar? Diga como você vai saber que está certo.",
        es: "¿Qué debe entregar el equipo? Di cómo sabrás que está bien.",
    },
    "Project folder": { pt: "Pasta do projeto", es: "Carpeta del proyecto" },
    "/path/to/project": { pt: "/caminho/do/projeto", es: "/ruta/del/proyecto" },
    "Test command": { pt: "Comando de teste", es: "Comando de pruebas" },
    "Setup command": { pt: "Comando de preparação", es: "Comando de preparación" },
    "Runs once in the team's separate copy of the project.": {
        pt: "Roda uma vez na cópia separada do projeto que a equipe usa.",
        es: "Se ejecuta una vez en la copia separada del proyecto que usa el equipo.",
    },
    Optional: { pt: "Opcional", es: "Opcional" },
    "Autonomous mode": { pt: "Modo autônomo", es: "Modo autónomo" },
    "For this goal only, the agents run commands without asking you. Claude Code reviews each one before it runs, and Codex can't write outside the project's copy. OpenCode has neither protection. You still approve the plan and the delivery.":
        {
            pt: "Só neste objetivo, os agentes rodam comandos sem perguntar. O Claude Code avalia cada um antes de rodar, e o Codex não consegue gravar fora da cópia do projeto. O OpenCode não tem nenhuma das duas proteções. Você continua aprovando o plano e a entrega.",
            es: "Solo en este objetivo, los agentes ejecutan comandos sin preguntarte. Claude Code revisa cada uno antes de ejecutarlo, y Codex no puede escribir fuera de la copia del proyecto. OpenCode no tiene ninguna de las dos protecciones. Sigues aprobando el plan y la entrega.",
        },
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
    "Cost limit for this goal in US$ (optional)": {
        pt: "Limite de custo deste objetivo em US$ (opcional)",
        es: "Límite de coste de este objetivo en US$ (opcional)",
    },
    "Leave it empty to work without a limit. With one, the office stops and asks you when what the API would charge gets there.":
        {
            pt: "Deixe vazio para trabalhar sem limite. Com um limite, o escritório para e pergunta a você quando o que a API cobraria chegar nele.",
            es: "Déjalo vacío para trabajar sin límite. Con uno, la oficina para y te pregunta cuando lo que cobraría la API llegue a él.",
        },
    Start: { pt: "Começar", es: "Empezar" },
    "Starting…": { pt: "Começando…", es: "Empezando…" },
    Back: { pt: "Voltar", es: "Volver" },
    "The agents use the accounts already signed in on this computer.": {
        pt: "Os agentes usam as contas que já estão conectadas neste computador.",
        es: "Los agentes usan las cuentas que ya están conectadas en este ordenador.",
    },

    // team
    Team: { pt: "Equipe", es: "Equipo" },
    "{0} agents, up to {1} turns when nothing has to be corrected. More agents check more, and use more tokens.": {
        pt: "{0} agentes, até {1} turnos quando nada precisa ser corrigido. Mais agentes conferem mais e gastam mais tokens.",
        es: "{0} agentes, hasta {1} turnos cuando no hay nada que corregir. Más agentes comprueban más y gastan más tokens.",
    },
    "New agent": { pt: "Novo agente", es: "Nuevo agente" },
    Specialist: { pt: "Especialista", es: "Especialista" },
    "{0} is in the team": { pt: "{0} está na equipe", es: "{0} está en el equipo" },
    When: { pt: "Quando", es: "Cuándo" },
    Does: { pt: "Faz", es: "Hace" },
    "Hands in": { pt: "Entrega", es: "Entrega" },
    Never: { pt: "Nunca", es: "Nunca" },
    "Takes part": { pt: "Participa", es: "Participa" },
    "Choose at least one.": { pt: "Escolha pelo menos um.", es: "Elige al menos uno." },
    Look: { pt: "Aparência", es: "Aspecto" },
    "Look {0}": { pt: "Aparência {0}", es: "Aspecto {0}" },
    "Settings of {0}": { pt: "Configurações de {0}", es: "Ajustes de {0}" },
    "Made by you. Gives an opinion on their own subject and never edits files.": {
        pt: "Criado por você. Dá opinião sobre o próprio assunto e nunca altera arquivos.",
        es: "Creado por ti. Opina sobre su propio tema y nunca edita archivos.",
    },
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
    "Can use the skills installed on this computer. Uses more tokens.": {
        pt: "Pode usar as skills instaladas neste computador. Gasta mais tokens.",
        es: "Puede usar las skills instaladas en este ordenador. Gasta más tokens.",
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
    "The agents don't ask before running commands": {
        pt: "Os agentes não perguntam antes de rodar comandos",
        es: "Los agentes no preguntan antes de ejecutar comandos",
    },
    "Stop everything": { pt: "Parar tudo", es: "Parar todo" },
    "Close every agent now. The work stays, and you can resume.": {
        pt: "Fecha todos os agentes agora. O trabalho fica guardado e você pode retomar.",
        es: "Cierra todos los agentes ahora. El trabajo se conserva y puedes reanudar.",
    },
    "Back to lobby": { pt: "Voltar ao lobby", es: "Volver al vestíbulo" },
    "Close the agents and put this goal away. You can open it again from the lobby.": {
        pt: "Fecha os agentes e guarda este objetivo. Você pode abrir de novo pelo lobby.",
        es: "Cierra los agentes y guarda este objetivo. Puedes volver a abrirlo desde el vestíbulo.",
    },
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
    "Rules of this project (optional)": {
        pt: "Regras deste projeto (opcional)",
        es: "Reglas de este proyecto (opcional)",
    },
    "The team reads them in every goal of this project. Only you write here.": {
        pt: "A equipe lê em todo objetivo deste projeto. Só você escreve aqui.",
        es: "El equipo las lee en cada objetivo de este proyecto. Solo tú escribes aquí.",
    },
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
    "{0} decides": { pt: "{0} decide", es: "{0} decide" },
    "Can be called when the goal needs it": {
        pt: "Pode ser chamado quando o objetivo precisar",
        es: "Se puede llamar cuando el objetivo lo necesite",
    },
    "{0} suggests": { pt: "{0} sugere", es: "{0} sugiere" },
    "{0} looks at the goal and suggests who else takes part. You confirm before anyone comes, except in autonomous mode.":
        {
            pt: "{0} olha o objetivo e sugere quem mais participa. Você confirma antes de alguém vir, exceto no modo autônomo.",
            es: "{0} mira el objetivo y sugiere quién más participa. Confirmas antes de que venga alguien, salvo en modo autónomo.",
        },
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
    "NyxTerm runs it before the work and after each round.": {
        pt: "O NyxTerm roda antes do trabalho e depois de cada rodada.",
        es: "NyxTerm lo ejecuta antes del trabajo y después de cada ronda.",
    },
    "{0} is newer than the version the office was tested with. It should work, but the office may not recognize an error or a login screen.":
        {
            pt: "{0} é mais novo que a versão com que o Office foi testado. Deve funcionar, mas o Office pode não reconhecer um erro ou uma tela de login.",
            es: "{0} es más nuevo que la versión con la que se probó la Office. Debería funcionar, pero la Office puede no reconocer un error o una pantalla de inicio de sesión.",
        },
    "When the tests already fail before the work": {
        pt: "Quando os testes já falham antes do trabalho",
        es: "Cuando las pruebas ya fallan antes del trabajo",
    },
    "In autonomous mode nobody asks: the reviewer compares the failures from before and after.": {
        pt: "No modo autônomo ninguém pergunta: a revisão compara as falhas de antes e de depois.",
        es: "En modo autónomo nadie pregunta: la revisión compara los fallos de antes y de después.",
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
};
