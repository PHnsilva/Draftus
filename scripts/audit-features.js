import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { assert } from "../src/core.js";
import { verifyFeature } from "./feature-fixture.js";
const root=resolve(process.argv[2]??"docs/evidencias/funcoes-2026-12-19");
const read=async p=>JSON.parse(await readFile(join(root,p),"utf8"));
const manifest=await read("manifest.json");let valid=0,invalid=0,total=0;
for(const series of manifest.series){
  if(series.complete){
    const protocol=await read(`${series.name}/protocol.json`);
    for(const hash of Object.values(protocol.sources)){
      const source=await readFile(join(root,"sources",hash+".txt"));
      const normalized=source.toString("utf8").replace(/\r\n/g,"\n");
      assert([source,Buffer.from(normalized),Buffer.from(normalized.replace(/\n/g,"\r\n"))]
        .some(b=>createHash("sha256").update(b).digest("hex")===hash),"Fonte preservada divergente.");
    }
  }
  const rows=await read(`${series.name}/results.json`);
  for(const row of rows){
    const path=`${series.name}/${row.feature}-${row.route}`;
    const notifications=await read(`${path}/usage.json`),last=notifications.at(-1).tokenUsage.total;
    assert(last.inputTokens+last.outputTokens===row.tokens,"Consumo nativo divergente.");total+=row.tokens;
    let passed=false;
    try{passed=await verifyFeature(row.feature,await read(`${path}/input.json`),await read(`${path}/before.json`),await read(`${path}/after.json`));}catch{}
    assert(passed===row.valid,"Classificação de qualidade divergente.");
    if(passed)valid++;else invalid++;
  }
}
console.log(JSON.stringify({valid,invalid,totalTokens:total}));
