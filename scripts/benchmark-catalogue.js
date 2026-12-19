import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { assert } from "../src/core.js";
import { catalogue, catalogueFixture, verifyCatalogue } from "./catalogue-fixture.js";
import { requireIncludedUsage } from "./usage-check.js";
if(process.argv.includes("--list")){console.log(JSON.stringify(catalogue,null,2));process.exit(0);}
assert(process.argv.includes("--run"), "Exige --run e franquia verificada.");
const selected = process.argv.find(a => a.startsWith("--feature="))?.slice(10);
const absolute = new Set(["init","add","plan","show","options","help"]);
const features = selected ? [selected] : Object.keys(catalogue);
assert(features.every(f=>Object.hasOwn(catalogue,f)),"Funcionalidade desconhecida.");
await requireIncludedUsage();
const root = resolve(`work/benchmark-catalogue/${Date.now()}`), model = "gpt-6-luna", results = [];
await mkdir(root, { recursive: true });
const sources = {};
for (const f of ["scripts/benchmark-catalogue.js", "scripts/catalogue-mcp.js", "scripts/catalogue-fixture.js", "scripts/catalogue-session.js", "scripts/comparison-fixture.js", "src/metrics.js", "bin/ghpo.js", "src/backlog-markdown.js", "scripts/usage-check.js", "src/compact-plan.js", "src/sync.js", "src/reconcile.js", "bin/ghpo-mcp.js", "src/core.js", "src/github.js", "test/fake-github.js"])
  sources[f] = createHash("sha256").update(await readFile(f)).digest("hex");
await writeFile(join(root,"protocol.json"),JSON.stringify({model,effort:"medium",cli:execFileSync("codex",["--version"],{encoding:"utf8"}).trim(),features,absoluteOnly:[...absolute],sources,
  scope:"Catálogo ampliado. Comandos locais init/add/plan/show/options/help: apenas consumo absoluto do Codex, sem percentual comparativo. Demais casos: um par por funcionalidade, ordem alternada, configuração factual já salva igualmente acessível às duas rotas; preparação prévia dessa configuração fora do recorte. Argumentos, código manual, aplicação, correções e resposta dentro da sessão. Sem aceite geral. GitHub simulado; comparação manual usa JavaScript genérico com APIs sintéticas, sem compilador ou regras Draftus."},null,2));
for (const [n, feature] of features.entries()) for (const route of absolute.has(feature)?["tool"]:n % 2 ? ["tool","manual"] : ["manual","tool"]) {
  await requireIncludedUsage();
  const dir = join(root,feature+"-"+route);await mkdir(dir,{recursive:true});
  const fixture = await catalogueFixture(feature);
  const facts={config:fixture.desired,existing:fixture.before,now:fixture.now,
    ...(fixture.source?{sourcePath:"backlog.md"}:{}),...(fixture.compact?{compact:fixture.compact}:{})};
  const local={init:"draftus_cli args=[init,config.json,--repo,octocat/agenda,--owner-type,user,--profile,simple]",add:"draftus_cli args=[add,config.json,--key,nova,--title,Registrar evento,--accept,Persistir registro]",show:"draftus_cli args=[show,plan.json]",options:"draftus_cli args=[options]",help:"draftus_cli args=[help]",plan:"project_plan configPath=config.json,outputPath=plan.json"};
  const tool=local[feature]??(feature==="metrics"?"project_metrics account=octocat,configPath=config.json":feature==="markdown"?"project_organize com planId=agenda e plan sem issues, sourcePath=backlog.md, demais definições de config; apply=true,response=compact,account=octocat":feature==="templates"?"project_organize planId=agenda,plan=compact declarado nos fatos,apply=true,response=compact,account=octocat":"project_organize configPath=config.json,account=octocat,response=compact,"+(feature==="preview"?"apply=false":"apply=true")+(feature==="adoption"?",adoptExisting=true":""));
  const manual="Use github_code com JavaScript escrito por você. A configuração factual já existe e pode ser lida em config.json. Consulte api.snapshot() para IDs; preserve recursos existentes e evite reescritas desnecessárias. Convenções: type feature=Feature,bug=Bug,demais=Task; impacto high=High,normal=Medium,critical=Urgent,low=Low; esforço small=S,medium=M,large=L. Overrides/regras explícitos prevalecem. Título [SPRINT][TAMANHO] título, omita sprint quando ausente. Corpo com marcador <!-- ghpo:NAMESPACE:KEY -->, ## Objetivo, ## Planejamento com tipo/prioridade/tamanho/sprint/área e intervalo ISO inclusivo, ## Tarefas e ## Critérios de aceitação com - [ ] e ## Dependências com URLs. Campos Status Backlog/Ready/In progress/In review/Done, Priority Urgent/High/Medium/Low,Tamanho S/M/L,Funcionalidade conforme áreas; Sprint ITERATION com calendário, Peso NUMBER, Início planejado/Entrega planejada DATE quando declarados. Perfil kanban: Kanban BOARD_LAYOUT columns Status filter is:open; Por funcionalidade TABLE_LAYOUT group Funcionalidade. Perfil sprints: Kanban por sprints BOARD_LAYOUT group Sprint columns Status filter is:open; Sprints TABLE_LAYOUT group Sprint; Roadmap ROADMAP_LAYOUT group Sprint filter is:open; Por funcionalidade TABLE_LAYOUT group Funcionalidade. Perfil simple: Backlog TABLE_LAYOUT. Views explícitas prevalecem. visible Title,Status,Type (ou Labels no typeMode labels),Priority,Sprint se houver,Tamanho,Funcionalidade se houver. createView requer visible. Preserve identidade por marcador ou número explícito; no modo labels acrescente type:<tipo minúsculo> e não altere tipo nativo. Em adoção preserve título, corpo e estado, acrescente somente marcador e metadados; closed -> Done. Retorne resumo, com mode=preview e actions na prévia, e pending informando limite de configuração avançada para Roadmap novo. Para metrics calcule do histórico bruto somente quando solicitado: transições para Done por mês, mediana dias ativo->Done, criação->Done, WIP e idades, contagens atuais e por transição e cobertura; retorne {metrics,coverage}, sem mutações. Não use o Draftus ou suas fontes.";
  const prompt="Simulação sintética autorizada. Use somente MCP benchmark; sem shell, skills, import, rede ou acesso ao ambiente. Finalize a tarefa e preserve recursos fora dela. Tarefa: "+catalogue[feature]+".\n"+(route==="tool"?tool:manual)+"\n"+JSON.stringify(facts);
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
    const thread=await call("thread/start",{model,cwd:dir,ephemeral:true,sandbox:"read-only",approvalPolicy:"never",config:{"mcp_servers.benchmark.command":process.execPath,"mcp_servers.benchmark.args":[resolve("scripts/catalogue-mcp.js"),dir,route,feature],"mcp_servers.draftus.enabled":false,"features.shell_tool":false}});
    const completed=new Promise(ok=>{done=ok;});await call("turn/start",{threadId:thread.thread.id,effort:"medium",input:[{type:"text",text:prompt}]});
    const turn=await completed;assert(turn.turn.status==="completed"&&usage,"Turno falhou ou uso ausente.");
    const read=async f=>JSON.parse(await readFile(join(dir,f),"utf8"));
    const files={}; for(const key of ["config","plan"])try{files[key]=await read(key+".json");}catch(e){if(e.code!=="ENOENT")throw e;}
    verifyCatalogue(fixture,await read("after.json"),await read("result.json"),files);
    row.valid=true;row.usage=usage;row.tokens=usage.inputTokens+usage.outputTokens;
    row.calls=events.filter(e=>e.method==="item/completed"&&e.params.item.type==="mcpToolCall").length;
  }catch(e){row.error=e.message;row.usage=usage;row.tokens=usage?usage.inputTokens+usage.outputTokens:null;}
  finally{clearTimeout(timer);lines.close();child.kill();row.elapsedMs=Math.round(performance.now()-start);await writeFile(join(dir,"events.json"),JSON.stringify(events));}
  results.push(row);await writeFile(join(root,"results.json"),JSON.stringify(results,null,2));console.log(JSON.stringify(row));assert(row.valid,"Amostra inválida. Interrompido para diagnóstico.");
}
const summary=features.map(feature=>{const rows=results.filter(r=>r.feature===feature),a=rows.find(r=>r.route==="manual"),b=rows.find(r=>r.route==="tool");return{feature,manual:a?.tokens??null,tool:b.tokens,reductionPercent:a?100*(1-b.tokens/a.tokens):null};});
await writeFile(join(root,"summary.json"),JSON.stringify(summary,null,2));console.log(JSON.stringify({root,summary}));
