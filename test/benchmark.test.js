import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { compile } from "../src/core.js";
import { sync } from "../src/sync.js";
import { FakeGitHub } from "./fake-github.js";
import { verifyState } from "../scripts/benchmark-workflow.js";

test("verificador do benchmark reprova perda de tipo nativo, checklist e agrupamento", async () => {
  const config = JSON.parse(
    await readFile(
      new URL("../examples/sprints.json", import.meta.url),
      "utf8",
    ),
  );
  const api = new FakeGitHub(compile(config));
  await sync(compile(config), api, { account: "octocat", apply: true });
  const snapshot = {
    state: api.state,
    itemList: api.itemList,
    deps: [...api.deps],
    writes: api.writes,
  };
  assert.equal(verifyState(config, snapshot), true);
  let broken = structuredClone(snapshot);
  broken.state.repos["octocat/agenda"].issues[0].type.name = "Feature";
  assert.throws(() => verifyState(config, broken), /Tipo divergente/);
  broken = structuredClone(snapshot);
  broken.state.repos["octocat/agenda"].issues[1].body = broken.state.repos[
    "octocat/agenda"
  ].issues[1].body.replaceAll("- [ ]", "-");
  assert.throws(() => verifyState(config, broken), /Checklist ausente/);
  broken = structuredClone(snapshot);
  broken.state.views[0].groupByFields.nodes = [];
  assert.throws(() => verifyState(config, broken), /Agrupamento divergente/);
  broken = structuredClone(snapshot);
  broken.itemList[0].fieldValues.nodes =
    broken.itemList[0].fieldValues.nodes.filter(
      (v) => v.field.name !== "Status",
    );
  assert.throws(() => verifyState(config, broken), /Valor divergente/);
});
