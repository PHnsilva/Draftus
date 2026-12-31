// Reconfere tokens nativos e estados completos, sem modelo ou rede.
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { assert } from "../src/core.js";
import { verifyState } from "./benchmark-workflow.js";
const root = resolve(process.argv[2] ?? "docs/evidencias/fluxo-2026-12-19");
const read = async p => JSON.parse(await readFile(join(root,p),"utf8"));
const summary = await read("summary.json");
for (const row of summary.results) {
  const dir = `${row.pair}-${row.route}`, config = await read(`${dir}/input.json`);
  const changed = structuredClone(config);
  changed.issues[0].title = "Revisar o primeiro item da agenda";
  changed.issues[0].acceptance.push("Preservar os dados já registrados");
  changed.issues[1].impact = "low";
  const notifications = await read(`${dir}/usage.json`);
  let previous = 0, writes;
  for (const [n, phase] of row.stages.entries()) {
    const state = await read(`${dir}/${phase.stage}.state.json`);
    verifyState(n === 0 ? config : changed, state);
    assert(notifications.some(e => e.tokenUsage.total.inputTokens === phase.cumulative.inputTokens &&
      e.tokenUsage.total.outputTokens === phase.cumulative.outputTokens), "Uso nativo não corresponde à fase.");
    const total = phase.cumulative.inputTokens + phase.cumulative.outputTokens;
    assert(total - previous === phase.tokens, "Diferença cumulativa divergente.");previous=total;
    if(n===2)assert(state.writes.length===writes,"Reexecução escreveu.");
    writes=state.writes.length;
  }
  assert(previous===row.totalTokens,"Total da amostra divergente.");
}
const total = route => summary.results.filter(r=>r.route===route).reduce((s,r)=>s+r.totalTokens,0);
assert(summary.manual===total("manual") && summary.tool===total("tool"),"Totais divergentes.");
console.log(JSON.stringify({verified:summary.results.length,manual:summary.manual,tool:summary.tool,
  reductionPercent:100*(1-summary.tool/summary.manual)}));
