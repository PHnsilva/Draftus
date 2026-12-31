import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { scenario } from "../scripts/comparison-fixture.js";
import { compile, renderIssue } from "../src/core.js";

test("rotas do benchmark expõem apenas ferramentas do método correspondente", async () => {
  async function listTools(route) {
    const dir = await mkdtemp(join(tmpdir(), "draftus-benchmark-tools-"));
    try {
      await writeFile(join(dir, "input.json"), JSON.stringify(scenario(5, "simple")));
      const child = spawn(
        process.execPath,
        [resolve("scripts/comparison-mcp.js"), dir, route],
        { windowsHide: true },
      );
      let data = "";
      child.stdout.on("data", (d) => (data += d));
      child.stderr.resume();
      child.stdin.end(
        JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) + "\n",
      );
      await new Promise((ok, bad) => {
        const timer = setTimeout(() => {
          child.kill();
          bad(Error("Servidor excedeu timeout"));
        }, 10000);
        child.on("error", (e) => {
          clearTimeout(timer);
          bad(e);
        });
        child.on("close", (c) => {
          clearTimeout(timer);
          c === 0 ? ok() : bad(Error("Servidor falhou"));
        });
      });
      return JSON.parse(data.trim()).result.tools.map((v) => v.name).sort();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  assert.deepEqual(await listTools("manual"), [
    "benchmark_reset",
    "github_import_batch",
    "result_check",
    "scenario_read",
  ]);
  assert.deepEqual(await listTools("tool"), ["project_organize"]);
});

test("MCP de benchmark preserva a tentativa anterior e exige nova verificação após reinício", async () => {
  const dir = resolve("work/server-test-" + randomUUID());
  const config = scenario(5, "simple");
  const plan = compile(config);
  const payload = {
    fields: plan.fields,
    views: plan.views,
    issues: plan.issues.map((issue) => ({
      ...renderIssue(plan, issue),
      key: issue.key,
      type: issue.type,
      labels: issue.labels,
      status: "Backlog",
      priority: issue.priority,
      size: issue.size,
      area: issue.area,
      sprint: issue.sprint,
      dependsOn: issue.dependsOn,
    })),
  };
  await mkdir(dir, { recursive: true });
  await writeFile(dir + "/input.json", JSON.stringify(config));
  const child = spawn(
    process.execPath,
    ["scripts/comparison-mcp.js", dir, "manual"],
    { windowsHide: true },
  );
  let data = "";
  child.stdout.on("data", (d) => (data += d));
  child.stderr.resume();
  const messages = [
    { id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
    {
      id: 2,
      method: "tools/call",
      params: {
        name: "github_import_batch",
        arguments: { payload },
      },
    },
    { id: 3, method: "tools/call", params: { name: "result_check" } },
    { id: 4, method: "tools/call", params: { name: "benchmark_reset" } },
    { id: 5, method: "tools/call", params: { name: "result_check" } },
  ];
  child.stdin.end(
    messages.map((v) => JSON.stringify({ jsonrpc: "2.0", ...v })).join("\n") +
      "\n",
  );
  await new Promise((ok, bad) => {
    const timer = setTimeout(() => {
      child.kill();
      bad(Error("Servidor excedeu timeout"));
    }, 10000);
    child.on("error", (e) => {
      clearTimeout(timer);
      bad(e);
    });
    child.on("close", (c) => {
      clearTimeout(timer);
      c === 0 ? ok() : bad(Error("Servidor falhou"));
    });
  });
  const result = data.trim().split("\n").map(JSON.parse);
  assert.ok(!result[2].result.isError);
  assert.equal(result[4].result.isError, true);
  assert.equal(
    JSON.parse(await readFile(dir + "/check.json", "utf8")).valid,
    false,
  );
  const before = JSON.parse(
    (await readFile(dir + "/attempts.jsonl", "utf8")).trim().split("\n").at(-1),
  );
  assert.equal(before.itemList.length, 5);
});
