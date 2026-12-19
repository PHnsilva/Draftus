# Evidências de operações isoladas

Dez sessões Codex reais, modelo gpt-6-luna/medium, transporte GitHub simulado,
mesmos fatos/estado em cada par. Dados inteiramente sintéticos.

- `arquivo/`: criação completa de cinco issues com vínculos e campos; adição de
  rótulo; milestone usando arquivo completo e aplicação; realocação de sprint.
  Oito sessões, todas com qualidade final válida, 481.532 tokens, nenhuma chamada
  rejeitada. O nome da série identifica o caminho usado para milestones.
- `direto/`: milestone atualizado diretamente por `changes`. Duas sessões,
  136.939 tokens. A rota Draftus teve uma chamada rejeitada por `preserveContent`
  sem número, seguida de correção e sucesso. Essa falha está incluída nos tokens.

Cada série preserva protocolo, resultados, resumo, fontes por hash e, para cada
sessão, prompt, entrada, estados e notificações nativas de consumo. `tool-calls.json`
contém também a chamada rejeitada; `calls.json` é o registro do servidor após
operações bem-sucedidas. Credenciais e contexto pessoal completo não são publicados.

Auditoria local, sem modelo ou rede:

```powershell
node scripts/audit-operations.js
node scripts/audit-operations.js docs/evidencias/operacoes-2026-12-19/direto
```

Totais: dez estados finais válidos, uma chamada rejeitada/corrigida, 618.471 tokens.
Resultados e limitações em `docs/medicao-por-funcao.md`. Não agregar percentuais de
caminhos diferentes nem interpretar o total gasto no experimento como economia.
