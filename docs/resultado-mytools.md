# Retorno do planejamento ao MyTools

`handoff-preview --result` registra a prévia local. Para registrar uma aplicação,
use `organize --yes` com `--work-result` e, opcionalmente, `--stage-result`.
Os caminhos abaixo são exemplos relativos à pasta do projeto onde o comando é executado.

```powershell
node bin/ghpo.js organize docs/planejamento.json --account LOGIN
node bin/ghpo.js organize docs/planejamento.json --account LOGIN --yes --work-result docs/resultado-planejamento.json --stage-result docs/etapa-planejamento.json --project-root .
```

Substitua `LOGIN` pela conta autorizada. Revise a prévia e o alvo antes de usar
`--yes`. A segunda chamada pode alterar o GitHub com as credenciais da pessoa.
Sem `--yes`, as opções de resultado são recusadas. `--project-root` define a
raiz dos caminhos do descritor. O plano e as saídas devem estar nessa raiz.
O journal mantém o padrão ao lado do plano ou o caminho de `--journal`.
Os arquivos de saída devem ser novos e distintos. A reexecução pode usar novos
nomes de saída e o mesmo journal.

O JSON `draftus-work-result` v1 contém o namespace, a referência e o hash SHA-256
do JSON da configuração serializada pelo Draftus, a URL do Project, os links das
issues por chave e os vínculos com número, repositório e ID nativo. Também contém
contagem de ações, pendências e `requiresReview`. Os links vêm da resposta da
aplicação. O resultado exige links e vínculos consistentes. O descritor contém
`stage: planning`, saídas `work-plan` e `work-result` e a validação textual.
Os caminhos são relativos à raiz. O plano é a configuração nativa de entrada.

O descritor pode ser usado no comando `record` do MyTools quando planning for a
próxima etapa da rota. A partir da instalação do MyTools, indique os caminhos do
fluxo e do descritor. Por exemplo, com o fluxo na pasta do projeto

```powershell
node fluxo-cli.cjs record CAMINHO_DO_PROJETO/fluxo.json CAMINHO_DO_PROJETO/docs/etapa-planejamento.json
```

O próprio MyTools verifica a rota, a existência dos arquivos e
registra suas impressões digitais. As pendências devem ser avaliadas antes do
registro. Para atualizar um registro já concluído, reabra a etapa no MyTools e
gere novos arquivos com nomes distintos. O Draftus não modifica o estado do fluxo.

Uma falha de sincronização preserva o journal e não gera descritor de conclusão.
Se a gravação local falhar depois da aplicação, confira o journal e o estado remoto
antes de repetir. O resultado e o descritor são gravados separadamente, portanto
uma falha de disco pode deixar apenas o primeiro arquivo. Não há transação com
o GitHub. A validação local confere a estrutura das URLs e a identidade registrada,
sem consultar novamente cada URL após a aplicação.

O contrato foi testado com o adaptador GitHub simulado em `test/work-result.test.js`.
Não houve escrita no GitHub real nesta alteração.
