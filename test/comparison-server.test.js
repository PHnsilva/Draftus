import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { scenario } from "../scripts/comparison-fixture.js";

test("MCP de benchmark preserva a tentativa anterior e exige nova verificação após reinício", async () => {
  const dir = resolve("work/server-test-" + randomUUID());
  await mkdir(dir, { recursive: true });
  await writeFile(dir + "/input.json", JSON.stringify(scenario(5, "simple")));
  const child = spawn(
    process.execPath,
    ["scripts/comparison-mcp.js", dir, "tool"],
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
      params: { name: "project_organize", arguments: { apply: true } },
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
