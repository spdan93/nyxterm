# Instalando o NyxTerm

Há dois jeitos de instalar o NyxTerm:

1. **Instalar a versão publicada** (recomendado para o time): um comando por sistema, sem ferramentas de desenvolvimento.
2. **Compilar a partir do código.** Qualquer pessoa que clonar o repositório consegue, mas precisa de Go, Node e Task instalados.

Os instaladores ainda **não são assinados** com certificado da Apple ou da Microsoft. No macOS o app tem assinatura ad-hoc e o Homebrew já libera a abertura; no Windows o SmartScreen avisa na primeira vez. As seções por sistema explicam o que fazer.

## Opção 1: instalar a versão publicada

| Sistema | Instalar | Atualizar |
| ------- | -------- | --------- |
| macOS | `brew tap spdan93/nyxterm https://github.com/spdan93/nyxterm`<br>`brew trust spdan93/nyxterm`<br>`brew install --cask spdan93/nyxterm/nyxterm` | `brew upgrade --cask nyxterm` |
| Windows | `scoop bucket add nyxterm https://github.com/spdan93/nyxterm`<br>`scoop install nyxterm/nyxterm` | `scoop update nyxterm` |
| Ubuntu/Debian | `curl -fsSL https://raw.githubusercontent.com/spdan93/nyxterm/main/install.sh \| sh` | `sudo apt update && sudo apt upgrade` |
| Outras distros Linux | `curl -fsSL https://raw.githubusercontent.com/spdan93/nyxterm/main/install.sh \| sh` | o mesmo comando |

- **macOS**: precisa do [Homebrew](https://brew.sh). O `brew trust` é pedido uma vez só, porque o Homebrew recusa casks de taps de terceiros até você confiar neles. O cask tira a quarentena sozinho, então o app abre direto.
- **Windows**: precisa do [scoop](https://scoop.sh) (`irm get.scoop.sh | iex` no PowerShell). O atalho NyxTerm aparece no menu Iniciar.
- **Ubuntu/Debian**: o script adiciona o repositório apt do NyxTerm (assinado com chave GPG) e instala o pacote `nyxterm`. Daí em diante ele atualiza junto com o resto do sistema no `sudo apt upgrade`. Para configurar à mão, sem o script:
  ```sh
  sudo install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://spdan93.github.io/nyxterm/nyxterm.gpg | sudo tee /etc/apt/keyrings/nyxterm.gpg >/dev/null
  echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/nyxterm.gpg] https://spdan93.github.io/nyxterm stable main" | sudo tee /etc/apt/sources.list.d/nyxterm.list
  sudo apt update && sudo apt install nyxterm
  ```
- **Outras distros**: o script usa o `.rpm` no Fedora/RHEL/openSUSE e o AppImage nas demais (em `~/.local/bin/nyxterm`). Para escolher, use `NYXTERM_FORMAT=deb|rpm|appimage`. O script confere o SHA256 do arquivo baixado.

O NyxTerm avisa dentro do app quando sai uma versão nova e mostra o comando de atualizar do seu sistema. Para desligar o aviso, use `"autoupdate:enabled": false` no `settings.json`.

### Sem gerenciador de pacotes

Baixe o instalador em [Releases](https://github.com/spdan93/nyxterm/releases/latest) e siga a seção do seu sistema mais abaixo ([macOS](#macos), [Windows](#windows), [Linux](#linux)). Cada release traz um `SHA256SUMS.txt` para conferir os arquivos e um atestado de origem: `gh attestation verify <arquivo> -R spdan93/nyxterm` confirma que o instalador foi gerado pelo workflow deste repositório.

| Sistema | Arquivo |
| ------- | ------- |
| macOS Apple Silicon (M1/M2/M3/M4) | `NyxTerm-darwin-arm64-<versão>.dmg` |
| macOS Intel | `NyxTerm-darwin-x64-<versão>.dmg` |
| Windows | `NyxTerm-win32-x64-<versão>.exe` |
| Ubuntu/Debian | `nyxterm-linux-amd64-<versão>.deb` |
| Fedora/RHEL | `nyxterm-linux-x86_64-<versão>.rpm` |
| Outras distros Linux | `nyxterm-linux-x86_64-<versão>.AppImage` |

### Para quem mantém o projeto: publicar uma versão

1. Atualize `version` no `package.json` e escreva a seção da versão no [CHANGELOG.md](CHANGELOG.md). Faça commit na `main`.
2. Crie e envie a tag:
   ```sh
   git tag v0.1.0
   git push origin v0.1.0
   ```
   (ou use **Actions > Build > Run workflow** com o campo `release` preenchido, que cria a tag por você).
3. O workflow **Build** gera os instaladores dos três sistemas e cria um **rascunho de release** com os arquivos, o `SHA256SUMS.txt` e as notas do CHANGELOG. Revise e clique em **Publish release**.
4. Pronto. Ao publicar, o workflow **Publish** atualiza sozinho o cask do Homebrew e o manifesto do scoop na `main` e publica o `.deb` no repositório apt. Se precisar refazer, use **Actions > Publish > Run workflow** a partir da `main`, informando a tag (ex.: `v0.1.0`).

#### Repositório apt (configuração única)

O repositório apt fica no GitHub Pages (`https://spdan93.github.io/nyxterm`) e é assinado com uma chave GPG guardada como secret do repositório. Para configurar uma vez:

1. Gere a chave (no Mac, `brew install gnupg` antes) e copie a parte privada:
   ```sh
   gpg --batch --passphrase '' --quick-gen-key "NyxTerm apt <50886217+spdan93@users.noreply.github.com>" ed25519 sign never
   gpg --armor --export-secret-keys "NyxTerm apt" | pbcopy
   ```
2. Em **Settings > Environments > github-pages > Environment secrets > Add environment secret**, crie `APT_GPG_PRIVATE_KEY` e cole a chave. Como secret do environment, ela só fica visível para o workflow que publica a partir da `main`. Se já existir um secret de repositório com esse nome, apague-o em **Settings > Secrets and variables > Actions**.
3. Em **Settings > Pages**, em **Build and deployment > Source**, escolha **GitHub Actions**.
4. Rode **Actions > Publish > Run workflow** com a tag da versão atual para publicar o repositório pela primeira vez.

Guarde uma cópia da chave privada fora do GitHub. Se ela se perder, gere outra e troque o secret: quem já instalou precisa rodar o `install.sh` de novo para receber a chave nova.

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
  Instalado assim, ele não atualiza pelo `apt upgrade`. Prefira o repositório apt da Opção 1.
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

## "Abrir com NyxTerm" no clique direito

Ao abrir, o NyxTerm adiciona "Abrir com NyxTerm" ("Open with NyxTerm" com o sistema em inglês) ao menu de clique direito do gerenciador de arquivos, só para o seu usuário. Uma pasta abre como projeto numa aba nova; um arquivo abre a pasta dele como projeto, com o arquivo no editor. O mesmo vale para `nyxterm <pasta>` no terminal e para arrastar uma pasta até o ícone no Dock.

| Sistema | Onde aparece |
| ------- | ------------ |
| macOS | Finder, direto no menu ou em "Ações Rápidas" (Quick Action em `~/Library/Services/NyxTerm.workflow`). Se não aparecer, ative em Ajustes do Sistema > Geral > Itens de Início e Extensões > Finder. |
| Windows | Explorer, em arquivos, pastas e no fundo da pasta. No Windows 11 fica em "Mostrar mais opções". |
| Linux | Dolphin e Nemo direto no menu; Nautilus e Caja no submenu "Scripts"; em qualquer gerenciador, em "Abrir com" para pastas (instalação por `.deb`/`.rpm`). |

Para tirar do menu, rode na paleta de comandos `Remove "Open with NyxTerm" from the system file manager menu`, ou coloque `"app:contextmenu": false` no `settings.json`.

## Onde ficam os dados

| Sistema | Configuração | Dados |
| ------- | ------------ | ----- |
| macOS | `~/.config/nyxterm` | `~/Library/Application Support/nyxterm` |
| Linux | `~/.config/nyxterm` | `~/.local/share/nyxterm` |
| Windows | `%USERPROFILE%\.config\nyxterm` | `%LOCALAPPDATA%\nyxterm\Data` |

Os caminhos podem ser trocados com as variáveis `NYXTERM_CONFIG_HOME` e `NYXTERM_DATA_HOME`. O build de desenvolvimento (`task dev`) usa `nyxterm-dev` no lugar de `nyxterm`.

## Se o app travar ou fechar sozinho

- **Uma aba ficou branca ou travou:** o NyxTerm recarrega a aba sozinho, e os terminais dela continuam rodando. Se a aba não responde, aparece um aviso com a opção **Reload Tab**. Para recarregar na mão, use **View > Reload Tab** (`Cmd+Shift+R` no macOS, `Ctrl+Shift+R` no Windows e no Linux).
- **O app inteiro fechou ou mostrou "NyxTerm stopped working":** escolha **Relaunch NyxTerm**. As abas e o layout voltam, mas os comandos que estavam rodando nos terminais terminaram.
- **Tela preta, piscando ou com artefatos (problema de GPU ou de driver de vídeo):** abra o `settings.json` da pasta de configuração (tabela acima) e adicione uma destas opções, testando uma de cada vez:
  ```json
  {
    "term:disablewebgl": true,
    "window:disablehardwareacceleration": true
  }
  ```
  `term:disablewebgl` desliga só a aceleração dos terminais e vale na hora. `window:disablehardwareacceleration` desliga a GPU do app inteiro e só vale depois de fechar e abrir o NyxTerm de novo. Isso é mais comum no Linux (Wayland, drivers NVIDIA) e em máquinas virtuais.

Para relatar um problema, use **NyxTerm > Show Logs and Crash Reports** no menu do app (no Windows, o menu fica no botão à esquerda da barra de abas). Ele abre a pasta de dados, onde ficam:

- `nyxterm.log`: o log atual (os anteriores ficam em `logs/`);
- `crashdumps/`: os relatórios de crash do app (arquivos `.dmp`) e o `nyxtermsrv-crash.log`, com o erro do backend quando ele cai.

Nada disso é enviado para lugar nenhum. Mande esses arquivos junto com o relato.

## Atualizações

Não há auto-update dentro do app: ele avisa quando há versão nova, e você atualiza pelo comando da tabela da Opção 1 (no Ubuntu/Debian, o próprio `sudo apt upgrade`) ou instalando o novo instalador por cima do anterior.
