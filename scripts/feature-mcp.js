import { createInterface } from "node:readline";
import { writeFile, appendFile } from "node:fs/promises";
import { join } from "node:path";
import { dispatch } from "../bin/ghpo-mcp.js";
import { featureFixture } from "./feature-fixture.js";
import { serialize } from "./comparison-fixture.js";
import { assert } from "../src/core.js";
const [root, route, feature] = process.argv.slice(2), { api, input } = await featureFixture(feature);
const before = structuredClone(serialize(api));
await writeFile(join(root, "before.json"), JSON.stringify(before));
await writeFile(join(root, "input.json"), JSON.stringify(input));
const manual = { name: "github_batch", description: "Executa operações GitHub em lote no Project desta sessão. addItem usa contentId; setValue usa itemId, fieldId e value; request usa path e body para POST; createView usa view. Não produz texto nem escolhe metadados.",
  inputSchema: { type: "object", properties: { operations: { type: "array", items: { type: "object", properties: {
    method: { type: "string", enum: ["addItem", "setValue", "request", "createView"] },
    contentId: { type: "string" }, itemId: { type: "string" }, fieldId: { type: "string" },
    value: { type: "object", properties: { singleSelectOptionId: { type: "string" }, iterationId: { type: "string" }, date: { type: "string" }, number: { type: "number" } } },
    path: { type: "string" }, body: { type: "object", properties: { issue_id: { type: "integer" } }, required: ["issue_id"] },
    view: { type: "object", properties: { name: { type: "string" }, layout: { type: "string" }, filter: { type: "string" }, columns: { type: "string" }, visible: { type: "array", items: { type: "string" } } }, required: ["name", "layout", "visible"] },
  }, required: ["method"], additionalProperties: false } } }, required: ["operations"], additionalProperties: false },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } };
for await (const line of createInterface({ input: process.stdin })) {
  let m;
  try {
    m = JSON.parse(line); if (!("id" in m)) continue;
    let result;
    if (m.method === "initialize") result = { protocolVersion: m.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "draftus-feature-test", version: "1.0.0" } };
    else if (m.method === "ping") result = {};
    else if (m.method === "tools/list") {
      const all = (await dispatch({ method: "tools/list" }, { initialized: true })).tools;
      result = { tools: route === "tool" ? all.filter(t => t.name === "project_reconcile").map(t => ({ ...t, annotations: { ...t.annotations, openWorldHint: false } })) : [manual] };
    } else {
      assert(m.method === "tools/call", "Método inválido.");
      if (route === "tool") result = await dispatch(m, { root, initialized: true, api });
      else {
        assert(m.params.name === "github_batch", "Rota manual não dispõe do Draftus.");
        for (const op of m.params.arguments.operations) {
          if (op.method === "setValue") assert(op.value && typeof op.value === "object" &&
            ["singleSelectOptionId", "iterationId", "date", "number"].some(k => Object.hasOwn(op.value, k)),
          "setValue exige um objeto value com singleSelectOptionId, iterationId, date ou number.");
          if (op.method === "request") assert(op.body && Number.isInteger(op.body.issue_id), "body deve ser objeto com issue_id inteiro.");
        }
        for (const op of m.params.arguments.operations) {
          assert(["addItem", "setValue", "request", "createView"].includes(op.method), "Operação inválida.");
          if (op.method === "request") {
            assert(/^\/repos\/octocat\/agenda\/issues\/\d+\/dependencies\/blocked_by$/.test(op.path), "Somente dependências nativas são autorizadas.");
            await api.transport.request("POST", op.path, op.body);
          } else if (op.method === "addItem") await api.addItem(api.state.project.id, op.contentId);
          else if (op.method === "setValue") await api.setValue(api.state.project.id, op.itemId, op.fieldId, op.value);
          else await api.createView({ target: input.target }, api.state.project, op.view, api.state.fields);
        }
        result = { content: [{ type: "text", text: JSON.stringify({ actions: m.params.arguments.operations.length }) }] };
      }
      await writeFile(join(root, "after.json"), JSON.stringify(serialize(api)));
      await appendFile(join(root, "calls.jsonl"), JSON.stringify({ name: m.params.name, args: m.params.arguments }) + "\n");
    }
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) + "\n");
  } catch (e) {
    if (m?.method === "tools/call") process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { isError: true, content: [{ type: "text", text: e.message }] } }) + "\n");
    else process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m?.id ?? null, error: { code: -32603, message: e.message } }) + "\n");
  }
}
