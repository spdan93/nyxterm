# Upstream

O NyxTerm partiu do [Wave Terminal](https://github.com/wavetermdev/waveterm) (Apache 2.0).

| | |
| --- | --- |
| Base do Wave | v0.14.5, commit `9f1c967` |
| Fork com Project Explorer / Git / Dashboard | `spdan93/waveterm`, branch `feature/project-explorer`, commit `08958b3` |

O repositório do NyxTerm não carrega o histórico do Wave: o primeiro commit já contém o código refatorado.

## Trazendo correções do Wave

```sh
git remote add wave https://github.com/wavetermdev/waveterm.git
git fetch wave
git cherry-pick <commit>
```

Cuidado com conflitos nas áreas que mudaram: nomes (`WAVETERM_` virou `NYXTERM_`, `~/.waveterm` virou `~/.nyxterm`), e tudo que envolve Wave AI, Tsunami, telemetria e auto-update, que foi removido.
