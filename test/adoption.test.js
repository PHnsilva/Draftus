import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { compile, verifyPlan, marker } from "../src/core.js";
import { sync, emptyJournal } from "../src/sync.js";
import { FakeGitHub } from "./fake-github.js";
const source = JSON.parse(
  await readFile(new URL("../examples/sprints.json", import.meta.url), "utf8"),
);
test("configuração local reaproveita nomes e opções em português", () => {
  const c = structuredClone(source);
  c.fieldNames = { Priority: "Prioridade" };
  c.defaults = { priority: "Média", size: "M" };
  c.rules = {
    priorityByImpact: {
      critical: "Alta",
      high: "Alta",
      normal: "Média",
      low: "Baixa",
    },
    sizeByEffort: { small: "P", medium: "M", large: "L" },
  };
  c.views = [
    {
      preset: "Sprints",
      name: "Sprints e carga",
      filter: "is:open label:exemplo",
    },
  ];
  const p = compile(c);
  assert.deepEqual(p.fields.find((f) => f.name === "Prioridade").options, [
    "Alta",
    "Média",
    "Baixa",
  ]);
  assert.deepEqual(p.fields.find((f) => f.name === "Tamanho").options, [
    "P",
    "M",
    "L",
  ]);
  assert.ok(p.views[0].visible.includes("Prioridade"));
  assert.deepEqual(verifyPlan(p), p);
});
test("adoção explícita preserva título e texto de issue existente", async () => {
  const c = structuredClone(source);
  c.issues = [
    {
      key: "original",
      number: 42,
      title: "Referência",
      preserveContent: true,
      priority: "High",
      size: "M",
      acceptance: [],
    },
  ];
  const plan = compile(c),
    api = new FakeGitHub(plan),
    original = "Descrição humana\n\n- [x] Critério já verificado";
  api.state.repos["octocat/agenda"].issues.push({
    id: 42,
    node_id: "I_42",
    number: 42,
    title: "Título original",
    body: original,
    type: { name: "Task" },
    labels: [],
    html_url: "https://github.com/octocat/agenda/issues/42",
  });
  const journal = emptyJournal(plan, "octocat");
  await assert.rejects(
    sync(plan, api, { account: "octocat", apply: true, journal }),
    /não está gerenciada/,
  );
  await sync(plan, api, {
    account: "octocat",
    apply: true,
    journal,
    adoptExisting: true,
  });
  const issue = api.state.repos["octocat/agenda"].issues[0];
  assert.equal(issue.title, "Título original");
  assert.equal(
    issue.body,
    marker(plan.namespace, "original") + "\n\n" + original,
  );
  assert.equal(
    (await sync(plan, api, { account: "octocat", apply: true, journal }))
      .actions,
    0,
  );
});
