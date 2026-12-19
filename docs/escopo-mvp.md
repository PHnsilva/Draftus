# MVP: organização de GitHub Issues e Projects

Base de escopo de 06/12/2026, issue #1. Pedro autorizou a implementação na issue #3.
O estado atual e os resultados estão em `capacidades.md` e `validacao.md`.
Este documento preserva o protocolo completo; o piloto não comprova seu aceite.

## Objetivo e decisões

Uma pessoa ou agente deve conseguir organizar um projeto a partir de sua finalidade
e de poucas preferências, sem repetir instruções de padronização. Os requisitos
principais são configuração adequada ao escopo e redução de pelo menos 50% dos
tokens consumidos pelo agente, preservando a qualidade da organização.

O MVP atende GitHub Issues e Projects de usuários e organizações, inclusive com
issues de vários repositórios selecionados. Cada execução tem alvo explícito e
respeita as permissões da conta. Não exige servidor, assinatura ou API de IA paga.
Interface proposta: CLI local com saída curta para agentes e configuração guiada
para pessoas. A CLI e o servidor MCP local stdio expõem o mesmo núcleo. A integração
real em Project pessoal e a escrita em Project privado sintético de organização
foram validadas. A aceitação de tokens continua pendente, conforme `validacao.md`.

GitLab, Jira, Azure Boards e Linear são alternativas de gestão com sobreposição
ao Projects. Ficam na evolução futura; não são dependências do MVP. Integrações
complementares ao GitHub poderão ser avaliadas por utilidade e custo comprovados.

## Referência de organização verificada

A referência indicada por Pedro foi consultada em modo de leitura: quatro views
complementares, Kanban por status agrupado por sprint, tabela de planejamento por
sprint, roadmap baseado no início/fim da sprint e tabela por funcionalidade.
Confirmados tipos nativos, prioridade, tamanho, funcionalidade, rótulos, dependências
nativas, critérios de aceite e rastreabilidade em documentos. O plano versionado
contém dados compactos para montar issues. Há itens sem sprint e calendário com
durações diferentes: a ferramenta precisa respeitar ambos.

Estes padrões estruturais orientam o produto. Dados, nomes de funcionalidades e
textos de negócio da referência não compõem modelos ou fixtures desta ferramenta.

Em 13/12/2026, também foi consultado o [guia de Projects do Triangulum](https://github.com/PHnsilva/Triangulum/blob/main/biblioteca/guias/github-project.md).
Ele separa sprint como janela de trabalho e milestone como entrega maior, recomenda
views pela pergunta que cada uma responde e usa dependências entre entregas
verificáveis. Essa prática foi adaptada ao escopo genérico do Draftus; não foram
copiados dados ou textos dos exemplos do acervo.

Em 17/12/2026, a revisão `42a9c8d7d11754849c920fd345a48081895795e5` do
[Triangulum](https://github.com/PHnsilva/Triangulum/tree/42a9c8d7d11754849c920fd345a48081895795e5)
foi consultada pelo README, AGENTS e guia de GitHub Projects. O padrão de planejamento
foi adaptado ao contrato compacto, com fatos compartilhados e alterações por chave.

## Casos de uso do MVP

- Configurar por finalidade: pessoa ou agente informa porte, fluxo, uso de sprints,
  duração, dependências e necessidade de visão temporal/funcional. A ferramenta
  recomenda campos, modelos e o conjunto mínimo de views; mostra a configuração
  efetiva e permite ajustes. Perfil genérico por sprints, Kanban contínuo e backlog
  simples cobrem necessidades distintas; usar sprints não implica cumprir Scrum.
- Preparar organização: gerar plano e diferenças de campos, rótulos, sprints e
  views, reutilizando recursos existentes. Para sprints com visão temporal e
  funcional, oferecer as quatro views da referência. No fluxo simples, reduzir
  views; quatro não é quantidade obrigatória. Roadmap prepara os campos de data,
  sem inventar cronograma; configuração indisponível na API pode vir de um template.
- Criar issues em lote: receber fatos específicos uma vez e montar título, corpo,
  checklists, rastreabilidade e planejamento. Definir tipo, prioridade e tamanho;
  usar tipos nativos existentes ou rótulos type:* por escolha explícita; preencher
  campos e vincular ao Project. Milestones de entrega maior podem ser criados e
  associados às issues, sem confundir milestone com sprint. Estimativa de tamanho
  não equivale a duração nem a compromisso; datas precisam de fatos informados.
- Organizar relações: dependências opcionais usam relações nativas, referências
  estáveis e validação de ciclos. Desativar esse recurso não cria bloqueios. Relação
  de bloqueio não é garantia de impedir edição, início ou fechamento no GitHub.
- Manter o quadro: detectar divergências, mostrar diferenças e aplicar somente
  operações autorizadas; preservar mudanças humanas e retomar falhas parciais sem
  duplicar issues. Reexecução sem diferenças deve produzir nenhuma mudança.
- Consultar fluxo: sob pedido explícito, obter um resumo compacto de status, ritmo
  de conclusão, tempos de ciclo/lead e WIP a partir do histórico disponível. Essa
  consulta não roda durante organização, não grava relatório e não agenda
  atualizações recorrentes.

## Regras, operação e limites

A issue #13 amplia o aceite de organização para considerar issues existentes,
vínculos nativos com o Project, preservação de conteúdo e estado e prevenção
de duplicações. Adoção usa número explícito, com autorização de metadados.
O custo de preparação, alterações e reexecução deve ser medido por etapa.
O relatório `fluxo-completo.md` distingue testes, auditoria pessoal e pendências.

Tipo, tamanho e prioridade são convenções padrão do produto, configuráveis. Os
perfis incluem seções de objetivo, escopo/rastreabilidade, planejamento, critérios,
dependências e validação. Regras explícitas do projeto prevalecem sobre recomendações;
conflitos exigem resolução visível. Configuração versionada por projeto evita
explicações repetidas; ajustes locais não devem vazar entre contas ou projetos.

Modelos e regras serão determinísticos. O agente fornece fatos, decisões e critérios
específicos; a ferramenta gera a formatação e conteúdo repetitivo, calcula calendário,
resolve IDs e executa chamadas. Não exigir scripts ou Markdown completos por issue.
Uma frase genérica não basta para inventar requisitos, tarefas ou estimativas corretos.

Autenticação proposta: aproveitar GitHub CLI autorizado, sem banco próprio de
credenciais. Verificar conta, host, alvo e escopos antes da escrita; não trocar conta
ou ampliar permissões silenciosamente. Configuração e geração local funcionam sem
login; gravação remota exige acesso. Publicar a ferramenta não publica os projetos.
Sem telemetria ou envio de conteúdo a serviços de IA pelo produto no MVP.

O adaptador consulta recursos necessários, usa paginação, respostas compactas,
cache por alvo e tratamento de rate limit. Plano revisável precede a aplicação,
respeitando a autorização do usuário/agente. Logs identificam ações e falhas sem
segredos. Eliminar recursos existentes ou mudar visibilidade/permissões exige
autorização específica. Não há promessa de transação atômica em várias APIs.

As APIs documentadas têm criação/edição de views; a prova sintética de organização
confirmou escrita de campos, milestones, rótulos e layout Roadmap. A configuração
avançada dos campos de início/alvo e marcadores do Roadmap ainda depende de template
ou ajuste da interface. A cópia de template preserva workflows configurados,
exceto auto-add; a API não cria nem edita workflows. Limitação deve ser informada
como pendência, nunca simulada como sucesso. Métricas são opcionais e somente sob
demanda. Distribuição, licença,
empacotamento e política de versões serão definidos antes de publicar. O escopo pede
repositório privado, mas a visibilidade observada no GitHub está pública; nenhuma
mudança foi feita nesta sessão. Nenhum serviço pago será ativado.

## Protocolo do teste de tokens

Executar depois de existir uma ferramenta funcional. Responsável: Codex. Comparar
duas rotas com o mesmo modelo, esforço, contexto inicial, permissões e recursos:
manual com ferramentas GitHub usuais versus uso do organizador. A rota manual
recebe uma especificação concisa e reutilizável do padrão; não impor repetição
artificial. A rota com tool inclui seu schema, instruções e configuração necessários.

Usar projetos genéricos com 5, 20 e 50 issues: backlog simples, sprints de 14 dias
com dependências e fluxo contínuo sem dependências. Incluir configuração inicial,
criação, alteração e reexecução. Pelo menos cinco pares por cenário, ordem
alternada, sessões isoladas e estado inicial idêntico. Separar configuração inicial
de manutenção e publicar ambos; não esconder custo inicial na média.

Congelar entradas e critérios antes da execução. Contar tokens reais de entrada,
saída e raciocínio quando informados, separando cache sem dupla contagem. Incluir
schemas, geração de texto/código, retornos de ferramentas, erros, correções,
verificação e modelos auxiliares. Se mudar modelo ou usar IA interna, reportar
separadamente e incluir seu consumo. Sem medição real, declarar teste inconclusivo;
estimativa por caracteres não comprova economia. Também medir tempo e chamadas.

Aceite: redução agregada de pelo menos 50% em tokens totais nos pares completos,
reportando totais, mediana, dispersão e resultados por cenário/tamanho/operação.
Publicar regressões; cada cenário deve preservar qualidade e reduzir tokens.
Fórmula: 100 x (1 - soma(tokens com ferramenta) / soma(tokens manual)). Falhas
contam até correção ou são reportadas como falha, sem removê-las da amostra.

Verificar 100% dos campos, seções, relações e configurações exigidos; ausência de
duplicatas, alterações fora do alvo, critérios inventados ou perdas de conteúdo.
Usar fixtures e transporte local para testes repetíveis, distinguindo simulação de
prova real. Uma validação ponta a ponta em ambiente GitHub de teste autorizado deve
confirmar criação e releitura de issues, relações e views. Não escrever na referência.
Não executar benchmark pago nem consumir infraestrutura adicional sem custo zero
confirmado. Se ficar abaixo da meta, diagnosticar e melhorar a ferramenta, repetir
os cenários e manter os resultados anteriores no relatório.

## Próximos trabalhos e fontes

Após revisão desta proposta: contrato de entrada e perfis; prova das capacidades
GitHub e autenticação; núcleo de regras e geração; aplicação e reconciliação;
integração com agente e benchmark. Cada trabalho terá issue/branch/PR próprios;
Pedro é o único revisor/aprovador. Produção, merge e publicação exigem sua decisão.

- https://docs.github.com/en/graphql/reference/projects
- https://docs.github.com/en/rest/projects/views
- https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-issue-dependencies
- https://docs.github.com/en/github-cli/github-cli/authenticating-with-github-cli

![Arquitetura implementada, com aceite de tokens ainda pendente](diagramas/proposta.png)
