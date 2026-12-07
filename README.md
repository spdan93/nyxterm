<p align="center">
  <img src="./assets/nyxterm-icon.svg" alt="NyxTerm" width="120">
</p>

# NyxTerm

NyxTerm é um terminal para times de desenvolvimento. Ele junta terminal, explorador de projeto, Git e um painel de sistema numa única janela, com layout em blocos que você arrasta e redimensiona.

Licenciado sob Apache 2.0. Veja [LICENSE](LICENSE) e [NOTICE](NOTICE).

## Recursos

### Agentes de IA no terminal

- **Painel de agentes** no Dashboard: lista todos os agentes (Claude Code, Codex, Gemini CLI, opencode, Aider, Cursor Agent, Amp, Qwen Code, Goose) rodando em qualquer aba, com projeto, aba, status (**Working**, **Needs you**, **Done**, **Error**) e há quanto tempo. Filtros por status, com a contagem de quem está esperando você; clicar leva direto à aba do agente.
- **Needs you** aparece quando o agente abre uma tela de permissão ou pergunta, mesmo com ele redesenhando a tela.
- Agentes abertos por **alias** também são reconhecidos (por exemplo `cy` para `claude --dangerously-skip-permissions` ou `cx` para `codex`), no zsh e no bash.
- **Aviso do agente**: badge na aba e notificação do sistema quando o agente termina ou pede permissão.
- **Retomar sessões**: se o app fechar com um agente rodando, o terminal oferece "Continue last session" e "Pick a session" ao reabrir. Nada roda sozinho.
- **Autonomia total**: o aviso de iniciar/retomar o agente tem a caixa "Full autonomy", que abre o agente sem pedir permissões (`--dangerously-skip-permissions` no Claude Code, `--dangerously-bypass-approvals-and-sandbox` no Codex, `--yolo` no Gemini). Vem desmarcada toda vez.

### Projeto e Git

- **Project Explorer**: árvore de arquivos, aba **Search** (texto no projeto, com maiúsculas e regex) e aba **Changes** com o status do Git.
- **Changes com vários repositórios**: se a pasta aberta contém vários repositórios Git (até 2 níveis abaixo), cada um aparece numa seção própria, com branch, Pull/Push/Fetch e commit.
- **Git integrado**: stage/unstage por arquivo ou grupo, commit (Cmd+Enter, com Amend), troca e criação de branch, diff ao vivo que destaca os arquivos editados agora há pouco.
- **Blame e histórico**: autor e commit da linha do cursor no editor e "File History" do arquivo.
- **Abrir `arquivo.ts:42`** com Cmd+clique (Ctrl+clique no Windows/Linux) na saída do terminal.
- **Layout de projeto**: abrir um projeto pelo Dashboard monta Explorer, terminal auxiliar e o terminal do agente.
- **Templates de workspace**: um arquivo `.nyxterm/workspace.json` no repositório define como o projeto abre (Explorer, terminais com seus comandos, arquivos abertos, agente e variáveis de ambiente). Quem clonar o repo recebe tudo montado. Na primeira vez o NyxTerm mostra os comandos e pergunta se você confia no repositório (variáveis que trocam qual programa roda, como `PATH`, `DYLD_*` e `NODE_OPTIONS`, são ignoradas); a resposta fica lembrada e ele pergunta de novo se os comandos mudarem. O agente nunca inicia sozinho: o terminal mostra um botão para iniciá-lo. Os caminhos (arquivos e pastas dos terminais) precisam ficar dentro do projeto. Para criar o arquivo, monte o layout e use "Export Layout as Workspace Template" no menu do Explorer ou na paleta de comandos; o `env` não é copiado dos terminais (pode ter segredos), escreva-o à mão. Exemplo:

  ```json
  {
      "version": 1,
      "explorer": true,
      "agent": "claude",
      "env": { "NODE_ENV": "development" },
      "terminals": [{ "cwd": "web", "cmd": "npm run dev" }, { "cmd": "docker compose up" }],
      "files": ["README.md"]
  }
  ```

  O primeiro terminal fica abaixo do Explorer e os demais viram abas da mesma janela de terminais. `"terminals": []` abre sem terminal auxiliar.

### Janela e terminal

- **Dashboard**: primeira aba com agentes, projetos (salvos, recentes e ativos), CPU, memória e processos (a lista de processos atualiza a cada 5 s por padrão; o intervalo escolhido fica salvo).
- **Terminal em blocos**: divida a janela em terminais, editores, previews de arquivo e páginas web. Vários terminais num mesmo bloco, com lista ao lado.
- **Editor embutido** (Monaco) com abas, para arquivos locais e remotos.
- **Command palette** (Cmd+P / Alt+P) para achar arquivos, projetos, abas e comandos, e **ajuda de atalhos** no ícone de interrogação.
- **Temas Nodyx** claro e escuro (`app:theme`: dark, light ou system) e JetBrains Mono com ligaduras.
- **Conexões SSH e WSL**: terminais remotos com o mesmo layout; o `wsh` é instalado automaticamente no host remoto (em `~/.nyxterm`).
- **Abrir com NyxTerm** no clique direito do Finder, Explorer e gerenciadores de arquivos do Linux: uma pasta abre como projeto numa aba nova; um arquivo abre a pasta dele com o arquivo no editor. Veja [INSTALL.md](INSTALL.md).
- **Workspaces** para separar projetos e contextos, e **comando `wsh`** para controlar a janela a partir do terminal.
- **Leve com vários agentes**: abas paradas liberam memória e cada aba só processa a saída dos próprios terminais.

### Estabilidade e atualização

- **Recuperação de falhas**: uma aba que trava recarrega sozinha com os terminais ainda rodando; se o backend parar, a janela explica o que houve e oferece reabrir. Relatórios de falha ficam só no seu computador.
- **Sessões restauradas**: abas, layout e a pasta de cada terminal voltam quando você reabre o app.
- **Aviso de atualização**: quando sai uma versão nova, o NyxTerm avisa (também em Settings > Check for Updates) e o botão "Update now" roda a atualização num terminal do próprio NyxTerm (Homebrew no macOS, apt/rpm no Linux). No Windows, "Quit and update" fecha o app, atualiza pelo scoop e abre de novo. O comando também aparece para copiar. A checagem lê a última versão direto da página de releases do GitHub, sem esbarrar no limite da API.
- **Reiniciar depois de atualizar**: quando o Homebrew ou o apt instala a versão nova com o app aberto, o NyxTerm oferece "Restart now" e avisa se algum agente ainda está trabalhando ou esperando você.
- **Novidades da versão**: na primeira vez que o NyxTerm abre depois de uma atualização, uma janela mostra o que mudou em cada versão desde a última que você usou (funciona offline). No menu do app, "What's New in NyxTerm" abre de novo.

O NyxTerm não tem telemetria, IA embutida nem serviço em nuvem. A única conexão automática é a consulta à última versão publicada no GitHub, que pode ser desligada com `"autoupdate:enabled": false`. Todo o resto (SSH, Git, páginas web) só acontece quando você usa.

## Instalação

### macOS (Homebrew)

Precisa do [Homebrew](https://brew.sh). Na primeira vez:

```sh
brew tap spdan93/nyxterm https://github.com/spdan93/nyxterm
brew trust spdan93/nyxterm
brew install --cask spdan93/nyxterm/nyxterm
```

Para atualizar: `brew upgrade --cask nyxterm`

### Windows (scoop)

Precisa do [scoop](https://scoop.sh). Se ainda não tiver, rode no PowerShell `irm get.scoop.sh | iex`. Depois:

```powershell
scoop bucket add nyxterm https://github.com/spdan93/nyxterm
scoop install nyxterm/nyxterm
```

Para atualizar: `scoop update nyxterm`

### Linux

```sh
curl -fsSL https://raw.githubusercontent.com/spdan93/nyxterm/main/install.sh | sh
```

- **Ubuntu/Debian:** o script adiciona o repositório apt do NyxTerm e instala o pacote. Para atualizar: `sudo apt update && sudo apt upgrade`.

  Se preferir configurar o apt à mão, sem o script:

  ```sh
  sudo install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://spdan93.github.io/nyxterm/nyxterm.gpg | sudo tee /etc/apt/keyrings/nyxterm.gpg >/dev/null
  echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/nyxterm.gpg] https://spdan93.github.io/nyxterm stable main" | sudo tee /etc/apt/sources.list.d/nyxterm.list
  sudo apt update
  sudo apt install nyxterm
  ```

- **Fedora/RHEL/openSUSE:** instala o `.rpm`. Nas demais distribuições, instala o AppImage em `~/.local/bin`. Para atualizar, rode o mesmo comando de novo.

Para forçar um formato, use `NYXTERM_FORMAT=deb`, `rpm` ou `appimage`.

### Observações

- Os instaladores ainda não são assinados. O Homebrew já libera o app no macOS; no Windows o SmartScreen pode pedir "Mais informações > Executar assim mesmo" se você abrir o instalador manualmente.
- Quando sai uma versão nova, o próprio NyxTerm avisa e mostra o comando de atualização.
- Para baixar os instaladores manualmente ou compilar a partir do código, veja [INSTALL.md](INSTALL.md).

## Desenvolvimento

Veja [BUILD.md](BUILD.md). Resumo:

```sh
task init   # instala dependências
task dev    # roda em modo desenvolvimento (hot reload)
task package  # gera os instaladores em make/
```

## Licença

Apache License 2.0. Veja [LICENSE](LICENSE), [NOTICE](NOTICE) e [ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md).
