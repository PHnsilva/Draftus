// Servidor exclusivamente sintético do benchmark. Nenhum acesso GitHub/rede.
import { createInterface } from "node:readline";
import { readFile, writeFile, appendFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import {
  fixture,
  serialize,
  importPayload,
  organize,
} from "./comparison-fixture.js";
import { verifyState } from "./benchmark-workflow.js";
import { compile, marker } from "../src/core.js";
const root = resolve(process.argv[2]),
  route = process.argv[3];
const config = JSON.parse(await readFile(join(root, "input.json"), "utf8"));
let old;
try {
  old = JSON.parse(await readFile(join(root, "state.json"), "utf8"));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
let api = fixture(config, old);
const defs = [
  {
    name: "benchmark_reset",
    description:
      "Reinicia somente o fixture sintético, preservando snapshot e histórico da tentativa anterior. Use para refazer uma importação se criou recursos indevidos. Não toca GitHub real.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "scenario_read",
    description: "Lê os fatos e preferências imutáveis do cenário sintético.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "github_import_batch",
    description:
      "Importação genérica em lote no GitHub simulado. Recebe fields, views e issues com conteúdo completo, metadados e relações já definidos. Não gera texto nem recomenda campos. Resolve @key em URLs. IDs são resolvidos internamente.",
    inputSchema: {
      type: "object",
      properties: {
        payload: {
          type: "object",
          properties: {
            fields: { type: "array", items: { type: "object" } },
            views: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  layout: {
                    type: "string",
                    enum: ["TABLE_LAYOUT", "BOARD_LAYOUT", "ROADMAP_LAYOUT"],
                  },
                  filter: { type: "string" },
                  group: {
                    type: "string",
                    description: "Nome exato do campo de agrupamento.",
                  },
                  columns: {
                    type: "string",
                    description: "Nome exato do campo de colunas.",
                  },
                  visible: { type: "array", items: { type: "string" } },
                },
                required: ["name", "layout"],
              },
            },
            issues: { type: "array", items: { type: "object" } },
          },
          required: ["fields", "views", "issues"],
        },
      },
      required: ["payload"],
      additionalProperties: false,
    },
  },
  {
    name: "result_check",
    description:
      "Confere independentemente títulos, fatos, checklists, campos, tipos, rótulos, calendário, dependências, views e agrupamentos. Retorna erro se incompleto.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
];
if (route === "tool")
  defs.push({
    name: "project_organize",
    description:
      "Usa o núcleo real do gh-project-organizer para organizar o cenário já salvo, aplicando regras, texto, campos, relações e views. Somente o fixture sintético; não acessa GitHub real.",
    inputSchema: {
      type: "object",
      properties: { apply: { type: "boolean" } },
      required: ["apply"],
      additionalProperties: false,
    },
  });
if (route === "tool") {
  const toolRouteTools = new Set(["project_organize"]);
  for (let i = defs.length - 1; i >= 0; i--)
    if (!toolRouteTools.has(defs[i].name)) defs.splice(i, 1);
}
for (const d of defs)
  d.annotations = {
    readOnlyHint: ![
      "github_import_batch",
      "project_organize",
      "benchmark_reset",
    ].includes(d.name),
    destructiveHint: false,
    openWorldHint: false,
  };
async function save() {
  await writeFile(
    join(root, "state.json"),
    JSON.stringify(serialize(api), null, 2),
  );
}
for await (const line of createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
})) {
  let m;
  try {
    m = JSON.parse(line);
    if (!("id" in m)) continue;
    let result;
    if (m.method === "initialize")
      result = {
        protocolVersion: m.params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "ghpo-comparison-fixture", version: "1.0.0" },
      };
    else if (m.method === "tools/list") result = { tools: defs };
    else if (m.method === "ping") result = {};
    else if (m.method === "tools/call") {
      const { name, arguments: a = {} } = m.params;
      if (!defs.some((d) => d.name === name))
        throw Error("Ferramenta não disponível nesta rota.");
      let value;
      if (name === "scenario_read") value = config;
      else if (name === "benchmark_reset") {
        await appendFile(
          join(root, "attempts.jsonl"),
          JSON.stringify(serialize(api)) + "\n",
        );
        api = fixture(config);
        await save();
        await writeFile(
          join(root, "check.json"),
          JSON.stringify({ valid: false }),
        );
        value = { reset: true, previousAttemptPreserved: true };
      } else if (name === "github_import_batch") {
        value = await importPayload(a.payload, api, config);
        await save();
      } else if (
        name === "project_organize" &&
        route === "tool" &&
        a.apply === true
      ) {
        value = await organize(config, api);
        await save();
      } else if (name === "result_check") {
        try {
          verifyState(config, serialize(api));
        } catch (e) {
          const plan = compile(config),
            issues = api.state.repos[config.target.repositories[0]].issues;
          const missing = plan.issues.flatMap((i) => {
            const actual = issues.find((v) =>
              v.body?.includes(marker(plan.namespace, i.key)),
            );
            if (!actual) return [{ key: i.key, issueMissing: true }];
            return [i.type, i.priority, i.size, i.area, i.sprint]
              .filter(Boolean)
              .filter((v) => !actual.body.includes(v))
              .map((value) => ({ key: i.key, missingPlanningText: value }));
          });
          const expectedNames = plan.views.map((v) => v.name),
            extraViews = api.state.views
              .filter((v) => !expectedNames.includes(v.name))
              .map((v) => v.name);
          throw Error(
            e.message +
              "; " +
              JSON.stringify({
                missing: missing.slice(0, 8),
                extraViews,
                ...(extraViews.length
                  && route === "manual"
                  ? {
                      recovery:
                        "Use benchmark_reset para refazer a importação sem views indevidas.",
                    }
                  : {}),
              }),
          );
        }
        await writeFile(
          join(root, "check.json"),
          JSON.stringify({ valid: true }),
        );
        value = {
          valid: true,
          issues: config.issues.length,
          views: api.state.views.length,
        };
      } else throw Error("Ferramenta/argumento não suportado.");
      await appendFile(
        join(root, "calls.jsonl"),
        JSON.stringify({ name, arguments: a, result: value }) + "\n",
      );
      result = { content: [{ type: "text", text: JSON.stringify(value) }] };
    } else throw Error("Método não suportado.");
    process.stdout.write(
      JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) + "\n",
    );
  } catch (e) {
    await save();
    if (m?.method === "tools/call") {
      await appendFile(
        join(root, "calls.jsonl"),
        JSON.stringify({
          name: m.params?.name,
          arguments: m.params?.arguments,
          error: e.message,
        }) + "\n",
      );
      process.stdout.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: m.id,
          result: {
            content: [{ type: "text", text: e.message }],
            isError: true,
          },
        }) + "\n",
      );
    } else
      process.stdout.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: m?.id ?? null,
          error: { code: -32602, message: e.message },
        }) + "\n",
      );
  }
}
