# Cobertura do MVP e limites

Estado em 06/12/2026: testes locais e escrita/releitura real no Project pessoal 13
de PHnsilva/base-de-projetos. Quatro issues descartáveis foram removidas após o teste;
as 12 issues didáticas foram adotadas sem substituir seu conteúdo. A integração de
escrita em organização ainda não foi executada.

| Recurso da referência | Comportamento desta versão |
| --- | --- |
| Tipos nativos de issue | Seleciona tipos existentes por regra ou override. Ausência gera erro antes de criar conteúdo. |
| Coluna Type nas views | Algumas APIs não expõem seu ID apesar de a interface mostrá-la. Campos indisponíveis são relatados como pendência nas views novas; as existentes são preservadas. |
| Prioridade e tamanho | Recomenda por impacto/esforço e preenche campos do Project. |
| Priority nativo da issue | Preenche valores via REST sem substituir os demais campos ou mudar a definição global. |
| Rótulos | Cria os configurados que faltam; adiciona sem remover rótulos humanos. |
| Descrição e tarefas | Monta objetivo, rastreabilidade, planejamento e checklists a partir de fatos específicos. |
| Dependências | Ordena criação, resolve URLs e aplica bloqueios nativos; rejeita ciclos e referências inválidas. |
| Sprints | Cria/amplia campo de iteração preservando IDs e períodos existentes; permite itens sem sprint. |
| Datas e peso | Calendário da sprint e valores explícitos por issue em planning; não inventa capacidade nem duração. |
| Campos personalizados | Status, Priority, Tamanho, Funcionalidade, Sprint, Peso e datas; preserva IDs/opções existentes. |
| Views de organização | Cria tabela, board e roadmap, com filtros, campos e agrupamentos suportados pelo REST. |
| Views pessoais | Cria layout, filtro, campos e agrupamentos via REST com OAuth do gh; criação/releitura/remoção de view agrupada verificadas. O endpoint pessoal não aceita fine-grained PAT segundo a documentação. |
| Roadmap avançado | Seleção de datas e marcadores exige configuração na interface ou template; pede conferência. |
| Quatro views do exemplo | Perfil por sprints oferece Kanban, Sprints, Roadmap e Por funcionalidade quando aplicável. |
| Views preexistentes | Reutiliza por nome e relata diferenças; não sobrescreve configurações humanas. |
| Workflows internos | Não edita nem cria workflows; template é caminho candidato, ainda sem prova remota. |
| Reexecução | Reusa marcadores e campos, preserva status humano; ao recriar um Project, invalida as baselines dos seus campos sem duplicar issues; zero mutações confirmado em simulação e no GitHub real. |
| Adoção de issues | Número explícito, preserveContent e --adopt-existing; acrescenta marcador e preserva título/texto original. |
| Falha e conflitos | Journal local, lock, conferência de baseline e parada quando o resultado de uma mutação é incerto. |

Tipos e campos globais podem exigir administração para serem criados. Esta versão
não os cria nem muda suas definições. Isso preserva o acesso mínimo; não é substituído
silenciosamente por rótulo. Remover dependências antigas também fica pendente de
decisão explícita. Sub-issues, atribuição automática, milestones, WIP e métricas de
fluxo não estão implementados; as tarefas nesta versão são checklists.

O MVP não tenta reproduzir toda a interface do GitHub. Ele pode aplicar a estrutura
suportada e indicar o restante. O aceite de uma organização deve verificar a lista
`pending` além de observar sucesso nas operações executadas.

Fontes oficiais consultadas em 06/12/2026:

- [GraphQL Projects](https://docs.github.com/en/graphql/reference/projects)
- [Views REST](https://docs.github.com/en/rest/projects/views)
- [Dependências](https://docs.github.com/en/rest/issues/issue-dependencies)
- [Valores de campos nativos](https://docs.github.com/en/rest/issues/issue-field-values)
- [Tipos de organização](https://docs.github.com/en/rest/orgs/issue-types)
- [Tipos pessoais](https://docs.github.com/en/rest/users/issue-types)
- [Campos pessoais](https://docs.github.com/en/rest/users/issue-fields)
- [GitHub CLI e autenticação](https://docs.github.com/en/github-cli/github-cli/authenticating-with-github-cli)
