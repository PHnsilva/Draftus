# Uso da ferramenta local

## Instalação

Node.js >=24 e Git são suficientes para gerar planos e executar testes. Não é
necessário instalar pacotes npm, servidor ou chave de IA. Execute a CLI diretamente
do checkout. O código permanece privado e sem licença de redistribuição definida.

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

Regras padrão: feature/bug/task/docs/test mapeiam para Feature/Bug/Task; impacto
critical/high/normal/low define Urgent/High/Medium/Low; esforço small/medium/large
define S/M/L. `defaults` muda padrões e `rules.typeByKind`, `priorityByImpact` e
`sizeByEffort` mudam os mapeamentos. Overrides em `type`, `priority` e `size` da
issue prevalecem. Tipo, prioridade e tamanho constam no corpo e nos campos próprios.
`labels` define rótulos; o comando não cria categorias de negócio sem configuração.

`fieldNames` adapta nomes locais, por exemplo `{"Priority":"Prioridade"}`. Views
podem ser presets ou objetos com `preset`, `name` e `filter`; assim `Sprints` pode
chamar-se `Sprints e carga`. Os presets adicionais `Dependências` e `Evolução do
acervo` são opcionais. Views existentes são reaproveitadas, e diferenças são relatadas.

Cada issue aceita `planning: {"weight":3,"start":"2026-12-07","end":"2026-12-09"}`.
Isso usa campos Peso, Início planejado e Entrega planejada, cujos nomes também são
configuráveis. Peso zero é válido. Datas são explícitas: tamanho não é convertido
automaticamente em prazo. Omitir esses valores preserva campos existentes.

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
sem incluir rascunhos. Confira o resultado: datas do Roadmap, marcadores e workflows
têm limitações de API e não são declarados validados apenas por terem sido copiados.
O programa não apaga views extras de um template nem altera definições globais.

## Autenticação e recuperação

Para GitHub remoto, use o GitHub CLI instalado e autenticado pela própria pessoa
ou `GH_TOKEN`/`GITHUB_TOKEN` no processo. A ferramenta não armazena o token. A conta
informada em `--account` deve corresponder à conta ativa; para Projects pessoais,
ela também deve ser o owner. Esta versão atende `github.com`.

Se o executável não estiver no PATH, `GHPO_GH_PATH` aceita seu caminho absoluto.
Foi reutilizada a sessão existente do GitHub CLI de PHnsilva, sem novo login,
ampliação de permissões ou token escrito em arquivo. Não confundir código privado
com dispensa de autenticação: operações remotas sempre exigem acesso da pessoa.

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

O servidor stdio `node bin/ghpo-mcp.js RAIZ_AUTORIZADA` expõe duas ferramentas:
`project_plan` e `project_organize`. A segunda faz a configuração e aplicação em lote
com `apply: true` apenas quando as mudanças estiverem autorizadas. O padrão consulta
diferenças. Os arquivos devem estar dentro da raiz selecionada; links para fora são
rejeitados. A raiz precisa incluir a configuração e a pasta de saída.

Nenhuma configuração global do Codex foi alterada. Para conectar no cliente MCP
escolhido, configure o comando Node e os dois argumentos (script e raiz), usando
caminhos absolutos. Isso é configuração local; não publica um serviço na internet.
O agente continua responsável por respeitar as instruções e autorizações do projeto.
