import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { dispatch } from "../bin/ghpo-mcp.js";
test("MCP mantém schema curto e passa arquivo ao núcleo sem regenerar conteúdo", async () => {
  const root = process.cwd(),
    calls = [];
  const run = async (args) => {
    calls.push(args);
    return { issues: 4, actions: 0 };
  };
  const context = { root, run, initialized: true };
  const list = await dispatch({ method: "tools/list" }, context);
  assert.equal(list.tools.length, 4);
  assert.ok(JSON.stringify(list).length < 9500);
  const result = await dispatch(
    {
      method: "tools/call",
      params: {
        name: "project_organize",
        arguments: { configPath: "examples/sprints.json", account: "octocat" },
      },
    },
    context,
  );
  assert.deepEqual(result.structuredContent, { issues: 4, actions: 0 });
  assert.ok(!calls[0].includes("--yes"));
  await dispatch(
    {
      method: "tools/call",
      params: {
        name: "project_organize",
        arguments: {
          configPath: "examples/sprints.json",
          account: "octocat",
          apply: true,
        },
      },
    },
    context,
  );
  assert.ok(calls[1].includes("--yes"));
  const metrics = await dispatch(
    {
      method: "tools/call",
      params: {
        name: "project_metrics",
        arguments: { configPath: "examples/sprints.json", account: "octocat" },
      },
    },
    context,
  );
  assert.deepEqual(metrics.structuredContent, { issues: 4, actions: 0 });
  assert.deepEqual(calls[2], [
    "metrics",
    resolve(root, "examples/sprints.json"),
    "--account",
    "octocat",
  ]);
});
test("MCP rejeita caminho fora da raiz e argumentos não suportados", async () => {
  const context = {
    root: process.cwd(),
    initialized: true,
    run: async () => {
      throw new Error("não deve executar");
    },
  };
  await assert.rejects(
    dispatch(
      {
        method: "tools/call",
        params: {
          name: "project_plan",
          arguments: {
            configPath: "../outside.json",
            outputPath: "work/test.json",
          },
        },
      },
      context,
    ),
    /fora da raiz/,
  );
  await assert.rejects(
    dispatch(
      {
        method: "tools/call",
        params: {
          name: "project_plan",
          arguments: {
            configPath: "examples/sprints.json",
            outputPath: "work/test.json",
            force: true,
          },
        },
      },
      context,
    ),
    /Argumento desconhecido/,
  );
});
