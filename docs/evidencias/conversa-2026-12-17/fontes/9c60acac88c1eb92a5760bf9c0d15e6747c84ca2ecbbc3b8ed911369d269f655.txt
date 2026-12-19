// Mede preparação na sessão, aplicação, alteração e reexecução em transporte simulado.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scenario } from "./comparison-fixture.js";
import { verifyState } from "./benchmark-workflow.js";
import { requireIncludedUsage } from "./usage-check.js";
import { assert } from "../src/core.js";

const count = Number(process.argv[2] ?? 5), pairs = Number(process.argv[3] ?? 2);
const profile = process.argv[4] ?? "simple";
const option = (name) => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1]; };
const model = option("--model"), effort = option("--effort");
assert(process.argv.includes("--run") && [5, 20, 50].includes(count) &&
  Number.isInteger(pairs) && pairs >= 1 && pairs <= 5 &&
  ["simple", "kanban", "sprints"].includes(profile) &&
  /^[\w.-]+$/.test(model ?? "") && ["low", "medium", "high", "xhigh"].includes(effort),
  "Informe quantidade, pares, perfil, --model, --effort e --run.");
const codex = process.env.GHPO_CODEX_PATH ?? "codex";
const captureVersion = () => new Promise((ok, bad) => {
  let out = "";
  const p = spawn(codex, ["--version"], { windowsHide: true });
  p.on("error", bad); p.stdout.on("data", (d) => out += d);
  p.on("close", (c) => c === 0 ? ok(out.trim()) : bad(Error("CLI indisponível.")));
});
const config = scenario(count, profile), changed = structuredClone(config);
changed.issues[0].title = "Revisar o primeiro item da agenda";
changed.issues[0].acceptance.push("Preservar os dados já registrados");
changed.issues[1].impact = "low";
const root = resolve(`work/benchmark-conversation/${profile}-${count}-${Date.now()}`);
await mkdir(root, { recursive: true });
const files = ["scripts/benchmark-conversation.js", "scripts/workflow-mcp.js",
  "scripts/comparison-fixture.js", "scripts/benchmark-workflow.js", "scripts/usage-check.js",
  "bin/ghpo-mcp.js", "src/compact-plan.js", "src/core.js", "src/sync.js", "src/files.js", "test/fake-github.js"];
async function hashes() {
  return Object.fromEntries(await Promise.all(files.map(async (f) =>
    [f, createHash("sha256").update(await readFile(f)).digest("hex")])));
}
const sourceHashes = await hashes();
const protocol = {
  model, effort, cliVersion: await captureVersion(), count, pairs, profile, sourceHashes,
  order: Array.from({ length: pairs }, (_, i) => i % 2 ? ["tool", "manual"] : ["manual", "tool"]),
  phases: ["initial", "maintenance", "repeat"],
  scope: "Conversa sintética inicial no prompt, alterações entregues pelo transporte após cada fase. Cada rota usa o mesmo texto factual. GitHub simulado. Tokens da sessão incluem preparação e chamadas. Verificação externa de cada snapshot e zero mutações na repetição.",
  limits: "Sem acesso real ao GitHub. Controle manual usa importador genérico em lote. Não inclui a descoberta do escopo antes da conversa sintética nem o custo do chat controlador.",
};
await writeFile(join(root, "protocol.json"), JSON.stringify(protocol, null, 2));
const facts = [
  `Organize o projeto com namespace ${config.namespace}, conta octocat, ownerType user, owner octocat, repositório octocat/agenda. Perfil ${profile}. Use planId agenda se usar Draftus.`,
  ...(config.sprints ? [`Sprints começam em ${config.sprints.start}, duram ${config.sprints.days} dias, são ${config.sprints.count}. Dependências habilitadas.`] : ["Sem sprints e sem dependências."]),
  "Área Agenda. Todas as issues têm rótulo exemplo.",
  ...config.issues.map((i) => `${i.key}: ${i.title}. Objetivo ${i.objective}. Tipo de trabalho ${i.kind}, impacto ${i.impact}, esforço ${i.effort}${i.sprint ? `, sprint ${i.sprint}` : ""}${i.dependsOn?.length ? `, depende de ${i.dependsOn.join(",")}` : ""}. Tarefa: ${i.tasks[0]}. Aceite: ${i.acceptance[0]}.`),
  "Aplique a organização, receba as próximas solicitações pelo retorno da ferramenta e termine após reaplicar sem mudanças.",
].join("\n");
const viewRules = {
  simple: "Somente view Backlog TABLE_LAYOUT.",
  kanban: "Views Kanban BOARD_LAYOUT columns Status filter is:open e Por funcionalidade TABLE_LAYOUT group Funcionalidade.",
  sprints: "Inclua em cada corpo o intervalo ISO completo do sprint, S1 2026-12-07 a 2026-12-20 e S2 2026-12-21 a 2027-01-03 neste calendário. Views Kanban por sprints BOARD_LAYOUT group Sprint columns Status filter is:open, Sprints TABLE_LAYOUT group Sprint, Roadmap ROADMAP_LAYOUT group Sprint filter is:open, Por funcionalidade TABLE_LAYOUT group Funcionalidade. Campos DATE Início planejado e Entrega planejada e Sprint ITERATION com calendar name,start,days.",
};
const manual = `Use github_import_batch com payload={fields,views,issues}. fields={name,dataType,options?}, views={name,layout,filter?,group?,columns?}, issues={key,title,body,type,priority,size,status,area,sprint,labels,dependsOn}. Corpo começa com <!-- ghpo:${config.namespace}:KEY --> seguido de ## Objetivo, ## Planejamento (tipo, prioridade, tamanho, sprint, área e datas se houver), ## Tarefas e ## Critérios de aceitação com - [ ], ## Dependências com - Bloqueada por @key apenas se houver. Título [Sprint][Tamanho] título, sem Sprint quando ausente. Tipos feature=Feature, task=Task, bug=Bug. Impacto high=High, normal=Medium, low=Low, critical=Urgent. Esforço small=S, medium=M, large=L. Campos SINGLE_SELECT Status [Backlog,Ready,In progress,In review,Done], Priority [Urgent,High,Medium,Low], Tamanho [S,M,L], Funcionalidade [Agenda]. ${viewRules[profile]} Issue começa Backlog. Após retorno use patch:{issues:[issues completas alteradas]} e replay:true na última fase.\n`;
const tool = "Use project_organize com planId agenda, account octocat e apply=true. Na primeira chamada envie plan com namespace,target,profile,areas,common e issues conforme a conversa. common aceita valores compartilhados como area e labels; cada issue só precisa dos valores diferentes. Inclua sprints somente no perfil sprints, com start YYYY-MM-DD, days e count. Nos demais omita sprints. Nas seguintes envie changes somente para mudanças por key e depois somente planId e apply=true.\n";
const results = [];
for (let pair = 0; pair < pairs; pair++) {
  for (const route of protocol.order[pair]) {
    assert(JSON.stringify(await hashes()) === JSON.stringify(sourceHashes), "Fontes mudaram.");
    await requireIncludedUsage();
    const dir = join(root, `${pair}-${route}`);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "input.json"), JSON.stringify(config, null, 2));
    const prompt = "Use exclusivamente o MCP benchmark desta sessão. Não use shell, arquivos, skills ou outros serviços. A simulação é local e autorizada.\n" +
      (route === "tool" ? tool : manual) + "\nConversa de Pedro\n" + facts;
    await writeFile(join(dir, "prompt.txt"), prompt);
    const server = fileURLToPath(new URL("./workflow-mcp.js", import.meta.url));
    const flags = ["exec", "--json", "--ephemeral", "--ignore-user-config", "--disable", "shell_tool", "--sandbox", "read-only",
      "--skip-git-repo-check", "--model", model, "-c", `model_reasoning_effort="${effort}"`,
      "-c", 'approval_policy="never"', "-c", "notify=[]",
      "-c", `mcp_servers.benchmark.command=${JSON.stringify(process.execPath)}`,
      "-c", `mcp_servers.benchmark.args=${JSON.stringify([server, dir, route])}`,
      "-c", "mcp_servers.benchmark.startup_timeout_sec=30", "-c", "mcp_servers.benchmark.tool_timeout_sec=90", "-"];
    let events = "", stderr = "";
    const start = performance.now();
    const exit = await new Promise((ok, bad) => {
      const p = spawn(codex, flags, { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
      p.on("error", bad); p.stdout.on("data", (d) => events += d); p.stderr.on("data", (d) => stderr += d);
      const timer = setTimeout(() => p.kill(), 360000);
      p.on("close", (c) => { clearTimeout(timer); ok(c); }); p.stdin.end(prompt);
    });
    await writeFile(join(dir, "events.jsonl"), events);
    await writeFile(join(dir, "stderr.txt"), stderr);
    const records = events.split("\n").filter(Boolean).flatMap((line) => {
      try { return [JSON.parse(line)]; } catch { return []; }
    });
    const usage = records.findLast((e) => e.type === "turn.completed")?.usage ?? null;
    let valid = false, error = null;
    try {
      assert(exit === 0 && usage, "CLI falhou ou não informou tokens.");
      for (const stage of protocol.phases) {
        const saved = JSON.parse(await readFile(join(dir, stage + ".state.json"), "utf8"));
        verifyState(stage === "initial" ? config : changed, saved);
      }
      const a = JSON.parse(await readFile(join(dir, "maintenance.state.json"), "utf8"));
      const b = JSON.parse(await readFile(join(dir, "repeat.state.json"), "utf8"));
      assert(a.writes.length === b.writes.length, "Reexecução teve mutações.");
      valid = true;
    } catch (e) { error = e.message; }
    const result = { pair, route, valid, error, usage,
      totalTokens: usage ? usage.input_tokens + usage.output_tokens : null,
      elapsedMs: Math.round(performance.now() - start) };
    results.push(result);
    console.log(JSON.stringify(result));
    await writeFile(join(root, "results.json"), JSON.stringify({ protocol, results }, null, 2));
    if (!valid) {
      console.log(JSON.stringify({ root, stopped: "Amostra inválida. Diagnostique antes de gastar outra." }));
      process.exitCode = 1;
      break;
    }
  }
  if (results.at(-1)?.valid === false) break;
}
const total = (route) => results.filter((r) => r.route === route).reduce((n, r) => n + (r.totalTokens ?? 0), 0);
const quality = results.length === pairs * 2 && results.every((r) => r.valid);
const summary = { root, qualityPassed: quality, manualTokens: total("manual"), toolTokens: total("tool"),
  reductionPercent: quality ? 100 * (1 - total("tool") / total("manual")) : null, results };
await writeFile(join(root, "summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ ...summary, results: undefined }));
