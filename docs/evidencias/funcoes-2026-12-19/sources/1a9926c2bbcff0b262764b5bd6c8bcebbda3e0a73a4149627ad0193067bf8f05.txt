import { isDeepStrictEqual } from "node:util";
import { assert, compile } from "../src/core.js";
import { sync } from "../src/sync.js";
import { FakeGitHub } from "../test/fake-github.js";
import { scenario, serialize } from "./comparison-fixture.js";

export async function featureFixture(feature) {
  assert(["link", "field", "dependency", "view"].includes(feature), "Funcionalidade inválida.");
  const config = scenario(5, "simple"), api = new FakeGitHub(compile(config));
  await sync(compile(config), api, { account: "octocat", apply: true });
  const sourceIssues = api.state.repos["octocat/agenda"].issues;
  sourceIssues.forEach(i => { i.state = "open"; i.assignees = []; });
  const input = { version: 1, namespace: "feature", target: { ...config.target, projectNumber: 1 },
    issues: config.issues.map((i, n) => ({ key: i.key, number: sourceIssues[n].number })), views: [] };
  if (feature === "link") api.itemList = [];
  if (feature === "field") {
    for (const item of api.itemList) item.fieldValues.nodes = item.fieldValues.nodes.filter(v => !["Priority", "Tamanho"].includes(v.field.name));
    input.issues.forEach(i => { i.values = { Priority: "High", Tamanho: "S" }; });
  }
  if (feature === "dependency") input.issues.forEach((i, n) => { if (n) i.dependsOn = [input.issues[n - 1].key]; });
  if (feature === "view") { api.state.views = []; input.views = ["Backlog", "Kanban"]; }
  api.writes = []; api.transport.calls = 0;
  return { api, input, before: serialize(api) };
}
export async function verifyFeature(feature, input, before, after) {
  assert(isDeepStrictEqual(before.state.repos, after.state.repos), "Conteúdo ou metadados da issue foram alterados.");
  assert(isDeepStrictEqual(before.state.fields, after.state.fields), "Definição de campo foi alterada.");
  assert(isDeepStrictEqual(before.state.project, after.state.project), "Project alterado fora da tarefa.");
  if (feature !== "view") assert(isDeepStrictEqual(before.state.views, after.state.views), "Views alteradas fora da tarefa.");
  if (feature !== "dependency") assert(isDeepStrictEqual(before.deps, after.deps), "Dependências alteradas fora da tarefa.");
  assert(after.itemList.length === 5 && new Set(after.itemList.map(i => i.content.id)).size === 5, "Vínculos duplicados ou incompletos.");
  if (feature !== "link") assert(before.itemList.every(i => after.itemList.some(j => j.id === i.id)), "Identidade do cartão alterada.");
  for (const item of before.itemList) {
    const clean = list => list.filter(v => feature !== "field" || !["Priority", "Tamanho"].includes(v.field.name));
    assert(isDeepStrictEqual(clean(item.fieldValues.nodes), clean(after.itemList.find(i => i.id === item.id).fieldValues.nodes)), "Campo não solicitado alterado.");
  }
  if (feature === "field") for (const item of after.itemList) for (const [name,value] of [["Priority","High"],["Tamanho","S"]]) {
    const f = after.state.fields.find(f => f.name === name), raw = item.fieldValues.nodes.find(v => v.field.name === name);
    assert(raw?.optionId === f.options.find(o => o.name === value).id, "Campo incorreto.");
  }
  if (feature === "dependency") for (let n = 1; n < input.issues.length; n++) {
    const issues = after.state.repos["octocat/agenda"].issues;
    const deps = new Map(after.deps).get(`/repos/octocat/agenda/issues/${issues[n].number}/dependencies/blocked_by`);
    assert(deps?.length === 1 && deps[0].id === issues[n - 1].id, "Dependência incorreta.");
  }
  if (feature === "view") {
    assert(after.state.views.length === 2, "Views incompletas.");
    assert(after.state.views.some(v => v.name === "Backlog" && v.layout === "TABLE_LAYOUT"), "Tabela ausente.");
    assert(after.state.views.some(v => v.name === "Kanban" && v.layout === "BOARD_LAYOUT" && v.filter === "is:open" && v.verticalGroupByFields.nodes.some(f => f.name === "Status")), "Kanban incorreto.");
  }
  const allowed = { link: ["item"], field: ["value"], dependency: ["POST /repos/"], view: ["view"] }[feature];
  assert(after.writes.every(w => allowed.some(p => w.startsWith(p))), "Operação fora da funcionalidade.");
  return true;
}
