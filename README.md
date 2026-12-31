# Draftus

> **Licença:** [Licença Proprietária de Consulta (LPC) 1.0](LICENSE). Quer usar, adaptar ou integrar esta ferramenta? Envie uma breve descrição para [PHnsilva1@gmail.com](mailto:PHnsilva1@gmail.com) e aguarde autorização expressa por escrito antes de começar. Consulte [LICENSE](LICENSE) para os termos completos.

Ferramenta para organizar GitHub Projects entre repositórios e organizações.

Repositório: [PHnsilva/Draftus](https://github.com/PHnsilva/Draftus). A visibilidade
verificada no GitHub em 13/12/2026 é pública, apesar da instrução local de preservar
o repositório privado. Esta entrega não alterou a configuração remota nem publicou
as mudanças locais.
O nome Draftus foi definido por Pedro em 07/12/2026. Os comandos `ghpo`, variáveis
`GHPO_*` e marcadores de gerenciamento continuam estáveis para preservar integrações
e baselines. Os artefatos históricos mantêm o conteúdo usado nas medições.

MVP local implementado, com testes funcionais e integração real no Project 13 de
`PHnsilva/base-de-projetos` e em um Project privado sintético de organização. O
aceite da meta de tokens continua pendente. Node.js >=24, sem dependências de
produção e sem chamadas a modelos dentro da ferramenta.

- [Escopo, decisões e protocolo de medição](docs/escopo-mvp.md)
- [Como instalar e usar CLI/MCP](docs/uso.md)
- [Cobertura e limitações por recurso](docs/capacidades.md)
- [Testes e medição real do piloto](docs/validacao.md)
- [Investigação de redução de tokens](docs/investigacao-tokens.md)
- [Organização, vínculos e tokens por etapa](docs/fluxo-completo.md)
- [Medição isolada por funcionalidade](docs/medicao-por-funcao.md)
- [Matriz completa de funcionalidades e estado das medições](docs/matriz-funcionalidades.md)
- [Retomada: tokens medidos no catálogo inteiro](docs/medicao-catalogo.md)
- [Comparação de tokens com evidências auditáveis](docs/comparacao-tokens.md)
- [Relatório da comparação em PDF](docs/comparacao-tokens.pdf)
- [Manual em PDF](docs/manual.pdf)
- [Arquitetura atual em PNG](docs/diagramas/proposta.png)
- [Configuração do exemplo real](examples/base-de-projetos.json)

O MVP concentra-se em GitHub Issues e Projects, com configuração por finalidade,
padronização automática e meta de pelo menos 50% menos tokens no uso pelo agente.
A meta ponta a ponta ainda não foi comprovada. O piloto de geração de cinco issues
mediu 1,43% menos tokens totais, abaixo da meta. A referência foi inspecionada em
06/12/2026; exemplos de produto e testes usarão somente dados genéricos.

Na integração real, quatro issues descartáveis foram criadas, conferidas e removidas.
As 12 issues didáticas existentes foram adotadas preservando conteúdo e planejamento;
a segunda aplicação teve zero mutações. As seis views existentes foram mantidas.

Na organização, a integração sintética validou Project privado, rótulo `type:*`,
milestone com data, campos, view Roadmap, consulta de fluxo e reexecução sem mudanças.
O milestone, rótulo e Project foram removidos, e a issue de teste foi restaurada.
Os campos de início/alvo e os marcadores do Roadmap ainda precisam de template ou
ajuste na interface. O procedimento e seus resultados estão em `docs/validacao.md`.

As medições por MCP tiveram resultados mistos. Com gpt-6.2-sol/medium, dois pares
de 20 issues mediram 23,30% menos tokens. Com Luna, três pares de 20 mediram 1,53%;
em 50 issues o agregado economizou 4,97%, mas dois pares gastaram mais com a ferramenta.
O núcleo real foi executado com GitHub simulado e fatos já preparados. Os eventos,
estados finais, falhas e critérios estão no relatório auditável. Não há garantia de
economia geral nem aceite da meta original.

Uma rodada de generalização com Luna mediu 5,84% de economia agregada nos perfis
sprints/20, simples/5 e kanban/5; só sprints/20 superou 50%. Após compactar o prompt
e as ferramentas expostas ao caminho Draftus, um novo par simples/5 mediu 26,30% de
economia. Um par de 20 issues por sprints, sem a chamada redundante de verificação
Draftus no harness, mediu 65,18%; o controle teve erro e retry, mantidos no total. Como a rota
Draftus caiu apenas 228 tokens entre os dois pares de 20, ainda não há evidência de
ganho estável dessa última mudança. As amostras usam configuração já preparada e não
comprovam a meta ponta a ponta. Evidências e limitações estão em `docs/validacao.md`.

O MCP também aceita um plano compacto diretamente da conversa e alterações por
identificador. Quatro pares completos com 5 issues mediram **1,56%** de economia
agregada. A meta de 50% continua pendente. Consulte [uso](docs/uso.md#mcp-para-agentes)
e [validação](docs/validacao.md#plano-da-conversa-e-fluxo-completo-em-17122026).

Trabalho por issue, branch e PR focados. Pedro é o único revisor e aprovador.
A visibilidade remota está pública, embora o escopo local peça privacidade; nenhuma
mudança de visibilidade foi feita. Publicação de releases e licença continuam pendentes.

```powershell
node bin/ghpo.js plan examples/sprints.json --out work/plan.json
node --test test/*.test.js
```

Para organizar um projeto já configurado em uma chamada:

```powershell
node bin/ghpo.js organize caminho/config.json --account SEU_LOGIN
```

Por padrão isso consulta diferenças. Acrescente `--yes` para aplicar operações
autorizadas. O exemplo `octocat/agenda` é fictício e não deve ser usado como alvo real.
