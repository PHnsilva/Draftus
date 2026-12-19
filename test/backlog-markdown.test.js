import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { parseBacklogMarkdown } from "../src/backlog-markdown.js";
import { expandCompactPlan, changePlan, compactPlanLocation } from "../src/compact-plan.js";
import { dispatch } from "../bin/ghpo-mcp.js";

const markdown = `# Agenda
## cadastro | Cadastrar evento
### Objetivo
Registrar um evento.
### Planejamento
- kind: feature
- impact: high
- effort: medium
- labels: exemplo, agenda
### Tarefas
- [ ] Validar campos
### Aceite
- Evento consultável
## consulta | Consultar evento
### Planejamento
- dependsOn: cadastro
### Aceite
- Exibir evento
`;
const plan = { namespace: "agenda", target: { owner: "octocat", ownerType: "user", repositories: ["octocat/agenda"] },
  profile: "simple", dependencies: true };

test("importa backlog explícito e rejeita formato ambíguo", () => {
  const issues = parseBacklogMarkdown(markdown);
  assert.equal(issues[0].objective, "Registrar um evento.");
  assert.deepEqual(issues[0].labels, ["exemplo", "agenda"]);
  assert.deepEqual(issues[1].dependsOn, ["cadastro"]);
  assert.throws(() => parseBacklogMarkdown("## cadastro | X\n### Aceite\ntexto"), /lista/);
  assert.throws(() => parseBacklogMarkdown("## cadastro | X\n### Planejamento\n- invenção: X"), /desconhecido/);
  const [existing] = parseBacklogMarkdown("## original | Existente\n### Planejamento\n- number: 42\n- preserveContent: true");
  assert.equal(existing.number, 42);
  assert.equal(existing.preserveContent, true);
});

test("MCP importa somente arquivos dentro da raiz e preserva os fatos", async () => {
  const root = await mkdtemp(join(tmpdir(), "draftus-markdown-"));
  try {
    await writeFile(join(root, "backlog.md"), markdown);
    const context = { root, initialized: true, run: async () => ({ actions: 0 }) };
    const call = (sourcePath) => dispatch({ method: "tools/call", params: { name: "project_organize",
      arguments: { account: "octocat", planId: "agenda", plan: { ...plan, sourcePath } } } }, context);
    await call("backlog.md");
    const saved = JSON.parse(await readFile(compactPlanLocation(root, "agenda"), "utf8"));
    assert.equal(saved.issues[0].title, "Cadastrar evento");
    assert.deepEqual(saved.issues[1].dependsOn, ["cadastro"]);
    await assert.rejects(call("../backlog.md"), /fora da raiz/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("catálogo de origem expõe só organização e retorna resumo por padrão", async () => {
  const root = await mkdtemp(join(tmpdir(), "draftus-source-"));
  try {
    await writeFile(join(root, "backlog.md"), markdown);
    const context = { root, initialized: true, catalog: "source", run: async () => ({
      mode: "preview", actions: 2, issues: { cadastro: "url" }, pending: [], operations: ["a", "b"],
    }) };
    const { tools } = await dispatch({ method: "tools/list" }, context);
    assert.deepEqual(tools.map((t) => t.name), ["project_organize"]);
    const result = await dispatch({ method: "tools/call", params: { name: "project_organize",
      arguments: { account: "octocat", planId: "agenda", plan: { ...plan, sourcePath: "backlog.md" } } } }, context);
    assert.equal(result.structuredContent, undefined);
    assert.equal(JSON.parse(result.content[0].text).issues, 1);
    assert.equal(JSON.parse(result.content[0].text).operations, undefined);
    await assert.rejects(dispatch({ method: "tools/call", params: { name: "project_metrics" } }, context), /desconhecida/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("servidor stdio inicia o catálogo de origem e lista seu contrato", { timeout: 10000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "draftus-stdio-"));
  const child = spawn(process.execPath, [resolve("bin/ghpo-mcp.js"), root, "--source"],
    { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  child.stderr.resume();
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const send = (m) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
  try {
    send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    assert.equal(JSON.parse((await lines.next()).value).result.serverInfo.name, "draftus");
    send({ method: "notifications/initialized" });
    send({ id: 2, method: "tools/list" });
    const tools = JSON.parse((await lines.next()).value).result.tools;
    assert.deepEqual(tools.map((t) => t.name), ["project_organize"]);
    assert.equal(tools[0].inputSchema.properties.plan.properties.sourcePath.type, "string");
  } finally {
    child.stdin.end();
    await lines.return();
    await new Promise((ok) => child.exitCode !== null ? ok() : child.once("close", ok));
    await rm(root, { recursive: true, force: true });
  }
});

test("templates explícitos preservam fatos e rejeitam valores ausentes ou extras", () => {
  const template = { title: "Consultar {{item}}", objective: "Exibir {{item}}",
    tasks: ["Validar {{item}}"], acceptance: ["{{item}} visível"] };
  const expanded = expandCompactPlan({ ...plan, templates: { consulta: template },
    issues: [{ key: "consulta", template: "consulta", values: { item: "evento" } }] });
  assert.deepEqual(expanded.issues[0], { key: "consulta", title: "Consultar evento", objective: "Exibir evento",
    tasks: ["Validar evento"], acceptance: ["evento visível"] });
  const changed = changePlan(expanded, { templates: { consulta: template },
    issues: [{ key: "novo", template: "consulta", values: { item: "agenda" } }] });
  assert.equal(changed.issues[1].title, "Consultar agenda");
  for (const values of [{}, { item: "evento", extra: "x" }])
    assert.throws(() => expandCompactPlan({ ...plan, templates: { consulta: template },
      issues: [{ key: "consulta", template: "consulta", values }] }), /Valor/);
});
