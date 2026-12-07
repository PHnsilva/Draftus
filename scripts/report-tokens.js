// Auditoria consolidada. Não inicia modelos, não acessa rede e não executa snapshots.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { audit } from "./audit-comparison.js";
const definitions = [
  ["s1-5", "comparacao-mcp", "simple-5", "Série 1"],
  ["s1-20", "comparacao-mcp", "sprints-20", "Série 1"],
  ["s2-20", "comparacao-mcp-serie2", "sprints-20", "Série 2"],
  ["s2-50", "comparacao-mcp-serie2", "kanban-50", "Série 2"],
  ["s3-50", "comparacao-mcp-serie3", "kanban-50", "Série 3"],
  ["sol-20", "comparacao-mcp-sol", "sprints-20", "Controle Sol"],
];
const rows = [];
for (const [id, base, folder, label] of definitions) {
  const root = join("docs/evidencias", base);
  const value = await audit(join(root, folder), {
    sourceBundle: join(root, "fontes-congeladas.json"),
  });
  rows.push({ id, label, base, folder, ...value });
}
const pilot = await audit("docs/evidencias/comparacao-mcp/piloto-5");
const selected = ["sol-20", "s2-20", "s3-50"].map((id) =>
  rows.find((r) => r.id === id),
);
const allPairs = rows.flatMap((r) =>
  r.pairs.map((p) => ({
    ...p,
    series: r.label,
    model: r.model,
    count: r.count,
  })),
);
const originalManifest = JSON.parse(
  await readFile(
    "docs/evidencias/comparacao-mcp/matriz-planejada.json",
    "utf8",
  ),
);
const neverStarted =
  originalManifest.scenarios.length * originalManifest.pairsPerScenario -
  rows
    .filter((r) => r.label === "Série 1")
    .reduce((n, r) => n + r.pairs.length, 0);
const summary = {
  date: "2026-12-07",
  currentComparisons: selected.map(({ samples, ...r }) => r),
  allMainPairs: allPairs.length + neverStarted,
  executedMainPairs: allPairs.filter(
    (p) => p.manualTokens !== null && p.toolTokens !== null,
  ).length,
  validMainPairs: allPairs.filter((p) => p.valid).length,
  invalidExecutedPairs: allPairs.filter(
    (p) => p.manualTokens !== null && p.toolTokens !== null && !p.valid,
  ).length,
  missingPairs:
    neverStarted +
    allPairs.filter((p) => p.manualTokens === null || p.toolTokens === null)
      .length,
  totalMeasuredTokensIncludingInvalidAndPilot: [...rows, pilot].reduce(
    (n, r) => n + r.manualTokens + r.toolTokens,
    0,
  ),
  crossModelOrVersionAggregate: null,
  reason:
    "Modelos e versões da interface são apresentados separadamente; nenhuma média entre eles.",
  artifactsReaudited: true,
};
await writeFile(
  "docs/evidencias/comparacao-tokens-resumo.json",
  JSON.stringify(summary, null, 2) + "\n",
);
const n = (v) => v.toLocaleString("pt-BR"),
  p = (v) =>
    v === null
      ? "Inválido/incompleto"
      : v.toLocaleString("pt-BR", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }) + "%";
const overview = selected
  .map(
    (r) =>
      `| ${r.model} | ${r.count} / ${r.profile} | ${r.pairs.length} | ${n(r.manualTokens)} | ${n(r.toolTokens)} | ${p(r.reductionPercent)} |`,
  )
  .join("\n");
const pairs = selected
  .flatMap((r) =>
    r.pairs.map(
      (v) =>
        `| ${r.label}/${r.model} | ${r.count}/${v.pair + 1} | ${n(v.manualTokens)} | ${n(v.toolTokens)} | ${p(v.reductionPercent)} |`,
    ),
  )
  .join("\n");
const historical = rows
  .map(
    (r) =>
      `| ${r.label} | ${r.model}/${r.count} | ${r.pairs.filter((p) => p.valid).length}/${r.pairs.length} | ${n(r.manualTokens)} | ${n(r.toolTokens)} | ${p(r.reductionPercent)} |`,
  )
  .join("\n");
const usage = selected
  .flatMap((r) =>
    r.samples.map(
      (s) =>
        `| ${r.label}/${r.count}/${s.pair + 1}/${s.route} | ${n(s.usage.input_tokens)} | ${n(s.usage.cached_input_tokens)} | ${n(s.usage.output_tokens)} | ${n(s.usage.reasoning_output_tokens)} |`,
    ),
  )
  .join("\n");
const sol = selected[0],
  luna20 = selected[1],
  luna50 = selected[2],
  bad = luna50.pairs.filter((v) => v.reductionPercent < 0);
const fence = String.fromCharCode(96).repeat(3);
const md = `# Draftus: comparação auditável de tokens

Atualizado em 07/12/2026. **Draftus economizou tokens em alguns testes, mas não de forma consistente em todas as execuções.** O controle com gpt-6.2-sol mediu ${p(sol.reductionPercent)} de economia em dois pares de 20 issues, sem erros. Com Luna, o resultado foi menor ou misto. Não há evidência de redução garantida para qualquer tarefa.

## Comparações atuais

Totais das repetições de cada linha. Esforço medium e Codex CLI 0.174.0. Cada comparação usa o mesmo modelo, fatos, estado inicial e critérios nas duas rotas. Não calculamos uma média entre modelos ou versões do adaptador.

| Modelo | Issues/perfil | Pares | Sem Draftus | Com Draftus | Redução agregada |
| --- | --- | --- | --- | --- | --- |
${overview}

No controle Sol, ambos os pares passaram sem correções. Na série Luna de 20 issues, os três pares também passaram sem correções. Em 50 issues com Luna, o agregado de ${p(luna50.reductionPercent)} esconde dois aumentos individuais: ${bad.map((v) => p(-v.reductionPercent)).join(" e ")}. Um deles misturou importação genérica com o organizador e precisou reiniciar; esse custo foi incluído. Outro gastou mais mesmo passando sem erro reportado. Portanto, evitar retrabalho pode ajudar, mas não explica sozinho toda a variação.

## Pares individuais das comparações atuais

Percentual positivo é redução; negativo é aumento de tokens com Draftus.

| Série/modelo | Issues/par | Sem Draftus | Com Draftus | Redução |
| --- | --- | --- | --- | --- |
${pairs}

## Método

O cenário é criação inicial de Issues e Projects em um GitHub simulado, com os fatos já preparados. O núcleo real compile/sync do produto foi executado por um MCP de benchmark. Não medimos o transporte GitHub de produção, sua autorização ou o fluxo completo de preparar os fatos e fazer manutenção.

A rota sem Draftus recebeu um padrão conciso e reutilizável e um importador genérico em lote. Ele resolve IDs/referências e não gera Markdown nem aplica metodologia. O cliente permite agrupar chamadas e montar payloads programaticamente; não forçamos uma chamada por issue, repetição de cada ID ou escrita manual de cada corpo. A rota com Draftus tinha a mesma interface e também project_organize.

Usamos sessões independentes, ordem alternada e protocolos congelados antes de cada série, com hashes das fontes e entradas. Todos os custos de texto/código gerado, schemas, retornos, erros e correções reportados na sessão foram contados. O trabalho do chat controlador para construir o runner não foi atribuído artificialmente a nenhuma rota.

Um verificador externo ao modelo releu o estado final e conferiu títulos, fatos, checklists sem itens extras, tipos, rótulos, Status, prioridade, tamanho, funcionalidades, calendário/períodos, dependências/URLs, campos, layouts, filtros e agrupamentos. Não usamos outro modelo julgador. A auditoria também verificou que as sessões não executaram comandos de shell nem chamaram ferramentas externas ao fixture.

O controle Sol foi planejado separadamente, com dois pares, depois de o catálogo model/list confirmar gpt-6.2-sol como padrão disponível e medium como esforço suportado. Não se deve atribuir diferenças entre as séries exclusivamente ao modelo, porque os cenários e a interface de teste também variaram.

## Evolução do adaptador e resultados preservados

Na série 1, três pares de 5 issues mediram 34,66% de redução agregada, incluindo correções. Um par de 20 issues passou e outro ficou inválido; o limite preventivo de franquia interrompeu o restante. O piloto exploratório separado mediu ${p(pilot.reductionPercent)}. Esses dados estão preservados em comparacao-mcp e no relatório da série 1.

Antes da série 2, tipamos os agrupamentos e permitimos atualizar views existentes no importador genérico. Os três pares de 20 passaram. Em 50 issues, um par passou e dois ficaram inválidos: um deixou uma view extra e outro manteve tipo incorreto no texto de uma issue. Nenhum percentual foi aceito para esses pares ou para a série incompleta em qualidade.

Antes da série 3, acrescentamos diagnósticos com chave/valor e reinício do fixture com preservação da tentativa anterior, igualmente disponíveis nas duas rotas. Repetimos os três pares inteiros de 50 issues, inclusive o controle que já passara; mantivemos os critérios e o verificador. Todos os pares passaram. Reinícios e correções integram seus tokens; snapshots anteriores ficam em attempts.jsonl. O controle Sol usou essa mesma versão da interface.

Durante a série 3, a pedido de Pedro, o chat e os metadados do repositório foram renomeados para Draftus. O diretório, fontes, regras e fatos congelados permaneceram iguais; o evento está registrado na pasta da série. O controle Sol iniciou depois dessa renomeação.

| Série | Modelo/issues | Pares válidos/previstos | Sem Draftus, todos executados | Com Draftus, todos executados | Redução se série válida |
| --- | --- | --- | --- | --- | --- |
${historical}
| Série 1 | gpt-6-luna/50 | 0/3 | Não executado | Não executado | Sem medição |

Os totais históricos incluem os consumos dos pares inválidos, sem convertê-los em ganho. Foram medidos ${n(summary.totalMeasuredTokensIncludingInvalidAndPilot)} tokens nestas séries MCP, incluindo piloto e falhas. Nenhum resultado desfavorável foi apagado. A série 1 foi interrompida na reserva preventiva de 85%; as séries posteriores retomaram com franquia disponível e sem créditos adicionais.

## Contagem sem dupla soma

As métricas são eventos nativos turn.completed.usage, não estimativas por caracteres. Total = input_tokens + output_tokens. Cache já integra a entrada; raciocínio já integra a saída e não foi somado novamente. Contagem de tokens não é economia de dinheiro nem uma estimativa de cota ponderada por cache. As relações entre essas parcelas são descritas nas fontes oficiais de [raciocínio](https://developers.openai.com/api/docs/guides/reasoning) e [cache](https://developers.openai.com/api/docs/guides/prompt-caching).

| Série/issues/par/rota | Entrada | Cache na entrada | Saída | Raciocínio na saída |
| --- | --- | --- | --- | --- |
${usage}

## Recalcular sem IA ou rede

Cada diretório em docs/evidencias contém a matriz planejada, inputs, protocolos, hashes/fontes congeladas, eventos JSONL, chamadas MCP, estados finais e auditorias. As fontes em base64 são somente conferidas por hash e não são executadas. Os fixtures são genéricos, sem credenciais ou conteúdo corporativo.

${fence}powershell
node scripts/report-comparison.js
node scripts/report-tokens.js
node scripts/audit-comparison.js docs/evidencias/comparacao-mcp-sol/sprints-20 - docs/evidencias/comparacao-mcp-sol/fontes-congeladas.json
${fence}

## Limites e conclusão

Há economia observada no recorte medido, especialmente no controle Sol, e há contraexemplos de aumento com Luna. As amostras são pequenas, não aleatórias; tamanho e perfil variam juntos. Não fornecem uma garantia estatística para novos projetos, outros modelos, manutenção, preparação dos fatos ou a API real. A integração real no Project 13 foi validada funcionalmente antes; não é a fonte destes percentuais. O requisito original de 50% continua sem aceite. O próximo passo técnico é tornar o uso pelo agente mais consistente e repetir o fluxo real completo antes de fazer promessa geral de economia.
`;
await writeFile("docs/comparacao-tokens.md", md);
console.log(
  JSON.stringify({
    comparisons: selected.map((r) => ({
      model: r.model,
      count: r.count,
      reduction: r.reductionPercent,
      pairs: r.pairs.length,
    })),
    totalMeasuredTokens: summary.totalMeasuredTokensIncludingInvalidAndPilot,
  }),
);
