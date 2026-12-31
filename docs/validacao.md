# Validação e continuidade

## Plano nativo para Dodocx

O descritor de `handoff-preview --result` aponta para o plano nativo separado da
configuração. A integração foi reproduzida com Dodocx `903c9bf` e entrada r2
em pasta temporária. `sync-prepare` aceitou o plano com revisão r2 e estado
pendente. O teste integrado sintético pode ser executado com `DODOCX_DIR`
apontando para uma cópia local do Dodocx. Nenhum recurso remoto foi alterado.

## Passagem com Kanban e adoção

A prévia MyTools seleciona Kanban e Backlog por padrão. O perfil simples permanece
opcional. Marcos e estimativas só são associados quando declarados. Testes locais
cobrem adoção por número, vínculos por ID, preservação de conteúdo e reexecução.
Uma consulta real somente leitura confirmou que a passagem de validação produz
12 itens e não propõe recriar nem vincular novamente os itens já associados.
Nenhum recurso remoto foi modificado nessa consulta.
O contrato opcional de milestones da passagem foi validado com dados sintéticos e
com uma entrada local de 4 marcos sem datas e 12 vínculos. A entrada foi apenas lida.
A prévia com marcos existentes selecionados por número não propôs criar issues,
cartões, vínculos de repositório ou marcos. Foram avisadas quatro divergências de
metadados dos marcos. A associação proposta requer revisão humana.
`node --test test/*.test.js` aprovou 235 testes, sem falhas ou skips.

## Sincronização em novos Projects pessoais

A criação normal e a cópia opcional permanecem disponíveis. A API utilizada não
confirma o toggle Sync with issue status. A prévia e o resultado registram a
verificação na interface oficial como pendência para novos Projects pessoais.
O journal mantém essa pendência nas reexecuções do Project criado. Projects
preexistentes não são alterados por essa regra. A documentação do GitHub informa
que cópias preservam a configuração e que a ativação não sincroniza os itens
imediatamente. Consulte [uso](uso.md) para o procedimento.

Validação local com adaptador simulado e dados sintéticos: `node --test test/*.test.js`,
231 testes aprovados. Nenhum Project remoto foi alterado nesta revisão.

## Integração MyTools na pilha de revisão

O contrato MyTools v1 da revisão `5618f6a44c117f4711032d9d4e9595da87843719`
é atendido pela prévia `handoff-preview` e pelo retorno de aplicação com
`organize --work-result --stage-result --project-root`. Os testes locais usam
dados sintéticos e adaptador simulado. A revisão da referência Triangulum
consultada foi `42a9c8d7d11754849c920fd345a48081895795e5`.
Veja [retorno do planejamento](resultado-mytools.md) para comandos e limites.

## Campos de views sem ID REST

Views usam apenas IDs disponíveis. Campos de sistema ausentes geram avisos em
`notices`, sem pendência falsa. O modo por rótulos mantém o tipo na issue.
Os testes sintéticos cobrem Backlog pessoal sem Type, reexecução e envio de IDs.
A API de views recebe `visible_fields` numéricos, não aplicáveis ao Roadmap.
Consulte a [documentação oficial](https://docs.github.com/en/rest/projects/views).

## Verificação funcional

Em 19/12/2026, `node --test test/*.test.js` aprovou 197 testes. A cobertura inclui
perfis, calendário, conteúdo, dependências, paginação, autenticação/transporte,
preservação de IDs, views, CLI, MCP, modo de tipos por rótulo, milestones, datas
de Roadmap, métricas de fluxo e reexecução idempotente. O teste unitário usa GitHub
em memória; as provas reais estão descritas abaixo.
O verificador do benchmark também foi testado com perda de tipo, checklist,
agrupamento e status: os quatro defeitos foram rejeitados.

A ampliação do catálogo acrescentou 25 cenários de CLI/MCP e verificações dos
adaptadores, template, retomada após mutação incerta confirmada e lock. O menu
configure também foi exercitado em terminal interativo. O inventário e os limites
estão na [Matriz de funcionalidades](matriz-funcionalidades.md). Nesta ampliação,
nenhuma sessão de modelo foi iniciada: a janela consultada estava em 89%, acima
da reserva preventiva de 85%. O runner novo confirmou a parada antes do modelo.
Isso deixa as novas comparações de tokens pendentes, sem alterar os resultados
históricos nem transformar bytes/tempo/operações locais em tokens do Codex.

Instalação offline por npm em `work/local-install` e execução do comando instalado
foram verificadas. A descoberta do executável foi ajustada para funcionar com o
vínculo criado pelo npm no Windows. Nenhuma instalação global foi realizada.

## Piloto com tokens reais

Dois processos isolados do Codex CLI geraram conteúdo para cinco issues genéricas:
uma rota devolveu as issues expandidas; a outra devolveu configuração compacta,
depois compilada pela ferramenta. A mesma especificação de padrão e os mesmos
fatos foram enviados às duas rotas. Ambas passaram na conferência de conteúdo,
campos, relações e quantidade. O compilador também confirmou a identidade da
configuração retornada.

| Rota | Tokens de entrada | Tokens de saída | Total | Tempo |
| --- | --- | --- | --- | --- |
| Geração manual | 23.877 | 969 | 24.846 | 22,908 s |
| Configuração + compilador | 23.865 | 626 | 24.491 | 16,680 s |

Redução total: **1,4288%**, abaixo de 50%. A saída caiu 35,4%, mas isso não atende
ao requisito de tokens totais. O contexto fixo do Codex dominou este piloto.
Os 7.296 tokens de entrada em cache da segunda rota já fazem parte da entrada;
não foram descontados nem somados novamente. Nenhum token de raciocínio foi
reportado. Medição extraída de `turn.completed.usage`, sem estimativa por caracteres.

Limites: um par, cenário de geração, ordem manual primeiro, modelo padrão da mesma
versão do CLI (0.174.0-alpha.17), sem identificador de modelo registrado. O teste não incluiu configuração
de Project, chamadas GitHub, erros, manutenção nem reexecução. Não satisfaz o protocolo
completo nem comprova ganho geral. O resultado ruim permanece registrado.

O teste usou login ChatGPT com franquia disponível e sem créditos adicionais,
conferidos antes da execução. Não foi usada chave de API, comprado crédito ou
ativada cobrança. As saídas e as medições genéricas do piloto estão em
`evidencias/piloto-geracao-5/`; logs de conta e credenciais não integram a evidência.

## Melhoria após o piloto

Reescrever toda a configuração na resposta do modelo desperdiça a economia do
compilador. Foram adicionados `organize` e um servidor MCP com duas ferramentas:
o agente fornece apenas o caminho da configuração já existente, conta e autorização.
As respostas padrão omitem o plano e a lista completa de URLs. O conteúdo expandido
e as chamadas REST/GraphQL são produzidos pelo programa, sem tokens de IA internos.

Essa melhoria foi validada funcionalmente, inclusive com teste do schema compacto
do MCP, mas ainda precisa de um novo experimento de consumo. Não há alegação de
que a redução total tenha alcançado 50% depois da mudança.

## Integração real no alvo autorizado

Foi reutilizada a sessão OAuth existente de PHnsilva no GitHub CLI 2.106.1, obtido
da distribuição oficial e conferido por SHA256. Sem novo login, token em arquivo
ou ampliação de scopes. O alvo autorizado foi PHnsilva/base-de-projetos e seu Project
pessoal 13, com visibilidade preservada. A visibilidade remota do próprio Draftus
foi conferida em 13/12/2026 e está pública; a instrução local pede privacidade, e
esta sessão não alterou essa configuração.

Quatro issues sintéticas descartáveis foram criadas com conteúdo completo, tipos,
rótulos, prioridade, tamanho, funcionalidade, iterações e três dependências nativas.
A primeira aplicação teve 31 mutações; a segunda, zero. Releitura independente
conferiu conteúdo e campos. As quatro issues e o rótulo de teste foram removidos.
Um Project 17 criado antes da correção do alvo também foi removido; ele não é usado.

Uma prova separada criou e removeu quatro campos (seleção, iteração, número, data)
e uma view pessoal com Sprint como agrupamento e Status como colunas. A releitura
confirmou ambos os agrupamentos. Isso corrigiu a limitação inicialmente atribuída
a todos os Projects pessoais. A sessão OAuth atual funciona; outros tipos de token
continuam sujeitos às restrições do endpoint.

O exemplo definitivo adotou as 12 issues didáticas de reservas. A primeira aplicação
acrescentou 12 marcadores; a segunda realizou zero mutações. Comparações antes/depois
confirmaram título e texto original, estados, milestones, todos os valores de campo,
itens, seis views e visibilidade preservados. Na interface, o Roadmap foi conferido
com Início planejado e Entrega planejada. A tool ainda pede essa conferência porque
não consegue automatizar essa seleção pela API suportada. Evidências genéricas em
`evidencias/integracao-project13/`. Configuração em `examples/base-de-projetos.json`.

O [PR #37 do exemplo](https://github.com/PHnsilva/base-de-projetos/pull/37) está em
rascunho. O teste não alterou a referência corporativa e não fez merge.

## Escrita real em organização

Em 13/12/2026 foi usado um repositório privado sintético de organização, autorizado
para validação e separado da referência empresarial. Com a conta `PHnsilva`, o Draftus
criou um Project privado temporário e aplicou o plano a uma issue sintética existente.
O conteúdo e o tipo nativo da issue foram preservados. Foram verificados o rótulo
`type:task`, a criação e associação de um milestone com data, Priority, Tamanho,
Status, Sprint, campos DATE e a view com layout Roadmap.

A primeira integração encontrou que `dueOn` enviado à meia-noite UTC retornava como
o dia anterior. A entrada foi ajustada para meio-dia UTC e a leitura confirmou a
mesma data civil. A consulta de métricas também expôs um seletor inválido de ID
direto em uma união GraphQL; o ID passou a ser lido pelo fragmento de Issue. Depois
das correções, a segunda aplicação teve zero mutações. A consulta explícita de fluxo
leu 1 issue e 2 transições de conclusão no histórico, usando 67 chamadas REST/GraphQL
no total do roteiro de validação.

Ao terminar, a issue voltou ao estado e metadados originais, e o milestone, rótulo
criado pelo teste e Project temporário foram removidos e verificados. A interface
Roadmap foi criada com campos DATE, mas a API não seleciona os campos inicial/alvo
nem os marcadores; essa parte continua pendente de template ou ajuste pontual na
interface. A integração não alterou a visibilidade nem os dados do repositório Draftus.

## Tentativa de benchmark do fluxo completo

O runner `scripts/benchmark-workflow.js` prepara as mesmas entradas sintéticas para
as rotas manual e ferramenta, com 20 issues por sprints, criação, alteração e
reexecução. A rota manual pode usar scripts e batching; a tool recebe o caminho da
configuração. Um verificador independente confere campos, conteúdo, relações,
views e ausência de duplicatas. O transporte é simulado e não acessa o GitHub.

As quatro tentativas de 06/12/2026 falharam antes da organização. As duas primeiras
encontraram aprovação sem canal disponível ou bloqueio por política. Reutilizar a
configuração já confiável do projeto resolveu essa etapa, mantendo workspace-write,
mas revelou falha do serviço de provisionamento do shell nas sessões filhas. A
distribuição oficial independente 0.174.0 também encontrou esse impedimento neste
ambiente. Seu SHA256 foi comparado ao release oficial; ficou apenas em work/tools,
sem instalação global. Os dois últimos pares usaram gpt-6-luna com esforço xhigh;
no último, modelo e esforço foram fixados explicitamente nos argumentos.

Nenhum snapshot de saída válido foi produzido. Os tokens consumidos estão registrados em
`evidencias/benchmark-fluxo-bloqueado/`; não são evidência de economia nem amostras
aprovadas. Não foi desativada a política nem salva confiança global para contorná-la.
As tentativas permanecem no relatório, inclusive quando a rota com a ferramenta
consumiu mais tokens. Os resultados inválidos não geram percentual de economia.

## Comparação inicial por MCP em 06/12/2026

O pedido posterior de Pedro foi verificar se existe economia, sem exigir 50% neste
experimento. Um MCP sintético permitiu executar o núcleo real sem depender do shell
das sessões filhas. A rota de comparação usou importação genérica em lote, com os
mesmos fatos e critérios. Tokens nativos e estados foram auditados externamente.

Três pares de 5 issues passaram: 560.822 tokens sem organizador e 366.436 com ele,
redução agregada de 34,66%. Um par válido de 20 issues mediu 128.826 e 126.957,
redução de 1,45%. Nos pares sem correções, as reduções foram 1,85% e 1,45%; não se
deve generalizar o ganho agregado das amostras que tiveram correções.

Outro par de 20 issues ficou inválido por agrupamento e limitação do adaptador de
teste. Foi preservado e não recebeu percentual. O adaptador e seu schema foram
corrigidos depois, com teste local; naquele momento ainda sem nova medição com modelo. A utilização
da franquia chegou a 87%, ultrapassando a reserva preventiva de 85%; o runner
interrompeu as amostras restantes, incluindo as de 50 issues. Nenhum crédito adicional
foi usado. A matriz completa e a meta original continuam sem aceite.

O [relatório detalhado](comparacao-tokens.md), seu PDF e os eventos/estados em
`evidencias/comparacao-mcp/` permitem recalcular os resultados sem IA ou rede:
`node scripts/report-comparison.js`. Os testes novos conferem equivalência dos
fixtures, rejeição de metadados divergentes e correção de views no adaptador.

## Retomada em 07/12/2026

Com franquia disponível, a série 2 executou três pares de 20 issues, todos válidos,
com redução agregada de 1,53%. Nos três pares de 50, apenas um foi comparável; dois
ficaram inválidos por view extra e texto de planejamento. Não receberam percentual.

A série 3 acrescentou diagnóstico por chave/valor e reinício do fixture com snapshot
preservado, igualmente disponíveis nas duas rotas. Repetiu os três pares de 50:
todos passaram. O agregado economizou 4,97%, mas dois pares aumentaram o consumo
com a ferramenta em 27,76% e 20,51%. Um deles misturou importação genérica e
organizador. O custo desse fluxo foi incluído, sem descartar o resultado desfavorável.

Um controle separado com gpt-6.2-sol/medium, disponível como padrão no catálogo,
executou dois pares de 20 issues. Ambos passaram sem correções: 288.137 tokens sem
organizador e 221.012 com ele, redução de 23,30%. Modelos e versões da interface
não foram misturados em um percentual único. O teste novo do servidor verifica que
o reinício preserva a tentativa anterior e exige nova verificação do estado ativo.

## Generalização por perfil em 13/12/2026

Três pares válidos com gpt-6-luna/medium mediram os perfis que faltavam na rodada:

| Issues/perfil | Codex manual | Draftus | Redução |
| --- | ---: | ---: | ---: |
| 20 / sprints | 178.918 | 87.161 | 51,28% |
| 5 / simples | 102.939 | 126.049 | -22,45% |
| 5 / kanban | 148.853 | 192.365 | -29,23% |
| **Agregado** | **430.710** | **405.575** | **5,84%** |

As três saídas passaram nos critérios de qualidade. Em Kanban, a rota Draftus foi
precedida por importação manual e precisou reiniciar o fixture; chamadas e tokens
foram mantidos no resultado. O perfil de 20 issues ultrapassou a meta isoladamente,
mas o agregado ficou abaixo dela e os dois recortes de 5 issues aumentaram o total.
Esse padrão motivou a compactação específica da rota MCP descrita a seguir. O relatório
JSON detalhado foi mantido no diretório local de benchmarks desta rodada.

## Piloto da rota MCP compacta em 13/12/2026

O rastreamento do cenário simples de 5 issues mostrou que a rota Draftus ainda
recebia o padrão completo e as ferramentas de importação manual. O harness passou
a expor apenas `project_organize` e `result_check` nessa rota, encurtou o prompt e
desativou a leitura da configuração global do Codex para isolar MCPs não relacionados.
A autenticação existente continuou disponível. A rota manual preservou a leitura dos
fatos, a importação em lote e a verificação.

Essa redução de ferramentas vale apenas para o harness: o MCP do produto continua
expondo `project_plan`, `project_organize` e `project_metrics`, conforme
`bin/ghpo-mcp.js`. O benchmark ignora a configuração global do usuário nas duas
rotas; portanto, não mede o custo dos demais servidores MCP carregados no Codex.

Um par com gpt-6-luna/medium, Codex CLI 0.177.4, em ordem Draftus primeiro, passou na
verificação externa nas duas rotas, sem retries ou erros MCP. O prompt Draftus tinha
223 caracteres; o manual, 2.114. A rota Draftus fez duas chamadas e a manual três.

| Rota | Total de tokens | Resultado |
| --- | ---: | --- |
| Codex manual eficiente | 88.728 | Válido |
| Draftus com prompt e ferramentas compactos | 65.394 | Válido |

Neste par, a economia foi de **26,30%** (23.334 tokens). A medição é uma amostra
pareada isolada: não deve ser combinada com as séries anteriores, que usaram outra
configuração do harness e outra versão do CLI. A preparação da configuração factual
continua fora da amostra; o GitHub continua simulado e o controle manual usa lote.
Portanto, o resultado demonstra uma melhoria nessa condição, não o aceite dos 50%
nem uma economia garantida em fluxos completos. Eventos e estados estão em
`work/benchmark-mcp/simple-5-1797197251565/`.

## Caminho Draftus de uma chamada e novo par de sprints

O Draftus não precisa de uma segunda chamada do modelo para `result_check`: o runner
valida o estado final com um verificador independente depois da sessão, e reprova a
amostra se qualquer requisito falhar. Para essa rota, o MCP passou a expor apenas
`project_organize`; a rota manual manteve sua conferência e possibilidade de correção.
Esta mudança também é exclusiva do harness; o contrato do MCP de produção não mudou.

Um par de 20 issues por sprints, com gpt-6-luna/medium e Codex CLI 0.177.4, passou
nos critérios de qualidade. Draftus fez uma chamada e gastou 48.801 tokens. O controle
manual gerou um fato incompleto, precisou de `result_check`, reinício e nova importação;
todo o retrabalho foi contado: 140.148 tokens em seis chamadas. A redução observada
nesse par foi de **65,18%** (91.347 tokens).

O par anterior de 20 issues por sprints, com verificação MCP também na rota Draftus,
mediu 96.880 tokens no controle e 49.029 na ferramenta (49,39%). A rota Draftus nova
teve 228 tokens a menos, mas essa diferença isolada é pequena e não separa o efeito
da mudança da variação entre amostras. O resultado de 65,18% foi influenciado pelo
retry do controle; ele comprova esse par, não um ganho estável da mudança de uma
chamada. A preparação da configuração continua fora da amostra e não há repetição
que aceite a meta geral. Os artefatos dos dois pares ficam no diretório temporário
`work/benchmark-mcp/`, ignorado pelo Git.

Conclusão: há economia observada em recortes medidos, mas ela não é consistente em
toda execução. Ainda não há prova do requisito original nem do fluxo real completo.
`node scripts/report-tokens.js` reaudita e recompõe o relatório atual sem IA ou rede.

## Plano da conversa e fluxo completo em 17/12/2026

O MCP aceita `plan` e `planId` na primeira chamada de `project_organize`.
O plano local preserva os fatos e o journal. Alterações posteriores usam `changes`
por chave e a reaplicação usa apenas o identificador. `common` compartilha valores
como área e rótulos entre issues novas. Consulte o exemplo em [Uso](uso.md#mcp-para-agentes).

O benchmark compara uma conversa sintética com um importador genérico em lote e com o
MCP do produto. As duas rotas recebem os mesmos fatos e as mesmas solicitações
posteriores. O verificador externo confere criação, alterações e ausência de
mutações na reexecução. Os tokens nativos incluem a preparação feita pelo modelo,
as chamadas, respostas e correções. O cache integra a entrada e o raciocínio integra
a saída. O transporte é simulado, sem acesso ao GitHub real.

| Perfil, dois pares por perfil | Codex manual | Draftus | Economia |
| --- | ---: | ---: | ---: |
| 5 issues, simples | 166.111 | 165.092 | 0,61% |
| 5 issues, sprints | 170.135 | 165.909 | 2,48% |
| Total | 336.246 | 331.001 | 1,56% |

Os quatro pares passaram na verificação. Na versão anterior, dois pares simples
válidos mediram 19,76% de aumento com Draftus, incluindo duas tentativas inválidas de
calendário antes da criação. Três ensaios incompletos consumiram 69.465, 190.470 e
84.770 tokens. Eles foram interrompidos após falha de política, formato do importador
e ausência de datas no controle, respectivamente. Os ensaios não recebem percentual.
O total das rodadas desta etapa foi 1.377.528 tokens, incluindo os ensaios inválidos.

As duas rodadas finais usaram gpt-6-luna/medium e Codex CLI 0.178.0-alpha.5, com ordem
alternada. A conversa já continha fatos explícitos. A descoberta do escopo, a
escrita real no GitHub e o contexto global de outras ferramentas ficaram fora desta
medição. Dois pares por perfil não satisfazem os cinco pares e tamanhos previstos no
protocolo de aceite. O resultado de 1,56% fica abaixo da meta de 50%.

Os dados auditáveis estão em [evidências da conversa](evidencias/conversa-2026-12-17/).
Para conferir os estados e tokens preservados, execute `node scripts/audit-conversation.js`.
O auditor também confere os hashes das fontes preservadas em `fontes/` na pasta
de evidências. O ensaio simples usou a versão anterior à correção do calendário
do perfil de sprints. Os arquivos preservados permitem auditar ambas as versões.
Para uma nova medição com consumo da franquia verificada, use
`node scripts/benchmark-conversation.js 5 2 sprints --run --model gpt-6-luna --effort medium`.

## Investigação de redução de tokens

O fluxo de origem Markdown, os modelos e as respostas compactas foram avaliados
por contagem local do JSON e equivalência de estados. Os resultados e limites
estão em [Investigação de tokens](investigacao-tokens.md). A meta total de 50%
continua sem comprovação em sessões reais do Codex.

## Pendências para o aceite

Os pares isolados de vínculos, campos, dependências e views estão em
[Medição por função](medicao-por-funcao.md). Todos os pares finais passaram na
verificação funcional e consumiram mais tokens totais com Draftus nessa amostra.
Esse resultado negativo permanece registrado. A meta de 50% não foi aceita.

A ampliação mediu criação completa com vínculos/campos, rótulos, milestones e mudança
de sprint. Criação aumentou 0,65%, rótulos 0,56%, e mudança de sprint economizou 0,18%.
Milestones por arquivo aumentou 36,19%; o par de envio direto aumentou 35,89% e incluiu
uma chamada rejeitada e corrigida. Ambos os caminhos atingiram o estado final correto.
Os aumentos de milestones têm causas diferentes e não medem o custo intrínseco do
algoritmo. Dez novas sessões, 618.471 tokens, GitHub simulado e uma amostra por rota
e caminho: diagnóstico com preservação de resultados negativos, sem aceite geral.

A entrega de vínculos e os dois novos pares completos estão em
[Organização e tokens por etapa](fluxo-completo.md). O agregado dessa rodada
economizou 10,46%, com GitHub simulado. A prova real de vínculo e limpeza foi
separada da medição. A meta geral permanece pendente.

1. Configurar ou copiar um template Roadmap para confirmar, em teste autorizado,
   campos de início/alvo e marcadores e verificar workflows preservados.
2. Medir o fluxo completo com a nova interface compacta e comparar com um agente
   manual eficiente, permitindo scripts e chamadas agrupadas quando disponíveis.
   Fazer os pares, tamanhos e operações definidos em `escopo-mvp.md` e preservar
   resultados negativos. Não restringir artificialmente a rota manual para ganhar.
3. Rever workflows, milestones e métricas em outros estados/volumes antes de
   prometer cobertura geral. A API não cria nem edita workflows e o aceite de
   economia de tokens permanece pendente. Pedro continua sendo o único revisor e
   aprovador de PRs.

Para repetir somente o piloto de geração, após verificar custo/franquia:
`node scripts/benchmark-agent.js 5 1 --run`. Esse script exige autorização explícita
para fazer requisições e não executa a matriz completa. A aceitação final permanece
pendente. Não usar a referência corporativa como ambiente de teste.

Após restaurar o shell, para um par do piloto de fluxo simulado:

```powershell
node scripts/benchmark-workflow.js 20 1 sprints --model gpt-6-luna --effort xhigh --run
```

Modelo e esforço são fixados igualmente nas duas rotas. O runner confere a franquia
antes de cada amostra e interrompe falhas de infraestrutura. `GHPO_CODEX_PATH` permite
selecionar um executável local do Codex; não muda a instalação global. O piloto usa
uma sessão por rota contendo criação, manutenção e reexecução; ainda não separa os
tokens por fase nem mede o esforço de produzir a configuração inicial. Não substitui
a matriz completa de aceite. Os scripts gerados na rota manual podem ser reutilizados.


Retomada do catálogo: [medição completa](medicao-catalogo.md), 29 pares válidos, um cenário sem qualidade equivalente e seis consumos absolutos. 80 sessões com 8.097.977 tokens conhecidos; uma interrupção sem consumo recuperável. Transporte GitHub emulado. Sem aceite da meta geral nem otimização do produto.
