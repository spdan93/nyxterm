# Instalando o NyxTerm

Os instaladores do NyxTerm ainda **não são assinados** (não temos conta Apple Developer nem certificado de código para Windows). Por isso, macOS e Windows mostram um aviso na primeira abertura. Este guia explica como passar por ele.

## Onde baixar

- **Releases**: em [github.com/spdan93/nyxterm/releases](https://github.com/spdan93/nyxterm/releases), cada versão (tag `v*`) tem os instaladores anexados.
- **Builds manuais**: em **Actions > Build**, abra a execução e baixe o artefato `nyxterm-darwin`, `nyxterm-windows` ou `nyxterm-linux` no fim da página.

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
