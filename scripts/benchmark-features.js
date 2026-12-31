import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { assert } from "../src/core.js";
import { featureFixture, verifyFeature } from "./feature-fixture.js";
import { requireIncludedUsage } from "./usage-check.js";
assert(process.argv.includes("--run"), "Exige --run e franquia verificada.");
const selected = process.argv.find(a => a.startsWith("--feature="))?.slice(10);
const features = selected ? [selected] : ["link", "field", "dependency", "view"];
const root = resolve(`work/benchmark-features/${Date.now()}`), model = "gpt-6-luna", results = [];
await mkdir(root, { recursive: true });
const sources = {};
for (const f of ["scripts/benchmark-features.js", "scripts/feature-mcp.js", "scripts/feature-fixture.js", "src/reconcile.js", "bin/ghpo-mcp.js", "src/core.js", "src/github.js", "test/fake-github.js"])
  sources[f] = createHash("sha256").update(await readFile(f)).digest("hex");
await writeFile(join(root,"protocol.json"),JSON.stringify({model,effort:"medium",cli:execFileSync("codex",["--version"],{encoding:"utf8"}).trim(),features,sources,
  scope:"Um par por funcionalidade, cinco issues existentes. Mesmos fatos e IDs acessíveis às duas rotas. Preparação de argumentos na sessão, aplicação e conferência externa do resultado. GitHub em memória. Controle manual pode agrupar operações. Sem scripts auxiliares de agentes ou IA interna. Sem aceite geral."},null,2));
for (const [n, feature] of features.entries()) for (const route of n % 2 ? ["tool","manual"] : ["manual","tool"]) {
  await requireIncludedUsage();
  const dir = join(root,feature+"-"+route);await mkdir(dir,{recursive:true});
  const { api, input } = await featureFixture(feature);
  const facts = { target:input.target, issues:input.issues, views:input.views,
    project:api.state.project, fields:api.state.fields,
    existingIssues:api.state.repos["octocat/agenda"].issues.map(i=>({number:i.number,id:i.id,nodeId:i.node_id})),
    items:api.itemList.map(i=>({id:i.id,nodeId:i.content.id})) };
  const goal = {link:"Vincule as cinco issues existentes ao Project. Preserve todo conteúdo e metadados.",field:"Preencha Priority=High e Tamanho=S nos cinco cartões existentes. Preserve os demais campos.",dependency:"Adicione a cadeia explícita t1 bloqueia t2, t2 bloqueia t3, t3 bloqueia t4, t4 bloqueia t5. Preserve os demais recursos.",view:"Crie Backlog TABLE_LAYOUT e Kanban BOARD_LAYOUT, filter is:open, columns Status. visible Title,Status,Labels,Priority,Tamanho. Preserve os demais recursos."}[feature];
  const prompt = "Use exclusivamente o MCP benchmark, uma simulação local autorizada. Execute somente a funcionalidade solicitada. Não use shell, skills ou outros serviços. Não crie nem reescreva issues.\n"+goal+"\n"+
    (route==="tool"?"Use project_reconcile com account octocat, apply=true e target no nível principal. Para vincular use numbers; para campos iguais acrescente values compartilhados. Para dependências use issues com key,number,dependsOn. Para views use somente target e views. Use os fatos declarados.\n":"Use github_batch com operações em lote. Os IDs e fatos estão disponíveis abaixo. Para createView use view={name,layout,filter?,columns?,visible}.\n")+JSON.stringify(facts);
  await writeFile(join(dir,"prompt.txt"),prompt);
  const child=spawn("codex",["app-server","--stdio"],{windowsHide:true,stdio:["pipe","pipe","pipe"]});child.stderr.resume();
  let id=0,usage=null,done;const pending=new Map(),events=[];
  const lines=createInterface({input:child.stdout});
  lines.on("line",line=>{try{const m=JSON.parse(line);events.push(m);if(pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}if(m.method==="thread/tokenUsage/updated")usage=m.params.tokenUsage.total;if(m.method==="turn/completed"&&done){done(m.params);done=null;}}catch{}});
  child.on("close",()=>{for(const p of pending.values())p.reject(Error("Executor encerrado"));if(done){done({turn:{status:"failed"}});done=null;}});
  const call=(method,params)=>new Promise((resolve,reject)=>{const rid=++id;pending.set(rid,{resolve,reject});child.stdin.write(JSON.stringify({id:rid,method,params})+"\n");});
  const timer=setTimeout(()=>child.kill(),180000),start=performance.now(),row={feature,route,valid:false};
  try {
    await call("initialize",{clientInfo:{name:"draftus-feature-benchmark",version:"1.0.0"}});child.stdin.write('{"method":"initialized"}\n');
    const thread=await call("thread/start",{model,cwd:dir,ephemeral:true,sandbox:"read-only",approvalPolicy:"never",config:{"mcp_servers.benchmark.command":process.execPath,"mcp_servers.benchmark.args":[resolve("scripts/feature-mcp.js"),dir,route,feature],"mcp_servers.draftus.enabled":false,"features.shell_tool":false}});
    const completed=new Promise(ok=>{done=ok;});await call("turn/start",{threadId:thread.thread.id,effort:"medium",input:[{type:"text",text:prompt}]});
    const turn=await completed;assert(turn.turn.status==="completed"&&usage,"Turno falhou ou uso ausente.");
    const read=async f=>JSON.parse(await readFile(join(dir,f),"utf8"));
    await verifyFeature(feature,await read("input.json"),await read("before.json"),await read("after.json"));
    row.valid=true;row.usage=usage;row.tokens=usage.inputTokens+usage.outputTokens;
    row.calls=events.filter(e=>e.method==="item/completed"&&e.params.item.type==="mcpToolCall").length;
  }catch(e){row.error=e.message;row.usage=usage;row.tokens=usage?usage.inputTokens+usage.outputTokens:null;}
  finally{clearTimeout(timer);lines.close();child.kill();row.elapsedMs=Math.round(performance.now()-start);await writeFile(join(dir,"events.json"),JSON.stringify(events));}
  results.push(row);await writeFile(join(root,"results.json"),JSON.stringify(results,null,2));console.log(JSON.stringify(row));assert(row.valid,"Amostra inválida. Interrompido para diagnóstico.");
}
const summary=features.map(feature=>{const rows=results.filter(r=>r.feature===feature),a=rows.find(r=>r.route==="manual"),b=rows.find(r=>r.route==="tool");return{feature,manual:a.tokens,tool:b.tokens,reductionPercent:100*(1-b.tokens/a.tokens)};});
await writeFile(join(root,"summary.json"),JSON.stringify(summary,null,2));console.log(JSON.stringify({root,summary}));
