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
  assert.ok(first.pending.some((p) => p.resource === "Roadmap"));
  assert.equal(api.state.repos["octocat/agenda"].issues.length, 4);
  const before = api.writes.length,
    second = await sync(plan, api, options);
  assert.equal(second.actions, 0);
  assert.equal(api.writes.length, before);
  assert.ok(!second.pending.some((p) => p.resource === "Roadmap"));
});
test("novo Project pessoal sem template pode ser criado e sinaliza verificação na interface", async () => {
  const { plan, api, options } = setup();
  const preview = await sync(plan, api, { account: "octocat" });
  assert.ok(preview.pending.some(p => p.resource === "project:create" && p.reason.includes("Codex")));
  assert.equal(api.writes.length, 0);
  const result = await sync(plan, api, options);
  assert.ok(result.operations.includes("project:create"));
  assert.ok(result.pending.some(p => p.resource === result.project && p.reason.includes("Sync with issue status")));
  const repeat = await sync(plan, api, options);
  assert.equal(repeat.actions, 0);
  assert.ok(repeat.pending.some(p => p.reason.includes("Sync with issue status")));
});

test("cópia opcional de template também exige confirmar a sincronização", async () => {
  const input = structuredClone(source);
  input.target.templateId = "PVT_synthetic";
  const plan = compile(input), api = new FakeGitHub(plan);
  const result = await sync(plan, api, { account: "octocat", apply: true });
  assert.ok(result.operations.includes("project:create"));
  assert.ok(result.pending.some(p => p.reason.includes("Sync with issue status")));
});
test("preview em Project novo projeta opções do Status padrão sem gravá-las", async () => {
  const { plan, api, options } = setup();
  api.state.project = {
    id: "PVT_existing",
    number: 26,
    url: "https://github.com/users/octocat/projects/26",
  };
  const originalOptions = [
    { id: "todo", name: "Todo" },
    { id: "progress", name: "In Progress" },
    { id: "done", name: "Done" },
  ];
  api.state.fields.push({
    id: "status",
    databaseId: 4,
    name: "Status",
    dataType: "SINGLE_SELECT",
    isIssueField: false,
    options: structuredClone(originalOptions),
  });

  const preview = await sync(plan, api, { account: "octocat" });

  assert.ok(preview.operations.includes("field:extend:Status"));
  assert.ok(preview.actions > 0);
  assert.deepEqual(api.writes, []);
  assert.deepEqual(api.state.fields[0].options, originalOptions);

  const first = await sync(plan, api, options);
  assert.ok(first.actions > 0);
  const statusOptions = api.state.fields.find((field) => field.name === "Status")
    .options;
  assert.equal(
    statusOptions.filter((option) => option.name.toLowerCase() === "in progress")
      .length,
    1,
  );
  assert.equal((await sync(plan, api, options)).actions, 0);
});
test("milestone é criado uma vez, associado à issue e reaproveitado na reexecução", async () => {
  const config = structuredClone(source);
  config.milestones = [
    {
      key: "mvp",
      title: "MVP",
      description: "Entrega inicial",
      dueOn: "2027-01-30",
    },
  ];
  config.issues[0].milestone = "mvp";
  const plan = compile(config),
    api = new FakeGitHub(plan),
    journal = emptyJournal(plan, "octocat"),
    options = { account: "octocat", apply: true, journal };
  const first = await sync(plan, api, options);
  assert.ok(first.operations.includes("milestone:create:octocat/agenda:mvp"));
  assert.equal(api.state.repos["octocat/agenda"].milestones.length, 1);
  assert.equal(
    api.state.repos["octocat/agenda"].issues[0].milestone.number,
    1,
  );
  assert.equal((await sync(plan, api, options)).actions, 0);
});
test("modo por rótulos evita gravar tipo nativo e é idempotente", async () => {
  const config = structuredClone(source);
  config.typeMode = "labels";
  const plan = compile(config),
    api = new FakeGitHub(plan),
    journal = emptyJournal(plan, "octocat"),
    options = { account: "octocat", apply: true, journal };
  await sync(plan, api, options);
  const issues = api.state.repos["octocat/agenda"].issues;
  assert.ok(issues.every((issue) => !Object.hasOwn(issue, "type")));
  assert.ok(
    issues.every((issue) =>
      issue.labels.some((label) => label.name.startsWith("type:")),
    ),
  );
  assert.ok(
    api.state.views
      .filter((view) => view.layout !== "ROADMAP_LAYOUT")
      .every((view) => view.visibleFields.some((field) => field.name === "Labels")),
  );
  assert.equal((await sync(plan, api, options)).actions, 0);
});
test("Backlog simple pessoal funciona sem Type e mantém tipo por rótulo", async () => {
  const config = structuredClone(source);
  config.profile = "simple"; config.typeMode = "labels"; config.views = ["Backlog"];
  const plan = compile(config), api = new FakeGitHub(plan);
  const createProject = api.createProject.bind(api);
  api.createProject = async (...args) => {
    const project = await createProject(...args);
    api.state.fields = api.state.fields.filter(f => f.name !== "Type");
    return project;
  };
  const options = { account: "octocat", apply: true, journal: emptyJournal(plan, "octocat") };
  const result = await sync(plan, api, options);
  assert.ok(result.pending.every(p => p.reason.includes("Sync with issue status")));
  assert.ok(api.state.views[0].visibleFields.some(f => f.name === "Labels"));
  assert.ok(api.state.repos["octocat/agenda"].issues.every(i => i.labels.some(l => l.name.startsWith("type:"))));
  assert.equal((await sync(plan, api, options)).actions, 0);
});
test("Type ausente no modo nativo gera aviso sem pendência de view", async () => {
  const config = structuredClone(source); config.profile = "simple"; config.views = ["Backlog"];
  const plan = compile(config), api = new FakeGitHub(plan);
  const createProject = api.createProject.bind(api);
  api.createProject = async (...args) => {
    const project = await createProject(...args);
    api.state.fields = api.state.fields.filter(f => f.name !== "Type");
    return project;
  };
  const result = await sync(plan, api, { account: "octocat", apply: true });
  assert.ok(result.pending.every(p => p.reason.includes("Sync with issue status")));
  assert.ok(result.notices.some(n => n.reason.includes("Type")));
});
test("Kanban com 12 issues existentes vincula cartões e milestones sem inventar datas", async () => {
  const input = structuredClone(source);
  input.profile = "kanban"; input.typeMode = "labels"; input.dependencies = false;
  delete input.sprints; delete input.views;
  input.milestones = [{ key: "base", title: "Entrega base" }, { key: "extra", title: "Entrega adicional" }];
  input.issues = Array.from({ length: 12 }, (_, n) => ({ key: `i${n+1}`, number: n+101,
    title: `Entrega ${n+1}`, preserveContent: true, milestone: n < 6 ? "base" : "extra" }));
  const plan = compile(input), api = new FakeGitHub(plan), journal = emptyJournal(plan, "octocat");
  const repo = api.state.repos["octocat/agenda"];
  repo.issues = input.issues.map((i,n) => ({ id: i.number, node_id: `I_${i.number}`, number: i.number,
    title: i.title, body: `Conteúdo ${n+1}`, state: "open", labels: [] }));
  const options = { account: "octocat", apply: true, journal, adoptExisting: true };
  const preview = await sync(plan, api, { ...options, apply: false, journal: emptyJournal(plan, "octocat") });
  assert.ok(preview.actions > 0); assert.equal(api.writes.length, 0);
  const applied = await sync(plan, api, options);
  assert.ok(applied.operations.includes("repository:link:octocat/agenda"));
  assert.equal(api.state.linkedRepositories.length, 1);
  assert.equal(repo.issues.length, 12); assert.equal(api.itemList.length, 12);
  assert.equal(repo.milestones.length, 2); assert.ok(repo.milestones.every(m => !m.due_on));
  assert.equal(repo.issues.filter(i => i.milestone?.number === repo.milestones[0].number).length, 6);
  assert.ok(repo.issues.every((i,n) => i.title === input.issues[n].title && i.body.includes(`Conteúdo ${n+1}`)));
  const board = api.state.views.find(v => v.name === "Kanban");
  assert.equal(board.layout, "BOARD_LAYOUT");
  assert.ok(board.verticalGroupByFields.nodes.some(f => f.name === "Status"));
  assert.equal((await sync(plan, api, options)).actions, 0);
});
test("milestone com metadados divergentes é conflito antes de qualquer escrita", async () => {
  const config = structuredClone(source);
  config.milestones = [
    { key: "release", title: "Entrega", dueOn: "2027-01-30" },
  ];
  const plan = compile(config),
    api = new FakeGitHub(plan);
  api.state.repos["octocat/agenda"].milestones.push({
    number: 7,
    title: "Entrega",
    description: "",
    due_on: "2027-02-01T00:00:00Z",
    state: "open",
  });
  await assert.rejects(
    sync(plan, api, { account: "octocat", apply: true }),
    /outra data/,
  );
  assert.equal(api.writes.length, 0);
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

test("impede recriação de issue aberta ou fechada com mesmo título sem identidade explícita", async () => {
  for (const state of ["open", "closed"]) {
    const { plan, api, options } = setup();
    api.state.repos["octocat/agenda"].issues.push({ id: 900, node_id: "I_existing", number: 900,
      title: plan.issues[0].title, body: "Conteúdo humano", state, labels: [] });
    await assert.rejects(sync(plan, api, options), /Possível duplicação/);
    assert.deepEqual(api.writes, []);
  }
});

test("informa conflitos de identidade em lote antes de qualquer escrita", async () => {
  const { plan, api, options } = setup();
  api.state.repos["octocat/agenda"].issues = plan.issues.slice(0, 2).map((i, n) => ({
    id: 900 + n, node_id: `I_${900+n}`, number: 900+n, title: i.title, body: "Existente", labels: [],
  }));
  await assert.rejects(sync(plan, api, options), error => error.message.includes("#900") && error.message.includes("#901"));
  assert.deepEqual(api.writes, []);
});

test("preserva escopo no prefixo e normaliza somente marcadores de planejamento", async () => {
  const input = structuredClone(source);
  input.issues = [{ key: "mata", title: "[Mata] Validar navegação" }];
  input.profile = "simple"; input.views = ["Backlog"];
  const plan = compile(input), api = new FakeGitHub(plan);
  api.state.repos["octocat/agenda"].issues.push({ id: 900, node_id: "I_existing", number: 900,
    title: "[M][Casa] Validar navegação", body: "Critérios da Casa", state: "open", labels: [] });
  const options = { account: "octocat", apply: true };
  await sync(plan, api, options);
  assert.equal(api.state.repos["octocat/agenda"].issues.length, 2);
  const other = compile({ ...input, namespace: "novo", issues: [{ key: "mata", title: "[S1][P1][M][Mata] Validar navegação" }] });
  await assert.rejects(sync(other, api, options), /Possível duplicação/);
});

test("adoção explícita vincula a issue fechada original uma vez e preserva conteúdo e estado", async () => {
  const input = structuredClone(source);
  input.issues = [{ key: "original", title: "Título humano", number: 900, preserveContent: true }];
  input.profile = "simple"; input.views = ["Backlog"];
  const plan = compile(input), api = new FakeGitHub(plan), journal = emptyJournal(plan, "octocat");
  api.state.repos["octocat/agenda"].issues.push({ id: 900, node_id: "I_existing", number: 900,
    title: "Título humano", body: "Conteúdo humano", state: "closed", labels: [], type: { name: "Task" } });
  const opts = { account: "octocat", apply: true, journal, adoptExisting: true };
  await sync(plan, api, opts);
  assert.equal(api.state.repos["octocat/agenda"].issues.length, 1);
  assert.equal(api.itemList[0].content.id, "I_existing");
  assert.equal(api.state.repos["octocat/agenda"].issues[0].state, "closed");
  assert.ok(api.state.repos["octocat/agenda"].issues[0].body.includes("Conteúdo humano"));
  const status = api.state.fields.find((f) => f.name === "Status");
  assert.equal(api.itemList[0].fieldValues.nodes.find((v) => v.field.name === "Status").optionId,
    status.options.find((o) => o.name === "Done").id);
  assert.equal((await sync(plan, api, opts)).actions, 0);
});

test("impede cartões duplicados e rascunho com título correspondente antes de escrever", async () => {
  const { plan, api, options } = setup();
  await sync(plan, api, options);
  api.itemList.push(structuredClone(api.itemList[0]));
  const before = api.writes.length;
  await assert.rejects(sync(plan, api, options), /cartões duplicados/);
  assert.equal(api.writes.length, before);
  api.itemList = [{ id: "draft", type: "DRAFT_ISSUE", content: { id: "D_1", title: plan.issues[0].title }, fieldValues: { nodes: [] } }];
  api.state.repos["octocat/agenda"].issues = [];
  await assert.rejects(sync(plan, api, { ...options, journal: emptyJournal(plan, "octocat") }), /Rascunho correspondente/);
  assert.equal(api.writes.length, before);
});

test("identidade salva recupera issue ausente na listagem sem criar duplicata", async () => {
  const { plan, api, options } = setup();
  await sync(plan, api, options);
  const original = api.snapshot.bind(api);
  api.snapshot = async () => {
    const snapshot = await original();
    snapshot.repos["octocat/agenda"].issues = [];
    return snapshot;
  };
  const before = api.writes.length;
  assert.equal((await sync(plan, api, options)).actions, 0);
  assert.equal(api.writes.length, before);
  assert.equal(api.state.repos["octocat/agenda"].issues.length, 4);
});

test("cartão Done com issue aberta gera pendência sem fechamento implícito", async () => {
  const { plan, api, options } = setup();
  await sync(plan, api, options);
  const issue = api.state.repos["octocat/agenda"].issues[0];
  issue.state = "open";
  const status = api.state.fields.find(f => f.name === "Status");
  api.itemList.find(i => i.content.id === issue.node_id).fieldValues.nodes.find(v => v.field.name === "Status").optionId = status.options.find(o => o.name === "Done").id;
  const r = await sync(plan, api, options);
  assert.equal(r.actions, 0);
  assert.ok(r.pending.some(p => p.reason.includes("issue nativa aberta")));
  assert.equal(issue.state, "open");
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
