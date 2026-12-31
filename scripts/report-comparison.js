// Recompõe o relatório a partir dos eventos e estados arquivados, sem IA/rede.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { audit } from "./audit-comparison.js";
const base = "docs/evidencias/comparacao-mcp",
  sources = join(base, "fontes-congeladas.json");
const manifest = JSON.parse(
  await readFile(join(base, "matriz-planejada.json"), "utf8"),
);
const budget = JSON.parse(await readFile(join(base, "franquia.json"), "utf8"));
const simple = await audit(join(base, "simple-5"), { sourceBundle: sources });
const sprints = await audit(join(base, "sprints-20"), {
  sourceBundle: sources,
});
const pilot = await audit(join(base, "piloto-5"));
const main = [simple, sprints],
  valid = main.flatMap((r) =>
    r.pairs
      .filter((p) => p.valid)
      .map((p) => ({ ...p, count: r.count, profile: r.profile })),
  );
const executed = main.flatMap((r) =>
  r.pairs.filter((p) => p.manualTokens !== null && p.toolTokens !== null),
);
const consumption = [...main, pilot].reduce(
  (n, r) => n + r.samples.reduce((m, s) => m + s.totalTokens, 0),
  0,
);
const summary = {
  date: manifest.date,
  model: manifest.model,
  effort: manifest.effort,
  cliVersion: manifest.cliVersion,
  plannedMainPairs: manifest.scenarios.length * manifest.pairsPerScenario,
  executedMainPairs: executed.length,
  validMainPairs: valid.length,
  invalidMainPairs: executed.filter((p) => !p.valid).length,
  notExecutedMainPairs:
    manifest.scenarios.length * manifest.pairsPerScenario - executed.length,
  validPairs: valid,
  completeMatrix: false,
  wholeMatrixReductionPercent: null,
  simple5AggregateReduction: simple.reductionPercent,
  sprints20ValidPairReduction: sprints.pairs[0].reductionPercent,
  exploratoryPilotReduction: pilot.reductionPercent,
  allNewSamples: [...main, pilot].reduce((n, r) => n + r.samples.length, 0),
  allNewTokensIncludingPilotAndInvalid: consumption,
  budgetStop: budget,
  checks: {
    externalStateRecheck: true,
    nativeUsageEventsRechecked: true,
    noExternalToolCalls: true,
    mainSourceHashesVerified: true,
  },
  limits: [
    "GitHub simulado, criação inicial, fatos já preparados.",
    "Não há resultado para 50 issues.",
    "Um par de 20 issues ficou inválido; sem percentual para ele e para a matriz completa.",
    "Os perfis e tamanhos variam juntos; não inferir efeito isolado do tamanho.",
    "Somente gpt-6-luna/medium e o cliente 0.174.0 foram medidos.",
  ],
};
await writeFile(
  join(base, "resumo.json"),
  JSON.stringify(summary, null, 2) + "\n",
);
const number = (n) => n.toLocaleString("pt-BR"),
  pct = (n) =>
    n.toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + "%";
const pairRows = main
  .flatMap((r) =>
    r.pairs
      .filter((p) => p.manualTokens !== null)
      .map(
        (p) =>
          `| ${r.count} / ${r.profile} | ${p.pair + 1} | ${number(p.manualTokens)} | ${number(p.toolTokens)} | ${p.valid ? pct(p.reductionPercent) : "Inválido"} |`,
      ),
  )
  .join("\n");
const usageRows = main
  .flatMap((r) =>
    r.samples.map(
      (s) =>
        `| ${r.count}/${s.pair + 1}/${s.route} | ${number(s.usage.input_tokens)} | ${number(s.usage.cached_input_tokens)} | ${number(s.usage.output_tokens)} | ${number(s.usage.reasoning_output_tokens)} |`,
    ),
  )
  .join("\n");
const fence = String.fromCharCode(96).repeat(3);
const md = `# Comparação real de tokens: com e sem o organizador

Em ${manifest.date}, a ferramenta consumiu menos tokens nos quatro pares válidos da matriz executada. Isso demonstra economia observada nestes recortes, sem exigir a meta de 50%. A matriz planejada não terminou e não fornece uma estimativa geral do produto.

| Cenário | Pares válidos | Sem organizador | Com organizador | Redução |
| --- | --- | --- | --- | --- |
| 5 issues, backlog simples | 3 | ${number(simple.manualTokens)} | ${number(simple.toolTokens)} | ${pct(simple.reductionPercent)} |
| 20 issues, sprints e dependências | 1 | ${number(sprints.pairs[0].manualTokens)} | ${number(sprints.pairs[0].toolTokens)} | ${pct(sprints.pairs[0].reductionPercent)} |

No cenário simples, o ganho variou de 1,85% a 52,60%. O agregado de 34,66% inclui as correções necessárias na rota sem organizador. Nos dois pares em que a rota genérica passou sem correções, a redução observada foi pequena: 1,85% e 1,45%. Não se deve prometer economia de 34,66% para qualquer tarefa.

## Método e igualdade do resultado

Usamos ${manifest.model}, esforço ${manifest.effort}, Codex CLI ${manifest.cliVersion}, sessões independentes e ordem alternada. Fatos e critérios foram congelados antes das repetições; hashes dos arquivos do experimento estão em cada protocolo. A proposta previa três pares por cenário de 5, 20 e 50 issues.

A rota sem organizador recebeu um padrão conciso e reutilizável e um importador genérico em lote. Esse importador resolve IDs e referências @key; não aplica metodologia, recomendações nem gera Markdown. Não obrigamos uma chamada por issue ou cópia manual de cada ID. A rota com organizador dispunha da mesma interface e de project_organize, que executou o núcleo real compile/sync. Ambas puderam agrupar chamadas pelo cliente; nenhum shell ou GitHub real foi usado.

O GitHub foi simulado em memória. Um verificador fora da sessão do modelo releu o estado final e conferiu títulos, fatos, checklists, tipos, rótulos, Status, prioridade, tamanho, funcionalidades, campos, calendário, datas no texto, dependências nativas/URLs, layouts, filtros e agrupamentos. As duas rotas tiveram o mesmo conjunto de verificações. O verificador rejeita checklists extras; não usa julgamento de outro modelo.

Tokens são os valores nativos de turn.completed.usage, não estimativas por tamanho de texto. Total = input_tokens + output_tokens. Entrada em cache já faz parte da entrada; raciocínio já faz parte da saída e não foi somado novamente. Código/texto produzido, schemas, retornos, erros e correções durante a sessão integram esses totais. A preparação deste runner pelo chat controlador não é atribuída artificialmente a nenhuma rota. A medição é de tokens, não de dinheiro ou desconto de cache. A relação entre essas parcelas está descrita nas fontes oficiais de [raciocínio](https://developers.openai.com/api/docs/guides/reasoning) e [cache](https://developers.openai.com/api/docs/guides/prompt-caching).

## Todos os pares da matriz que chegaram a executar

| Issues / perfil | Par | Sem organizador | Com organizador | Redução |
| --- | --- | --- | --- | --- |
${pairRows}

O segundo par de sprints ficou inválido. A rota genérica forneceu columns como array e depois group como objeto. O importador original não permitia atualizar uma view já criada, dificultando a correção. Esse resultado não é evidência de economia nem de superioridade de qualidade da ferramenta. O schema e o importador foram corrigidos depois do experimento e ganharam teste local; essa versão corrigida ainda não foi medida com modelo. As fontes anteriores foram preservadas em fontes-congeladas.json.

O par restante de sprints e os três pares de 50 issues não começaram: o guard interrompeu novas amostras quando a utilização da franquia passou do limite preventivo de 85%; a consulta seguinte mostrou 87%. Não compramos nem usamos créditos adicionais. Foram executados 5 dos 9 pares planejados: quatro válidos e um inválido. Não calculamos economia para a matriz incompleta.

## Parcelas de uso, sem dupla contagem

As linhas incluem também as duas amostras do par inválido. Cache e raciocínio são detalhes dos totais, não descontos aplicados à comparação.

| Issues/par/rota | Entrada | Cache na entrada | Saída | Raciocínio na saída |
| --- | --- | --- | --- | --- |
${usageRows}

Um piloto exploratório anterior, separado da matriz congelada, também concluiu o cenário de 5 issues: ${number(pilot.manualTokens)} versus ${number(pilot.toolTokens)}, redução de ${pct(pilot.reductionPercent)}. Ele não substitui as repetições e não foi incorporado ao agregado principal. O consumo de todas as novas sessões, incluindo piloto e par inválido, foi ${number(consumption)} tokens; nenhum resultado negativo ou inválido foi apagado.

## Evidências e reprodução

Em docs/evidencias/comparacao-mcp estão a matriz planejada, inputs, protocolos, respostas/chamadas MCP, eventos nativos JSONL, estados finais, veredictos e auditorias. Não há credenciais ou conteúdo corporativo nos fixtures. As fontes congeladas em base64 são somente evidência: o auditor verifica seus hashes e não executa esse conteúdo.

Recalcular e conferir os eventos/estados arquivados, sem IA nem rede:

${fence}powershell
node scripts/report-comparison.js
node scripts/audit-comparison.js docs/evidencias/comparacao-mcp/simple-5 - docs/evidencias/comparacao-mcp/fontes-congeladas.json
${fence}

Para novas medições, após verificar franquia disponível, escolha o executável em GHPO_CODEX_PATH se necessário:

${fence}powershell
node scripts/benchmark-mcp.js 5 3 simple --model gpt-6-luna --effort medium --first manual --run
${fence}

## Alcance da conclusão

Há evidência de economia observada na criação dos casos válidos por MCP. Não foram medidos manutenção, autorização ou respostas reais do GitHub, preparação inicial dos fatos, scripts arbitrários via shell nem outro modelo. As amostras são pequenas, os perfis variam junto com o tamanho e não há garantia estatística para outros projetos. A organização real no Project 13 foi validada funcionalmente antes, mas não é a fonte desta comparação de tokens. O requisito original de 50% continua sem aceite.
`;
await writeFile("docs/comparacao-tokens-serie1.md", md);
console.log(
  JSON.stringify({
    validMainPairs: valid.length,
    consumption,
    simpleReduction: simple.reductionPercent,
    sprintsValidPair: sprints.pairs[0].reductionPercent,
  }),
);
