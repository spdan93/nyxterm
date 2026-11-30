<p align="center">
  <img src="./assets/nyxterm-icon.svg" alt="NyxTerm" width="120">
</p>

# NyxTerm

NyxTerm é um terminal para times de desenvolvimento. Ele junta terminal, explorador de projeto, Git e um painel de sistema numa única janela, com layout em blocos que você arrasta e redimensiona.

Licenciado sob Apache 2.0. Veja [LICENSE](LICENSE) e [NOTICE](NOTICE).

## Recursos

- **Project Explorer**: árvore de arquivos do projeto, aba **Changes** com o status do Git e visualização de diffs, com os arquivos abrindo em painéis ao lado do terminal.
- **Dashboard**: primeira aba com CPU, memória, processos e projetos recentes.
- **Terminal em blocos**: divida a janela em vários terminais, editores, previews de arquivo e páginas web.
- **Conexões SSH e WSL**: abra terminais remotos com o mesmo layout; o `wsh` é instalado automaticamente no host remoto (em `~/.nyxterm`).
- **Editor embutido** (Monaco) para editar arquivos locais e remotos.
- **Workspaces** para separar projetos e contextos.
- **Comando `wsh`** para controlar a janela a partir do terminal.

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
