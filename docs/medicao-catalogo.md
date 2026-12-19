# Tokens por funcionalidade: medição retomada

Medição em 19/12/2026, sem otimizações do produto. Codex gpt-6-luna/medium, mesma versão de CLI por par. Cada cenário usa cinco issues e transporte GitHub em memória; a cópia de template usa os métodos reais do SDK GitHub sobre GraphQL emulado. Não foram feitas novas escritas reais em Projects.

A configuração factual já existe e está disponível às duas rotas. Gerar essa configuração, extrair fatos da conversa e preparar o escopo ficam fora deste recorte. Argumentos, código, ferramentas, correções e resposta entram no uso nativo. Controle genérico permite agrupar todas as operações em JavaScript; não recebe o compilador nem o conteúdo expandido do Draftus. O agente escolhe quantas chamadas fazer.

## Resultados dos pares válidos

Um par por cenário, sem garantia estatística ou aceite da meta geral. Variações pequenas não demonstram diferença consistente.

| Funcionalidade | Codex sozinho | Draftus | Resultado |
| --- | ---: | ---: | --- |
| Markdown e organização | 276.806 | 53.543 | Economia 80,66% |
| Roadmap e datas | 285.295 | 59.417 | Economia 79,17% |
| Campos/status personalizados | 227.441 | 53.517 | Economia 76,47% |
| Project por sprints novo | 286.414 | 72.458 | Economia 74,70% |
| Cópia de template emulada | 205.021 | 55.881 | Economia 72,74% |
| Recriar Project | 180.053 | 55.778 | Economia 69,02% |
| Tipos por rótulos | 159.298 | 53.602 | Economia 66,35% |
| Project Kanban novo | 141.230 | 53.364 | Economia 62,21% |
| Múltiplos repositórios | 140.617 | 53.608 | Economia 61,88% |
| Adoção de issues | 124.489 | 56.274 | Economia 54,80% |
| Criação completa em Project pronto | 165.518 | 81.651 | Economia 50,67% |
| Regras próprias | 82.433 | 58.801 | Economia 28,67% |
| Métricas de fluxo | 81.093 | 57.896 | Economia 28,61% |
| Dependências nativas | 81.596 | 58.715 | Economia 28,04% |
| Views personalizadas | 79.691 | 59.040 | Economia 25,91% |
| Rótulos | 64.267 | 58.950 | Economia 8,27% |
| Prioridade e tamanho | 59.193 | 58.214 | Economia 1,65% |
| Tabela e Kanban | 59.067 | 58.215 | Economia 1,44% |
| Mudar sprint | 61.779 | 60.940 | Economia 1,36% |
| Desalocar sprint/milestone | 61.921 | 61.367 | Economia 0,89% |
| Reexecução | 59.089 | 58.612 | Economia 0,81% |
| Priority nativo | 59.114 | 58.953 | Economia 0,27% |
| Prévia | 58.606 | 58.673 | Aumento 0,11% |
| Milestones com configuração salva | 58.789 | 58.906 | Aumento 0,20% |
| Ampliar calendário | 64.246 | 64.463 | Aumento 0,34% |
| Common/templates/chains | 80.468 | 92.812 | Aumento 15,34% |
| Editar conteúdo | 78.894 | 99.058 | Aumento 25,56% |
| Datas e peso | 79.790 | 100.738 | Aumento 26,25% |
| Criar calendário | 78.756 | 131.012 | Aumento 66,35% |

## Falha de qualidade

Vínculos existentes: o controle concluiu com 58.190 tokens; Draftus consumiu 124.328 e o estado final continha operação fora da tarefa. Não há percentual comparável: a rota Draftus falhou na preservação exigida. O núcleo passa nos testes; a chamada feita pelo agente extrapolou o pedido. Evidência em série 7/linkExisting. Nenhuma melhoria foi aplicada para esconder essa falha.

## Comandos locais: consumo absoluto

Estes comandos específicos do produto não têm percentual comparativo contra o formato interno do próprio Draftus. Foram invocados por adaptador MCP de benchmark; isso não mede instalação global ou uso da CLI diretamente pelo terminal do agente.

| Comando | Tokens |
| --- | ---: |
| init | 123.664 |
| add | 51.174 |
| plan | 52.537 |
| show | 52.568 |
| options | 52.465 |
| help | 52.731 |

## Integridade, custos e limites

Foram preservadas **80 amostras**, 70 válidas e 10 rejeitadas pelo protocolo de sua série, com **8.097.977 tokens nativos conhecidos**. Isso inclui tentativas, erros e correções de teste. Uma tentativa labels/manual interrompida pela energia não tem evento de consumo recuperável; seu custo é desconhecido e não foi somado como zero. O total conhecido não é um total exaustivo dessa interrupção. Uso pela franquia verificada, sem créditos extras ou cobrança adicional ativada.

Tokens = entrada + saída. Cache já integra a entrada; raciocínio já integra a saída. Não somar novamente nem descontar. A soma do experimento não é uma taxa de economia. Há 29 pares válidos, um cenário sem qualidade equivalente e seis consumos absolutos. Não se declara a meta geral de 50% atingida.

As séries 1 e 2 expuseram comparação incorreta de propriedades undefined após JSON e formatos/convenções insuficientemente explícitos. A série 3 revelou opções de campos aceitas malformadas pelo adaptador manual; o contrato foi explicitado e validado antes das escritas. A série 4 teve rejeições de padronização e um oráculo de Roadmap que exigia repetir o aviso no último retorno: avisos já vistos na conversa não devem ser tratados como ocultos. A série 5 refez os três cenários com esses critérios esclarecidos, preservando toda a despesa anterior. A série 6 foi interrompida pela energia; a série 7 retoma o restante. Nenhuma alteração no núcleo ou MCP de produção foi feita durante essas medições.

Edição de conteúdo e rótulos pareiam amostras entre séries, com modelo/esforço/CLI, fatos e estado inicial conferidos iguais. A pausa e o contexto temporal ainda podem introduzir variação; não atribuir o percentual apenas ao algoritmo.

## Por que os percentuais mudam

Os testes antigos atômicos usavam um executor estruturado de lote pronto; os novos usam código genérico do agente. Os dois permitem agrupamento, mas não são a mesma interface. O número de chamadas e as decisões do agente dominam vários resultados: tarefas com uma chamada em cada rota frequentemente ficam próximas; tarefas com várias chamadas do controle e uma chamada Draftus exibem ganhos altos. Não foi demonstrado que uma função tenha uma taxa intrínseca de economia.

Os ganhos de 60% a 80% são reais nos pares identificados, incluindo erros quando ocorreram. Não se aplicam automaticamente à conversa inteira, à preparação da configuração, a outros modelos ou a uma rota manual que escolha um agrupamento mais eficiente. Os resultados antigos, inclusive negativos, continuam em medicao-por-funcao.md.

## Evidências e reprodução

Fontes congeladas por hash, prompts, estado anterior/posterior, chamadas, notificações nativas, avisos e correções ficam em evidencias/catalogo-medido-2026-12-19/. Eventos completos com contexto local ficam em work.

~~~powershell
node scripts/audit-catalogue.js
node --test test/*.test.js
~~~

A auditoria não usa modelo ou rede e também confere opções de campos, identidade nativa, preservação de metadados e views existentes. Workflows próprios e sub-issues não são implementados. Campos avançados do Roadmap continuam exigindo interface/template; a cópia emulada não prova preservação real de workflows na plataforma. Instalação, autenticação e cenários de infraestrutura não receberam percentuais artificiais.
