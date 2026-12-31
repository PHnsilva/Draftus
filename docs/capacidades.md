# Cobertura do MVP e limites

Estado em 19/12/2026: 197 testes locais aprovados; escrita e releitura reais em
Project pessoal e em Project privado sintético de organização. A prova de
organização, limpeza e limites está detalhada em `validacao.md`.

O inventário de comandos, funcionalidades, cobertura e medições pendentes está em
[Matriz de funcionalidades](matriz-funcionalidades.md). A ampliação de testes não
representa novas medições de tokens nem novas escritas reais no GitHub.

| Recurso da referência | Comportamento desta versão |
| --- | --- |
| Tipos nativos de issue | Modo padrão reutiliza tipos existentes; ausência gera erro antes de criar conteúdo. |
| Tipos por rótulos | O modo typeMode=labels adiciona type:<tipo> às issues, exibe Labels e não consulta nem altera tipos globais. Conflitos com outro rótulo type:* param antes da escrita. |
| Coluna Type nas views | Se o Project não expõe Type, o modo por rótulos usa Labels; as views existentes são preservadas. |
| Prioridade e tamanho | Recomenda por impacto/esforço e preenche campos do Project. |
| Priority nativo da issue | Preenche valores via REST sem substituir os demais campos ou mudar a definição global. |
| Rótulos | Cria os configurados que faltam; adiciona sem remover rótulos humanos. |
| Descrição e tarefas | Monta objetivo, rastreabilidade, planejamento e checklists a partir de fatos específicos. |
| Dependências | Ordena criação, resolve URLs e aplica bloqueios nativos; rejeita ciclos e referências inválidas. |
| Milestones | Cria ou reutiliza marcos abertos por repositório e associa issues por chave; conflito de título/metadados exige revisão. A data de calendário foi criada e relida sem mudança de dia na prova sintética de organização. |
| Sprints | Cria/amplia campo de iteração preservando IDs e períodos existentes; permite itens sem sprint. |
| Datas e peso | Roadmap prepara campos de início/entrega. Valores por issue continuam explícitos em planning; tamanho não é convertido em duração. |
| Campos personalizados | Status, Priority, Tamanho, Funcionalidade, Sprint, Peso e datas; preserva IDs/opções existentes. |
| Views de organização | Cria tabela, board e roadmap, com filtros, campos e agrupamentos suportados pelo REST. |
| Views pessoais | Cria layout, filtro, campos e agrupamentos via REST com OAuth do gh; criação/releitura/remoção de view agrupada verificadas. O endpoint pessoal não aceita fine-grained PAT segundo a documentação. |
| Roadmap avançado | Cria layout e campos DATE. A API não seleciona campos de início/alvo nem marcadores; template configurado ou um ajuste na interface é necessário. |
| Quatro views do exemplo | Perfil por sprints oferece Kanban, Sprints, Roadmap e Por funcionalidade quando aplicável. |
| Views preexistentes | Reutiliza por nome e relata diferenças; não sobrescreve configurações humanas. |
| Workflows internos | Não cria nem edita workflows. A cópia por target.templateId preserva os workflows configurados do template, exceto auto-add; a integração precisa conferir o template escolhido. |
| Métricas de fluxo | metrics/project_metrics consultam, sob demanda, eventos de status do Project e retornam um resumo JSON compacto de throughput, ciclo, lead e WIP. A consulta real leu transições no Project sintético. A organização normal não gera relatório nem arquivo. Históricos truncados ou sem evento que sustente Status ativo/concluído ficam marcados como incompletos. |
| Reexecução | Reusa marcadores e campos, preserva status humano; ao recriar um Project, invalida as baselines dos seus campos sem duplicar issues; zero mutações confirmado em simulação e no GitHub real. |
| Reconciliação de existentes | reconcile/project_reconcile vinculam issues por número, preenchem valores declarados de campos existentes, adicionam dependências e criam views por presets. Não reescrevem título/corpo/rótulos nem fecham issues. O Project precisa existir e a prévia é padrão. |
| Adoção de issues | Número explícito, preserveContent e --adopt-existing; acrescenta marcador e preserva título/texto original. |
| Falha e conflitos | Journal local, lock, conferência de baseline e parada quando o resultado de uma mutação é incerto. |

Tipos e campos globais podem exigir administração para serem criados. Esta versão
não os cria nem muda suas definições. Se o tipo global não estiver disponível, o
usuário escolhe explicitamente typeMode=labels. Remover dependências antigas
também fica pendente de decisão explícita. Sub-issues e atribuição automática não
estão implementados; tarefas continuam como checklists.

O MVP não tenta reproduzir toda a interface do GitHub. Ele pode aplicar a estrutura
suportada e indicar o restante. A integração sintética em organização validou a
escrita descrita em `validacao.md`; para cada novo alvo, confira a lista `pending`
além de observar sucesso nas operações executadas.

Fontes oficiais consultadas em 06/12/2026:

- [GraphQL Projects](https://docs.github.com/en/graphql/reference/projects)
- [Views REST](https://docs.github.com/en/rest/projects/views)
- [Dependências](https://docs.github.com/en/rest/issues/issue-dependencies)
- [Valores de campos nativos](https://docs.github.com/en/rest/issues/issue-field-values)
- [Milestones REST](https://docs.github.com/en/rest/issues/milestones)
- [Eventos de status do Project GraphQL](https://docs.github.com/en/graphql/reference/projects)
- [Cópia de Projects e templates](https://docs.github.com/en/issues/planning-and-tracking-with-projects/creating-projects/copying-an-existing-project)
- [Tipos de organização](https://docs.github.com/en/rest/orgs/issue-types)
- [Tipos pessoais](https://docs.github.com/en/rest/users/issue-types)
- [Campos pessoais](https://docs.github.com/en/rest/users/issue-fields)
- [GitHub CLI e autenticação](https://docs.github.com/en/github-cli/github-cli/authenticating-with-github-cli)


Retomada do catálogo: [medição completa](medicao-catalogo.md), 29 pares válidos, um cenário sem qualidade equivalente e seis consumos absolutos. 80 sessões com 8.097.977 tokens conhecidos; uma interrupção sem consumo recuperável. Transporte GitHub emulado. Sem aceite da meta geral nem otimização do produto.
