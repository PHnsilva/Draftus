#!/usr/bin/env node
import { createInterface } from "node:readline";
import { realpath } from "node:fs/promises";
import { resolve, relative, dirname, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "./ghpo.js";
import { assert } from "../src/core.js";

const tools = [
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
      "Organiza em lote tipos, conteúdo, rótulos, dependências, campos, sprints e views. Por padrão só consulta diferenças. apply=true requer autorização do usuário para as mudanças no alvo configurado.",
    inputSchema: {
      type: "object",
      properties: {
        configPath: { type: "string" },
        account: { type: "string" },
        apply: { type: "boolean" },
      },
      required: ["configPath", "account"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: true,
    },
  },
];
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
  { root, run = main, initialized = false } = {},
) {
  if (message.method === "initialize")
    return {
      protocolVersion: message.params?.protocolVersion ?? "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "gh-project-organizer", version: "0.1.0" },
    };
  if (message.method === "ping") return {};
  assert(initialized, "Inicialize a conexão MCP.");
  if (message.method === "tools/list") return { tools };
  assert(message.method === "tools/call", "Método MCP não suportado.");
  const { name, arguments: args = {} } = message.params ?? {},
    tool = tools.find((t) => t.name === name);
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
  const config = await within(root, args.configPath);
  let value;
  if (name === "project_plan") {
    const output = await within(root, args.outputPath);
    value = await run(["plan", config, "--out", output]);
  } else
    value = await run([
      "organize",
      config,
      "--account",
      args.account,
      ...(args.apply ? ["--yes"] : []),
    ]);
  return {
    content: [{ type: "text", text: JSON.stringify(value) }],
    structuredContent: value,
  };
}
async function serve() {
  const root = await realpath(resolve(process.argv[2] ?? process.cwd()));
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
      const result = await dispatch(m, { root, initialized });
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
