# Medição de tokens por funcionalidade

Rodada posterior: [catálogo medido](medicao-catalogo.md), com controle por código. As interfaces e recortes diferem deste estudo; a mudança de percentuais não representa otimização do produto.

Em 19/12/2026, foram comparadas oito funcionalidades: quatro da reconciliação e
quatro de organização. **Não há economia relevante e consistente comprovada nesta
matriz.** A mudança de sprint teve economia pontual de 0,18%; as demais operações
tiveram aumentos. O benefício funcional foi validado. Os ganhos de outros estudos
continuam limitados aos cenários, modelos e versões em que foram medidos.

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

## Reconciliação: resultados finais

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

## Ampliação: criação, rótulos, milestones e sprints

Foi executado um par para cada nova tarefa, com cinco issues, mesmo modelo/esforço
e versão do cliente da reconciliação. O controle usa um adaptador genérico em lote
que recebe conteúdo e metadados explícitos; ele também pode resolver IDs e criar
cartões com os campos declarados, sem regras do Draftus. O outro caminho usa o
`dispatch` de produção de `project_organize`, com núcleo e journal reais e transporte
GitHub em memória. Não se trata de medição de rede ou escrita real no GitHub.

| Função/caminho | Codex manual | Draftus | Resultado de tokens totais |
| --- | ---: | ---: | --- |
| Criar cinco issues completas, vínculos e campos | 54.663 | 55.020 | Aumento de 0,65% |
| Acrescentar rótulo preservando os existentes | 57.822 | 58.148 | Aumento de 0,56% |
| Milestone por arquivo completo + aplicação | 58.028 | 79.030 | Aumento de 36,19% |
| Milestone direto no plano, com correção de chamada | 58.053 | 78.886 | Aumento de 35,89% |
| Mudar sprint no campo nativo, título e corpo | 59.464 | 59.357 | Economia de 0,18% |

Criação inclui objetivo, planejamento, checklists, tipo nativo, rótulo, vínculo e
valores de Status, Priority, Tamanho e Funcionalidade. Os campos e a view Backlog
já existem nas duas rotas; criação de Project e definição de campos/views não são
parte dessa tarefa. Na mudança de sprint, o calendário de duas quinzenas e as views
já existem, e as cinco issues mudam de S1 para S2. Isso não mede planejamento de
calendário do zero. Nos demais cenários, o mesmo plano inicial já existe para ambas
as rotas. Preparar esse estado preexistente não usa modelo e fica fora da medição;
preparar os argumentos pedidos, aplicar e responder ocorre dentro de cada sessão.

O caminho de milestones por arquivo exige duas chamadas: gravar o JSON completo e
aplicar. A configuração compacta já suporta milestones, mas a descrição/schema do
catálogo não apresenta essas propriedades, embora aceite propriedades adicionais.
Um segundo par conferiu o envio direto: a primeira chamada do agente foi rejeitada
por `preserveContent` sem número de issue; a seguinte acrescentou números e concluiu.
O consumo da tentativa rejeitada está incluído. Os dois aumentos de aproximadamente
36% têm causas observadas diferentes: chamada extra de preparação e correção de
argumentos. Não demonstram que o algoritmo de milestone tenha esse custo intrínseco,
nem medem um envio direto bem-sucedido na primeira tentativa. O teste local confirmou
que esse envio sem `preserveContent` funciona; não foi feita outra repetição com modelo.

As dez sessões adicionais consumiram **618.471 tokens da franquia**, sem créditos
extras ou cobrança adicional. Todas atingiram o estado final esperado; uma teve
uma chamada rejeitada e corrigida. Não foram excluídos resultados negativos. A soma
com as 19 sessões anteriores de reconciliação é 1.788.953 tokens; essa soma contabiliza
o gasto dos experimentos e não serve para estimar a economia de um fluxo de usuário.

A suíte passou com 87 testes. Antes das chamadas ao modelo, os contratos de ambas
as rotas foram exercitados nos quatro cenários; em milestones, também no envio
direto. O verificador externo confere conteúdo específico, checklists, tipo, campos,
vínculos nativos, ausência de duplicação, preservação dos recursos fora da tarefa e
data/associação de milestone. Testes deliberadamente retiram cartões/conteúdo e
duplicam issues para confirmar a rejeição. Essa qualidade final não significa que
todas as chamadas intermediárias tenham sido corretas.

Evidências em [operações](evidencias/operacoes-2026-12-19/), com fontes congeladas,
prompts, estado anterior/posterior, chamadas inclusive a rejeitada e notificações
nativas de consumo. Os eventos completos com contexto local ficam apenas em `work/`.
Para auditar sem modelo/rede:

```powershell
node scripts/audit-operations.js
node scripts/audit-operations.js docs/evidencias/operacoes-2026-12-19/direto
```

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
As próximas melhorias candidatas são tornar milestones explícitos no catálogo MCP
e orientar a edição de metadados de um plano gerenciado sem ativar adoção de issues.
Nenhuma foi implementada no produto nesta ampliação, que alterou só testes e
documentação. A diferença abaixo de 1% nas demais tarefas é pequena e tem apenas
um par; não permite ordenar algoritmos por eficiência. A variação de campos entre
repetições reforça essa limitação. Datas/peso, métricas, criação inicial de calendário,
adoção, conflitos e descoberta de issues/Projects continuam sem medição isolada aqui.
Os cenários novos não incluem manutenção e reexecução da própria tarefa nem descoberta
de escopo; o estudo anterior em `fluxo-completo.md` trata de outras condições.

As evidências genéricas ficam em [funções](evidencias/funcoes-2026-12-19/).
`node scripts/audit-features.js` confere estados, classificações e tokens sem modelo
ou rede. `node scripts/benchmark-features.js --run` inicia uma nova medição somente
depois de confirmar a franquia. `--feature=field` limita a uma função.

A ampliação para o catálogo inteiro e a explicação reconferida dos 65,18% estão na
[Matriz de funcionalidades](matriz-funcionalidades.md). Há 25 cenários adicionais
verificados localmente; suas medições novas de tokens permanecem bloqueadas pela
reserva de franquia. Não houve otimização de módulos nem mudança nos percentuais
desta página por causa desses testes funcionais.
