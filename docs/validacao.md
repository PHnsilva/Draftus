# Validação e continuidade

## Verificação funcional

Em 07/12/2026, `node --test test/*.test.js` aprovou 39 testes. Cobertura: regras,
perfis, calendário, conteúdo, dependências, rejeição de entrada inválida, conflitos,
paginação, autenticação/transporte, preservação de IDs, views, CLI e contrato MCP.
Inclui adoção explícita sem perda de texto, nomes locais, peso zero, datas por issue,
views pessoais REST e detecção de conflitos antes da escrita. O teste unitário usa
GitHub em memória; a prova real está descrita abaixo.
O verificador do benchmark também foi testado com perda de tipo, checklist,
agrupamento e status: os quatro defeitos foram rejeitados.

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
ou ampliação de scopes. A ferramenta privada permanece privada. O alvo autorizado
foi PHnsilva/base-de-projetos e seu Project pessoal 13, com visibilidade preservada.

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

Conclusão: há economia observada em recortes medidos, mas ela não é consistente em
toda execução. Ainda não há prova do requisito original nem do fluxo real completo.
`node scripts/report-tokens.js` reaudita e recompõe o relatório atual sem IA ou rede.

## Pendências para o aceite

1. Restaurar o provisionamento do shell em uma sessão permitida do Codex para
   executar o benchmark isolado. Não alterar controles de aprovação automaticamente.
2. Medir o fluxo completo com a nova interface compacta e comparar com um agente
   manual eficiente, permitindo scripts e chamadas agrupadas quando disponíveis.
   Fazer os pares, tamanhos e operações definidos em `escopo-mvp.md` e preservar
   resultados negativos. Não restringir artificialmente a rota manual para ganhar.
3. Complementar integração em organização e seleção de Type nas views criadas,
   conforme disponibilidade dos campos pela API, e revisar os PRs.
   Pedro continua sendo o único revisor e aprovador.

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
