import test from "node:test";
import assert from "node:assert/strict";
import {
  scenario,
  fixture,
  importPayload,
  organize,
  serialize,
} from "../scripts/comparison-fixture.js";
import { compile, renderIssue } from "../src/core.js";
import { verifyState } from "../scripts/benchmark-workflow.js";

test("rotas do fixture produzem o mesmo resultado verificado nos três perfis", async () => {
  for (const [count, profile] of [
    [5, "simple"],
    [20, "sprints"],
    [50, "kanban"],
  ]) {
    const config = scenario(count, profile),
      p = compile(config),
      a = fixture(config),
      b = fixture(config);
    const payload = {
      fields: p.fields,
      views: p.views,
      issues: p.issues.map((i) => ({
        ...i,
        ...renderIssue(p, i),
        status: "Backlog",
      })),
    };
    await importPayload(payload, a, config);
    await organize(config, b);
    assert.equal(verifyState(config, serialize(a)), true);
    assert.equal(verifyState(config, serialize(b)), true);
    assert.equal(a.itemList.length, b.itemList.length);
    assert.equal(a.state.views.length, b.state.views.length);
  }
});

test("verificador externo rejeita payload manual com prioridade divergente", async () => {
  const c = scenario(5, "simple"),
    p = compile(c),
    api = fixture(c);
  const payload = {
    fields: p.fields,
    views: p.views,
    issues: p.issues.map((i) => ({
      ...i,
      ...renderIssue(p, i),
      status: "Backlog",
    })),
  };
  payload.issues[0].priority = "Low";
  await importPayload(payload, api, c);
  assert.throws(() => verifyState(c, serialize(api)), /Valor divergente/);
});

test("importador permite corrigir view e rejeita agrupamento com tipo inválido antes de escrever", async () => {
  const c = scenario(5, "sprints"),
    p = compile(c),
    api = fixture(c);
  const good = {
    fields: p.fields,
    views: p.views,
    issues: p.issues.map((i) => ({
      ...i,
      ...renderIssue(p, i),
      status: "Backlog",
    })),
  };
  const bad = structuredClone(good);
  bad.views[0].columns = ["Status"];
  await assert.rejects(
    importPayload(bad, api, c),
    /deve ser nome de campo em string/,
  );
  assert.equal(api.writes.length, 0);
  const wrong = structuredClone(good);
  wrong.views[0].columns = "Priority";
  await importPayload(wrong, api, c);
  assert.throws(() => verifyState(c, serialize(api)), /Agrupamento divergente/);
  await importPayload(good, api, c);
  assert.equal(verifyState(c, serialize(api)), true);
  assert.ok(api.writes.includes("view:update"));
});
