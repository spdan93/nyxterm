# Instalando o NyxTerm

Há dois jeitos de instalar o NyxTerm:

1. **Baixar um instalador pronto** (recomendado para o time). Não precisa de nenhuma ferramenta de desenvolvimento.
2. **Compilar a partir do código.** Qualquer pessoa que clonar o repositório consegue, mas precisa de Go, Node e Task instalados.

Os instaladores ainda **não são assinados** (não temos conta Apple Developer nem certificado de código para Windows). Por isso, macOS e Windows mostram um aviso na primeira abertura. As seções por sistema explicam como passar por ele.

## Opção 1: baixar um instalador pronto

- **Releases**: em [github.com/spdan93/nyxterm/releases](https://github.com/spdan93/nyxterm/releases), cada versão (tag `v*`) tem os instaladores anexados.
- **Builds manuais**: em **Actions > Build**, abra a execução mais recente e baixe o artefato `nyxterm-darwin`, `nyxterm-windows` ou `nyxterm-linux` no fim da página (precisa estar logado no GitHub).

Qual arquivo baixar:

| Sistema | Arquivo |
| ------- | ------- |
| macOS Apple Silicon (M1/M2/M3/M4) | `NyxTerm-darwin-arm64-<versão>.dmg` |
| macOS Intel | `NyxTerm-darwin-x64-<versão>.dmg` |
| Windows | `NyxTerm-win32-x64-<versão>.exe` |
| Ubuntu/Debian | `nyxterm-linux-amd64-<versão>.deb` |
| Fedora/RHEL | `nyxterm-linux-x86_64-<versão>.rpm` |
| Outras distros Linux | `nyxterm-linux-x86_64-<versão>.AppImage` |

Depois de baixar, siga a seção do seu sistema mais abaixo ([macOS](#macos), [Windows](#windows), [Linux](#linux)).

### Para quem mantém o projeto: gerar os instaladores

O workflow `.github/workflows/build.yml` gera os instaladores dos três sistemas em máquinas do GitHub:

- **Build avulso:** em **Actions > Build > Run workflow**, escolha a branch `main` e clique em **Run workflow**. Os instaladores ficam como artefatos da execução por alguns dias.
- **Versão oficial:** atualize `version` no `package.json`, faça commit na `main` e crie a tag:
  ```sh
  git tag v0.1.0
  git push origin v0.1.0
  ```
  O workflow cria um **rascunho de release** com os instaladores anexados. Revise e clique em **Publish release** para o time ver.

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

No macOS, depois de copiar o app para **Aplicativos**, assine localmente e tire a quarentena:

```sh
codesign --force --deep --sign - /Applications/NyxTerm.app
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

Não há auto-update. Para atualizar, baixe a nova versão e instale por cima da anterior.
