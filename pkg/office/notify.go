// Copyright 2026, Nodyx
// SPDX-License-Identifier: Apache-2.0

package office

import (
	"fmt"
	"log"

	"github.com/spdan93/nyxterm/pkg/panichandler"
	"github.com/spdan93/nyxterm/pkg/wconfig"
	"github.com/spdan93/nyxterm/pkg/wshrpc"
	"github.com/spdan93/nyxterm/pkg/wshrpc/wshclient"
	"github.com/spdan93/nyxterm/pkg/wshutil"
)

// A goal can take an hour, so the user leaves. The system tells them when the office can't go on without them. This
// comes from here and not from the screen, which isn't loaded while its tab is in the background for long.

const (
	notify_Question = "question"
	notify_Plan     = "plan"
	notify_Team     = "team"
	notify_Hire     = "hire"
	notify_Delivery = "delivery"
	notify_Blocked  = "blocked"
	notify_Stopped  = "stopped"
	notify_Paused   = "paused"
	notify_Slow     = "slow"
	notify_Tests    = "tests"
	notify_Command  = "command"
	notify_Change   = "change"
	notify_Env      = "env"
	notify_Block    = "block"
	notify_Permit   = "permit"

	maxNotifyGoalLen = 80
)

var notifyByStage = map[string]string{
	wshrpc.OfficeStage_Baseline:     notify_Tests,
	wshrpc.OfficeStage_TeamApproval: notify_Team,
	wshrpc.OfficeStage_PlanApproval: notify_Plan,
	wshrpc.OfficeStage_Hiring:       notify_Hire,
	wshrpc.OfficeStage_Delivery:     notify_Delivery,
	wshrpc.OfficeStage_Blocked:      notify_Blocked,
}

// The other texts of the office are translated by its screen, but nothing is on screen here.
var notifyTexts = map[string]map[string]string{
	"en": {
		notify_Question: "The team has a question for you",
		notify_Plan:     "The plan is ready for you to approve",
		notify_Team:     "There is a team suggestion for you to approve",
		notify_Hire:     "The team asks for a third developer",
		notify_Delivery: "The work and its report are ready for you",
		notify_Blocked:  "The team is stuck and needs your decision",
		notify_Stopped:  "The work stopped and needs you",
		notify_Paused:   "The work paused at the limit that you set for your plan",
		notify_Slow:     "Somebody is taking long. Have a look",
		notify_Tests:    "The tests already fail, and you decide what to do",
		notify_Command:  "The team asks to run a command",
		notify_Change:   "The team asks to change the plan",
		notify_Env:      "The team asks to change a file with passwords",
		notify_Block:    "One of your own rules or hooks stopped the team, and you decide",
		notify_Permit:   "An agent asks if it may use a tool",
	},
	"pt": {
		notify_Question: "A equipe tem uma pergunta para você",
		notify_Plan:     "O plano está pronto para você aprovar",
		notify_Team:     "Há uma sugestão de equipe para você aprovar",
		notify_Hire:     "A equipe pede um terceiro desenvolvedor",
		notify_Delivery: "O trabalho e o relatório estão prontos para você",
		notify_Blocked:  "A equipe travou e precisa da sua decisão",
		notify_Stopped:  "O trabalho parou e precisa de você",
		notify_Paused:   "O trabalho pausou no limite que você definiu para o seu plano",
		notify_Slow:     "Alguém está demorando. Dê uma olhada",
		notify_Tests:    "Os testes já falham, e você decide o que fazer",
		notify_Command:  "A equipe pede para rodar um comando",
		notify_Change:   "A equipe pede para mudar o plano",
		notify_Env:      "A equipe pede para mudar um arquivo com senhas",
		notify_Block:    "Uma regra ou hook seu barrou a equipe, e você decide",
		notify_Permit:   "Um agente pede para usar uma ferramenta",
	},
	"es": {
		notify_Question: "El equipo tiene una pregunta para ti",
		notify_Plan:     "El plan está listo para que lo apruebes",
		notify_Team:     "Hay una sugerencia de equipo para que la apruebes",
		notify_Hire:     "El equipo pide un tercer desarrollador",
		notify_Delivery: "El trabajo y su informe están listos para ti",
		notify_Blocked:  "El equipo está atascado y necesita tu decisión",
		notify_Stopped:  "El trabajo se detuvo y te necesita",
		notify_Paused:   "El trabajo se pausó en el límite que definiste para tu plan",
		notify_Slow:     "Alguien está tardando. Echa un vistazo",
		notify_Tests:    "Las pruebas ya fallan, y tú decides qué hacer",
		notify_Command:  "El equipo pide ejecutar un comando",
		notify_Change:   "El equipo pide cambiar el plan",
		notify_Env:      "El equipo pide cambiar un archivo con contraseñas",
		notify_Block:    "Una regla o hook tuyo detuvo al equipo, y tú decides",
		notify_Permit:   "Un agente pide usar una herramienta",
	},
}

// getNeed returns what the user has to do now, or nothing. The second value tells apart two needs of the same kind.
func getNeed(run *wshrpc.OfficeRun) (string, string) {
	if isFinishedStage(run.Stage) || run.Stopped == wshrpc.OfficeStopped_User {
		return "", ""
	}
	if run.Stopped == wshrpc.OfficeStopped_Plan && run.Interrupted != "" {
		return notify_Paused, run.Interrupted
	}
	if run.Interrupted != "" {
		return notify_Stopped, run.Interrupted
	}
	if len(run.Questions) > 0 {
		last := run.Questions[len(run.Questions)-1]
		if last.Command != "" {
			return notify_Command, last.AgentId + last.Command
		}
		if last.Change != "" {
			return notify_Change, last.AgentId + last.Change
		}
		if last.Kind == wshrpc.OfficeAsk_Block {
			return notify_Block, last.Id
		}
		if last.Kind == wshrpc.OfficeAsk_Permission {
			return notify_Permit, last.Id
		}
		return notify_Question, last.AgentId + last.Text
	}
	if len(run.EnvAsks) > 0 {
		return notify_Env, run.EnvAsks[len(run.EnvAsks)-1].Id
	}
	if agent := stoppedAgent(run); agent != nil {
		return notify_Stopped, agent.Id
	}
	if run.Concern != nil {
		return notify_Slow, run.Concern.AgentId + run.Concern.Text
	}
	return notifyByStage[run.Stage], ""
}

func getNeedKey(run *wshrpc.OfficeRun) string {
	kind, detail := getNeed(run)
	return kind + detail
}

func (rs *runState) checkNeed_nolock() {
	kind, _ := getNeed(rs.run)
	key := getNeedKey(rs.run)
	if key == rs.needKey {
		return
	}
	rs.needKey = key
	if kind != "" {
		go tellUser(kind, rs.run.TabId, firstLine(rs.run.Goal, maxNotifyGoalLen))
	}
}

func makeNotification(kind string, lang string, tabId string, goal string) wshrpc.WaveNotificationOptions {
	texts := notifyTexts[lang]
	if texts == nil {
		texts = notifyTexts["en"]
	}
	return wshrpc.WaveNotificationOptions{Title: "NyxTerm Office", Body: fmt.Sprintf("%s: %s", texts[kind], goal), TabId: tabId, OnlyAway: true}
}

func tellUser(kind string, tabId string, goal string) {
	defer func() {
		panichandler.PanicHandler("office:tellUser", recover())
	}()
	settings := wconfig.GetWatcher().GetFullConfig().Settings
	if settings.TermNotify != nil && !*settings.TermNotify {
		return
	}
	options := makeNotification(kind, settings.AppLanguage, tabId, goal)
	err := wshclient.NotifyCommand(wshclient.GetBareRpcClient(), options, &wshrpc.RpcOpts{Route: wshutil.ElectronRoute, NoResponse: true})
	if err != nil {
		log.Printf("[office] couldn't notify the user: %v\n", err)
	}
}
