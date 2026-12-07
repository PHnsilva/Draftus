// Auditoria sem chamadas a modelos: relê métricas nativas e confere artefatos.
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { assert, hash } from "../src/core.js";
import { verifyState } from "./benchmark-workflow.js";
const json = async (p) => JSON.parse(await readFile(p, "utf8"));
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
export async function audit(root, { archive, sourceBundle } = {}) {
  root = resolve(root);
  const protocol = await json(join(root, "protocol.json")),
    data = await json(join(root, "results.json")),
    config = await json(join(root, "input.json"));
  assert(
    JSON.stringify(data.protocol) === JSON.stringify(protocol),
    "Resultados diferem do protocolo arquivado.",
  );
  assert(
    hash(config) === protocol.inputHash,
    "Fatos diferem do protocolo congelado.",
  );
  const bundle = sourceBundle ? await json(sourceBundle) : null;
  for (const [path, expected] of Object.entries(protocol.sourceHashes ?? {}))
    assert(
      sha(
        bundle
          ? Buffer.from(bundle[path].base64, "base64")
          : await readFile(path),
      ) === expected,
      `Fonte mudou: ${path}`,
    );
  if (bundle)
    for (const path of ["scripts/benchmark-workflow.js", "src/core.js"]) {
      const frozen = bundle[path];
      if (!frozen) continue;
      const normalize = (s) => s.replace(/\r\n/g, "\n");
      assert(
        normalize(await readFile(path, "utf8")) ===
          normalize(Buffer.from(frozen.base64, "base64").toString("utf8")),
        `Verificador atual difere da fonte congelada: ${path}`,
      );
    }
  const samples = [];
  if (archive) {
    await mkdir(archive, { recursive: true });
    for (const name of ["input.json", "protocol.json", "results.json"])
      await copyFile(join(root, name), join(archive, name));
  }
  for (const r of data.results) {
    const dir = join(root, `${r.pair}-${r.route}`),
      bytes = await readFile(join(dir, "events.jsonl"));
    const records = bytes
        .toString("utf8")
        .split("\n")
        .filter(Boolean)
        .map(JSON.parse),
      usage = records.findLast((e) => e.type === "turn.completed")?.usage;
    assert(
      usage && JSON.stringify(usage) === JSON.stringify(r.usage),
      "Métrica não corresponde ao evento nativo.",
    );
    assert(
      usage.cached_input_tokens <= usage.input_tokens &&
        usage.reasoning_output_tokens <= usage.output_tokens,
      "Detalhes de uso inconsistentes.",
    );
    assert(
      r.totalTokens === usage.input_tokens + usage.output_tokens,
      "Soma de tokens inválida.",
    );
    assert(
      hash(await json(join(dir, "input.json"))) === protocol.inputHash,
      "Fonte da rota foi alterada.",
    );
    assert(
      !records.some(
        (e) =>
          e.type === "item.completed" &&
          ((e.item?.type === "mcp_tool_call" &&
            e.item.server !== "benchmark") ||
            e.item?.type === "command_execution"),
      ),
      "Amostra usou ferramentas externas ao fixture.",
    );
    let valid = false,
      error = null;
    try {
      verifyState(config, await json(join(dir, "state.json")));
      assert(
        (await json(join(dir, "check.json"))).valid,
        "Check não foi executado",
      );
      valid = true;
    } catch (e) {
      error = e.message;
    }
    samples.push({ ...r, valid, error, eventsSha256: sha(bytes) });
    if (archive) {
      const out = join(archive, `${r.pair}-${r.route}`);
      await mkdir(out, { recursive: true });
      for (const name of [
        "input.json",
        "events.jsonl",
        "prompt.txt",
        "calls.jsonl",
        "state.json",
        "check.json",
        "attempts.jsonl",
      ])
        await copyFile(join(dir, name), join(out, name)).catch((e) => {
          if (e.code !== "ENOENT") throw e;
        });
    }
  }
  const pairs = Array.from({ length: protocol.pairs }, (_, pair) => {
    const a = samples.find((s) => s.pair === pair && s.route === "manual"),
      b = samples.find((s) => s.pair === pair && s.route === "tool");
    return {
      pair,
      valid: !!a?.valid && !!b?.valid,
      manualTokens: a?.totalTokens ?? null,
      toolTokens: b?.totalTokens ?? null,
      reductionPercent:
        a?.valid && b?.valid ? 100 * (1 - b.totalTokens / a.totalTokens) : null,
    };
  });
  const total = (route) =>
      samples
        .filter((s) => s.route === route)
        .reduce((n, s) => n + s.totalTokens, 0),
    complete =
      samples.length === protocol.pairs * 2 && samples.every((s) => s.valid);
  const result = {
    kind: protocol.kind,
    count: protocol.count,
    profile: protocol.profile,
    model: protocol.model,
    effort: protocol.effort,
    cliVersion: protocol.cliVersion,
    completeQualityPassed: complete,
    manualTokens: total("manual"),
    toolTokens: total("tool"),
    reductionPercent: complete
      ? 100 * (1 - total("tool") / total("manual"))
      : null,
    pairs,
    samples,
  };
  if (archive)
    await writeFile(
      join(archive, "auditoria.json"),
      JSON.stringify(result, null, 2) + "\n",
    );
  return result;
}
if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  const r = await audit(process.argv[2], {
    archive: process.argv[3] === "-" ? undefined : process.argv[3],
    sourceBundle: process.argv[4],
  });
  console.log(JSON.stringify({ ...r, samples: undefined }));
}
