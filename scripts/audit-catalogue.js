// Reconfere consumo nativo e qualidade sem usar modelo, autenticação ou rede.
import {readFile} from "node:fs/promises";
import {join,resolve} from "node:path";
import {createHash} from "node:crypto";
import {assert} from "../src/core.js";
import {catalogueFixture,verifyCatalogue} from "./catalogue-fixture.js";
import {verifyCatalogueInvariants} from "./catalogue-invariants.js";
const root=resolve(process.argv[2]??"docs/evidencias/catalogo-medido-2026-12-19");
const read=async path=>JSON.parse(await readFile(join(root,path),"utf8"));
const manifest=await read("manifest.json");let valid=0,invalid=0,totalTokens=0,failedCalls=0;
const comparisons=[],lookup=new Map();
for(const series of manifest.series){
  const protocol=await read(series.name+"/protocol.json"),rows=await read(series.name+"/results.json");
  for(const hash of Object.values(protocol.sources)){
    const source=await readFile(join(root,series.name,"sources",hash+".txt")),normalized=source.toString("utf8").replace(/\r\n/g,"\n");
    assert([source,Buffer.from(normalized),Buffer.from(normalized.replace(/\n/g,"\r\n"))].some(b=>createHash("sha256").update(b).digest("hex")===hash),"Fonte preservada divergente.");
  }
  for(const row of rows){
    const part=series.name+"/"+row.feature+"-"+row.route,usage=await read(part+"/usage.json"),last=usage.at(-1)?.tokenUsage.total;
    assert(last&&last.inputTokens+last.outputTokens===row.tokens,"Uso nativo divergente.");totalTokens+=row.tokens;
    const calls=await read(part+"/tool-calls.json");
    assert(row.calls===undefined||row.calls===calls.length,"Número de chamadas divergente.");
    failedCalls+=calls.filter(c=>c.status!=="completed").length;
    let passed=false;
    try{
      const fixture=await catalogueFixture(row.feature),files={};
      for(const key of ["config","plan"])try{files[key]=await read(part+"/"+key+".json");}catch(e){if(e.code!=="ENOENT")throw e;}
      const after=await read(part+"/after.json");
      let result=await read(part+"/result.json");
      try{const pending=await read(part+"/observed-pending.json");result={...result,pending:[...(result.pending??[]),...pending]};}catch(e){if(e.code!=="ENOENT")throw e;}
      passed=verifyCatalogue(fixture,after,result,files);
      if(passed)verifyCatalogueInvariants(row.feature,fixture.desired,await read(part+"/before.json"),after);
    }catch{}
    assert(passed===row.valid,"Classificação de qualidade divergente.");if(passed)valid++;else invalid++;
    lookup.set(`${series.name}/${row.feature}/${row.route}`,{row,protocol,part});
  }
  for(const feature of [...new Set(rows.map(r=>r.feature))]){
    const manual=rows.find(r=>r.feature===feature&&r.route==="manual"),tool=rows.find(r=>r.feature===feature&&r.route==="tool");
    if(manual?.valid&&tool?.valid)comparisons.push({series:series.name,feature,manual:manual.tokens,tool:tool.tokens,reductionPercent:100*(1-tool.tokens/manual.tokens)});
  }
}
for(const pair of manifest.pairings??[]){
  const a=lookup.get(`${pair.manual}/${pair.feature}/manual`),b=lookup.get(`${pair.tool}/${pair.feature}/tool`);
  assert(a?.row.valid&&b?.row.valid,"Par entre séries exige duas saídas válidas.");
  assert(a.protocol.model===b.protocol.model&&a.protocol.effort===b.protocol.effort&&a.protocol.cli===b.protocol.cli,"Modelo/esforço/CLI diferentes no par.");
  for(const artifact of ["before.json","input.json"])assert(JSON.stringify(await read(a.part+"/"+artifact))===JSON.stringify(await read(b.part+"/"+artifact)),"Fatos/estado diferentes no par.");
  comparisons.push({series:pair.tool+" + "+pair.manual,feature:pair.feature,manual:a.row.tokens,tool:b.row.tokens,reductionPercent:100*(1-b.row.tokens/a.row.tokens)});
}
console.log(JSON.stringify({valid,invalid,totalTokens,failedCalls,comparisons},null,2));
