# Medição de tokens por funcionalidade

Em 19/12/2026, foram comparadas quatro funcionalidades isoladas da reconciliação.
**Nenhuma demonstrou redução total de tokens nos pares finais.** A hipótese de
economia geral continua sem comprovação. O benefício funcional foi validado.

## Método

Cada cenário começa com cinco issues existentes e os mesmos fatos, IDs e opções
disponíveis nas duas rotas. O Codex manual pode agrupar operações GitHub em lote.
A outra rota chama o `project_reconcile` do produto. A preparação dos argumentos,
as chamadas, respostas, correções e conclusão estão incluídas no consumo nativo
do Codex. O GitHub é simulado em memória nas medições. A ferramenta não usa IA interna.

Modelo gpt-6-luna, esforço medium, Codex CLI 0.179.0-alpha.5.1. Ordem alternada
entre funcionalidades. Campos teve um segundo par com a ordem invertida e o mesmo
código. Não houve desconto de cache nem soma duplicada de raciocínio. Os cenários
preexistentes são preparados deterministicamente, sem tokens de modelo. Descoberta
de escopo e auditoria anterior da conta não estão incluídas.

## Resultados finais

| Função | Pares | Codex manual | Draftus | Aumento com Draftus |
| --- | ---: | ---: | ---: | ---: |
| Vínculos de cinco issues | 1 | 52.901 | 53.039 | 0,26% |
| Priority e tamanho em cinco cartões | 2 | 106.570 | 112.310 | 5,39% |
| Quatro dependências nativas | 1 | 53.296 | 53.500 | 0,38% |
| Tabela e Kanban | 1 | 53.304 | 53.341 | 0,07% |

Campos gastou 58.872 tokens na primeira execução Draftus e 53.438 na repetição.
O controle gastou 53.279 e 53.291, respectivamente. O aumento caiu de 10,50% para
0,28% sem mudança de código. Portanto, o maior aumento dessa função não pode ser
atribuído somente ao algoritmo de preenchimento. Os tokens de entrada dominam as
amostras. O resultado é do cliente completo, incluindo o contexto que ele injeta.

Todas as amostras finais usaram uma chamada MCP em cada rota e passaram no verificador
externo. O verificador confere o efeito pedido, preservação de conteúdo e metadados
das issues, campos não solicitados, identidade dos cartões e ausência de duplicações
ou operações de outras funcionalidades. Trata-se de diagnóstico com amostra pequena,
sem aceite estatístico ou garantia para outros volumes, modelos e contextos.

## Melhorias aplicadas e tentativas anteriores

A reconciliação foi incorporada à CLI e ao MCP. Ela preserva as issues originais,
aplica somente recursos declarados e rejeita issues já marcadas como duplicadas.
A entrada aceita números e valores compartilhados. Os parâmetros de uso frequente
ficam no nível principal da chamada, reduzindo erros de organização dos argumentos.

O contrato inicial do controle aceitou valores malformados de campo e depois um
corpo de dependência serializado como texto. O verificador rejeitou essas amostras.
O adaptador foi tipado e validado nos quatro cenários antes de novas chamadas ao modelo.
O contrato intermediário do produto também gerou chamadas rejeitadas por parâmetros
no nível errado. As correções foram contadas. A versão final completou os quatro
cenários sem essas tentativas extras. Essa melhoria de confiabilidade não demonstrou
economia total contra o controle eficiente.

As quatro séries consumiram **1.170.482 tokens da franquia**, incluindo séries
anteriores e duas amostras inválidas. As 19 amostras, das quais 17 foram funcionalmente
válidas, permanecem registradas. Nenhuma cobrança adicional foi ativada. Não se
continuou repetindo a matriz após os resultados finais negativos.

## Validação real pela interface do produto

O servidor MCP stdio do Draftus reexecutou a reconciliação dos 125 vínculos reais
em 22 Projects. Retornou zero mutações, preservando os vínculos já reparados.
A CLI também vinculou a issue de acompanhamento #17 ao Project pessoal do Draftus
e preencheu o Status solicitado, com duas ações.

A correção inicial dos 125 vínculos havia sido executada pelo script de manutenção
que usava a biblioteca interna. A reexecução real pelo produto confirma integração
e idempotência, sem medir retrospectivamente os tokens da correção inicial.
Os detalhes pessoais e corporativos continuam em `work/repair-current/`.

## Continuidade

A prioridade de investigação é o contexto necessário para manutenção, com controle
das diferenças introduzidas pelo cliente. Compactar dados e remover chamadas erradas
melhorou a interface, mas não resolveu o consumo total neste teste. Uma nova rodada
com modelo deve ter uma hipótese verificável antes de ampliar a matriz.
Criação de conteúdo, rótulos, milestones, sprints, datas e métricas ainda não foram
medidos isoladamente por esse protocolo. Seus testes funcionais e medições anteriores
não devem ser apresentados como uma medição isolada atual.

As evidências genéricas ficam em [funções](evidencias/funcoes-2026-12-19/).
`node scripts/audit-features.js` confere estados, classificações e tokens sem modelo
ou rede. `node scripts/benchmark-features.js --run` inicia uma nova medição somente
depois de confirmar a franquia. `--feature=field` limita a uma função.
