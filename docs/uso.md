# Uso do Draftus

## Instalação

Node.js >=24 e Git são suficientes para gerar planos e executar testes. Não é
necessário instalar pacotes npm, servidor ou chave de IA. Execute a CLI diretamente
do checkout. A visibilidade verificada do repositório no GitHub é pública, embora
a instrução local exija preservá-lo privado; a licença de redistribuição ainda não
foi definida.

```powershell
node bin/ghpo.js --help
node bin/ghpo.js options
node bin/ghpo.js plan examples/sprints.json --out work/plan.json
```

Opcionalmente, crie um vínculo local usando npm, sem publicar:

```powershell
npm.cmd install --global --prefix "$env:LOCALAPPDATA\Programs\ghpo" --ignore-scripts --offline .
& "$env:LOCALAPPDATA\Programs\ghpo\ghpo.cmd" --help
```

O vínculo depende do checkout. Não foi instalado globalmente neste perfil: a
instalação foi testada apenas em `work/local-install`.

## Configurar por finalidade

`node bin/ghpo.js init trabalho.json` abre o menu para pessoa escolher owner,
repositório, perfil, funcionalidades, dependências e calendário. `configure` altera
essas preferências. Para agentes e uso sem terminal interativo:

```powershell
node bin/ghpo.js init trabalho.json --repo OWNER/REPO --owner-type organization --profile sprints --start 2026-12-07 --days 14 --count 6 --dependencies true --areas Agenda,Consulta
node bin/ghpo.js add trabalho.json --key cadastro --title "Cadastrar evento" --kind feature --impact high --effort medium --sprint S1 --area Agenda --task "Validar campos obrigatórios" --accept "Persistir e reabrir o evento"
```

Repita `--task`, `--accept`, `--ref` e `--label` para acrescentar fatos. `--depends`
recebe chaves já declaradas, separadas por vírgula. Um arquivo completo pode declarar
as issues em qualquer ordem; o compilador ordena as operações por dependência.
O comando `add` valida o arquivo resultante e exige que as referências já existam.
Sem `--title`, ele pergunta chave, título e critério de aceite.

Os perfis `sprints`, `kanban` e `simple` mudam as views e recomendações. O perfil
por sprints oferece quatro views quando há funcionalidades. Duração padrão: 14
dias; um calendário explícito em `sprints.calendar` aceita durações variadas.
`sprint: null` mantém uma issue sem agendamento. Dependências são opcionais e não
são deduzidas de títulos. Critérios e tarefas específicos não são inventados.

Para fluxo contínuo, `profile: "kanban"` cria a view Kanban com colunas por
Status e, quando há áreas, Por funcionalidade. Use `views: ["Kanban", "Backlog"]`
para incluir também uma tabela. Milestones independem de sprints e podem omitir
`dueOn` quando não há data aprovada. Para issues existentes, informe `number` e
`preserveContent: true` em cada item, com o milestone desejado. Cartões novos
recebem Backlog ou Done se a issue estiver fechada. O status de cartões já
existentes é preservado. Revise os demais metadados na prévia.

```powershell
node bin/ghpo.js organize PLANO.json --account LOGIN --adopt-existing
node bin/ghpo.js organize PLANO.json --account LOGIN --adopt-existing --yes
```

Use `typeMode: "labels"` para tipos por rótulos. O destino e os números devem
constar no plano. A API REST permite criar views pessoais com layout, filtro e
agrupamento, mas não aceita `visible_fields` para Roadmap. A seleção avançada de
datas e marcadores exige configuração na interface ou template. Tokens de GitHub
App e PAT fine-grained não são aceitos no endpoint de criação de views pessoais.
Consulte a [referência de views](https://docs.github.com/en/rest/projects/views).
`organize` também vincula cada repositório ao Project quando o vínculo ainda
não existe. Essa operação é distinta da inclusão dos cartões das issues. A API
GraphQL expõe [linkProjectV2ToRepository](https://docs.github.com/en/graphql/reference/projects#linkprojectv2torepository).

Regras padrão: feature/bug/task/docs/test mapeiam para Feature/Bug/Task; impacto
critical/high/normal/low define Urgent/High/Medium/Low; esforço small/medium/large
define S/M/L. `defaults` muda padrões e `rules.typeByKind`, `priorityByImpact` e
`sizeByEffort` mudam os mapeamentos. Overrides em `type`, `priority` e `size` da
issue prevalecem. `typeMode` aceita `native` (padrão) ou `labels`. O segundo usa
rótulos `type:<tipo-em-minúsculas>` nas issues e mostra Labels nas views; não
consulta nem modifica o catálogo global de tipos. `labels` acrescenta rótulos
específicos e preserva os demais. Tipo, prioridade e tamanho também constam no
corpo e nos campos próprios.

Se um campo de sistema como Type não tiver ID REST no Project, a view usa os
campos disponíveis e retorna um aviso em `notices`. Para projetos sem catálogo
de tipos, selecione `typeMode: "labels"` para rastrear o tipo por rótulo.

Milestones são declarados por chave, separados de sprints:

```json
{
  "milestones": [{
    "key": "mvp",
    "title": "Primeira entrega",
    "description": "Marco principal do projeto",
    "dueOn": "2027-02-01",
    "repositories": ["octocat/agenda"]
  }],
  "issues": [{
    "key": "cadastro",
    "title": "Cadastrar evento",
    "milestone": "mvp"
  }]
}
```

Cada milestone é criado ou reutilizado no repositório que o issue indica.
`repositories` é opcional e, sem ela, o milestone vale para todos os repositórios
alvo. Se já houver milestone com o mesmo título mas outra descrição/data, a
ferramenta para e pede revisão; não altera um marco existente. `milestone: null`
remove a associação de uma issue gerenciada. `dueOn` é uma data de calendário;
a integração a envia ao GitHub em horário UTC que preserve o mesmo dia.

O objeto `flow` identifica status por nome exato para métricas:

```json
{
  "flow": {
    "activeStatuses": ["In progress", "In review"],
    "doneStatuses": ["Done"]
  }
}
```

Os padrões são `In progress` e `Done`; status personalizados também são
acrescentados ao campo Status do Project. `metrics CONFIG --account LOGIN` consulta
os eventos disponíveis e retorna um resumo JSON curto de throughput, tempo de ciclo,
lead time e WIP envelhecido. O comando é somente leitura, não cria arquivo e não
roda em `organize`; o agente só o chama quando alguém pedir métricas. Cada chamada
explícita lê o estado atualizado. O cálculo ignora PRs e rascunhos; históricos com
mais de 100 mudanças de status são marcados como incompletos.

`fieldNames` adapta nomes locais, por exemplo `{"Priority":"Prioridade"}`. Views
podem ser presets ou objetos com `preset`, `name` e `filter`; assim `Sprints` pode
chamar-se `Sprints e carga`. Os presets adicionais `Dependências` e `Evolução do
acervo` são opcionais. Views existentes são reaproveitadas, e diferenças são relatadas.

Cada issue aceita `planning: {"weight":3,"start":"2026-12-07","end":"2026-12-09"}`.
Isso usa campos Peso, Início planejado e Entrega planejada, cujos nomes também são
configuráveis. Peso zero é válido. Datas são explícitas: tamanho não é convertido
automaticamente em prazo. Se uma view Roadmap estiver selecionada, seus campos de
início e entrega são preparados mesmo sem datas declaradas; issues sem datas ficam
sem posição até alguém informar o cronograma.

## Passagem MyTools com Kanban

Com `--result`, a prévia grava a configuração executável em `--out`, a revisão
separada e o plano nativo em `<out>.work-plan.json`. O descritor de etapa aponta
para esse plano, que inclui projeto e revisão para `Dodocx sync-prepare`.
Use a configuração em `organize`. Ao salvar o resultado aplicado com
`--stage-result`, mantenha o plano nativo ao lado da configuração para que o
descritor aponte a ele. Nenhuma prévia autoriza escrita no GitHub.

`handoff-preview` usa Kanban por padrão, com colunas por Status e tabela Backlog.
Use `--profile simple` para apenas Backlog. A prévia é local e não grava no GitHub.
`--project-number` seleciona um Project existente do mesmo proprietário.

```powershell
node bin/ghpo.js handoff-preview passagem.json --out plano.json --repo octocat/agenda --owner-type user --project-number 1 --planning planejamento.json
node bin/ghpo.js organize plano.json --account octocat --adopt-existing
```

O arquivo de planejamento opcional declara somente os dados aprovados. As chaves
de `items` são IDs da passagem. Para adotar uma issue existente, informe seu número
e `preserveContent: true`. A prévia não cria issues e a aplicação exige `--yes`
e `--adopt-existing`. A adoção acrescenta um marcador ao corpo original. Confira
os efeitos antes de aplicar.

```json
{
  "milestones": [{"key":"mvp","title":"Entrega inicial"}],
  "items": {"WI-01":{"number":11,"preserveContent":true,"milestone":"mvp"}}
}
```

Marcos são criados ou reutilizados somente quando declarados. Datas, prioridade e
tamanho não são inferidos. `priority`, `size` e `area` podem ser informados por item.
Na passagem MyTools v1, `milestones` também aceita objetos com `id`, `title` e
opcionais `description`, `dueDate` (YYYY-MM-DD) e `sourceIds`. Use `milestoneId`
em cada `workItems` para associar o marco. As fontes devem existir em `sources`.
Sem essa lista, nenhum marco é deduzido. Não misture marcos da passagem com os
de `--planning`. Os marcos propostos exigem revisão antes de aplicar.
Para reutilizar marcos existentes com nomes ou descrições diferentes, declare
`existingMilestones: {"MS-01": 5}` em `--planning`. O número é aplicado a cada
repositório alvo e precisa existir. O Draftus preserva o marco e avisa sobre
diferenças. Confirme a correspondência antes de aplicar. `preserveMilestones` pode
preservar metadados de marcos encontrados pelo título.
O vínculo do repositório e a inclusão de cada issue são verificados separadamente
por ID. Views existentes divergentes e ajustes avançados não suportados ficam
pendentes. Alterar Status no Project depende dos workflows e da sincronização do
GitHub. O Draftus não confirma o toggle pela API.

## Revisar e aplicar

```powershell
node bin/ghpo.js plan trabalho.json --out work/plan.json
node bin/ghpo.js preview work/plan.json --account SEU_LOGIN
node bin/ghpo.js apply work/plan.json --account SEU_LOGIN --yes
```

Para execução em lote com menos idas ao agente:

```powershell
node bin/ghpo.js organize trabalho.json --account SEU_LOGIN
node bin/ghpo.js organize trabalho.json --account SEU_LOGIN --yes
```

A configuração já contém os fatos. O agente passa o caminho e a autorização; não
precisa devolver o conteúdo expandido, escrever um script ou formatar cada issue.
As respostas padrão incluem contagens e pendências. `--full` mostra operações e URLs.

Configure `target.projectNumber` para um Project existente. Sem número, a ferramenta
localiza um Project gerenciado por namespace ou cria um privado. Ela usa marcadores
estáveis nas issues e no README do Project, nunca somente o título. Repositórios
de uma execução devem pertencer ao owner escolhido; outros owners usam outra
configuração. Não há sincronização entre contas nem plataformas neste MVP.

Para adotar uma issue existente, declare `number`, `preserveContent: true` e seus
metadados desejados. Faça preview com `--adopt-existing` e aplique com a mesma flag
e `--yes`. A adoção acrescenta um marcador HTML sem substituir o título/texto original;
ela pode ajustar os metadados declarados, por isso confira o preview. Não use a flag
como forma de ignorar conflitos. Depois da adoção, preserve o journal e execute
normalmente. `examples/base-de-projetos.json` descreve o alvo real autorizado deste
trabalho; os números de issues e o Project não são portáveis para outra conta.

`target.templateId` permite copiar um Project autorizado e configurado previamente,
sem incluir rascunhos nem itens originais. O GitHub copia views, campos, insights e
workflows configurados, exceto workflows de auto-add. O template é opcional e a
criação normal continua disponível. Para novos Projects pessoais, a prévia e o
resultado registram uma pendência para o Codex verificar **Workflows → Statuses →
Sync with issue status** na interface oficial e ativar se necessário. A API usada
pelo Draftus não confirma essa configuração, mesmo ao copiar um template. Confira
o proprietário e a correspondência dos nomes de Status com os status das issues.
A ativação pode fechar ou reabrir issues em mudanças posteriores e não sincroniza
imediatamente os itens existentes. O journal mantém a pendência nas reexecuções do
Project criado; o Draftus não registra a verificação como concluída automaticamente.
Veja a [documentação do GitHub](https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-built-in-automations).

A API REST cria o layout
Roadmap e os campos DATE, mas não define os campos de início/alvo nem os marcadores.
Configure-os uma vez no template ou na interface; datas de issues continuam
explícitas. O programa não apaga views extras nem altera definições globais.

## Autenticação e recuperação

Para GitHub remoto, use o GitHub CLI instalado e autenticado pela própria pessoa
ou `GH_TOKEN`/`GITHUB_TOKEN` no processo. A ferramenta não armazena o token. A conta
informada em `--account` deve corresponder à conta ativa; para Projects pessoais,
ela também deve ser o owner. Esta versão atende `github.com`.

Se o executável não estiver no PATH, `GHPO_GH_PATH` aceita seu caminho absoluto.
Foi reutilizada a sessão existente do GitHub CLI de PHnsilva, sem novo login,
ampliação de permissões ou token escrito em arquivo. A disponibilidade do código
não dispensa autenticação: operações remotas sempre exigem acesso da pessoa.

O acesso precisa permitir escrita nos repositórios e Projects selecionados, além
de leitura dos tipos e campos nativos usados. A documentação oficial descreve as
permissões específicas; o programa não amplia scopes nem troca conta automaticamente.
Não cole credenciais no chat, na configuração, no plano ou no repositório.

O journal fica ao lado do arquivo de entrada, pode ser escolhido com `--journal`
e deve ser preservado localmente entre execuções. Ele guarda identificadores e
baselines, sem token. Um lock impede execução concorrente com o mesmo journal.
Mudanças humanas no corpo ou em valores gerenciados geram conflito, sem sobrescrita.
O status de itens existentes é preservado. Não há merge automático de checklists.

Erro de rede numa mutação deixa intenção incerta no journal. Confira o resultado
real antes de usar `--ack-uncertain`; isso autoriza reconciliar novamente. Não
apague o journal para esconder conflitos. Operações já concluídas podem permanecer
após falha parcial; não há rollback distribuído. Rate limit encerra a execução com
erro e preserva o estado de retomada, sem repetição agressiva ou automática.

## MCP para agentes

O servidor stdio `node bin/ghpo-mcp.js RAIZ_AUTORIZADA` expõe quatro ferramentas
`project_plan`, `project_organize`, `project_reconcile` e `project_metrics`. A organização em lote aplica
com `apply: true` apenas quando as mudanças estiverem autorizadas; por padrão,
consulta diferenças. `project_metrics` é uma leitura explícita sob demanda, sem
arquivo ou execução automática. Os arquivos devem estar dentro da raiz selecionada;
links para fora são rejeitados. A raiz precisa incluir a configuração e a pasta de saída.

Para criar um plano a partir da conversa, use `project_organize` com `planId`,
`account` e `plan`. A primeira chamada cria uma referência em
`.draftus/plans/PLAN_ID.json` dentro da raiz autorizada. A prévia é padrão. Use
`apply: true` quando a escrita no alvo estiver autorizada. Um exemplo de argumentos
para uma prévia é

```json
{
  "planId": "agenda",
  "account": "octocat",
  "plan": {
    "namespace": "agenda",
    "target": {
      "owner": "octocat",
      "ownerType": "user",
      "repositories": ["octocat/agenda"]
    },
    "profile": "simple",
    "common": { "area": "Agenda", "labels": ["exemplo"] },
    "issues": [
      {
        "key": "cadastro",
        "title": "Cadastrar evento",
        "kind": "feature",
        "impact": "high",
        "effort": "medium",
        "tasks": ["Validar campos"],
        "acceptance": ["Evento pode ser consultado"]
      }
    ]
  }
}
```

Nas chamadas seguintes, envie `planId`, `account` e `changes` para atualizar
issues por `key` ou acrescentar uma nova. Por exemplo,
`changes: {"issues":[{"key":"cadastro","impact":"low"}]}`. `common` fornece
valores padrão na criação e, em `changes`, para issues novas. Os campos de uma
issue prevalecem sobre esses valores. Outras propriedades editáveis em
`changes` substituem o valor inteiro. Para reaplicar, omita `plan` e `changes`.
O plano aceita também os campos da configuração completa, como `milestones`,
`typeMode`, `rules`, `views` e `fieldNames`. Em cada issue, `repo`, `milestone` e
`planning` permitem escolher repositório, marco e datas ou peso. Em `changes`,
`milestones`, `typeMode`, `rules`, `views` e `fieldNames` substituem a definição
anterior. O alvo e o namespace permanecem fixos.
O journal fica ao lado do plano e deve ser preservado. A prévia e alterações do
plano local podem gravar esse arquivo local. A escrita no GitHub exige `apply: true`.
Use `configPath` para continuar usando arquivos de configuração existentes.

Para reduzir repetição em planos novos, `common` aceita também `tasks`,
`acceptance` e `objective`. Tarefas e critérios comuns são unidos aos específicos,
sem duplicação. `chains` descreve uma sequência explícita de chaves em que cada
issue bloqueia a seguinte. O compilador continua rejeitando ciclos e chaves ausentes.

Quando várias issues seguem o mesmo padrão, declare `templates` com campos
`title`, `objective`, `tasks` e `acceptance`. Cada issue pode usar `template` e
`values` para preencher variáveis declaradas. Por exemplo

```json
{
  "templates": { "consulta": {
    "title": "Consultar {{item}}",
    "objective": "Exibir {{item}}",
    "tasks": ["Validar {{item}}"],
    "acceptance": ["{{item}} visível"]
  } },
  "issues": [{ "key": "consulta", "template": "consulta", "values": { "item": "evento" } }]
}
```

Os valores precisam vir do escopo. A ferramenta rejeita variáveis ausentes e não
deduz requisitos. Em `changes`, envie `templates` junto com as issues que os usam.
Para respostas menores, `response: "compact"` retorna contagens, link do Project
e pendências. O padrão `full` mantém operações e URLs das issues.

### Backlog já escrito em Markdown

Envie `plan.sourcePath` em vez de repetir o texto das issues na chamada. O arquivo
precisa estar dentro da raiz autorizada e seguir o formato explícito abaixo.
O agente ainda informa `planId`, `account`, `plan.namespace` e `plan.target`.

```markdown
# Agenda
## cadastro | Cadastrar evento
### Objetivo
Registrar um evento.
### Planejamento
- kind: feature
- impact: high
- effort: medium
### Tarefas
- Validar campos
### Aceite
- Evento consultável
```

Em Planejamento, `dependsOn`, `labels` e `refs` aceitam listas separadas por vírgula.
Os demais campos aceitos são `kind`, `impact`, `effort`, `type`, `priority`, `size`,
`area`, `sprint`, `repo` e `milestone`. O importador rejeita linhas ambíguas.
Para adoção, `number` recebe o número inteiro e `preserveContent` aceita `true`
ou `false`. A chamada MCP exige também `adoptExisting: true` para autorizar a adoção.
A importação salva uma cópia expandida no plano local. Depois, use `changes` para
editar o plano ou um novo `planId` para importar outra versão do arquivo.

O servidor pode ser iniciado com `node bin/ghpo-mcp.js RAIZ_AUTORIZADA --source`.
Esse catálogo reduzido expõe somente `project_organize` para o fluxo Markdown e
retorna respostas compactas por padrão. Use o servidor normal para métricas,
planejamento e opções avançadas. Não é necessário alterar a configuração global
do Codex para experimentar o catálogo em uma sessão própria.

### Issues existentes e vínculos

`project_reconcile` trata vínculos, campos existentes, dependências nativas e views
sem reescrever títulos, descrições, rótulos ou estado das issues. Para cinco issues
do mesmo repositório, envie os números uma vez e compartilhe os valores desejados.

```json
{
  "account": "octocat",
  "target": {
    "owner": "octocat",
    "ownerType": "user",
    "repositories": ["octocat/agenda"],
    "projectNumber": 1
  },
  "numbers": [10, 11, 12, 13, 14],
  "values": { "Priority": "High", "Tamanho": "S" },
  "apply": true
}
```

Sem `apply`, retorna prévia. O Project, as issues, os campos e as opções precisam
existir. A operação não cria issues, Projects ou definições de campo. Ela rejeita
issues marcadas como duplicadas e valida as operações antes de começar a escrita.
Alterações parciais podem permanecer após falha de rede. Releia a prévia e o estado
remoto antes de repetir, pois não há transação distribuída.

Para dependências ou valores diferentes, use
`issues: [{"key":"a","number":10},{"key":"b","number":11,"dependsOn":["a"]}]`.
`values` dentro de uma issue prevalece sobre os valores compartilhados. Dependências
existentes não são apagadas. `views: ["Backlog","Kanban"]` pode ser usado sozinho
com `target`, sem selecionar issues. Views divergentes são preservadas e geram erro.

Também é possível enviar `configPath` dentro da raiz autorizada. O arquivo contém
`target`, `numbers` ou `issues`, `values` e `views`. Na CLI, execute
`node bin/ghpo.js reconcile CONFIG --account LOGIN` para prévia e acrescente
`--yes` para aplicar. Os resultados são contagens por funcionalidade.

Para organizar uma issue existente pelo MCP, declare `number`, `repo` quando houver
mais de um repositório, e `preserveContent: true` na issue. Envie `adoptExisting: true`
na chamada para autorizar a adoção e os metadados declarados. O título e o corpo
originais são preservados, com um marcador de gerenciamento acrescentado ao corpo.
O cartão é vinculado ao identificador nativo dessa issue. A ferramenta salva sua
identidade no journal e consulta diretamente pelo número nas execuções seguintes.

Título coincidente sem identidade explícita interrompe a criação e informa os
números candidatos. A ferramenta também rejeita cartões nativos duplicados e
rascunhos correspondentes. Não remove duplicatas existentes automaticamente.
Uma issue fechada recém-vinculada recebe o Status concluído configurado. O estado
da issue é preservado. Um cartão Done com issue aberta gera pendência, pois mudar
Status no Project depende do workflow correspondente para fechar a issue.

`node scripts/audit-github-links.js` consulta os repositórios pessoais e Projects
pessoais acessíveis e salva `work/github-link-audit.json`. O arquivo contém dados
da conta e permanece fora do Git. A auditoria sinaliza títulos coincidentes para
revisão e não deduz vínculos com base apenas em nomes.

Nenhuma configuração global do Codex foi alterada. Para conectar no cliente MCP
escolhido, configure o comando Node e os dois argumentos (script e raiz), usando
caminhos absolutos. Isso é configuração local; não publica um serviço na internet.
O agente continua responsável por respeitar as instruções e autorizações do projeto.
