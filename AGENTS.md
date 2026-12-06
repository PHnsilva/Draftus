# Desenvolvimento do gh-project-organizer

Responder em português. Trabalhar por issue, branch `codex/` e PR focado; Pedro é
o único revisor e aprovador. Não publicar, fazer merge, deploy ou mudar visibilidade.

O núcleo é determinístico e local, em Node.js >=24, sem dependências de produção.
Consultar `docs/uso.md`, `docs/capacidades.md` e `docs/validacao.md` antes de mudar
regras, contratos de API ou alegações de economia. Manter fontes genéricas;
nenhum texto de negócio de repositórios corporativos em exemplos ou testes.

Executar `node --test test/*.test.js` nas mudanças funcionais e registrar o resultado.
Escritas reais de integração ficam limitadas a um ambiente de teste explicitamente
autorizado. Não usar a referência corporativa como sandbox. Nunca imprimir tokens.
O benchmark com modelo só pode rodar pela franquia verificada, sem cobrança extra.
Não interpretar redução de saída ou de payload como redução total ponta a ponta.

Ao mudar arquitetura, atualizar o PNG com o Nodiagranm instalado neste perfil,
seguindo seu README. Manter Markdown/PDF de documentos longos concordantes.
