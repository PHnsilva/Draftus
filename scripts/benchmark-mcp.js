import { spawn } from "node:child_process";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { scenario } from "./comparison-fixture.js";
import { verifyState } from "./benchmark-workflow.js";
import { requireIncludedUsage } from "./usage-check.js";
import { assert, hash } from "../src/core.js";

const count = Number(process.argv[2] ?? 5),
  pairs = Number(process.argv[3] ?? 1),
  profile = process.argv[4] ?? "simple";
assert(
  process.argv.includes("--run"),
  "Passe --run para executar testes autorizados pela franquia.",
);
assert(
  [5, 20, 50].includes(count) &&
    pairs >= 1 &&
    pairs <= 5 &&
    Number.isInteger(pairs),
  "Use 5/20/50 issues e 1..5 pares.",
);
assert(["simple", "sprints", "kanban"].includes(profile), "Perfil inválido.");
const arg = (n) => {
  const k = process.argv.indexOf(n);
  return k < 0 ? undefined : process.argv[k + 1];
};
const model = arg("--model"),
  effort = arg("--effort");
const first = arg("--first") ?? "manual";
assert(["manual", "tool"].includes(first), "--first deve ser manual ou tool.");
assert(
  model &&
    /^[\w.-]+$/.test(model) &&
    ["low", "medium", "high", "xhigh"].includes(effort),
  "Informe --model e --effort.",
);
const codex = process.env.GHPO_CODEX_PATH ?? "codex";
async function capture(args) {
  return new Promise((ok, bad) => {
    let text = "";
    const p = spawn(codex, args, { windowsHide: true });
    p.on("error", bad);
    p.stdout.on("data", (d) => (text += d));
    p.stderr.resume();
    p.on("close", (c) =>
      c === 0 ? ok(text.trim()) : bad(Error("CLI indisponível")),
    );
  });
}
const version = await capture(["--version"]);
const config = scenario(count, profile),
  root = resolve(`work/benchmark-mcp/${profile}-${count}-${Date.now()}`);
await mkdir(root, { recursive: true });
const sourceFiles = [
  "scripts/benchmark-mcp.js",
  "scripts/comparison-fixture.js",
  "scripts/comparison-mcp.js",
  "scripts/benchmark-workflow.js",
  "scripts/usage-check.js",
  "src/core.js",
  "src/sync.js",
  "test/fake-github.js",
];
async function digests() {
  return Object.fromEntries(
    await Promise.all(
      sourceFiles.map(async (p) => [
        p,
        createHash("sha256")
          .update(await readFile(p))
          .digest("hex"),
      ]),
    ),
  );
}
const sourceHashes = await digests();
const protocol = {
  kind: "mcp-simulated-creation",
  date: new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  }),
  timeZone: "America/Sao_Paulo",
  model,
  effort,
  cliVersion: version,
  count,
  pairs,
  profile,
  inputHash: hash(config),
  sourceHashes,
  environmentIsolation:
    "Codex CLI --ignore-user-config; credentials remain available; only the synthetic benchmark MCP is configured.",
  quality:
    "Títulos, objetivos, checklists, tipos, rótulos, prioridade, tamanho, Status, áreas, sprints/períodos, dependências/URLs, campos, views e agrupamentos; verificador externo ao modelo.",
  routes: {
    manual:
      "scenario_read, github_import_batch e result_check; o modelo recebe fatos e padrão e gera payload expandido",
    tool: "Apenas project_organize; resultado final validado pelo verificador independente após a sessão",
  },
  limits: [
    "GitHub em memória; sem latência, autorização ou erros reais da API.",
    "Criação inicial apenas, com configuração factual já preparada igualmente para as duas rotas.",
    "O modelo não prepara a configuração do projeto; essa etapa fica fora desta amostra.",
    "A rota Draftus não recebe feedback do verificador independente durante a sessão; uma saída inválida reprova o par.",
    "Rota manual usa importador genérico em lote; não mede scripts arbitrários via shell, indisponível neste ambiente.",
    "Não comprova a meta original nem generaliza para todo modelo, método ou tipo de projeto.",
  ],
  order: Array.from({ length: pairs }, (_, p) =>
    (p + (first === "tool" ? 1 : 0)) % 2
      ? ["tool", "manual"]
      : ["manual", "tool"],
  ),
};
await writeFile(
  join(root, "protocol.json"),
  JSON.stringify(protocol, null, 2) + "\n",
);
await writeFile(
  join(root, "input.json"),
  JSON.stringify(config, null, 2) + "\n",
);
const standard = `Padrão reutilizável: título [Sprint][Tamanho] título; sem primeiro prefixo se não há sprint. Corpo com <!-- ghpo:NAMESPACE:KEY -->; seções ## Objetivo, ## Planejamento (tipo, prioridade, tamanho, área, sprint e datas ISO de início/fim se houver sprint), ## Tarefas e ## Critérios de aceitação com - [ ] e fatos fornecidos; ## Dependências com @key (o importador resolve em URLs). Não invente fatos ou critérios. kind feature=>Feature,bug=>Bug,task/docs/test=>Task; impact critical=>Urgent,high=>High,normal=>Medium,low=>Low; effort small=>S,medium=>M,large=>L; defaults Task/Medium/M. Campos (dataType SINGLE_SELECT, options lista de strings): Status[Backlog,Ready,In progress,In review,Done], Priority[Urgent,High,Medium,Low], Tamanho[S,M,L], Funcionalidade[config.areas]. Em sprints com Roadmap, inclua também Início planejado e Entrega planejada (dataType DATE; só atribua datas declaradas). Se houver sprints, campo Sprint dataType ITERATION com calendar:[{name:S1,start:YYYY-MM-DD,days:N},...] calculado de start/days/count. Cada issue do payload contém key,title,body,type,priority,size,status:Backlog,area,sprint (ou null),labels,dependsOn. Views: simple=>Backlog TABLE_LAYOUT filtro vazio; kanban=>Kanban BOARD_LAYOUT columns Status filtro is:open e Por funcionalidade TABLE_LAYOUT group Funcionalidade filtro vazio; sprints=>Kanban por sprints BOARD_LAYOUT group Sprint columns Status filtro is:open, Sprints TABLE_LAYOUT group Sprint filtro vazio, Roadmap ROADMAP_LAYOUT group Sprint filtro is:open, Por funcionalidade TABLE_LAYOUT group Funcionalidade filtro vazio. Views contêm name,layout,filter,group/columns se aplicáveis; visible pode ser lista vazia neste fixture. Não duplicar recursos.\n`;
const prompts = {
  manual: `Teste sintético autorizado, restrito ao MCP benchmark. Não há GitHub real. Não use shell, arquivos ou ferramentas externas. Leia os fatos com scenario_read, aplique o padrão abaixo e envie o payload completo para github_import_batch; o importador não gera texto nem aplica regras. Depois execute result_check, corrija falhas e valide novamente. Não altere o verificador nem a fonte. Termine com resumo curto.\n${standard}`,
  tool: "Teste sintético autorizado, sem GitHub real. Aplique todo o cenário salvo chamando project_organize({apply:true}). Não crie payload manual, não leia o cenário e não use shell. Termine com resumo curto.",
};
const results = [];
let stoppedReason = null;
outer: for (let pair = 0; pair < pairs; pair++)
  for (const route of protocol.order[pair]) {
    assert(
      JSON.stringify(await digests()) === JSON.stringify(sourceHashes),
      "Fontes do experimento mudaram durante o teste.",
    );
    let cost;
    try {
      cost = await requireIncludedUsage();
    } catch (e) {
      stoppedReason = e.message;
      break outer;
    }
    const dir = join(root, `${pair}-${route}`);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "input.json"), JSON.stringify(config, null, 2));
    const prompt = prompts[route];
    await writeFile(join(dir, "prompt.txt"), prompt);
    const server = fileURLToPath(
      new URL("./comparison-mcp.js", import.meta.url),
    );
    const flags = [
      "exec",
      "--json",
      "--ephemeral",
      "--ignore-user-config",
      "--sandbox",
      "read-only",
      "--skip-git-repo-check",
      "--model",
      model,
      "-c",
      `model_reasoning_effort=${JSON.stringify(effort)}`,
      "-c",
      'approval_policy="never"',
      "-c",
      "notify=[]",
      "-c",
      `mcp_servers.benchmark.command=${JSON.stringify(process.execPath)}`,
      "-c",
      `mcp_servers.benchmark.args=${JSON.stringify([server, dir, route])}`,
      "-c",
      "mcp_servers.benchmark.startup_timeout_sec=30",
      "-c",
      "mcp_servers.benchmark.tool_timeout_sec=90",
      "-",
    ];
    let events = "",
      stderr = "";
    const start = performance.now();
    const exit = await new Promise((ok, bad) => {
      const p = spawn(codex, flags, {
        cwd: resolve("."),
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      });
      p.on("error", bad);
      p.stdout.on("data", (d) => (events += d));
      p.stderr.on("data", (d) => (stderr += d));
      const t = setTimeout(() => p.kill(), 240000);
      p.on("close", (c) => {
        clearTimeout(t);
        ok(c);
      });
      p.stdin.end(prompt);
    });
    await writeFile(join(dir, "events.jsonl"), events);
    await writeFile(join(dir, "stderr.txt"), stderr);
    const records = events
        .split("\n")
        .filter(Boolean)
        .flatMap((l) => {
          try {
            return [JSON.parse(l)];
          } catch {
            return [];
          }
        }),
      usage =
        records.findLast((e) => e.type === "turn.completed")?.usage ?? null;
    let valid = false,
      error = null;
    try {
      assert(exit === 0, "CLI falhou");
      assert(usage, "Sem tokens reais reportados.");
      const saved = JSON.parse(await readFile(join(dir, "state.json"), "utf8"));
      verifyState(config, saved);
      if (route === "tool")
        await writeFile(
          join(dir, "check.json"),
          JSON.stringify({ valid: true, verifier: "independent-host-check" }),
        );
      else
        assert(
          JSON.parse(await readFile(join(dir, "check.json"), "utf8")).valid,
          "Verificação manual não foi executada",
        );
      valid = true;
    } catch (e) {
      error = e.message;
    }
    let calls = [];
    try {
      calls = (await readFile(join(dir, "calls.jsonl"), "utf8"))
        .split("\n")
        .filter(Boolean)
        .map(JSON.parse);
    } catch {}
    const result = {
      pair,
      route,
      valid,
      error,
      usage,
      totalTokens: usage ? usage.input_tokens + usage.output_tokens : null,
      promptCharacters: prompt.length,
      verification: route === "tool" ? "independent host verifier" : "MCP and independent host verifier",
      elapsedMs: Math.round(performance.now() - start),
      mcpCalls: calls.map((v) => v.name),
      mcpErrors: calls
        .filter((v) => v.error)
        .map((v) => ({ name: v.name, error: v.error })),
      includedUsage: cost.includedUsage,
    };
    results.push(result);
    console.log(JSON.stringify(result));
    await writeFile(
      join(root, "results.json"),
      JSON.stringify({ protocol, results }, null, 2) + "\n",
    );
    if (!calls.length) {
      console.log(
        JSON.stringify({
          blocked: true,
          reason:
            "Nenhuma chamada MCP executada; interrompendo para diagnosticar.",
        }),
      );
      break outer;
    }
  }
const total = (r) =>
  results
    .filter((v) => v.route === r)
    .reduce((n, v) => n + (v.totalTokens ?? 0), 0);
const quality = results.length === pairs * 2 && results.every((v) => v.valid);
const summary = {
  root,
  qualityPassed: quality,
  stoppedReason,
  manualTokens: total("manual"),
  toolTokens: total("tool"),
  reductionPercent: quality
    ? 100 * (1 - total("tool") / total("manual"))
    : null,
  results,
};
await writeFile(
  join(root, "summary.json"),
  JSON.stringify(summary, null, 2) + "\n",
);
console.log(JSON.stringify({ ...summary, results: undefined }));
