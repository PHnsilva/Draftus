#!/usr/bin/env node
import { createInterface } from "node:readline";
import { realpath } from "node:fs/promises";
import { resolve, relative, dirname, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "./ghpo.js";
import { assert } from "../src/core.js";
import { compactPlanLocation, withCompactPlan } from "../src/compact-plan.js";
import { parseBacklogMarkdown } from "../src/backlog-markdown.js";
import { readFile, stat } from "node:fs/promises";
import { reconcile } from "../src/reconcile.js";
import { GitHub } from "../src/github.js";
import { withLock, readJson } from "../src/files.js";

const strings = { type: "array", items: { type: "string" } };
const issueInput = {
  type: "object",
  properties: {
    key: { type: "string" }, title: { type: "string" }, objective: { type: "string" },
    number: { type: "integer" }, preserveContent: { type: "boolean" }, repo: { type: "string" },
    template: { type: "string" }, values: { type: "object", additionalProperties: { type: "string" } },
    kind: { type: "string" }, impact: { type: "string" }, effort: { type: "string" },
    area: { type: "string" }, sprint: { type: ["string", "null"] },
    tasks: strings, acceptance: strings, dependsOn: strings, labels: strings, refs: strings,
  },
  required: ["key"],
};
const commonInput = {
  type: "object",
  properties: Object.fromEntries(
    ["kind", "impact", "effort", "type", "priority", "size", "area", "sprint", "labels", "refs", "objective", "tasks", "acceptance"]
      .map((key) => [key, issueInput.properties[key] ?? { type: "string" }]),
  ),
  additionalProperties: false,
};
const planInput = {
  type: "object",
  properties: {
    namespace: { type: "string" },
    target: {
      type: "object",
      properties: { owner: { type: "string" }, ownerType: { type: "string", enum: ["user", "organization"] }, repositories: strings,
        projectNumber: { type: "integer" }, projectTitle: { type: "string" }, templateId: { type: "string" } },
      required: ["owner", "ownerType", "repositories"],
    },
    profile: { type: "string", enum: ["simple", "kanban", "sprints"] },
    areas: strings, dependencies: { type: "boolean" },
    common: commonInput,
    sourcePath: { type: "string", description: "Markdown de backlog dentro da raiz autorizada. Pode substituir a lista issues." },
    chains: { type: "array", items: strings, description: "Cadeias explícitas de chaves. Cada issue bloqueia a seguinte. Exige dependências habilitadas." },
    templates: { type: "object", description: "Modelos opcionais com {{variavel}} em title, objective, tasks e acceptance. Use template e values na issue.", additionalProperties: { type: "object", properties: {
      title: { type: "string" }, objective: { type: "string" }, tasks: strings, acceptance: strings,
    }, additionalProperties: false } },
    sprints: { type: "object", properties: {
      start: { type: "string" }, days: { type: "integer" }, count: { type: "integer" },
      calendar: { type: "array", items: { type: "object" } },
    }},
    issues: { type: "array", items: { ...issueInput, required: ["key"] } },
  },
  required: ["namespace", "target"],
};
const tools = [
  {
    name: "project_reconcile",
    description: "Reconcilia issues existentes. Envie account, target e numbers para vincular; values é compartilhado. Para dependências use issues com key, number e dependsOn. views aceita presets. apply=true aplica; padrão é prévia.",
    inputSchema: { type: "object", properties: {
      account: { type: "string" }, configPath: { type: "string" },
        target: planInput.properties.target, numbers: { type: "array", items: { type: "integer" } }, values: { type: "object" },
        issues: { type: "array", items: { type: "object", properties: {
          key: { type: "string" }, number: { type: "integer" }, repo: { type: "string" },
          values: { type: "object" }, dependsOn: strings,
        }, required: ["key", "number"] } }, views: strings,
      apply: { type: "boolean" },
    }, required: ["account"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "project_plan",
    description:
      "Gera plano local de Issues e Projects a partir de fatos já salvos. Retorna resumo; não reenvie o arquivo inteiro ao chat.",
    inputSchema: {
      type: "object",
      properties: {
        configPath: { type: "string" },
        outputPath: { type: "string" },
      },
      required: ["configPath", "outputPath"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: false,
    },
  },
  {
    name: "project_organize",
    description:
      "Organiza Issues e Projects. Use configPath ou planId. Para plano novo envie plan com namespace, target, profile e issues. Para editar envie planId e changes. A prévia é padrão. apply=true exige autorização.",
    inputSchema: {
      type: "object",
      properties: {
        configPath: { type: "string" },
        planId: { type: "string" },
        plan: planInput,
        changes: {
          type: "object",
          description: "Use os campos de plan em changes. issues atualiza por key ou acrescenta. common vale para issues novas. Demais propriedades substituem a definição.",
          properties: { issues: { type: "array", items: issueInput },
            common: commonInput, templates: planInput.properties.templates },
        },
        account: { type: "string" },
        apply: { type: "boolean" },
        adoptExisting: { type: "boolean" },
        response: { type: "string", enum: ["compact", "full"], description: "compact retorna contagens e pendências, sem lista de URLs ou operações. Padrão full." },
      },
      required: ["account"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: true,
    },
  },
  {
    name: "project_metrics",
    description:
      "Retorna um resumo compacto de fluxo somente quando solicitado (throughput, tempo de ciclo/lead e WIP). Não grava relatório, não roda junto de project_organize e exige os status ativos/concluídos configurados no arquivo.",
    inputSchema: {
      type: "object",
      properties: {
        configPath: { type: "string" },
        account: { type: "string" },
      },
      required: ["configPath", "account"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: true,
    },
  },
];
// Catálogo opcional para agentes que já têm um backlog no formato Markdown.
const sourceTools = [{
  name: "project_organize",
  description: "Importa um backlog Markdown autorizado e organiza GitHub Projects. Use planId para retomar. apply=true exige autorização. Prévia por padrão.",
  inputSchema: {
    type: "object", properties: {
      planId: { type: "string" }, account: { type: "string" }, apply: { type: "boolean" },
      adoptExisting: { type: "boolean" },
      plan: { type: "object", properties: {
        namespace: { type: "string" }, target: planInput.properties.target,
        profile: planInput.properties.profile, sourcePath: { type: "string" },
        dependencies: { type: "boolean" }, sprints: planInput.properties.sprints,
      }, required: ["namespace", "target", "sourcePath"] },
      changes: { type: "object", properties: { issues: { type: "array", items: {
        type: "object", properties: { key: { type: "string" }, title: { type: "string" },
          impact: { type: "string" }, effort: { type: "string" }, acceptance: strings, tasks: strings,
          dependsOn: strings }, required: ["key"],
      } } } },
      response: { type: "string", enum: ["compact", "full"] },
    }, required: ["planId", "account"], additionalProperties: false,
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
}];
async function within(root, path) {
  assert(typeof path === "string" && path.length < 4096, "Caminho inválido.");
  const absolute = resolve(root, path);
  const rel = relative(root, absolute);
  assert(
    rel && !rel.startsWith("..") && !isAbsolute(rel),
    "Caminho fora da raiz autorizada.",
  );
  let existing = absolute;
  while (true) {
    try {
      const actual = await realpath(existing);
      const r = relative(root, actual);
      assert(
        !r.startsWith("..") && !isAbsolute(r),
        "Link aponta para fora da raiz.",
      );
      break;
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
      existing = dirname(existing);
    }
  }
  return absolute;
}
export async function dispatch(
  message,
  { root, run = main, initialized = false, catalog = "full", api } = {},
) {
  if (message.method === "initialize")
    return {
      protocolVersion: message.params?.protocolVersion ?? "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "draftus", version: "0.1.0" },
    };
  if (message.method === "ping") return {};
  assert(initialized, "Inicialize a conexão MCP.");
  const available = catalog === "source" ? sourceTools : tools;
  if (message.method === "tools/list") return { tools: available };
  assert(message.method === "tools/call", "Método MCP não suportado.");
  const { name, arguments: args = {} } = message.params ?? {},
    tool = available.find((t) => t.name === name);
  assert(tool, "Ferramenta desconhecida.");
  for (const key of Object.keys(args))
    assert(
      Object.hasOwn(tool.inputSchema.properties, key),
      "Argumento desconhecido.",
    );
  for (const key of tool.inputSchema.required)
    assert(typeof args[key] === "string" && args[key].trim(), `Falta ${key}.`);
  if (args.apply !== undefined)
    assert(typeof args.apply === "boolean", "apply deve ser booleano.");
  if (args.adoptExisting !== undefined)
    assert(typeof args.adoptExisting === "boolean", "adoptExisting deve ser booleano.");
  if (args.response !== undefined)
    assert(["compact", "full"].includes(args.response), "response deve ser compact ou full.");
  if (name === "project_reconcile") {
    assert((args.target !== undefined) !== (args.configPath !== undefined), "Informe target ou configPath.");
    const execute = async (plan) => {
      const value = await reconcile(plan, api ?? new GitHub(), { account: args.account, apply: !!args.apply });
      return { content: [{ type: "text", text: JSON.stringify(value) }] };
    };
    if (args.target !== undefined) {
      const { account, apply, ...plan } = args;
      return withLock(await within(root, ".draftus/reconcile"), () => execute(plan));
    }
    const config = await within(root, args.configPath);
    return withLock(config + ".reconcile", async () => execute(await readJson(config)));
  }
  const compact = name === "project_organize" && args.planId !== undefined;
  if (name === "project_organize") {
    assert((args.configPath !== undefined) !== compact,
      "Informe configPath ou planId.");
    assert(compact || (args.plan === undefined && args.changes === undefined),
      "plan e changes exigem planId.");
    assert(args.plan === undefined || args.changes === undefined,
      "Envie plan na criação e changes nas chamadas seguintes.");
  }
  const config = await within(root, compact
    ? compactPlanLocation(root, args.planId)
    : args.configPath);
  let plan = args.plan;
  if (plan?.sourcePath !== undefined) {
    const path = await within(root, plan.sourcePath);
    assert((await stat(path)).size <= 5_000_000, "Backlog Markdown acima de 5 MB.");
    const imported = parseBacklogMarkdown(await readFile(path, "utf8"));
    const { sourcePath, ...settings } = plan;
    assert(settings.issues === undefined || Array.isArray(settings.issues), "issues: lista esperada.");
    plan = { ...settings, issues: [...imported, ...(settings.issues ?? [])] };
  }
  let value;
  if (name === "project_plan") {
    const output = await within(root, args.outputPath);
    value = await run(["plan", config, "--out", output]);
  } else if (name === "project_metrics")
    value = await run(["metrics", config, "--account", args.account]);
  else {
    const execute = async () => {
      const journal = compact ? await within(root, config + ".journal.json") : null;
      return run([
        "organize", config, "--account", args.account,
        ...(journal ? ["--journal", journal] : []),
        ...(args.apply ? ["--yes"] : []),
        ...(args.adoptExisting ? ["--adopt-existing"] : []),
      ]);
    };
    value = compact
      ? await withCompactPlan({ path: config, plan, changes: args.changes }, execute)
      : await execute();
  }
  if (name === "project_organize" && (args.response === "compact" ||
      (catalog === "source" && args.response !== "full"))) {
    const compact = {
      mode: value.mode,
      project: value.project,
      actions: value.actions,
      issues: typeof value.issues === "number" ? value.issues : Object.keys(value.issues ?? {}).length,
      pending: value.pending ?? [],
    };
    return { content: [{ type: "text", text: JSON.stringify(compact) }] };
  }
  return {
    content: [{ type: "text", text: JSON.stringify(value) }],
    structuredContent: value,
  };
}
async function serve() {
  const root = await realpath(resolve(process.argv[2] ?? process.cwd()));
  const catalog = process.argv[3] === "--source" ? "source" : "full";
  let initialized = false;
  for await (const line of createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  })) {
    if (!line.trim()) continue;
    let m;
    try {
      assert(
        Buffer.byteLength(line) < 5_000_000,
        "Mensagem MCP acima de 5 MB.",
      );
      m = JSON.parse(line);
      if (!("id" in m)) {
        if (m.method === "notifications/initialized") initialized = true;
        continue;
      }
      const result = await dispatch(m, { root, initialized, catalog });
      process.stdout.write(
        JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) + "\n",
      );
    } catch (e) {
      if (m?.method === "tools/call")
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
      else
        process.stdout.write(
          JSON.stringify({
            jsonrpc: "2.0",
            id: m?.id ?? null,
            error: { code: -32602, message: e.message },
          }) + "\n",
        );
    }
  }
}
if (
  process.argv[1] &&
  (await realpath(resolve(process.argv[1])).catch(() => null)) ===
    fileURLToPath(import.meta.url)
)
  serve().catch((e) => {
    process.stderr.write(e.message + "\n");
    process.exitCode = 1;
  });
