import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { compile, marker } from "../src/core.js";
import { sync, emptyJournal } from "../src/sync.js";
import { FakeGitHub } from "./fake-github.js";
const source = JSON.parse(
  await readFile(new URL("../examples/sprints.json", import.meta.url), "utf8"),
);
function setup() {
  const plan = compile(structuredClone(source)),
    api = new FakeGitHub(plan),
    journal = emptyJournal(plan, "octocat");
  return {
    plan,
    api,
    journal,
    options: { account: "octocat", apply: true, journal },
  };
}
test("preview não grava; aplicação e segunda aplicação são idempotentes", async () => {
  const { plan, api, options } = setup();
  const preview = await sync(plan, api, { account: "octocat" });
  assert.ok(preview.actions > 0);
  assert.equal(api.writes.length, 0);
  const first = await sync(plan, api, options);
  assert.ok(first.actions > 0);
  assert.equal(api.state.repos["octocat/agenda"].issues.length, 4);
  const before = api.writes.length,
    second = await sync(plan, api, options);
  assert.equal(second.actions, 0);
  assert.equal(api.writes.length, before);
  assert.ok(second.pending.some((p) => p.resource === "Roadmap"));
});
test("recria o Project sem comparar campos vazios com baselines do Project removido", async () => {
  const { plan, api, options } = setup();
  await sync(plan, api, options);
  const originalProject = options.journal.projectId;
  assert.ok(originalProject);

  // Simula remoção do Project mantendo as issues e um journal da versão anterior.
  delete options.journal.projectId;
  api.state.project = null;
  api.state.fields = [];
  api.state.views = [];
  api.itemList = [];

  const createField = api.createField.bind(api);
  api.createField = async () => {
    throw Object.assign(new Error("validação de campo"), { status: 422 });
  };
  await assert.rejects(sync(plan, api, options), /validação de campo/);
  assert.equal(options.journal.projectResetRequired, true);
  api.createField = createField;

  await assert.doesNotReject(sync(plan, api, options));
  assert.notEqual(options.journal.projectId, originalProject);
  assert.equal(options.journal.projectResetRequired, undefined);
  assert.equal(api.state.repos["octocat/agenda"].issues.length, plan.issues.length);
  assert.equal((await sync(plan, api, options)).actions, 0);
});
test("mantém conteúdo humano e rejeita conflito antes de escrever", async () => {
  const { plan, api, options } = setup();
  await sync(plan, api, options);
  api.state.repos["octocat/agenda"].issues[0].body += "\nNota humana";
  const before = api.writes.length;
  await assert.rejects(sync(plan, api, options), /Conflito/);
  assert.equal(api.writes.length, before);
});
test("marcador sozinho não autoriza sobrescrever uma issue sem baseline", async () => {
  const { plan, api } = setup();
  api.state.repos["octocat/agenda"].issues.push({
    id: 9,
    number: 9,
    title: "Humano",
    body: marker(plan.namespace, "cadastro") + "\nOutro conteúdo",
  });
  await assert.rejects(
    sync(plan, api, { account: "octocat", apply: true }),
    /baseline/,
  );
  assert.equal(api.writes.length, 0);
});
test("não usa journal de outra conta nem repete mutação incerta", async () => {
  const { plan, api, options, journal } = setup();
  journal.account = "other";
  await assert.rejects(sync(plan, api, options), /outra conta/);
  journal.account = "octocat";
  journal.pending = "issue:create:cadastro";
  await assert.rejects(sync(plan, api, options), /incerto/);
  assert.equal(api.writes.length, 0);
});
test("falha parcial deixa intenção salva e evita repetição silenciosa", async () => {
  const { plan, api, options, journal } = setup();
  api.createProject = async () => {
    throw new Error("conexão caiu");
  };
  await assert.rejects(sync(plan, api, options), /conexão/);
  assert.equal(journal.pending, "project:create");
  await assert.rejects(sync(plan, api, options), /incerto/);
});
test("tipo de campo incompatível e calendários divergentes impedem escrita", async () => {
  const { plan, api, options } = setup();
  api.state.fields.push({ name: "Priority", dataType: "TEXT" });
  await assert.rejects(sync(plan, api, options), /incompatível/);
  assert.equal(api.writes.length, 0);
});
test("atualiza plano gerenciado e adiciona novas issues sem duplicar", async () => {
  const { plan, api, options } = setup();
  await sync(plan, api, options);
  const changed = structuredClone(source);
  changed.issues[1].acceptance.push("Permitir cancelar sem salvar");
  changed.issues.push({
    key: "extra",
    title: "Documentar o uso",
    acceptance: ["Incluir exemplo completo"],
  });
  const result = await sync(compile(changed), api, options);
  assert.ok(result.operations.includes("issue:update:cadastro"));
  assert.equal(api.state.repos["octocat/agenda"].issues.length, 5);
});
test("não reverte status de item existente", async () => {
  const { plan, api, options } = setup();
  await sync(plan, api, options);
  const field = api.state.fields.find((f) => f.name === "Status"),
    item = api.itemList[0];
  item.fieldValues.nodes.find((v) => v.field.name === "Status").optionId =
    field.options.find((v) => v.name === "Done").id;
  const result = await sync(plan, api, options);
  assert.equal(result.actions, 0);
});
test("preenche Priority nativo sem alterar definição global nem outros valores", async () => {
  const { plan, api, options } = setup();
  await sync(plan, api, options);
  const priority = api.state.fields.find((f) => f.name === "Priority");
  priority.isIssueField = true;
  priority.nativeId = 77;
  for (const i of plan.issues) {
    delete options.journal.values[`${i.key}:Priority`];
  }
  for (const issue of api.state.repos["octocat/agenda"].issues)
    issue.issue_field_values = [{ issue_field_id: 88, value: "Preservar" }];
  await sync(plan, api, options);
  for (const issue of api.state.repos["octocat/agenda"].issues) {
    assert.equal(
      issue.issue_field_values.find((v) => v.issue_field_id === 88).value,
      "Preservar",
    );
    assert.ok(issue.issue_field_values.find((v) => v.issue_field_id === 77));
  }
  assert.equal((await sync(plan, api, options)).actions, 0);
});
test("desaloca sprint gerenciada e detecta mudança humana de campo antes de escrever", async () => {
  const { plan, api, options } = setup();
  await sync(plan, api, options);
  const sourceChanged = structuredClone(source);
  delete sourceChanged.issues[0].sprint;
  await sync(compile(sourceChanged), api, options);
  assert.ok(
    !api.itemList[0].fieldValues.nodes.some((v) => v.field.name === "Sprint"),
  );
  const size = api.itemList[1].fieldValues.nodes.find(
    (v) => v.field.name === "Tamanho",
  );
  size.optionId = "valor-humano";
  const before = api.writes.length;
  await assert.rejects(
    sync(compile(sourceChanged), api, options),
    /Conflito no campo/,
  );
  assert.equal(api.writes.length, before);
});
