# Draftus

> **Licença:** [Licença Proprietária de Consulta (LPC) 1.0](LICENSE). Quer usar, adaptar ou integrar esta ferramenta? Envie uma breve descrição para [PHnsilva1@gmail.com](mailto:PHnsilva1@gmail.com) e aguarde autorização expressa por escrito antes de começar. Consulte [LICENSE](LICENSE) para os termos completos.

Ferramenta para organizar GitHub Projects entre repositórios e organizações.

Repositório: [PHnsilva/Draftus](https://github.com/PHnsilva/Draftus), privado.
O nome Draftus foi definido por Pedro em 07/12/2026. Os comandos `ghpo`, variáveis
`GHPO_*` e marcadores de gerenciamento continuam estáveis para preservar integrações
e baselines. Os artefatos históricos mantêm o conteúdo usado nas medições.

MVP local implementado, com testes funcionais e integração real no Project 13 de
`PHnsilva/base-de-projetos`. O aceite da meta de tokens continua pendente. Node.js >=24, sem dependências
de produção e sem chamadas a modelos dentro da ferramenta.

- [Escopo, decisões e protocolo de medição](docs/escopo-mvp.md)
- [Como instalar e usar CLI/MCP](docs/uso.md)
- [Cobertura e limitações por recurso](docs/capacidades.md)
- [Testes e medição real do piloto](docs/validacao.md)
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

As medições por MCP tiveram resultados mistos. Com gpt-6.2-sol/medium, dois pares
de 20 issues mediram 23,30% menos tokens. Com Luna, três pares de 20 mediram 1,53%;
em 50 issues o agregado economizou 4,97%, mas dois pares gastaram mais com a ferramenta.
O núcleo real foi executado com GitHub simulado e fatos já preparados. Os eventos,
estados finais, falhas e critérios estão no relatório auditável. Não há garantia de
economia geral nem aceite da meta original.

Trabalho por issue, branch e PR focados. Pedro é o único revisor e aprovador.
Visibilidade privada, publicação e licença continuam sujeitos a decisão explícita.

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
