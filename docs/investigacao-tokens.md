# Investigação de redução de tokens

Em 17/12/2026, foram comparadas representações equivalentes do fluxo de criação,
alteração e reexecução. A meta de 50% de redução no consumo total do Codex continua
pendente. A comparação local mede o texto de chamadas, respostas e esquemas MCP.
Ela não mede inferência, contexto acumulado, latência ou consumo total do Codex.

## O que as sessões anteriores mostram

Nos quatro pares válidos de 17/12, o Codex manual consumiu 332.994 tokens de
entrada e 3.252 de saída. Com Draftus, foram 328.974 de entrada e 2.027 de saída.
A saída caiu 37,67%, enquanto a entrada caiu 1,21%. O total caiu 1,56%.
Os tokens em cache já integram a entrada. A contagem nativa e os estados estão em
[evidências da conversa](evidencias/conversa-2026-12-17/). O benchmark acumulou
entrada ao longo da sessão, sem atribuição confiável de cada token ao esquema,
às instruções ou ao histórico.

## Mudanças locais

- `common` compartilha tarefas e critérios iguais. As listas são unidas sem duplicação.
- `chains` declara sequências explícitas de dependências, validadas pelo compilador.
- `templates` preenche texto com valores fornecidos em cada issue. Requisitos próprios
  de cada entrega continuam precisando de fatos específicos.
- `response: "compact"` devolve contagens e pendências sem repetir operações e URLs.
- `sourcePath` importa backlog Markdown estruturado dentro da raiz autorizada.
  O catálogo opcional `--source` expõe somente a organização e usa resposta compacta.
  O servidor completo continua disponível para planejamento e métricas.

O formato e exemplos estão em [Uso](uso.md#backlog-já-escrito-em-markdown).
O servidor não gera requisitos, não interpreta conversas livres e não lê arquivos
fora da raiz autorizada. A escolha de usar modelos ou importar texto depende de
conteúdo adequado já disponível.

## Comparação de representações

O script `scripts/measure-payloads.js` executa o núcleo contra GitHub em memória.
As três rotas produziram estados iguais em cada fase, incluindo o registro de
mutações. Os pares comparam Draftus anterior e Draftus atualizado. A contagem usa
`tiktoken` 0.12.0 com `o200k_base`, uma aproximação para o texto JSON serializado.
Inclui o esquema de `project_organize` uma vez, os argumentos e as respostas das
três chamadas. O catálogo de origem tem apenas essa ferramenta. O formato do
esquema anterior foi preservado da evidência de 17/12. Os resultados completos
estão em [contagens](evidencias/investigacao-tokens-2026-12-17/counts.json) e
[trocas e textos](evidencias/investigacao-tokens-2026-12-17/exchanges.json).

| Cenário | Issues | Anterior | Plano compacto | Arquivo | Arquivo e texto comum |
| --- | ---: | ---: | ---: | ---: | ---: |
| Simples, repetitivo | 5 | 2.189 | 1.756 | 683 | 56,32% |
| Simples, repetitivo | 20 | 4.679 | 2.191 | 683 | 60,51% |
| Simples, repetitivo | 50 | 9.659 | 3.061 | 683 | 62,06% |
| Sprints, dependências | 5 | 2.323 | 1.855 | 733 | 55,48% |
| Sprints, dependências | 20 | 5.008 | 2.425 | 733 | 59,49% |
| Sprints, dependências | 50 | 10.378 | 3.565 | 733 | 60,94% |
| Simples, conteúdo variado | 5 | 2.076 | 1.805 | 683 | 57,00% |
| Simples, conteúdo variado | 20 | 4.467 | 2.846 | 683 | 61,39% |
| Simples, conteúdo variado | 50 | 9.249 | 4.928 | 683 | 62,97% |

As três colunas numéricas contam o JSON e o esquema. A última mostra a redução
quando o texto Markdown original também é somado uma vez a cada rota comparada.
Sem esse texto, a redução do arquivo chega a 92,94%. Essa contagem pressupõe que
o arquivo já exista. Criá-lo, reorganizá-lo ou lê-lo pelo agente pode consumir
tokens adicionais. O plano compacto usa modelos onde há repetição comprovada no
cenário sintético. Os números não são uma comparação ponta a ponta com Codex manual.

## Prioridades

1. Usar `--source` quando o backlog já estiver escrito no formato aceito e a tarefa
   for organizar. O agente pode passar o caminho sem reescrever o conteúdo.
2. Usar `response: "compact"` e consultar detalhes apenas quando necessários.
   Pendências permanecem visíveis. A resposta completa continua disponível.
3. Usar `common`, `chains` e `templates` para padrões reais. Modelos aumentam o
   esquema completo e podem perder em backlogs pequenos. As contagens sem arquivo
   estão em `counts.json` sob `organize_only`.
4. Medir o fluxo real em pares equivalentes, incluindo preparação do arquivo,
   execução, manutenção, reexecução e contexto do Codex. Manter a rota manual
   eficiente e registrar falhas. A meta geral exige a matriz de `escopo-mvp.md`.

O Codex também oferece limites de saída por ferramenta e seleção de ferramentas
na configuração MCP. Um limite de truncamento pode esconder pendências, por isso
o resumo do servidor preserva esses avisos. Nenhuma configuração global foi alterada.
O comportamento de carregamento depende da versão e do cliente. Não há prova de
redução total apenas por habilitar busca de ferramentas ou compactação de contexto.

## Reproduzir

Execute `node scripts/measure-payloads.js` redirecionando a saída UTF-8 para um
arquivo JSON. Com Python e `tiktoken` 0.12.0 disponíveis, execute
`python tools/count-payloads.py arquivo.json --output contagens.json`.
O codificador pode baixar seus dados na primeira utilização. As contagens não
incluem chamadas a modelos ou ao GitHub. O teste funcional é `node --test test/*.test.js`.

## Referências

- [Configuração do Codex](https://learn.chatgpt.com/docs/config-file/config-reference)
- [Instruções do Codex](https://learn.chatgpt.com/docs/agent-configuration/agents-md)
- [Skills do Codex](https://learn.chatgpt.com/docs/build-skills)
- [Busca de ferramentas na API](https://developers.openai.com/api/docs/guides/tools-tool-search)
- [Chamadas programáticas na API](https://developers.openai.com/api/docs/guides/tools-programmatic-tool-calling)
- [Cache de prompts](https://developers.openai.com/api/docs/guides/prompt-caching)
- [Resultados estruturados do MCP](https://modelcontextprotocol.io/specification/2025-06-18/server/tools)
- [Codificador tiktoken](https://github.com/openai/tiktoken)
