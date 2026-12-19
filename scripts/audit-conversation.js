// Revalida as evidências sintéticas preservadas, sem modelo ou rede.
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { verifyState } from "./benchmark-workflow.js";
import { changePlan } from "../src/compact-plan.js";
import { assert } from "../src/core.js";

const root = resolve(process.argv[2] ?? "docs/evidencias/conversa-2026-12-17");
const read = async (path) => JSON.parse(await readFile(join(root, path), "utf8"));
const manifest = await read("manifest.json");
let manual = 0, tool = 0;
for (const series of manifest.series) {
  const protocol = await read(`${series.name}/protocol.json`);
  for (const [file, expected] of Object.entries(protocol.sourceHashes)) {
    const source = await readFile(join(root, "fontes", `${expected}.txt`));
    // O Git pode converter finais de linha ao trocar de sistema operacional.
    const normalized = source.toString("utf8").replace(/\r\n/g, "\n");
    const hashes = [source, Buffer.from(normalized), Buffer.from(normalized.replace(/\n/g, "\r\n"))]
      .map((value) => createHash("sha256").update(value).digest("hex"));
    assert(hashes.includes(expected), `Fonte preservada divergente em ${series.name}: ${file}`);
  }
  for (const sample of series.samples) {
    const prefix = `${series.name}/${sample.pair}-${sample.route}`;
    const config = await read(`${prefix}/input.json`);
    const changed = changePlan(config, { issues: [
      { key: "t1", title: "Revisar o primeiro item da agenda",
        acceptance: [...config.issues[0].acceptance, "Preservar os dados já registrados"] },
      { key: "t2", impact: "low" },
    ] });
    const states = [];
    for (const stage of ["initial", "maintenance", "repeat"]) {
      const state = await read(`${prefix}/${stage}.state.json`);
      verifyState(stage === "initial" ? config : changed, state);
      states.push(state);
    }
    assert(states[1].writes.length === states[2].writes.length, "Reexecução com mutações.");
    const event = await read(`${prefix}/usage.json`);
    assert(event.type === "turn.completed" && event.usage, "Evento de uso ausente.");
    const tokens = event.usage.input_tokens + event.usage.output_tokens;
    assert(tokens === sample.totalTokens, "Total divergente.");
    if (sample.route === "manual") manual += tokens;
    else tool += tokens;
  }
}
console.log(JSON.stringify({ qualityPassed: true, manualTokens: manual,
  toolTokens: tool, reductionPercent: 100 * (1 - tool / manual) }));
