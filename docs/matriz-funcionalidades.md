# Matriz de funcionalidades e consumo do Draftus

Atualização: a franquia liberou. [Resultados da retomada](medicao-catalogo.md): 29 pares válidos, um cenário sem qualidade equivalente e seis medições absolutas. As seções abaixo preservam o inventário e bloqueio anterior como histórico.

Revisão de 19/12/2026. Inventário do código e das interfaces desta branch, com
160 testes locais aprovados, registrados em `validacao.md`. A ampliação altera somente testes,
instrumentação e documentação; não otimiza as funcionalidades do produto.

## Por que houve 65% de economia e agora há aumentos

Os registros originais do par com 20 issues por sprints foram relidos. As notificações
nativas confirmam 140.148 tokens no controle e 48.801 no Draftus: **65,18% menos**
naquele par. O controle teve seis chamadas, incluindo leitura, verificação, um erro
de fato ausente na t13, reinício e nova aplicação. Draftus teve uma chamada, com
verificação externa após a sessão. As rotas não tinham a mesma sequência de chamadas.
Além do retrabalho, o protocolo colocava leitura/verificação explícitas na rota
manual; a rota Draftus recebia somente a aplicação. O arquivo factual já estava
preparado, e produzir essa configuração não integrou o custo.

A rodada atual usa, em grande parte, cinco issues, IDs/estado conhecidos, controle
eficiente que agrupa operações e verificação externa nas duas rotas. As funcionalidades
pequenas normalmente usam uma chamada em cada caminho. Modelo/contexto do cliente,
versão, tarefa e protocolo também precisam ser considerados. Esses resultados não
isolam uma regressão do algoritmo do produto. O teste antigo comprova o consumo
daquele desenho, não uma taxa de economia geral. A qualidade original foi registrada
como válida; não foi reexecutada retrospectivamente com o código atual.

Os percentuais de aproximadamente 60% a 93% em `investigacao-tokens.md` comparam
representações JSON/Markdown e esquemas. Não contam o contexto total do Codex nem
necessariamente o custo de preparar os arquivos. São uma medida diferente. Não foi
localizada uma medição nativa de 80% de economia total nos registros consultados.

Evidência reconferida: `evidencias/catalogo-2026-12-19/historico-65.json`, incluindo
uso nativo, protocolo original, nomes das chamadas e erro registrado. Nenhum modelo
foi chamado para fazer essa reconferência.

## Funcionalidades com medição isolada existente

As diferenças abaixo são do consumo total nativo nas sessões medidas. Uma amostra
pequena e próxima de zero não comprova economia ou aumento consistente. Cada cenário
tem cinco issues; campos agrega dois pares. Milestones tem dois caminhos diferentes.
Nenhum desses dados é um percentual próprio de cada seção de uma descrição de issue.

| Funcionalidade | Resultado com Draftus | Evidência |
| --- | --- | --- |
| Criar issues com título, corpo, checklists, tipo nativo, rótulo, vínculos e campos | +0,65% | operações, arquivo/creation |
| Acrescentar rótulos preservando existentes | +0,56% | operações, arquivo/labels |
| Criar/associar milestone por arquivo | +36,19%; duas chamadas | operações, arquivo/milestones |
| Criar/associar milestone direto no plano | +35,89%; erro corrigido incluído | operações, direto/milestones |
| Mudar sprint em campo nativo, título e corpo | -0,18%, pontual | operações, arquivo/sprints |
| Vincular issues existentes ao Project | +0,26% | funções, série 3/link |
| Preencher prioridade e tamanho | +5,39%; +10,50% e +0,28% por par | funções, séries 3 e 4/field |
| Adicionar dependências nativas | +0,38% | funções, série 3/dependency |
| Criar tabela e Kanban | +0,07% | funções, série 3/view |

As oito funcionalidades não incluem uma medição isolada de todos os comportamentos
abaixo. Os dados estão em `medicao-por-funcao.md`, `evidencias/funcoes-2026-12-19/`
e `evidencias/operacoes-2026-12-19/`. Não houve novo consumo de benchmark nesta ampliação.

## Catálogo ampliado: 25 cenários funcionais

Todos os cenários abaixo passaram no teste do produto e no servidor de medição.
O transporte GitHub é em memória: não equivalem a novas escritas reais em GitHub.
Nos 19 cenários comparáveis de organização, os adaptadores de controle também foram
exercitados localmente com conteúdo expandido preparado apenas para os testes.
No benchmark, esse conteúdo não é entregue ao controle: o agente precisa gerar
seu código e conteúdo dentro da sessão. Esses testes locais não usam modelo.

**Todos os consumos de tokens novos estão pendentes.** `local.json` registra
operações simuladas, bytes e tempo local como diagnóstico, com `codexTokens: null`.
Nenhuma dessas contagens substitui a medição do Codex.

| Caso | Funcionalidade e conferência principal | Medição futura |
| --- | --- | --- |
| init | Configuração por finalidade criada localmente, sem escrita remota | Consumo absoluto do agente |
| add | Acrescentar fatos/aceite à configuração | Consumo absoluto do agente |
| plan | Compilar arquivo em plano íntegro e revisável via project_plan | Consumo absoluto do agente |
| show | Consultar resumo de plano existente | Consumo absoluto do agente |
| options | Consultar os três perfis, padrões e modos de tipo | Consumo absoluto do agente |
| help | Descobrir comandos e flags reais | Consumo absoluto do agente |
| kanban | Project novo, cinco issues, campos, board e agrupamento por funcionalidade | Par controle/Draftus |
| sprintProfile | Project novo, calendário, issues e quatro views por sprints | Par controle/Draftus |
| typeLabels | Tipos por rótulos type:* e uso de Labels nas views | Par controle/Draftus |
| datesWeight | Criar/aplicar peso, incluindo zero, início e entrega explícitos | Par controle/Draftus |
| calendarCreate | Criar iteração sem reescrever conteúdo das issues | Par controle/Draftus |
| calendarExtend | Ampliar calendário mantendo os períodos e IDs anteriores | Par controle/Draftus |
| customRules | Mapeamentos próprios de impacto/esforço e overrides | Par controle/Draftus |
| customFields | Nomes locais de campos e status de fluxo próprios | Par controle/Draftus |
| multipleRepos | Dois repositórios do mesmo owner em um Project, sem duplicação | Par controle/Draftus |
| adoption | Adotar por número preservando conteúdo, identidade e estado | Par controle/Draftus |
| update | Editar título/aceite de issue gerenciada preservando as outras | Par controle/Draftus |
| repeat | Reaplicar sem mudanças: zero escrita | Par controle/Draftus |
| preview | Exibir as duas operações esperadas sem escrita remota | Par controle/Draftus |
| recreate | Recriar Project removido reutilizando as issues existentes | Par controle/Draftus |
| markdown | Importar fonte estruturada já existente e criar recursos nativos | Par controle/Draftus |
| templates | Expandir common/templates/chains, resolver URLs e dependências | Par controle/Draftus |
| nativePriority | Preencher campo nativo preservando outro campo global da issue | Par controle/Draftus |
| roadmap | Criar layout, campos e datas, mantendo aviso de configuração avançada | Par controle/Draftus |
| metrics | Throughput, ciclo, lead, WIP/idade e cobertura, sem escrita | Par controle/Draftus |

Os seis primeiros são comandos locais específicos do produto. A primeira medição
será de consumo absoluto, sem inventar um percentual de economia contra a geração
manual de um artefato interno idêntico. Seus custos também precisam entrar quando
forem usados em um fluxo completo. O menu humano não tem uma comparação independente
de tokens do agente: `configure` foi exercitado em terminal interativo, mudando para
tipos por rótulos e preservando as cinco issues da configuração. Evidência em `menu.json`.

## Interfaces, proteção e limites que completam o inventário

| Recurso | Verificação e limite da conclusão |
| --- | --- |
| CLI organize, apply e preview | Compilação/aplicação/prévia compartilham núcleo; parsing e exigência de --yes têm testes próprios. Novos cenários remotos usam dispatch MCP e núcleo com API simulada, não o processo CLI contra GitHub real. |
| CLI reconcile e MCP project_reconcile | Vínculos, campos, dependências e views já medidos; opções inválidas, número compartilhado, datas/iteração/peso e idempotência têm testes. |
| MCP project_plan, project_organize e project_metrics | Roteamento real exercitado; cada cenário expõe somente o comando pertinente no servidor de teste. |
| Catálogo MCP completo e --source | Listagem, origem Markdown, caminhos autorizados e resposta compacta têm testes. O catálogo reduzido continua sendo alternativa de uso, não garantia de economia. |
| ConfigPath, planId e changes | Planos locais, mudanças por chave, common para novas issues, templates e cadeias têm testes existentes e os novos cenários. Não medem descoberta da especificação em conversa livre. |
| Resposta compacta e completa | Testes mantêm pendências e contagens; contagens de tamanho de saída não equivalem a tokens totais. |
| Cópia de template | Novo teste confere copyProjectV2, includeDraftIssues=false, README e cópia privada. É teste de contrato com resposta simulada: não prova uma cópia real completa nem preservação efetiva de todos os workflows. Tokens isolados ainda não medidos. |
| Views personalizadas por preset/nome/filtro | Testes do compilador e da adaptação local conferem definições; divergências de views humanas são reportadas. Não há medição isolada de cada preset ou parâmetro. |
| Desalocar sprint, milestone null e dados sem agendamento | Calendário/compilação e aplicação têm cobertura de estados específicos; não existe amostra isolada de tokens de cada remoção. |
| Antiduplicação e adoção | Marcadores, número explícito, prefixo semântico, issue fechada e cartões duplicados têm testes. Adoção em lote tem novo cenário; conflitos detectados não autorizam merge/fechamento/exclusão de issues. |
| Preservar estado humano | Testes preservam estado e conteúdo, adotam fechada em Done e relatam cartão Done com issue aberta. Não há fechamento implícito de issue. |
| Conflito/baseline e journal | Testes rejeitam sobrescrita sem baseline, conta errada, mudanças humanas e mutação incerta; nova verificação positiva de retomada após confirmação. Sem transação distribuída. |
| Lock e concorrência | Novo teste rejeita segunda execução e confirma liberação do lock. Não remove locks de outra execução. |
| Autenticação, host e transporte | Testes de host/redirect, erro sem segredos, REST paginado e erros GraphQL. Acesso real anterior é evidência separada em validacao.md; não se executou novo login/SSO nem alteração de permissões. |
| Owner pessoal/organização e repositórios | O contrato aceita owner explícito e múltiplos repositórios desse owner; integrações reais pessoal/organização estão registradas antes desta rodada. Owners diferentes exigem configurações separadas. |
| Roadmap avançado | API usada não seleciona campos de início/alvo e marcadores. O cenário exige mostrar essa pendência. Não foi simulado como implementado. |
| Workflows e sub-issues | Não há criação/edição de workflows ou sub-issues no produto; não são funcionalidades implementadas para medir. Templates podem preservar configurações existentes com os limites documentados. |
| Instalação/distribuição | Execução local e instalação offline têm registros anteriores. Instalação global, licença definitiva, release e publicação não foram realizadas por esta ampliação. |

As verificações de infraestrutura não têm um percentual próprio de economia; o
custo aparece nas sessões em que forem necessárias. A matriz cobre funcionalidades
e caminhos representativos, não prova todas as combinações, contas, volumes,
históricos ou falhas possíveis. As linhas sem medição isolada permanecem explícitas.

## Bloqueio da medição e retomada

A consulta inicial encontrou janela de cinco horas em 89% e semanal em 44%, com uso
normal permitido e sem créditos adicionais. O benchmark exige ambas abaixo de 85%.
O runner ampliado foi acionado para metrics e parou antes de iniciar sessão de
modelo, confirmando o bloqueio preventivo. Não se trata de falha de conexão ou
recusa do serviço. Evidência em `token-status.json`; nenhum controle foi alterado.

Listar os casos e repetir verificações sem modelo:

```powershell
node scripts/benchmark-catalogue.js --list
node scripts/check-catalogue.js --out work/catalogue-local.json
node --test test/*.test.js
```

Após a franquia voltar à condição exigida, medir um caso por vez:

```powershell
node scripts/benchmark-catalogue.js --feature=metrics --run
```

O runner preserva consumo nativo, chamadas, erros e estado final no diretório work.
Uma amostra inválida interrompe a execução para diagnóstico. Sem --feature, são
seis sessões absolutas e 19 pares, ou 44 sessões planejadas; não foram executadas.
Isso é um diagnóstico de um par por função, não a matriz de aceite de cinco pares.
Cada rota parte de configuração factual já salva e igualmente disponível. Preparar
essa configuração e descobrir o escopo antes da sessão estão fora desse recorte;
gerar argumentos/código, aplicar e corrigir chamadas estão dentro. O plano completo
da conversa, manutenção e reexecução continua sendo uma comparação complementar.

Os adaptadores novo manual/produto foram verificados localmente. O comportamento
do modelo nesses casos ainda não foi observado; preparação do runner não é evidência
de economia. Primeiro completar as medições disponíveis; depois decidir melhorias
por funcionalidade, conforme a orientação de Pedro.
