<p align="center">
  <img src="./assets/nyxterm-icon.svg" alt="NyxTerm" width="120">
</p>

# NyxTerm

NyxTerm é o terminal da Nodyx para o time de desenvolvimento. Ele junta terminal, explorador de projeto, Git e um painel de sistema numa única janela, com layout em blocos que você arrasta e redimensiona.

NyxTerm é baseado no [Wave Terminal](https://github.com/wavetermdev/waveterm), da Command Line Inc., licenciado sob Apache 2.0. Veja [NOTICE](NOTICE) e [UPSTREAM.md](UPSTREAM.md).

## Recursos

- **Project Explorer**: árvore de arquivos do projeto, aba **Changes** com o status do Git e visualização de diffs, com os arquivos abrindo em painéis ao lado do terminal.
- **Dashboard**: primeira aba com CPU, memória, processos e projetos recentes.
- **Terminal em blocos**: divida a janela em vários terminais, editores, previews de arquivo e páginas web.
- **Conexões SSH e WSL**: abra terminais remotos com o mesmo layout; o `wsh` é instalado automaticamente no host remoto (em `~/.nyxterm`).
- **Editor embutido** (Monaco) para editar arquivos locais e remotos.
- **Workspaces** para separar projetos e contextos.
- **Comando `wsh`** para controlar a janela a partir do terminal.

O que **não** existe no NyxTerm (removido em relação ao Wave): Wave AI, Builder/Tsunami, telemetria, auto-update e qualquer chamada aos servidores do Wave. Nada sai da sua máquina.

## Instalação

Os instaladores ainda não são assinados. Veja [INSTALL.md](INSTALL.md) para baixar um instalador pronto ou compilar a partir do código no macOS, Windows e Linux.

## Desenvolvimento

Veja [BUILD.md](BUILD.md). Resumo:

```sh
task init   # instala dependências
task dev    # roda em modo desenvolvimento (hot reload)
task package  # gera os instaladores em make/
```

## Licença

Apache License 2.0. Veja [LICENSE](LICENSE), [NOTICE](NOTICE) e [ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md).
