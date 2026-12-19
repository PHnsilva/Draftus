# Organização, vínculos e medição completa

Entrega ligada às issues #3, #5 e #13. Verificação local em 19/12/2026.

A organização do Draftus cria issues nativas, relaciona-as ao Project e preenche
campos, sprints, rótulos, dependências e views. O MCP passou a permitir a adoção de
issues existentes por número e preservação de conteúdo. Títulos coincidentes sem
identidade explícita impedem criação, em vez de escolher silenciosamente uma issue.
O journal mantém repositório, número e identificador remoto. A leitura direta
protege contra listagens que ainda não refletem uma criação ou fechamento recente.

Rascunhos correspondentes e cartões repetidos são interrompidos para revisão.
O Draftus preserva o estado da issue e não apaga cartões humanos. O fechamento de
uma issue e o Status do Project são propriedades diferentes. Um cartão concluído
com issue aberta é apontado como pendência de workflow ou fechamento explícito.

## Testes

72 testes passaram. Os novos casos cobrem criação indevida com título coincidente,
adoção de issue fechada, preservação do texto e estado, cartão nativo vinculado,
reexecução sem mutações, listagem incompleta, rascunhos, cartões duplicados e
divergência de fechamento.

Conflitos de identidade são devolvidos em lote antes de qualquer escrita, permitindo
ao agente revisar vários números de uma vez.

Uma prova real usou o repositório pessoal autorizado anteriormente como
`base-de-projetos`, agora `PHnsilva/Triangulum`, com mesmo ID 1170236561.
O Project temporário 18 recebeu a issue original fechada e uma issue nova.
Foram conferidos os dois vínculos nativos, o conteúdo e fechamento da original,
a dependência nativa entre as duas e zero mutações na segunda execução.
As issues 56 e 57 e o Project temporário foram excluídos após a verificação.
Uma issue diagnóstica 54 também foi removida. A primeira tentativa no nome antigo
falhou por redirecionamento. A segunda no nome atual parou porque a lista ainda
não mostrava a issue recém-fechada 55, que foi removida. Isso motivou a leitura
direta por número. Nenhuma tentativa malsucedida é apresentada como integração válida.
O campo Type não ficou disponível como coluna da view, pendência registrada.

## Tokens nativos por etapa

Dois pares com cinco issues por sprints, mesma especificação, modelo gpt-6-luna,
esforço medium e Codex CLI 0.179.0-alpha.5.1. A ordem foi alternada. Cada rota usou
uma conversa com três turnos, incluindo preparação dos argumentos, criação,
alteração e reexecução. O transporte GitHub foi simulado. O controle permitiu
importação genérica em lote e não usou o compilador do Draftus.

| Etapa | Codex manual | Draftus | Redução |
| --- | ---: | ---: | ---: |
| Preparação e criação | 114.278 | 107.113 | 6,27% |
| Alterações | 84.871 | 83.544 | 1,56% |
| Reexecução | 107.901 | 84.265 | 21,91% |
| Total | 307.050 | 274.922 | 10,46% |

O primeiro par reduziu de 143.721 para 137.472 tokens. O segundo reduziu de
163.329 para 137.450. A reexecução do segundo controle teve consumo maior e
influencia o agregado. A amostra não comprova estabilidade nem atende à meta de
50%. Os 581.972 tokens das quatro amostras incluem entrada em cache e saída,
sem somar raciocínio novamente. Não houve cobrança adicional nem uso de chave de IA.

As diferenças de uso cumulativo nativo foram conferidas por turno. O verificador
externo confere conteúdo, checklist, tipo, rótulos, prioridade, tamanho, sprint,
calendário, dependências, associação ao Project, campos, agrupamentos e views.
A repetição não pode aumentar mutações. Os estados e notificações nativas estão em
[evidências](evidencias/fluxo-2026-12-19/). Execute `node scripts/audit-phases.js`.

A medição ocorreu durante esta entrega, antes da correção final de leitura por
identidade. Ela não mede a versão final contra a anterior nem permite atribuir
ganho de tokens à prevenção de duplicatas. Descoberta prévia do escopo e chamadas
reais ao GitHub ficam fora do benchmark. A prova real acima valida os vínculos,
sem medir tokens de um agente em GitHub real.

## Análise por módulo

Alterações têm o menor ganho nesta amostra. A reexecução ganha mais, influenciada
pelo consumo variável do controle. Os três fluxos já usam operações agrupadas.
O compilador, o adaptador GitHub e o sincronizador são determinísticos e não chamam
modelos. Seus tokens aparecem nos argumentos e respostas do agente. Separar tokens
exatos entre esses módulos exige experiências isoladas adicionais. O relatório
não atribui tokens a cada função interna.

A correção de identidade elimina recriação e retrabalho em casos cobertos pelos
testes. A próxima hipótese de eficiência é reduzir o contexto necessário em
manutenção, mantendo a mesma qualidade e medindo o custo inicial. Não ampliar
rodadas caras antes de demonstrar o benefício em uma comparação pequena.

## Auditoria dos quadros existentes

A consulta pessoal cobriu 48 repositórios não arquivados, 16 Projects e 484 issues,
abertas e fechadas. Encontrou 56 issues sem vínculo nesses Projects pessoais e
quatro grupos de títulos coincidentes. Não encontrou rascunhos ou cartões nativos
repetidos no mesmo Project. A auditoria de Status verificou o campo chamado Status
e um conjunto explícito de nomes. Outros nomes e Projects de organizações exigem
consulta própria. Os resultados não permitem concluir que os títulos coincidentes
sejam duplicatas ou que toda issue deva ter Project.

Os detalhes pessoais ficam em `work/github-link-audit.json`, fora do Git.
A auditoria é somente leitura. Uma correção de quadros existentes precisa respeitar
as correlações e a intenção de cada projeto. O programa não fecha nem elimina issues
com base apenas em similaridade textual.

A revisão posterior dos candidatos confirmou que prefixos de módulos podem
representar escopos distintos. A comparação agora remove somente prefixos conhecidos
de sprint, prioridade numérica e tamanho. Prefixos semânticos permanecem no título
comparado. Os dados históricos da auditoria original continuam preservados.
