import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { assert } from "../src/core.js";
import { operationFixture, verifyOperation, operations } from "./operation-fixture.js";
import { requireIncludedUsage } from "./usage-check.js";
assert(process.argv.includes("--run"), "Exige --run e franquia verificada.");
const selected = process.argv.find(a => a.startsWith("--feature="))?.slice(10);
const inlineMilestones = process.argv.includes("--milestones-inline");
const features = selected ? [selected] : operations;
const root = resolve(`work/benchmark-operations/${Date.now()}`), model = "gpt-6-luna", results = [];
await mkdir(root, { recursive: true });
const sources = {};
for (const f of ["scripts/benchmark-operations.js", "scripts/operation-mcp.js", "scripts/operation-fixture.js", "src/compact-plan.js", "src/sync.js", "src/reconcile.js", "bin/ghpo-mcp.js", "src/core.js", "src/github.js", "test/fake-github.js"])
  sources[f] = createHash("sha256").update(await readFile(f)).digest("hex");
await writeFile(join(root,"protocol.json"),JSON.stringify({model,effort:"medium",cli:execFileSync("codex",["--version"],{encoding:"utf8"}).trim(),features,inlineMilestones,sources,
  scope:"Um par por funcionalidade: criação completa de cinco issues com vínculos e campos, ou manutenção isolada de rótulos, milestones e alocação de sprints. Fatos e estado inicial iguais. Preparação de argumentos e todas as chamadas na sessão; conferência externa. GitHub em memória, sem rede. Controle eficiente em lote. Uma amostra por rota, diagnóstico sem aceite geral. Não inclui a descoberta prévia do escopo, chat controlador ou manutenção/reexecução das novas tarefas."},null,2));
for (const [n, feature] of features.entries()) for (const route of n % 2 ? ["tool","manual"] : ["manual","tool"]) {
  await requireIncludedUsage();
  const dir = join(root,feature+"-"+route);await mkdir(dir,{recursive:true});
  const {api,initial,desired} = await operationFixture(feature);
  const facts={initial:feature==="creation"?null:initial, issues:desired.issues, target:desired.target,
    namespace:desired.namespace,profile:desired.profile,areas:desired.areas,sprints:desired.sprints,
    fields:api.state.fields,existingIssues:api.state.repos["octocat/agenda"].issues,
    ...(feature==="milestones"?{milestones:desired.milestones}:{})};
  const goal={creation:"Crie as cinco issues completas: título padronizado, corpo com objetivo/planejamento/checklists, tipo nativo, rótulo exemplo, vínculo nativo ao Project e campos Status=Backlog, Priority, Tamanho e Funcionalidade. Campos e Backlog já existem, preserve-os.",labels:"Acrescente o rótulo triagem às cinco issues existentes, mantendo exemplo e todos os conteúdos, campos e vínculos.",milestones:"Crie o milestone Entrega inicial, descrição Agenda utilizável, vencimento 2027-01-15; associe as cinco issues existentes. Preserve tudo o mais.",sprints:"Mova as cinco issues de S1 para S2 no campo nativo Sprint. Atualize também o prefixo [S2] no título e o intervalo do sprint no corpo, mantendo todos os demais fatos, campos, vínculos e views."}[feature];
  const manual="Use github_batch em lote. createIssue recebe key,title,body,type,labels,fields. editIssue usa number e somente as propriedades alteradas. createMilestone recebe spec={title,description,dueOn}; editIssue.milestone recebe o título. setValue usa number,field,value. Em criação: título [TAMANHO] título; corpo começa com <!-- ghpo:NAMESPACE:KEY --> e seções ## Objetivo, ## Planejamento (Tipo: TIPO | Prioridade: PRIORIDADE | Tamanho: TAMANHO; Sprint: Sem sprint | Funcionalidade: Agenda), ## Tarefas e ## Critérios de aceitação, cada tarefa/aceite com - [ ]. feature=Feature, task=Task; impacto high=High,normal=Medium; esforço small=S,medium=M. Em sprints, título [S2][TAMANHO] título e corpo Sprint: S2 (2026-12-21 a 2027-01-03) | Funcionalidade: Agenda. Preserve o restante. Não use o Draftus.\n";
  const tool=feature==="milestones"?(inlineMilestones?"O plano agenda já existe. O núcleo aceita changes.milestones com a definição dos marcos e changes.issues com key e milestone (chave release); essas propriedades adicionais são aceitas pelo contrato atual, embora omitidas da descrição do catálogo. Use project_organize account=octocat,planId=agenda,apply=true,response=compact e changes diretamente. Não escreva arquivo.\n":"O catálogo MCP atual não declara milestones inline. Use write_config com configuração completa derivada dos fatos, version=1, dependencies=false, milestones e issues com milestone=release. Depois project_organize configPath=desired.json, account=octocat, apply=true, response=compact. Não exclua fatos da configuração.\n"):feature==="creation"?"Use project_organize account=octocat, planId=agenda, apply=true, response=compact e plan derivado dos fatos; namespace,target,profile=simple,areas e issues. common pode agrupar fatos repetidos. Não envie campos internos de estado.\n":"O plano agenda já existe e contém o estado inicial informado. Use project_organize account=octocat, planId=agenda, apply=true,response=compact,changes com issues identificadas por key e somente labels ou sprint conforme solicitado.\n";
  const prompt="Use exclusivamente o MCP benchmark. Simulação local autorizada. Não use shell, skills ou outros serviços. Aplique apenas a tarefa, preserve os demais dados.\n"+goal+"\n"+(route==="tool"?tool:manual)+JSON.stringify(facts);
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
    const thread=await call("thread/start",{model,cwd:dir,ephemeral:true,sandbox:"read-only",approvalPolicy:"never",config:{"mcp_servers.benchmark.command":process.execPath,"mcp_servers.benchmark.args":[resolve("scripts/operation-mcp.js"),dir,route,feature],"mcp_servers.draftus.enabled":false,"features.shell_tool":false}});
    const completed=new Promise(ok=>{done=ok;});await call("turn/start",{threadId:thread.thread.id,effort:"medium",input:[{type:"text",text:prompt}]});
    const turn=await completed;assert(turn.turn.status==="completed"&&usage,"Turno falhou ou uso ausente.");
    const read=async f=>JSON.parse(await readFile(join(dir,f),"utf8"));
    await verifyOperation(feature,await read("input.json"),await read("before.json"),await read("after.json"));
    row.valid=true;row.usage=usage;row.tokens=usage.inputTokens+usage.outputTokens;
    row.calls=events.filter(e=>e.method==="item/completed"&&e.params.item.type==="mcpToolCall").length;
  }catch(e){row.error=e.message;row.usage=usage;row.tokens=usage?usage.inputTokens+usage.outputTokens:null;}
  finally{clearTimeout(timer);lines.close();child.kill();row.elapsedMs=Math.round(performance.now()-start);await writeFile(join(dir,"events.json"),JSON.stringify(events));}
  results.push(row);await writeFile(join(root,"results.json"),JSON.stringify(results,null,2));console.log(JSON.stringify(row));assert(row.valid,"Amostra inválida. Interrompido para diagnóstico.");
}
const summary=features.map(feature=>{const rows=results.filter(r=>r.feature===feature),a=rows.find(r=>r.route==="manual"),b=rows.find(r=>r.route==="tool");return{feature,manual:a.tokens,tool:b.tokens,reductionPercent:100*(1-b.tokens/a.tokens)};});
await writeFile(join(root,"summary.json"),JSON.stringify(summary,null,2));console.log(JSON.stringify({root,summary}));
