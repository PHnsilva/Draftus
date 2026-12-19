import test from "node:test";
import assert from "node:assert/strict";
import { featureFixture, verifyFeature } from "../scripts/feature-fixture.js";
import { serialize } from "../scripts/comparison-fixture.js";
import { reconcile } from "../src/reconcile.js";
for (const feature of ["link", "field", "dependency", "view"]) test(`reconcilia somente ${feature} e reexecuta sem mutações`, async () => {
  const { api, input } = await featureFixture(feature), before = structuredClone(serialize(api));
  const preview = await reconcile(input, api, { account: "octocat" });
  assert.ok(preview.actions > 0); assert.deepEqual(api.writes, []);
  await reconcile(input, api, { account: "octocat", apply: true });
  await verifyFeature(feature, input, before, serialize(api));
  assert.equal((await reconcile(input, api, { account: "octocat", apply: true })).actions, 0);
});
test("rejeita opção inválida e duplicata conhecida antes de vincular", async () => {
  const { api, input } = await featureFixture("link");
  input.issues[0].values = { Priority: "INEXISTENTE" };
  await assert.rejects(reconcile(input, api, { account: "octocat", apply: true }), /Opção/);
  assert.deepEqual(api.writes, []);
  delete input.issues[0].values;
  api.state.repos["octocat/agenda"].issues[0].state_reason = "duplicate";
  await assert.rejects(reconcile(input, api, { account: "octocat", apply: true }), /duplicada/);
  assert.deepEqual(api.writes, []);
});
test("números e valores compartilhados equivalem à configuração expandida", async () => {
  const { api, input } = await featureFixture("field");
  const before = structuredClone(serialize(api));
  await reconcile({ target: input.target, numbers: input.issues.map(i => i.number),
    values: { Priority: "High", Tamanho: "S" } }, api, { account: "octocat", apply: true });
  await verifyFeature("field", input, before, serialize(api));
  assert.equal((await reconcile(input, api, { account: "octocat", apply: true })).actions, 0);
});
test("reconcilia peso zero, data e iteração sem reaplicar valores iguais", async () => {
  const { api, input } = await featureFixture("field");
  await api.createField(api.state.project.id, { name: "Peso", dataType: "NUMBER" });
  await api.createField(api.state.project.id, { name: "Início", dataType: "DATE" });
  await api.createField(api.state.project.id, { name: "Sprint", dataType: "ITERATION", calendar: [{ name: "S1", start: "2026-12-07", days: 14 }] });
  const selected = { target: input.target, numbers: [input.issues[0].number], values: { Peso: 0, Início: "2026-12-07", Sprint: "S1" } };
  assert.equal((await reconcile(selected, api, { account: "octocat", apply: true })).actions, 3);
  assert.equal((await reconcile(selected, api, { account: "octocat", apply: true })).actions, 0);
  const before = api.writes.length;
  await assert.rejects(reconcile({ ...selected, values: { Início: "2026-02-30" } }, api, { account: "octocat", apply: true }), /Data inválida/);
  assert.equal(api.writes.length, before);
});
