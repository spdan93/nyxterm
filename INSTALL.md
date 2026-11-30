# Instalando o NyxTerm

Há dois jeitos de instalar o NyxTerm:

1. **Instalar a versão publicada** (recomendado para o time): um comando por sistema, sem ferramentas de desenvolvimento.
2. **Compilar a partir do código.** Qualquer pessoa que clonar o repositório consegue, mas precisa de Go, Node e Task instalados.

Os instaladores ainda **não são assinados** com certificado da Apple ou da Microsoft. No macOS o app tem assinatura ad-hoc e o Homebrew já libera a abertura; no Windows o SmartScreen avisa na primeira vez. As seções por sistema explicam o que fazer.

## Opção 1: instalar a versão publicada

| Sistema | Instalar | Atualizar |
| ------- | -------- | --------- |
| macOS | `brew tap spdan93/nyxterm https://github.com/spdan93/nyxterm`<br>`brew install --cask spdan93/nyxterm/nyxterm` | `brew upgrade --cask nyxterm` |
| Windows | `scoop bucket add nyxterm https://github.com/spdan93/nyxterm`<br>`scoop install nyxterm/nyxterm` | `scoop update nyxterm` |
| Linux | `curl -fsSL https://raw.githubusercontent.com/spdan93/nyxterm/main/install.sh \| sh` | o mesmo comando |

- **macOS**: precisa do [Homebrew](https://brew.sh). O cask tira a quarentena sozinho, então o app abre direto.
- **Windows**: precisa do [scoop](https://scoop.sh) (`irm get.scoop.sh | iex` no PowerShell). O atalho NyxTerm aparece no menu Iniciar.
- **Linux**: o script usa o `.deb` no Debian/Ubuntu, o `.rpm` no Fedora/RHEL/openSUSE e o AppImage nas outras distros (em `~/.local/bin/nyxterm`). Para escolher, use `NYXTERM_FORMAT=deb|rpm|appimage`. O script confere o SHA256 do arquivo baixado.

O NyxTerm avisa dentro do app quando sai uma versão nova e mostra o comando de atualizar do seu sistema. Para desligar o aviso, use `"autoupdate:enabled": false` no `settings.json`.

### Sem gerenciador de pacotes

Baixe o instalador em [Releases](https://github.com/spdan93/nyxterm/releases/latest) e siga a seção do seu sistema mais abaixo ([macOS](#macos), [Windows](#windows), [Linux](#linux)). Cada release traz um `SHA256SUMS.txt` para conferir os arquivos.

| Sistema | Arquivo |
| ------- | ------- |
| macOS Apple Silicon (M1/M2/M3/M4) | `NyxTerm-darwin-arm64-<versão>.dmg` |
| macOS Intel | `NyxTerm-darwin-x64-<versão>.dmg` |
| Windows | `NyxTerm-win32-x64-<versão>.exe` |
| Ubuntu/Debian | `nyxterm-linux-amd64-<versão>.deb` |
| Fedora/RHEL | `nyxterm-linux-x86_64-<versão>.rpm` |
| Outras distros Linux | `nyxterm-linux-x86_64-<versão>.AppImage` |

### Vindo do Wave Terminal

O NyxTerm usa pastas próprias e pode ficar instalado junto com o Wave. Para trazer suas configurações, abra a paleta de comandos (Cmd/Ctrl+P) e rode **Import settings from Wave Terminal**. Ele copia de `~/.config/waveterm` o `settings.json`, `connections.json`, `widgets.json`, presets, favoritos, fundos e temas de terminal. Ficam de fora as opções de IA, telemetria e atualização da Wave. O que você já tinha mudado no NyxTerm é mantido, e cada arquivo alterado ganha um backup `*.bak-<data>` ao lado.

Workspaces, abas e histórico não são migrados: o NyxTerm começa com o layout próprio dele.

### Para quem mantém o projeto: publicar uma versão

1. Atualize `version` no `package.json` e escreva a seção da versão no [CHANGELOG.md](CHANGELOG.md). Faça commit na `main`.
2. Crie e envie a tag:
   ```sh
   git tag v0.1.0
   git push origin v0.1.0
   ```
3. O workflow **Build** gera os instaladores dos três sistemas e cria um **rascunho de release** com os arquivos, o `SHA256SUMS.txt` e as notas do CHANGELOG. Revise e clique em **Publish release**.
4. Atualize o cask do Homebrew e o manifesto do scoop com os hashes da release e faça commit na `main`:
   ```sh
   curl -fsSLO https://github.com/spdan93/nyxterm/releases/download/v0.1.0/SHA256SUMS.txt
   node build/scripts/update-pkg-manifests.mjs 0.1.0 SHA256SUMS.txt
   ```

Para um build avulso sem release, use **Actions > Build > Run workflow**: os instaladores ficam como artefatos da execução por alguns dias.

## Opção 2: compilar a partir do código

Funciona em macOS, Windows e Linux. O build gera o instalador do sistema em que você está (não dá para gerar o `.exe` do Windows num Mac, por exemplo).

### Pré-requisitos

| Ferramenta | macOS | Windows | Linux |
| ---------- | ----- | ------- | ----- |
| [Git](https://git-scm.com/) | `xcode-select --install` | `winget install Git.Git` | pacote `git` |
| [Go](https://go.dev/doc/install) 1.26+ | `brew install go` | `winget install GoLang.Go` | pacote `golang` ou site |
| [Node.js](https://nodejs.org/) 22 LTS | `brew install node@22` | `winget install OpenJS.NodeJS.LTS` | pacote ou [nvm](https://github.com/nvm-sh/nvm) |
| [Task](https://taskfile.dev/installation/) | `brew install go-task` | `winget install Task.Task` | `snap install task --classic` |
| [Zig](https://ziglang.org/) | não precisa | `winget install zig.zig` | `snap install zig --classic --beta` |
| `zip` | já vem | não precisa | pacote `zip` |

No Linux, para gerar `.deb` e `.rpm` também é preciso `rpm` e `fpm` (`sudo apt install rpm ruby && sudo gem install fpm`), e então rodar o build com `USE_SYSTEM_FPM=1`. Detalhes em [BUILD.md](BUILD.md).

### Passo a passo

```sh
git clone https://github.com/spdan93/nyxterm.git
cd nyxterm
task init
```

Depois, gere o instalador do seu sistema:

- **macOS Apple Silicon:**
  ```sh
  CSC_IDENTITY_AUTO_DISCOVERY=false task package -- --mac dmg --arm64
  ```
  (troque `--arm64` por `--x64` em Mac Intel). O `CSC_IDENTITY_AUTO_DISCOVERY=false` evita que o build procure um certificado Apple que não temos.
- **Windows** (PowerShell):
  ```powershell
  task package
  ```
- **Linux:**
  ```sh
  USE_SYSTEM_FPM=1 task package
  ```

O build leva de 5 a 15 minutos. Os instaladores ficam na pasta `make/`.

No macOS o build já sai com assinatura ad-hoc. Depois de copiar o app para **Aplicativos**, tire a quarentena:

```sh
xattr -cr /Applications/NyxTerm.app
```

Para atualizar, rode `git pull` e repita o `task package`.

## macOS

1. Abra o `.dmg` e arraste o **NyxTerm** para **Aplicativos**.
2. Na primeira abertura o macOS vai dizer que o app "não pode ser verificado". Escolha uma das opções:
   - **Terminal (mais rápido):**
     ```sh
     xattr -cr /Applications/NyxTerm.app
     ```
     Depois abra o app normalmente.
   - **Pela interface:** tente abrir o app uma vez, vá em **Ajustes do Sistema > Privacidade e Segurança**, role até o aviso sobre o NyxTerm e clique em **Abrir Mesmo Assim**. Em versões antigas do macOS, clique com o botão direito no app e escolha **Abrir**.

Há builds para Apple Silicon (arm64) e Intel (x64). Use o `.zip` se preferir não usar o `.dmg`.

## Windows

1. Execute o instalador `.exe` (ou o `.msi`).
2. O SmartScreen vai mostrar "O Windows protegeu o computador". Clique em **Mais informações** e depois em **Executar assim mesmo**.

Alguns antivírus corporativos podem bloquear executáveis não assinados; nesse caso, peça liberação do arquivo ao time de TI.

## Linux

- **Debian/Ubuntu:**
  ```sh
  sudo apt install ./nyxterm-linux-amd64-*.deb
  ```
- **Fedora/RHEL:**
  ```sh
  sudo dnf install ./nyxterm-linux-x86_64-*.rpm
  ```
- **AppImage (qualquer distro):**
  ```sh
  chmod +x NyxTerm-*.AppImage
  ./NyxTerm-*.AppImage
  ```

Depois de instalado pelo `.deb` ou `.rpm`, o comando `nyxterm` fica disponível no terminal.

## Onde ficam os dados

| Sistema | Configuração | Dados |
| ------- | ------------ | ----- |
| macOS | `~/.config/nyxterm` | `~/Library/Application Support/nyxterm` |
| Linux | `~/.config/nyxterm` | `~/.local/share/nyxterm` |
| Windows | `%USERPROFILE%\.config\nyxterm` | `%LOCALAPPDATA%\nyxterm\Data` |

Os caminhos podem ser trocados com as variáveis `NYXTERM_CONFIG_HOME` e `NYXTERM_DATA_HOME`. O build de desenvolvimento (`task dev`) usa `nyxterm-dev` no lugar de `nyxterm`.

O NyxTerm não compartilha dados com uma instalação do Wave Terminal: os dois podem coexistir na mesma máquina.

## Atualizações

Não há auto-update: o app avisa quando há versão nova, e você atualiza pelo comando da tabela da Opção 1 ou instalando o novo instalador por cima do anterior.
