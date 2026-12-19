import {readFile} from "node:fs/promises";
import {join,resolve} from "node:path";
import {createHash} from "node:crypto";
import {assert} from "../src/core.js";
import {verifyOperation} from "./operation-fixture.js";
const root=resolve(process.argv[2]??"docs/evidencias/operacoes-2026-12-19/arquivo");
const read=async p=>JSON.parse(await readFile(join(root,p),"utf8"));
const protocol=await read("protocol.json"),rows=await read("results.json");
for(const hash of Object.values(protocol.sources)) {
  const source=await readFile(join(root,"sources",hash+".txt")),normalized=source.toString("utf8").replace(/\r\n/g,"\n");
  assert([source,Buffer.from(normalized),Buffer.from(normalized.replace(/\n/g,"\r\n"))].some(b=>createHash("sha256").update(b).digest("hex")===hash),"Fonte preservada divergente.");
}
let valid=0,invalid=0,totalTokens=0,failedCalls=0;
for(const row of rows){
  const path=row.feature+"-"+row.route,usage=await read(path+"/usage.json"),last=usage.at(-1).tokenUsage.total;
  assert(row.tokens===last.inputTokens+last.outputTokens,"Uso nativo divergente.");totalTokens+=row.tokens;
  const calls=await read(path+"/tool-calls.json");
  assert(calls.length===row.calls,"Número de chamadas divergente.");
  failedCalls+=calls.filter(c=>c.status!=="completed").length;
  let passed=false;
  try{passed=verifyOperation(row.feature,await read(path+"/input.json"),await read(path+"/before.json"),await read(path+"/after.json"));}catch{}
  assert(passed===row.valid,"Qualidade divergente.");if(passed)valid++;else invalid++;
}
console.log(JSON.stringify({valid,invalid,totalTokens,failedCalls,features:protocol.features}));
