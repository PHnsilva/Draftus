import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { compile, verifyPlan } from "../src/core.js";
import { sync, emptyJournal } from "../src/sync.js";
import { FakeGitHub } from "./fake-github.js";
const source = JSON.parse(
  await readFile(new URL("../examples/sprints.json", import.meta.url), "utf8"),
);

test("peso zero e datas são aplicados; reexecução preserva valores e detecta conflito humano", async () => {
  const c = structuredClone(source);
  c.issues[0].planning = { weight: 0, start: "2026-12-07", end: "2026-12-09" };
  const p = compile(c);
  assert.deepEqual(verifyPlan(p), p);
  const api = new FakeGitHub(p),
    journal = emptyJournal(p, "octocat");
  const opts = { account: "octocat", apply: true, journal };
  await sync(p, api, opts);
  const values = api.itemList[0].fieldValues.nodes;
  assert.equal(values.find((v) => v.field.name === "Peso").number, 0);
  assert.equal(
    values.find((v) => v.field.name === "Entrega planejada").date,
    "2026-12-09",
  );
  assert.equal((await sync(p, api, opts)).actions, 0);
  values.find((v) => v.field.name === "Peso").number = 8;
  const writes = api.writes.length;
  await assert.rejects(sync(p, api, opts), /Conflito no campo/);
  assert.equal(api.writes.length, writes);
});

test("planejamento rejeita datas invertidas e peso negativo antes de qualquer API", () => {
  const c = structuredClone(source);
  c.issues[0].planning = { weight: -1 };
  assert.throws(() => compile(c), /Peso/);
  c.issues[0].planning = { start: "2026-12-09", end: "2026-12-07" };
  assert.throws(() => compile(c), /Fim anterior/);
});
