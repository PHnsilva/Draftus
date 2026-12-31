import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { scenario } from "../scripts/comparison-fixture.js";
import { compile, renderIssue } from "../src/core.js";
import { verifyState } from "../scripts/benchmark-workflow.js";

test("fluxo MCP completo verifica criação, alteração e reexecução nas duas rotas", async () => {
  const source = scenario(5, "sprints"), changed = structuredClone(source);
  changed.issues[0].title = "Revisar o primeiro item da agenda";
  changed.issues[0].acceptance.push("Preservar os dados já registrados");
  changed.issues[1].impact = "low";
  function expand(config) {
    const p = compile(config);
    return { fields: p.fields, views: p.views, issues: p.issues.map((i) => ({
      ...renderIssue(p, i), key: i.key, type: i.type, priority: i.priority,
      size: i.size, status: "Backlog", area: i.area, sprint: i.sprint,
      labels: i.labels, dependsOn: i.dependsOn,
    })) };
  }
  for (const route of ["tool", "manual"]) {
    const root = await mkdtemp(join(tmpdir(), "draftus-workflow-"));
    await writeFile(join(root, "input.json"), JSON.stringify(source));
    const child = spawn(process.execPath, [resolve("scripts/workflow-mcp.js"), root, route],
      { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    child.stderr.resume();
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    let id = 0;
    async function call(name, args) {
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "tools/call",
        params: { name, arguments: args } }) + "\n");
      const response = JSON.parse((await lines.next()).value);
      assert.ok(!response.error && !response.result.isError, JSON.stringify(response));
    }
    try {
      // O servidor lê input.json ao iniciar.
      const { version, ...plan } = source;
      if (route === "tool") {
        const base = { planId: "agenda", account: "octocat", apply: true };
        await call("project_organize", { ...base, plan });
        await call("project_organize", { ...base, changes: {
          issues: [changed.issues[0], changed.issues[1]],
        } });
        await call("project_organize", base);
      } else {
        await call("github_import_batch", { payload: expand(source) });
        await call("github_import_batch", { patch: { issues: expand(changed).issues.slice(0, 2) } });
        await call("github_import_batch", { replay: true });
      }
      const states = [];
      for (const stage of ["initial", "maintenance", "repeat"]) {
        const state = JSON.parse(await readFile(join(root, stage + ".state.json"), "utf8"));
        verifyState(stage === "initial" ? source : changed, state);
        states.push(state);
      }
      assert.equal(states[1].writes.length, states[2].writes.length);
    } finally {
      child.stdin.end();
      lines.return();
      await new Promise((ok) => child.once("close", ok));
      await rm(root, { recursive: true, force: true });
    }
  }
});
