// Transporte sintético do fluxo completo. Não acessa GitHub ou credenciais.
import { createInterface } from "node:readline";
import { readFile, writeFile, appendFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { dispatch } from "../bin/ghpo-mcp.js";
import { compile, assert } from "../src/core.js";
import { readJson, writeJson } from "../src/files.js";
import { sync, emptyJournal } from "../src/sync.js";
import { fixture, serialize, importPayload } from "./comparison-fixture.js";

const root = resolve(process.argv[2]), route = process.argv[3];
const source = await readJson(join(root, "input.json"));
let saved, payload, step = 0;
try { saved = await readJson(join(root, "state.json")); }
catch (e) { if (e.code !== "ENOENT") throw e; }
const api = fixture(source, saved);
const phases = ["initial", "maintenance", "repeat"];
const nextRequests = [
  "Nova solicitação de Pedro. Na t1, mude o título para 'Revisar o primeiro item da agenda' e acrescente ao aceite 'Preservar os dados já registrados'. Na t2, mude o impacto para low. Aplique as alterações.",
  "Nova solicitação de Pedro. Reaplique o mesmo estado, sem alterações, para conferir a reexecução.",
];
async function snapshot() {
  assert(step < phases.length, "As três fases já terminaram.");
  const state = serialize(api), stage = phases[Math.min(step++, 2)];
  await writeJson(join(root, "state.json"), state);
  await writeJson(join(root, stage + ".state.json"), state);
  return stage;
}
const run = async (args) => {
  assert(args[0] === "organize", "Comando não suportado.");
  const plan = compile(await readJson(args[1]));
  if (!args.includes("--yes")) return { mode: "preview" };
  const journalPath = args[args.indexOf("--journal") + 1];
  let journal;
  try { journal = await readJson(journalPath); }
  catch (e) { if (e.code !== "ENOENT") throw e; journal = emptyJournal(plan, "octocat"); }
  const result = await sync(plan, api, {
    account: "octocat", apply: true, journal,
    save: (j) => writeJson(journalPath, j),
  });
  const stage = await snapshot();
  return { stage, actions: result.actions, issues: Object.keys(result.issues).length };
};
const manualTools = [{
  name: "github_import_batch",
  description: "Importa lote expandido no GitHub simulado. payload={fields,views,issues}. fields={name,dataType,options?,calendar?}, views={name,layout,filter?,group?,columns?,visible?}, issues={key,title,body,type,priority,size,status,area,sprint,labels,dependsOn}. Depois patch={issues:[issues completas alteradas]} ou replay=true. Resolve @key em URLs. Não gera texto.",
  inputSchema: {
    type: "object",
    properties: {
      payload: {
        type: "object",
        properties: {
          fields: { type: "array", items: { type: "object", properties: {
            name: { type: "string" }, dataType: { type: "string" },
            options: { type: "array", items: { type: "string" } }, calendar: { type: "array", items: { type: "object" } },
          }, required: ["name", "dataType"] } },
          views: { type: "array", items: { type: "object", properties: {
            name: { type: "string" }, layout: { type: "string" }, filter: { type: "string" },
            group: { type: "string" }, columns: { type: "string" },
            visible: { type: "array", items: { type: "string" } },
          }, required: ["name", "layout"] } },
          issues: { type: "array", items: { type: "object", properties: {
            key: { type: "string" }, title: { type: "string" }, body: { type: "string" },
            type: { type: "string" }, priority: { type: "string" }, size: { type: "string" },
            status: { type: "string" }, area: { type: "string" }, sprint: { type: ["string", "null"] },
            labels: { type: "array", items: { type: "string" } },
            dependsOn: { type: "array", items: { type: "string" } },
          }, required: ["key", "title", "body", "type", "priority", "size", "status", "labels", "dependsOn"] } },
        },
        required: ["fields", "views", "issues"], additionalProperties: false,
      },
      patch: { type: "object", properties: { issues: { type: "array", items: { type: "object" } } }, required: ["issues"] },
      replay: { type: "boolean" },
    },
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
}];
const context = { root, run, initialized: true };
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let m;
  try {
    m = JSON.parse(line);
    if (!("id" in m)) continue;
    let result;
    if (m.method === "initialize")
      result = { protocolVersion: m.params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: {} }, serverInfo: { name: "draftus-workflow-test", version: "1.0.0" } };
    else if (m.method === "ping") result = {};
    else if (m.method === "tools/list") {
      const all = (await dispatch({ method: "tools/list" }, context)).tools;
      result = { tools: route === "tool"
        ? all.filter((t) => t.name === "project_organize").map((t) => ({
          ...t, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
        }))
        : manualTools };
    } else if (m.method === "tools/call") {
      const { name, arguments: args = {} } = m.params;
      assert(step < phases.length, "As três fases já terminaram.");
      if (route === "tool" && name === "project_organize")
        result = await dispatch(m, context);
      else if (route === "manual" && name === "github_import_batch") {
        assert([args.payload !== undefined, args.patch !== undefined, args.replay === true]
          .filter(Boolean).length === 1, "Escolha payload, patch ou replay.");
        if (args.payload) payload = structuredClone(args.payload);
        else {
          assert(payload, "Lote inicial ausente.");
          if (args.patch) {
            for (const issue of args.patch.issues ?? []) {
              const i = payload.issues.findIndex((v) => v.key === issue.key);
              if (i < 0) payload.issues.push(issue);
              else payload.issues[i] = { ...payload.issues[i], ...issue };
            }
          }
        }
        assert(Array.isArray(payload.fields) && payload.fields.every((f) =>
          typeof f.dataType === "string" && (f.options === undefined || Array.isArray(f.options))),
          "Cada campo exige name, dataType e options como lista quando aplicável.");
        await importPayload(payload, api, source);
        const stage = await snapshot();
        result = { content: [{ type: "text", text: JSON.stringify({ stage, issues: payload.issues.length }) }] };
      } else throw Error("Ferramenta indisponível.");
      if (!process.argv.includes("--turns") && nextRequests[step - 1])
        result.content.push({ type: "text", text: nextRequests[step - 1] });
      await appendFile(join(root, "calls.jsonl"), JSON.stringify({ name, stage: phases[step - 1] }) + "\n");
    } else throw Error("Método indisponível.");
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) + "\n");
  } catch (e) {
    if (m?.method === "tools/call") {
      await appendFile(join(root, "errors.jsonl"), JSON.stringify({ name: m.params?.name, error: e.message }) + "\n");
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id,
        result: { isError: true, content: [{ type: "text", text: e.message }] } }) + "\n");
    } else process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m?.id ?? null,
      error: { code: -32602, message: e.message } }) + "\n");
  }
}
