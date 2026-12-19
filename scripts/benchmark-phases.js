// Tokens nativos por turno do Codex. Três turnos na mesma conversa e GitHub simulado.
import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { scenario } from "./comparison-fixture.js";
import { verifyState } from "./benchmark-workflow.js";
import { requireIncludedUsage } from "./usage-check.js";
import { assert } from "../src/core.js";

const count = Number(process.argv[2] ?? 5), pairs = Number(process.argv[3] ?? 2);
assert(process.argv.includes("--run") && [5,20,50].includes(count) && pairs >= 1 && pairs <= 5,
  "Informe 5/20/50 issues, 1 a 5 pares e --run.");
const model = "gpt-6-luna", effort = "medium";
const root = resolve(`work/benchmark-phases/${count}-${Date.now()}`);
await mkdir(root, { recursive: true });
const config = scenario(count, "sprints"), changed = structuredClone(config);
changed.issues[0].title = "Revisar o primeiro item da agenda";
changed.issues[0].acceptance.push("Preservar os dados já registrados");
changed.issues[1].impact = "low";
const stages = ["initial", "maintenance", "repeat"];
const prompts = {};
for (const route of ["manual", "tool"]) {
  const old = await readFile(`docs/evidencias/conversa-2026-12-17/sprints/0-${route}/prompt.txt`, "utf8");
  const rules = old.slice(0, old.indexOf("Conversa de Pedro"));
  const facts = [
    `Organize namespace ${config.namespace}, conta octocat, owner octocat, ownerType user, repositório octocat/agenda. Perfil sprints. planId agenda.`,
    "Sprints começam em 2026-12-07, duram 14 dias, são 2. Dependências habilitadas. Área Agenda e rótulo exemplo para todas.",
    ...config.issues.map(i => `${i.key}: ${i.title}. Objetivo ${i.objective}. kind ${i.kind}, impact ${i.impact}, effort ${i.effort}, sprint ${i.sprint}. Tarefa ${i.tasks[0]}. Aceite ${i.acceptance[0]}.${i.dependsOn ? ' Depende de '+i.dependsOn.join(',')+'.' : ''}`),
  ].join("\n");
  prompts[route] = [rules + "\n" + facts + "\nExecute somente a criação inicial neste turno. Pare e aguarde a próxima mensagem. Use response=compact se disponível.",
    "Na t1, mude o título para 'Revisar o primeiro item da agenda' e acrescente ao aceite 'Preservar os dados já registrados'. Na t2, mude o impacto para low. Aplique somente essas alterações e pare.",
    "Reaplique o mesmo estado sem alterações e confirme ausência de mutações. Pare após isso."];
}
const results = [];
await writeFile(join(root,"protocol.json"), JSON.stringify({count,pairs,model,effort,
  cli:execFileSync("codex",["--version"],{encoding:"utf8"}).trim(), stages,
  scope:"Mesmo modelo e fatos, preparação dentro do primeiro turno, criação, alteração e reexecução. GitHub simulado. Controle em lote. Tokens reais por diferença dos totais cumulativos da mesma conversa. Sem descoberta anterior do escopo."},null,2));
for (let pair = 0; pair < pairs; pair++) for (const route of pair%2 ? ["tool","manual"] : ["manual","tool"]) {
  await requireIncludedUsage();
  const dir = join(root,`${pair}-${route}`); await mkdir(dir,{recursive:true});
  await writeFile(join(dir,"input.json"),JSON.stringify(config));
  const child=spawn("codex",["app-server","--stdio"],{windowsHide:true,stdio:["pipe","pipe","pipe"]});
  child.stderr.resume(); let id=0, usage=null, complete=null;
  const pending=new Map(), events=[];
  const timer=setTimeout(()=>child.kill(),240000);
  const lines=createInterface({input:child.stdout});
  lines.on("line",line=>{try {
    const m=JSON.parse(line); events.push(m);
    if(pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}
    if(m.method==="thread/tokenUsage/updated") usage=m.params.tokenUsage.total;
    if(m.method==="turn/completed" && complete){complete(m.params);complete=null;}
  }catch{}});
  child.on("close",()=>{for(const p of pending.values())p.reject(Error("app-server encerrado")); if(complete){complete({turn:{status:"failed"}});complete=null;}});
  const call=(method,params)=>new Promise((resolve,reject)=>{const rid=++id;pending.set(rid,{resolve,reject});child.stdin.write(JSON.stringify({id:rid,method,params})+"\n");});
  const row={pair,route,stages:[],valid:false};
  try {
    await call("initialize",{clientInfo:{name:"draftus-phases",version:"1.0.0"}});
    child.stdin.write('{"method":"initialized"}\n');
    const started=await call("thread/start",{model,cwd:dir,ephemeral:true,sandbox:"read-only",approvalPolicy:"never",
      config:{"mcp_servers.benchmark.command":process.execPath,
        "mcp_servers.benchmark.args":[resolve("scripts/workflow-mcp.js"),dir,route,"--turns"],
        "mcp_servers.draftus.enabled":false,"features.shell_tool":false}});
    let previous=0;
    for(let n=0;n<stages.length;n++){
      const done=new Promise(ok=>{complete=ok;});
      await call("turn/start",{threadId:started.thread.id,effort,input:[{type:"text",text:prompts[route][n]}]});
      const turn=await done;
      assert(turn.turn.status==="completed" && usage,"Turno falhou ou tokens ausentes.");
      const state=JSON.parse(await readFile(join(dir,stages[n]+".state.json"),"utf8"));
      verifyState(n===0?config:changed,state);
      if(n===2){const before=JSON.parse(await readFile(join(dir,"maintenance.state.json"),"utf8"));assert(before.writes.length===state.writes.length,"Reexecução com mutações.");}
      const total=usage.inputTokens+usage.outputTokens;
      row.stages.push({stage:stages[n],tokens:total-previous,cumulative:structuredClone(usage),mutations:state.writes.length});
      previous=total;
    }
    row.valid=true;row.totalTokens=previous;
  }catch(e){row.error=e.message;row.usage=usage;}
  finally {clearTimeout(timer);lines.close();child.kill();await writeFile(join(dir,"events.json"),JSON.stringify(events));await writeFile(join(dir,"prompts.json"),JSON.stringify(prompts[route]));}
  results.push(row); await writeFile(join(root,"results.json"),JSON.stringify(results,null,2));console.log(JSON.stringify(row));
  assert(row.valid,`Amostra inválida. Artefatos em ${root}.`);
}
const manual=results.filter(r=>r.route==="manual").reduce((s,r)=>s+r.totalTokens,0);
const tool=results.filter(r=>r.route==="tool").reduce((s,r)=>s+r.totalTokens,0);
await writeFile(join(root,"summary.json"),JSON.stringify({manual,tool,reductionPercent:100*(1-tool/manual),results},null,2));
console.log(JSON.stringify({root,manual,tool,reductionPercent:100*(1-tool/manual)}));
