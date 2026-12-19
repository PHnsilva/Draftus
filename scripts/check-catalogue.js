// Verificação funcional sem modelo, franquia, rede ou autenticação.
// Tamanho de saída e operações NÃO representam consumo de tokens do Codex.
import {mkdtemp,rm,writeFile,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {dirname,join,resolve} from "node:path";
import {catalogue} from "./catalogue-fixture.js";
import {catalogueSession} from "./catalogue-session.js";
const results=[];
for(const [feature,description] of Object.entries(catalogue)) {
  const root=await mkdtemp(join(tmpdir(),"draftus-catalogue-proof-"));
  try {
    const session=await catalogueSession(root,feature),start=performance.now();
    await session.product(...session.defaultCall());const proof=await session.finish();
    results.push({feature,description,functionalValid:true,elapsedMs:Math.round((performance.now()-start)*100)/100,
      simulatedWrites:proof.after.writes.length,outputBytes:Buffer.byteLength(JSON.stringify(proof.result)),
      pending:proof.result.pending??[],codexTokens:null,tokenStatus:"Não medido: nenhuma chamada a modelo"});
  }finally{await rm(root,{recursive:true,force:true});}
}
const result={scope:"CLI local e dispatch MCP de produção; núcleo e journal reais, transporte GitHub em memória. Não mede chamadas remotas reais nem consumo do Codex.",results};
const flag=process.argv.indexOf("--out");
if(flag>=0){const out=resolve(process.argv[flag+1]);await mkdir(dirname(out),{recursive:true});await writeFile(out,JSON.stringify(result,null,2)+"\n");}
console.log(JSON.stringify({functionalValid:results.length,failed:0,codexTokensMeasured:false,rows:results.map(r=>({feature:r.feature,simulatedWrites:r.simulatedWrites,outputBytes:r.outputBytes}))}));
