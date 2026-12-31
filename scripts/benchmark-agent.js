// Piloto de geração: não substitui o benchmark ponta a ponta descrito no escopo.
import { spawn } from "node:child_process";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { compile, renderIssue, assert } from "../src/core.js";
import { requireIncludedUsage } from "./usage-check.js";
const count = Number(process.argv[2] ?? 5),
  pairs = Number(process.argv[3] ?? 1);
assert(
  Number.isInteger(count) && count >= 1 && count <= 50,
  "Quantidade entre 1 e 50.",
);
assert(
  Number.isInteger(pairs) && pairs >= 1 && pairs <= 5,
  "Pares entre 1 e 5.",
);
assert(
  process.argv.includes("--run"),
  "Passe --run somente após confirmar franquia, custo zero e autorização.",
);
const base = JSON.parse(
  await readFile(new URL("../examples/sprints.json", import.meta.url), "utf8"),
);
base.issues = Array.from({ length: count }, (_, index) => ({
  key: `t${index + 1}`,
  title: `Entregar item ${index + 1} da agenda`,
  kind: index % 3 === 0 ? "task" : "feature",
  impact: index % 2 === 0 ? "high" : "normal",
  effort: index % 2 === 0 ? "small" : "medium",
  sprint: "S1",
  area: "Agenda",
  tasks: [`Implementar comportamento do item ${index + 1}`],
  acceptance: [`Comprovar o resultado do item ${index + 1}`],
  ...(index ? { dependsOn: [`t${index}`] } : {}),
}));
const plan = compile(base),
  root = resolve(`work/benchmark-agent/${count}-${Date.now()}`);
await mkdir(root, { recursive: true });
const standard = `Título: [Sprint][Tamanho] título. Corpo em Markdown com Objetivo (objective ou title), Planejamento (tipo, prioridade, tamanho, sprint/período e funcionalidade), Tarefas e Critérios de aceitação como checklists e Dependências usando @chave. kind task/docs/test=>Task, feature=>Feature, bug=>Bug. impact high=>High, normal=>Medium. effort small=>S, medium=>M. Sprint S1: 2026-12-07 a 2026-12-20. Não invente conteúdo. Preserve cada texto fornecido. Não use ferramentas, não leia arquivos. Retorne apenas JSON válido.`;
const input = `${standard}\nFonte de fatos:\n${JSON.stringify(base)}`;
await writeFile(resolve(root, "input.json"), JSON.stringify(base, null, 2));
const results = [];
async function run(route, pair) {
  await requireIncludedUsage();
  const output = resolve(root, `${pair}-${route}.json`),
    prompt =
      route === "manual"
        ? `${input}\nProduza {"issues":[{"key":"...","title":"...","body":"...","type":"...","priority":"...","size":"...","sprint":"...","dependsOn":[]}]} com todos os itens expandidos.`
        : `${input}\nA ferramenta já contém o padrão acima. Produza a configuração original completa em JSON, omitindo defaults que não são fatos. Ela será compilada deterministicamente para gerar as issues.`;
  const start = performance.now();
  let events = "",
    stderr = "";
  await new Promise((ok, bad) => {
    const child = spawn(
      "codex",
      [
        "exec",
        "--json",
        "--ignore-user-config",
        "--ephemeral",
        "--sandbox",
        "read-only",
        "--skip-git-repo-check",
        "--output-last-message",
        output,
        "-",
      ],
      { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
    );
    const timer = setTimeout(() => child.kill(), 180000);
    child.on("error", bad);
    child.stdout.on("data", (d) => (events += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (code) => {
      clearTimeout(timer);
      code === 0
        ? ok()
        : bad(new Error(`Codex falhou (${code}); consulte o log local.`));
    });
    child.stdin.end(prompt);
  });
  await writeFile(resolve(root, `${pair}-${route}.jsonl`), events);
  await writeFile(resolve(root, `${pair}-${route}.stderr.txt`), stderr);
  const records = events
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return {};
      }
    });
  const usage = records.findLast((e) => e.type === "turn.completed")?.usage;
  assert(usage, "Execução sem medição real de tokens.");
  const raw = await readFile(output, "utf8");
  let valid = false,
    qualityError = null;
  try {
    const value = JSON.parse(
      raw.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, ""),
    );
    if (route === "tool") {
      const generated = compile(value);
      assert(
        generated.digest === plan.digest,
        "Configuração difere dos fatos esperados.",
      );
      valid = true;
    } else {
      assert(value.issues?.length === count, "Quantidade de issues incorreta.");
      for (const expected of plan.issues) {
        const issue = value.issues.find((i) => i.key === expected.key);
        assert(issue, "Chave ausente.");
        const rendered = renderIssue(plan, expected);
        for (const name of ["title", "type", "priority", "size", "sprint"])
          assert(
            issue[name] ===
              (name === "title" ? rendered.title : expected[name]),
            `Campo ${name} divergente em ${expected.key}.`,
          );
        assert(
          JSON.stringify(issue.dependsOn) ===
            JSON.stringify(expected.dependsOn),
          "Dependências divergentes.",
        );
        for (const str of [
          expected.objective,
          ...expected.tasks,
          ...expected.acceptance,
        ])
          assert(
            issue.body?.includes(str),
            `Conteúdo ausente em ${expected.key}.`,
          );
        for (const dep of expected.dependsOn)
          assert(issue.body.includes(`@${dep}`), "Referência ausente.");
        for (const heading of [
          "Objetivo",
          "Planejamento",
          "Tarefas",
          "Critérios de aceitação",
        ])
          assert(issue.body.includes(heading), `Seção ${heading} ausente.`);
      }
      valid = true;
    }
  } catch (e) {
    qualityError = e.message;
  }
  const result = {
    pair,
    route,
    usage,
    valid,
    qualityError,
    elapsedMs: Math.round(performance.now() - start),
  };
  results.push(result);
  console.log(JSON.stringify(result));
  await writeFile(
    resolve(root, "results.json"),
    JSON.stringify(
      {
        kind: "generation-pilot",
        count,
        pairs,
        limitation:
          "Geração de conteúdo apenas. Não mede chamadas GitHub, manutenção ou configuração de views; não comprova a meta ponta a ponta.",
        results,
      },
      null,
      2,
    ),
  );
}
for (let pair = 0; pair < pairs; pair++) {
  for (const route of pair % 2 ? ["tool", "manual"] : ["manual", "tool"])
    await run(route, pair);
}
const total = (r) =>
  results
    .filter((x) => x.route === r)
    .reduce((n, x) => n + x.usage.input_tokens + x.usage.output_tokens, 0);
console.log(
  JSON.stringify({
    root,
    manual: total("manual"),
    tool: total("tool"),
    reductionPercent: 100 * (1 - total("tool") / total("manual")),
    qualityPassed: results.every((r) => r.valid),
    acceptance: "inconclusivo: piloto não mede a tarefa completa",
  }),
);
