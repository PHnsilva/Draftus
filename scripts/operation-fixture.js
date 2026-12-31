import { isDeepStrictEqual } from "node:util";
import { compile, assert } from "../src/core.js";
import { sync, emptyJournal } from "../src/sync.js";
import { scenario, serialize } from "./comparison-fixture.js";
import { FakeGitHub } from "../test/fake-github.js";
import { verifyState } from "./benchmark-workflow.js";

export const operations = ["creation", "labels", "milestones", "sprints"];
export async function operationFixture(feature) {
  assert(operations.includes(feature), "Funcionalidade inválida.");
  const initial = scenario(5, feature === "sprints" ? "sprints" : "simple");
  initial.dependencies = false;
  initial.issues.forEach(i => { delete i.dependsOn; });
  // Em sprints, calendário/views já existem; a tarefa é mudar a alocação.
  if (feature === "sprints") initial.issues.forEach(i => { i.sprint = "S1"; });
  const api = new FakeGitHub(compile(initial));
  const journal = emptyJournal(compile(initial), "octocat");
  await sync(compile(initial), api, { account: "octocat", apply: true, journal });
  const desired = structuredClone(initial);
  if (feature === "creation") {
    api.state.repos["octocat/agenda"].issues = [];
    api.state.repos["octocat/agenda"].labels = [];
    api.itemList = [];
  }
  if (feature === "labels") desired.issues.forEach(i => { i.labels.push("triagem"); });
  if (feature === "milestones") {
    desired.milestones = [{key:"release",title:"Entrega inicial",description:"Agenda utilizável",dueOn:"2027-01-15"}];
    desired.issues.forEach(i => { i.milestone = "release"; });
  }
  if (feature === "sprints") desired.issues.forEach(i => { i.sprint = "S2"; });
  api.writes = []; api.transport.calls = 0;
  return {api, initial, desired, journal: feature === "creation" ? emptyJournal(compile(initial), "octocat") : journal,
    before: structuredClone(serialize(api))};
}
export function verifyOperation(feature, desired, before, after) {
  verifyState(desired, after);
  assert(isDeepStrictEqual(before.state.fields, after.state.fields), "Definição de campos alterada.");
  assert(isDeepStrictEqual(before.state.views, after.state.views), "Views alteradas.");
  assert(isDeepStrictEqual(before.state.project, after.state.project), "Project alterado.");
  assert(isDeepStrictEqual(before.deps, after.deps), "Dependências alteradas.");
  const repo = "octocat/agenda", original = before.state.repos[repo], current = after.state.repos[repo];
  for (const old of original.issues) {
    const next = current.issues.find(i => i.number === old.number);
    assert(next?.node_id === old.node_id && next.id === old.id, "Issue recriada.");
    const ignored = feature === "labels" ? ["labels"] : feature === "milestones" ? ["milestone"] : ["title", "body"];
    const clean = value => Object.fromEntries(Object.entries(value).filter(([k]) => !ignored.includes(k)));
    assert(isDeepStrictEqual(clean(old), clean(next)), "Conteúdo/metadados fora da tarefa alterados.");
  }
  if (feature !== "creation") {
    assert(after.itemList.length === before.itemList.length, "Cartões recriados.");
    for (const item of before.itemList) {
      const next = after.itemList.find(i => i.id === item.id);
      const clean = values => values.filter(v => feature !== "sprints" || v.field.name !== "Sprint");
      assert(next && isDeepStrictEqual(item.content, next.content) &&
        isDeepStrictEqual(clean(item.fieldValues.nodes),clean(next.fieldValues.nodes)), "Cartões/campos fora da tarefa alterados.");
    }
  }
  if (feature === "milestones") {
    assert(current.milestones.length === 1, "Milestone ausente ou duplicado.");
    const m = current.milestones[0];
    assert(m.title === "Entrega inicial" && m.description === "Agenda utilizável" && m.due_on === "2027-01-15T00:00:00Z", "Milestone incorreto.");
    assert(current.issues.every(i => i.milestone?.number === m.number), "Associação ao milestone incorreta.");
  } else assert(isDeepStrictEqual(original.milestones, current.milestones), "Milestones alterados fora da tarefa.");
  if (feature === "labels") assert(current.issues.every(i => i.labels.length === 2), "Rótulos adicionais indevidos.");
  return true;
}
