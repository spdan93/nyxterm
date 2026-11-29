# Contribuindo com o NyxTerm

O NyxTerm é mantido pela Nodyx para uso do time. Para propor mudanças:

1. Crie uma branch a partir de `main` (`feature/...`, `fix/...`).
2. Siga o setup de [BUILD.md](BUILD.md) e teste com `task dev`.
3. Antes de abrir o PR, rode:
   ```sh
   go vet ./pkg/... ./cmd/...
   npx tsc --noEmit -p tsconfig.json
   npx vitest run
   go test ./pkg/...
   ```
4. Abra um Pull Request descrevendo o que mudou e como testar.

## Convenções

- As regras de código (Go, TypeScript, Jotai, Tailwind, comentários) estão em [.kilocode/rules/rules.md](.kilocode/rules/rules.md).
- Tipos e clientes RPC são gerados: depois de mexer em `pkg/wshrpc/wshrpctypes.go`, rode `task generate`. Não edite `frontend/types/gotypes.d.ts` nem `frontend/app/store/wshclientapi.ts` à mão.
- Arquivos novos levam o cabeçalho `// Copyright 2026, Nodyx` e `// SPDX-License-Identifier: Apache-2.0`. Arquivos herdados do Wave mantêm o copyright original da Command Line Inc.

## Código herdado do Wave

O NyxTerm é baseado no Wave Terminal (Apache 2.0). Veja [UPSTREAM.md](UPSTREAM.md) para saber de qual versão partimos e como trazer correções de lá.
