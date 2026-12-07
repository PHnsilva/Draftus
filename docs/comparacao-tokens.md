# Draftus: comparação auditável de tokens

Atualizado em 07/12/2026. **Draftus economizou tokens em alguns testes, mas não de forma consistente em todas as execuções.** O controle com gpt-6.2-sol mediu 23,30% de economia em dois pares de 20 issues, sem erros. Com Luna, o resultado foi menor ou misto. Não há evidência de redução garantida para qualquer tarefa.

## Comparações atuais

Totais das repetições de cada linha. Esforço medium e Codex CLI 0.174.0. Cada comparação usa o mesmo modelo, fatos, estado inicial e critérios nas duas rotas. Não calculamos uma média entre modelos ou versões do adaptador.

| Modelo | Issues/perfil | Pares | Sem Draftus | Com Draftus | Redução agregada |
| --- | --- | --- | --- | --- | --- |
| gpt-6.2-sol | 20 / sprints | 2 | 288.137 | 221.012 | 23,30% |
| gpt-6-luna | 20 / sprints | 3 | 387.742 | 381.826 | 1,53% |
| gpt-6-luna | 50 / kanban | 3 | 614.781 | 584.199 | 4,97% |

No controle Sol, ambos os pares passaram sem correções. Na série Luna de 20 issues, os três pares também passaram sem correções. Em 50 issues com Luna, o agregado de 4,97% esconde dois aumentos individuais: 27,76% e 20,51%. Um deles misturou importação genérica com o organizador e precisou reiniciar; esse custo foi incluído. Outro gastou mais mesmo passando sem erro reportado. Portanto, evitar retrabalho pode ajudar, mas não explica sozinho toda a variação.

## Pares individuais das comparações atuais

Percentual positivo é redução; negativo é aumento de tokens com Draftus.

| Série/modelo | Issues/par | Sem Draftus | Com Draftus | Redução |
| --- | --- | --- | --- | --- |
| Controle Sol/gpt-6.2-sol | 20/1 | 143.988 | 112.544 | 21,84% |
| Controle Sol/gpt-6.2-sol | 20/2 | 144.149 | 108.468 | 24,75% |
| Série 2/gpt-6-luna | 20/1 | 129.205 | 127.336 | 1,45% |
| Série 2/gpt-6-luna | 20/2 | 129.319 | 127.191 | 1,65% |
| Série 2/gpt-6-luna | 20/3 | 129.218 | 127.299 | 1,49% |
| Série 3/gpt-6-luna | 50/1 | 253.750 | 132.759 | 47,68% |
| Série 3/gpt-6-luna | 50/2 | 225.750 | 288.412 | -27,76% |
| Série 3/gpt-6-luna | 50/3 | 135.281 | 163.028 | -20,51% |

## Método

O cenário é criação inicial de Issues e Projects em um GitHub simulado, com os fatos já preparados. O núcleo real compile/sync do produto foi executado por um MCP de benchmark. Não medimos o transporte GitHub de produção, sua autorização ou o fluxo completo de preparar os fatos e fazer manutenção.

A rota sem Draftus recebeu um padrão conciso e reutilizável e um importador genérico em lote. Ele resolve IDs/referências e não gera Markdown nem aplica metodologia. O cliente permite agrupar chamadas e montar payloads programaticamente; não forçamos uma chamada por issue, repetição de cada ID ou escrita manual de cada corpo. A rota com Draftus tinha a mesma interface e também project_organize.

Usamos sessões independentes, ordem alternada e protocolos congelados antes de cada série, com hashes das fontes e entradas. Todos os custos de texto/código gerado, schemas, retornos, erros e correções reportados na sessão foram contados. O trabalho do chat controlador para construir o runner não foi atribuído artificialmente a nenhuma rota.

Um verificador externo ao modelo releu o estado final e conferiu títulos, fatos, checklists sem itens extras, tipos, rótulos, Status, prioridade, tamanho, funcionalidades, calendário/períodos, dependências/URLs, campos, layouts, filtros e agrupamentos. Não usamos outro modelo julgador. A auditoria também verificou que as sessões não executaram comandos de shell nem chamaram ferramentas externas ao fixture.

O controle Sol foi planejado separadamente, com dois pares, depois de o catálogo model/list confirmar gpt-6.2-sol como padrão disponível e medium como esforço suportado. Não se deve atribuir diferenças entre as séries exclusivamente ao modelo, porque os cenários e a interface de teste também variaram.

## Evolução do adaptador e resultados preservados

Na série 1, três pares de 5 issues mediram 34,66% de redução agregada, incluindo correções. Um par de 20 issues passou e outro ficou inválido; o limite preventivo de franquia interrompeu o restante. O piloto exploratório separado mediu 31,37%. Esses dados estão preservados em comparacao-mcp e no relatório da série 1.

Antes da série 2, tipamos os agrupamentos e permitimos atualizar views existentes no importador genérico. Os três pares de 20 passaram. Em 50 issues, um par passou e dois ficaram inválidos: um deixou uma view extra e outro manteve tipo incorreto no texto de uma issue. Nenhum percentual foi aceito para esses pares ou para a série incompleta em qualidade.

Antes da série 3, acrescentamos diagnósticos com chave/valor e reinício do fixture com preservação da tentativa anterior, igualmente disponíveis nas duas rotas. Repetimos os três pares inteiros de 50 issues, inclusive o controle que já passara; mantivemos os critérios e o verificador. Todos os pares passaram. Reinícios e correções integram seus tokens; snapshots anteriores ficam em attempts.jsonl. O controle Sol usou essa mesma versão da interface.

Durante a série 3, a pedido de Pedro, o chat e os metadados do repositório foram renomeados para Draftus. O diretório, fontes, regras e fatos congelados permaneceram iguais; o evento está registrado na pasta da série. O controle Sol iniciou depois dessa renomeação.

| Série | Modelo/issues | Pares válidos/previstos | Sem Draftus, todos executados | Com Draftus, todos executados | Redução se série válida |
| --- | --- | --- | --- | --- | --- |
| Série 1 | gpt-6-luna/5 | 3/3 | 560.822 | 366.436 | 34,66% |
| Série 1 | gpt-6-luna/20 | 1/3 | 402.712 | 253.941 | Inválido/incompleto |
| Série 2 | gpt-6-luna/20 | 3/3 | 387.742 | 381.826 | 1,53% |
| Série 2 | gpt-6-luna/50 | 1/3 | 685.146 | 400.581 | Inválido/incompleto |
| Série 3 | gpt-6-luna/50 | 3/3 | 614.781 | 584.199 | 4,97% |
| Controle Sol | gpt-6.2-sol/20 | 2/2 | 288.137 | 221.012 | 23,30% |
| Série 1 | gpt-6-luna/50 | 0/3 | Não executado | Não executado | Sem medição |

Os totais históricos incluem os consumos dos pares inválidos, sem convertê-los em ganho. Foram medidos 5.447.721 tokens nestas séries MCP, incluindo piloto e falhas. Nenhum resultado desfavorável foi apagado. A série 1 foi interrompida na reserva preventiva de 85%; as séries posteriores retomaram com franquia disponível e sem créditos adicionais.

## Contagem sem dupla soma

As métricas são eventos nativos turn.completed.usage, não estimativas por caracteres. Total = input_tokens + output_tokens. Cache já integra a entrada; raciocínio já integra a saída e não foi somado novamente. Contagem de tokens não é economia de dinheiro nem uma estimativa de cota ponderada por cache. As relações entre essas parcelas são descritas nas fontes oficiais de [raciocínio](https://developers.openai.com/api/docs/guides/reasoning) e [cache](https://developers.openai.com/api/docs/guides/prompt-caching).

| Série/issues/par/rota | Entrada | Cache na entrada | Saída | Raciocínio na saída |
| --- | --- | --- | --- | --- |
| Controle Sol/20/1/tool | 112.335 | 89.856 | 209 | 0 |
| Controle Sol/20/1/manual | 142.966 | 119.936 | 1.022 | 0 |
| Controle Sol/20/2/manual | 143.062 | 119.936 | 1.087 | 0 |
| Controle Sol/20/2/tool | 108.290 | 88.064 | 178 | 0 |
| Série 2/20/1/manual | 128.165 | 107.264 | 1.040 | 168 |
| Série 2/20/1/tool | 127.057 | 99.840 | 279 | 19 |
| Série 2/20/2/tool | 126.955 | 99.712 | 236 | 42 |
| Série 2/20/2/manual | 128.253 | 100.352 | 1.066 | 160 |
| Série 2/20/3/manual | 128.175 | 107.264 | 1.043 | 125 |
| Série 2/20/3/tool | 127.036 | 99.840 | 263 | 33 |
| Série 3/50/1/manual | 252.347 | 221.056 | 1.403 | 121 |
| Série 3/50/1/tool | 132.513 | 103.040 | 246 | 20 |
| Série 3/50/2/tool | 286.614 | 254.464 | 1.798 | 412 |
| Série 3/50/2/manual | 224.246 | 182.784 | 1.504 | 304 |
| Série 3/50/3/manual | 134.462 | 111.488 | 819 | 190 |
| Série 3/50/3/tool | 162.694 | 132.736 | 334 | 87 |

## Recalcular sem IA ou rede

Cada diretório em docs/evidencias contém a matriz planejada, inputs, protocolos, hashes/fontes congeladas, eventos JSONL, chamadas MCP, estados finais e auditorias. As fontes em base64 são somente conferidas por hash e não são executadas. Os fixtures são genéricos, sem credenciais ou conteúdo corporativo.

```powershell
node scripts/report-comparison.js
node scripts/report-tokens.js
node scripts/audit-comparison.js docs/evidencias/comparacao-mcp-sol/sprints-20 - docs/evidencias/comparacao-mcp-sol/fontes-congeladas.json
```

## Limites e conclusão

Há economia observada no recorte medido, especialmente no controle Sol, e há contraexemplos de aumento com Luna. As amostras são pequenas, não aleatórias; tamanho e perfil variam juntos. Não fornecem uma garantia estatística para novos projetos, outros modelos, manutenção, preparação dos fatos ou a API real. A integração real no Project 13 foi validada funcionalmente antes; não é a fonte destes percentuais. O requisito original de 50% continua sem aceite. O próximo passo técnico é tornar o uso pelo agente mais consistente e repetir o fluxo real completo antes de fazer promessa geral de economia.
