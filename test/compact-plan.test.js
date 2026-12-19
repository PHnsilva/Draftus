import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changePlan, compactPlanLocation, expandCompactPlan } from "../src/compact-plan.js";
import { dispatch } from "../bin/ghpo-mcp.js";
import { scenario } from "../scripts/comparison-fixture.js";

test("plano compacto cria referência, aplica prévia e altera apenas por chave", async () => {
  const root = await mkdtemp(join(tmpdir(), "draftus-compact-"));
  try {
    const { version, ...plan } = scenario(5, "sprints");
    const calls = [];
    const context = { root, initialized: true, run: async (args) => {
      calls.push(args);
      return { actions: 0 };
    }};
    const call = (args) => dispatch({ method: "tools/call", params: {
      name: "project_organize", arguments: { account: "octocat", planId: "agenda", ...args },
    }}, context);
    await call({ plan });
    assert.ok(!calls[0].includes("--yes"));
    assert.ok(calls[0].includes("--journal"));
    await call({ changes: { issues: [{ key: "t1", title: "Revisar agenda" }] }, apply: true });
    const saved = JSON.parse(await readFile(compactPlanLocation(root, "agenda"), "utf8"));
    assert.equal(saved.issues[0].title, "Revisar agenda");
    assert.equal(saved.issues[0].acceptance[0], plan.issues[0].acceptance[0]);
    assert.ok(calls[1].includes("--yes"));
    await call({ apply: true });
    assert.deepEqual(calls[1].slice(1, 2), calls[2].slice(1, 2));
    await assert.rejects(call({ plan: { ...plan, namespace: "outro" } }), /Plano já existe/);
    await assert.rejects(call({ changes: { issues: [{ key: "t1", dependsOn: ["missing"] }] } }), /dependência/i);
    assert.equal(JSON.parse(await readFile(compactPlanLocation(root, "agenda"), "utf8")).issues[0].title, "Revisar agenda");
    await assert.rejects(call({ planId: "../escape", plan }), /planId inválido/);
    await assert.rejects(call({ configPath: "example.json" }), /configPath ou planId/);
    assert.throws(() => changePlan(saved, { target: {} }), /não editável/);
    assert.throws(() => changePlan(saved, { issues: [{ key: "t1" }, { key: "t1" }] }), /duplicada/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("valores comuns são aplicados na criação e em novas issues", () => {
  const { version, ...plan } = scenario(5, "simple");
  const first = plan.issues[0];
  plan.common = { area: "Agenda", labels: ["exemplo"] };
  plan.issues = plan.issues.map(({ area, labels, ...issue }) => issue);
  const expanded = expandCompactPlan(plan);
  assert.equal(expanded.issues[0].area, first.area);
  assert.deepEqual(expanded.issues[0].labels, first.labels);
  const changed = changePlan(expanded, {
    common: { area: "Agenda", labels: ["novo"] },
    issues: [{ key: "extra", title: "Entrega adicional" }],
  });
  assert.deepEqual(changed.issues.at(-1).labels, ["novo"]);
  assert.throws(() => expandCompactPlan({ ...plan, common: { title: "x" } }), /não permitido/);
});

test("plano compacto aceita marcos e datas e permite ajustar marcos sem mudar o alvo", async () => {
  const root = await mkdtemp(join(tmpdir(), "draftus-marcos-"));
  try {
    const { version, ...plan } = scenario(5, "simple");
    plan.milestones = [{ key: "mvp", title: "Entrega", repositories: ["octocat/agenda"] }];
    plan.issues[0].milestone = "mvp";
    plan.issues[0].planning = { weight: 3, start: "2026-12-07", end: "2026-12-09" };
    const context = { root, initialized: true, run: async () => ({ actions: 0 }) };
    const call = (args) => dispatch({ method: "tools/call", params: {
      name: "project_organize", arguments: { account: "octocat", planId: "marcos", ...args },
    }}, context);
    await call({ plan });
    await call({ changes: { milestones: [{ ...plan.milestones[0], title: "Entrega revisada" }] } });
    const saved = JSON.parse(await readFile(compactPlanLocation(root, "marcos"), "utf8"));
    assert.equal(saved.milestones[0].title, "Entrega revisada");
    assert.equal(saved.issues[0].milestone, "mvp");
    assert.deepEqual(saved.issues[0].planning, plan.issues[0].planning);
    assert.deepEqual(saved.target, plan.target);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("critérios e tarefas comuns são preservados sem duplicar e mudanças não os reaplicam", () => {
  const { version, ...plan } = scenario(5, "simple");
  plan.common = { tasks: ["Validar entrada"], acceptance: ["Teste aprovado"] };
  plan.issues[0].tasks.push("Validar entrada");
  const expanded = expandCompactPlan(plan);
  assert.deepEqual(expanded.issues[0].tasks, ["Validar entrada", plan.issues[0].tasks[0]]);
  assert.deepEqual(expanded.issues[0].acceptance, ["Teste aprovado", plan.issues[0].acceptance[0]]);
  const changed = changePlan(expanded, { common: { acceptance: ["Revisão feita"] },
    issues: [{ key: "t1", title: "Título revisado" }, { key: "extra", title: "Extra" }] });
  assert.deepEqual(changed.issues[0].acceptance, expanded.issues[0].acceptance);
  assert.deepEqual(changed.issues.at(-1).acceptance, ["Revisão feita"]);
  assert.throws(() => expandCompactPlan({ ...plan, common: { tasks: "inválido" } }), /lista/);
});

test("cadeias explícitas equivalem a dependências individuais e rejeitam referências inválidas", () => {
  const { version, ...plan } = scenario(5, "sprints");
  const expected = expandCompactPlan(plan);
  const compact = { ...plan, chains: [["t1", "t2", "t3", "t4", "t5"]],
    issues: plan.issues.map(({ dependsOn, ...issue }) => issue) };
  assert.deepEqual(expandCompactPlan(compact), expected);
  assert.throws(() => expandCompactPlan({ ...compact, chains: [["t1", "missing"]] }), /inexistente/);
  assert.throws(() => expandCompactPlan({ ...compact, chains: [["t1", "t1"]] }), /distintas/);
});

test("resposta compacta mantém pendências e evita duplicação do resultado", async () => {
  const root = await mkdtemp(join(tmpdir(), "draftus-resposta-"));
  try {
    const result = await dispatch({ method: "tools/call", params: {
      name: "project_organize", arguments: { configPath: "plan.json", account: "octocat", response: "compact" },
    } }, { root, initialized: true, run: async () => ({ mode: "preview", project: "url",
      actions: 2, operations: ["a", "b"], issues: { a: "url1", b: "url2" }, pending: [{ reason: "revisar" }] }) });
    assert.equal(result.structuredContent, undefined);
    assert.deepEqual(JSON.parse(result.content[0].text), {
      mode: "preview", project: "url", actions: 2, issues: 2, pending: [{ reason: "revisar" }],
    });
    await assert.rejects(dispatch({ method: "tools/call", params: { name: "project_organize",
      arguments: { configPath: "plan.json", account: "octocat", response: "x" } } },
    { root, initialized: true }), /response/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
