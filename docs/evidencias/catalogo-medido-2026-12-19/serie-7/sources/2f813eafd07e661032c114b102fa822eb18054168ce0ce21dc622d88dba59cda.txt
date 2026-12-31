import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { assert } from "../src/core.js";
import { catalogue, catalogueFixture, verifyCatalogue } from "./catalogue-fixture.js";
import { requireIncludedUsage } from "./usage-check.js";
import {observedRoadmapPending} from "./catalogue-observations.js";
if(process.argv.includes("--list")){console.log(JSON.stringify(catalogue,null,2));process.exit(0);}
assert(process.argv.includes("--run"), "Exige --run e franquia verificada.");
const selected = process.argv.find(a => a.startsWith("--feature="))?.slice(10);
const batch = process.argv.find(a => a.startsWith("--features="))?.slice(11).split(",");
const manualOnly=new Set(process.argv.find(a=>a.startsWith("--manual-only="))?.slice(14).split(",")??[]);
assert(!(selected&&batch),"Use --feature ou --features.");
const absolute = new Set(["init","add","plan","show","options","help"]);
const features = selected ? [selected] : batch??Object.keys(catalogue);
assert(features.every(f=>Object.hasOwn(catalogue,f)),"Funcionalidade desconhecida.");
await requireIncludedUsage();
const root = resolve(`work/benchmark-catalogue/${Date.now()}`), model = "gpt-6-luna", results = [];
await mkdir(root, { recursive: true });
const sources = {};
await mkdir(join(root,"sources"),{recursive:true});
for (const f of ["scripts/benchmark-catalogue.js", "scripts/catalogue-mcp.js", "scripts/catalogue-fixture.js", "scripts/catalogue-session.js", "scripts/catalogue-observations.js", "scripts/template-fixture.js", "scripts/operation-fixture.js", "scripts/feature-fixture.js", "scripts/comparison-fixture.js", "src/metrics.js", "bin/ghpo.js", "src/backlog-markdown.js", "scripts/usage-check.js", "src/compact-plan.js", "src/sync.js", "src/reconcile.js", "bin/ghpo-mcp.js", "src/core.js", "src/github.js", "test/fake-github.js"]){
  const source=await readFile(f),hash=createHash("sha256").update(source).digest("hex");sources[f]=hash;
  await writeFile(join(root,"sources",hash+".txt"),source);
}
await writeFile(join(root,"protocol.json"),JSON.stringify({model,effort:"medium",cli:execFileSync("codex",["--version"],{encoding:"utf8"}).trim(),features,absoluteOnly:[...absolute],manualOnly:[...manualOnly],maxRepairTurns:1,sources,
  scope:"Catálogo ampliado. Comandos locais init/add/plan/show/options/help: apenas consumo absoluto do Codex, sem percentual comparativo. Demais casos: um par por funcionalidade, ordem alternada, configuração factual já salva igualmente acessível às duas rotas; preparação prévia dessa configuração fora do recorte. Argumentos, código manual, aplicação, correções e resposta dentro da sessão. Sem aceite geral. GitHub simulado; comparação manual usa JavaScript genérico com APIs sintéticas, sem compilador ou regras Draftus."},null,2));
samples: for (const [n, feature] of features.entries()) for (const route of absolute.has(feature)?["tool"]:manualOnly.has(feature)?["manual"]:n % 2 ? ["tool","manual"] : ["manual","tool"]) {
  try{await readFile(join(root,"pause.json"));await writeFile(join(root,"stopped.json"),JSON.stringify({reason:"Pausa solicitada após amostra concluída",samples:results.length}));break samples;}catch(e){if(e.code!=="ENOENT")throw e;}
  try{await requireIncludedUsage();}catch(e){await writeFile(join(root,"stopped.json"),JSON.stringify({reason:e.message,samples:results.length}));throw e;}
  const dir = join(root,feature+"-"+route);await mkdir(dir,{recursive:true});
  const fixture = await catalogueFixture(feature);
  const facts={config:fixture.desired,existing:fixture.before,now:fixture.now,...(fixture.reconcile?{reconcile:fixture.input}:{}),
    ...(fixture.source?{sourcePath:"backlog.md"}:{}),...(fixture.compact?{compact:fixture.compact}:{})};
  const local={init:"draftus_cli args=[init,config.json,--repo,octocat/agenda,--owner-type,user,--profile,simple]",add:"draftus_cli args=[add,config.json,--key,nova,--title,Registrar evento,--accept,Persistir registro]",show:"draftus_cli args=[show,plan.json]",options:"draftus_cli args=[options]",help:"draftus_cli args=[help]",plan:"project_plan configPath=config.json,outputPath=plan.json"};
  const tool=fixture.reconcile?"Use project_reconcile account=octocat,apply=true,target=reconcile.target. Para vínculos/campos use numbers dos itens e values compartilhados; para dependências issues de reconcile; para views somente target e views de reconcile.":local[feature]??(feature==="metrics"?"project_metrics account=octocat,configPath=config.json":feature==="markdown"?"project_organize com planId=agenda e plan sem issues, sourcePath=backlog.md, demais definições de config; apply=true,response=compact,account=octocat":feature==="templates"?"project_organize planId=agenda,plan=compact declarado nos fatos,apply=true,response=compact,account=octocat":"project_organize configPath=config.json,account=octocat,response=compact,"+(feature==="preview"?"apply=false":"apply=true")+(feature==="adoption"?",adoptExisting=true":""));
  const manual="Use github_code com JavaScript escrito por você. A configuração factual já existe e pode ser lida em config.json. Consulte api.snapshot() para IDs; preserve recursos existentes e evite reescritas desnecessárias. Convenções: type feature=Feature,bug=Bug,demais=Task; impacto high=High,normal=Medium,critical=Urgent,low=Low; esforço small=S,medium=M,large=L. Overrides/regras explícitos prevalecem. Título [SPRINT][TAMANHO] título, omita sprint quando ausente. Corpo com marcador <!-- ghpo:NAMESPACE:KEY -->, ## Objetivo, ## Planejamento com tipo/prioridade/tamanho/sprint/área e intervalo ISO inclusivo, ## Tarefas e ## Critérios de aceitação com - [ ] e ## Dependências com URLs. Campos Status Backlog/Ready/In progress/In review/Done, Priority Urgent/High/Medium/Low,Tamanho S/M/L,Funcionalidade conforme áreas; Sprint ITERATION com calendário, Peso NUMBER, Início planejado/Entrega planejada DATE quando declarados. Perfil kanban: Kanban BOARD_LAYOUT columns Status filter is:open; Por funcionalidade TABLE_LAYOUT group Funcionalidade. Perfil sprints: Kanban por sprints BOARD_LAYOUT group Sprint columns Status filter is:open; Sprints TABLE_LAYOUT group Sprint; Roadmap ROADMAP_LAYOUT group Sprint filter is:open; Por funcionalidade TABLE_LAYOUT group Funcionalidade. Perfil simple: Backlog TABLE_LAYOUT. Views explícitas prevalecem. visible Title,Status,Type (ou Labels no typeMode labels),Priority,Sprint se houver,Tamanho,Funcionalidade se houver. createView requer visible. Preserve identidade por marcador ou número explícito; no modo labels acrescente type:<tipo minúsculo> e não altere tipo nativo. Em adoção preserve título, corpo e estado, acrescente somente marcador e metadados; closed -> Done. Retorne resumo, com mode=preview e actions na prévia, e pending informando limite de configuração avançada para Roadmap novo. Para metrics calcule do histórico bruto somente quando solicitado: transições para Done por mês, mediana dias ativo->Done, criação->Done, WIP e idades, contagens atuais e por transição e cobertura; retorne {metrics,coverage}, sem mutações. Não use o Draftus ou suas fontes.";
  const maintenance={
    datesWeight:"Use api.createField para campos declarados em planning que faltam: Peso NUMBER, Início planejado DATE, Entrega planejada DATE. Preencha-os nos cartões nativos existentes com setValue e value={number:...} ou {date:...}, inclusive peso zero. Preserve todo o restante.",
    calendarCreate:"Crie somente o campo Sprint ITERATION com calendar=[{name,start,days}] derivado de config.sprints. Nomes padrão S1,S2,...; primeiro start=config.sprints.start, avance days dias a cada sprint. Preserve issues, cartões, valores e views existentes.",
    calendarExtend:"Amplie o campo Sprint via api.updateField(field,{calendar:[{name,start,days}]}), mantendo IDs e períodos existentes. Nomes padrão S1,S2,...; primeiro start=config.sprints.start, avance days dias a cada sprint. Preserve as issues e demais recursos.",
    repeat:"Confronte config com o estado conhecido. Reaplique somente diferenças; se não houver, retorne {mode:'applied',actions:0}. Não escreva nem crie recursos redundantes.",
    preview:"Confronte config com o estado conhecido e conte as operações necessárias. Não aplique: retorne {mode:'preview',actions:numero}. Criação de rótulo ausente e atualização de uma issue são operações distintas.",
    update:"Atualize apenas título e critérios de aceite que mudaram em config. Preserve prefixo de tamanho/sprint do título e os demais fatos/seções do corpo. Não reescreva as outras issues.",
    nativePriority:"Preencha Priority nativo usando POST /repos/OWNER/REPO/issues/NUMBER/issue-field-values com body={issue_field_values:[{field_id:campo.nativeId,value:prioridade}]}. Preserve os outros campos globais e todo o conteúdo. Prioridade: critical=Urgent,high=High,normal=Medium,low=Low; overrides/regras de config prevalecem.",
    customViews:"Crie duas views TABLE_LAYOUT: Bloqueadas, filter=is:open is:blocked, group=Sprint; Trabalho real, filter=is:open -label:exemplo, group=Status. visible=['Title','Status','Type','Priority','Sprint','Tamanho','Funcionalidade']. Use api.createView(null,project,spec,fields). Não mude as issues nem campos existentes.",
    unschedule:"Remova o valor Sprint com api.clearValue e desassocie milestone com PATCH da issue {milestone:null}. Remova prefixo [S1] do título e atualize só a linha Sprint no corpo para Sem sprint (sem intervalo). Preserve o restante e não exclua o recurso milestone, calendário ou views.",
    templateCopy:"Copie usando api.request('POST','/graphql',{query,variables:{input}}), GraphQL copyProjectV2 (tipo CopyProjectV2Input), input={ownerId:'U_1',projectId:'PVT_TEMPLATE',title:config.target.projectTitle,includeDraftIssues:false}; retorna {copyProjectV2:{projectV2:{id,number,url,readme,public}}}. Depois updateProjectV2 (UpdateProjectV2Input) com projectId,cópia privada public=false e readme preservado + '\\n<!-- ghpo-project:NAMESPACE -->'. Reponha links/cartões e campos das issues existentes sem recriá-las. Campos/views vêm do template e são consultáveis via api.snapshot(). Não use createProject() nesta tarefa: é uma cópia nativa. Não copie drafts.",
    labels:"Acrescente triagem aos labels de cada issue, mantendo os já existentes. Use PATCH das cinco issues sem reescrever conteúdo nem campos de Project.",
    milestones:"Use api.createMilestone('octocat/agenda',{title:'Entrega inicial',description:'Agenda utilizável',dueOn:'2027-01-15'}), depois associe o number retornado às cinco issues via PATCH com {milestone:number}. Preserve todo o restante.",
    sprints:"Mova campo Sprint para a iterationId de S2, mude apenas prefixo [S1] para [S2] nos títulos e substitua a linha de sprint no corpo pelo período 2026-12-21 a 2027-01-03, mantendo todo o restante.",
    linkExisting:"Vincule via api.addItem(project.id,nodeId) os cinco números de reconcile.issues, sem reescrever nem criar issues.",
    projectFields:"Para os cinco cartões existentes, preencha somente Priority=High e Tamanho=S usando fieldId e singleSelectOptionId correspondentes. Preserve conteúdo e demais valores.",
    nativeDependencies:"Adicione os bloqueios declarados em reconcile.issues via POST /repos/OWNER/REPO/issues/NUMBER/dependencies/blocked_by com body={issue_id:ID_NUMERICO_DA_BLOQUEADORA}. Preserve os demais recursos.",
    viewsPresets:"Crie somente Backlog TABLE_LAYOUT e Kanban BOARD_LAYOUT com filter is:open, columns Status. Em ambas visible=['Title','Status','Labels','Priority','Tamanho']. Use api.createView(null,project,spec,fields).",
  };
  const metricsContract="Use github_code e api.history() para consultar os dados e calcular, sem escrita. Retorne {metrics:{items,workInProgress,completionTransitions,completionsByMonth,medianCycleTimeDays,medianLeadTimeDays,medianWipAgeDays,oldestWipAgeDays,currentItemsByStatus,transitions},coverage:{issuesWithStatusHistory,issuesWithoutHistory,issuesWithoutStatus,activeIssuesWithoutAgeStart,doneIssuesWithoutHistory,doneIssuesWithStatusMismatch,historiesOver100Events,nonIssueItemsIgnored,complete}}. Ativo=In progress, concluído=Done, status do campo Status. Transições são contadas por 'anterior → atual'; completionTransitions conta entradas em Done, agrupadas por mês ISO. Ciclo: primeira entrada em ativo até Done; lead: criação até Done; idade: início ativo vigente até facts.now. Medianas em dias, arredonde uma casa. Conte somente Issue, eventos do Project consultado; complete é false se faltar status/histórico/evidência do estado atual ou houver histórico truncado. Campos sem amostras recebem null, contagens ausentes zero. currentItemsByStatus e transitions mapeiam nomes a contagens. Não reenvie históricos nem IDs individuais.";
  const manualForCase=feature==="metrics"?metricsContract:maintenance[feature]?"Use github_code com JavaScript próprio e APIs sintéticas, sem funções Draftus. "+maintenance[feature]:manual+" Em adoção, o marcador deve preceder o texto humano com duas quebras de linha. Calendário padrão usa S1,S2,..., start inicial declarado e avanço de days dias. fieldNames adapta nomes de campos. O tipo no corpo é o nome canônico Task/Feature/Bug, não o kind em minúsculas. Toda view Roadmap exige criar campos DATE Início planejado e Entrega planejada mesmo quando nenhuma issue tem datas explícitas. Retorne o aviso avançado de Roadmap em pending ou comunique-o na mensagem final.";
  const prompt="Simulação sintética autorizada. Use somente MCP benchmark; sem shell, skills, import, rede ou acesso ao ambiente. Finalize a tarefa e preserve recursos fora dela. Tarefa: "+catalogue[feature]+".\n"+(route==="tool"?tool:manualForCase)+"\n"+JSON.stringify(facts);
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
    row.model=thread.model;assert(thread.model===model,"Modelo observado difere do solicitado.");
    const read=async f=>JSON.parse(await readFile(join(dir,f),"utf8"));
    const checks=[];let next=prompt;
    for(let turnIndex=0;turnIndex<2;turnIndex++){
      const completed=new Promise(ok=>{done=ok;});await call("turn/start",{threadId:thread.thread.id,effort:"medium",input:[{type:"text",text:next}]});
      const turn=await completed;assert(turn.turn.status==="completed"&&usage,"Turno falhou ou uso ausente.");
      try{
        const files={};for(const key of ["config","plan"])try{files[key]=await read(key+".json");}catch(e){if(e.code!=="ENOENT")throw e;}
        let result=await read("result.json");
        if(feature==="roadmap"){
          const calls=events.filter(e=>e.method==="item/completed"&&e.params.item.type==="mcpToolCall").map(e=>({result:e.params.item.result?.content}));
          const messages=events.filter(e=>e.method==="item/completed"&&e.params.item.type==="agentMessage").map(e=>e.params.item.text);
          const pending=observedRoadmapPending(calls,messages);await writeFile(join(dir,"observed-pending.json"),JSON.stringify(pending));
          result={...result,pending:[...(result.pending??[]),...pending]};
        }
        verifyCatalogue(fixture,await read("after.json"),result,files);
        checks.push({turn:turnIndex,valid:true,usage});break;
      }catch(e){
        checks.push({turn:turnIndex,valid:false,error:e.message,usage});
        await writeFile(join(dir,"verification-attempts.json"),JSON.stringify(checks,null,2));
        if(turnIndex===1)throw e;
        next="A verificação externa rejeitou o resultado: "+e.message+". Corrija o estado ou resultado para cumprir somente a tarefa e os fatos originais. Preserve todo o resto. Não altere o escopo nem use código Draftus no controle. Retorne o resumo corrigido. Esta é a única rodada adicional de correção.";
      }
    }
    row.repairTurns=checks.length-1;await writeFile(join(dir,"verification-attempts.json"),JSON.stringify(checks,null,2));
    row.valid=true;row.usage=usage;row.tokens=usage.inputTokens+usage.outputTokens;
    row.calls=events.filter(e=>e.method==="item/completed"&&e.params.item.type==="mcpToolCall").length;
  }catch(e){row.error=e.message;row.usage=usage;row.tokens=usage?usage.inputTokens+usage.outputTokens:null;}
  finally{clearTimeout(timer);lines.close();child.kill();row.elapsedMs=Math.round(performance.now()-start);await writeFile(join(dir,"events.json"),JSON.stringify(events));
    const calls=events.filter(e=>e.method==="item/completed"&&e.params.item.type==="mcpToolCall").map(e=>{const i=e.params.item;return{tool:i.tool,status:i.status,arguments:i.arguments,result:i.result?.content,error:i.error};});
    await writeFile(join(dir,"usage.json"),JSON.stringify(events.filter(e=>e.method==="thread/tokenUsage/updated").map(e=>({tokenUsage:e.params.tokenUsage}))));
    await writeFile(join(dir,"tool-calls.json"),JSON.stringify(calls,null,2));row.failedCalls=calls.filter(c=>c.status!=="completed").length;row.calls=calls.length;
    await writeFile(join(dir,"assistant-messages.json"),JSON.stringify(events.filter(e=>e.method==="item/completed"&&e.params.item.type==="agentMessage").map(e=>e.params.item.text)));
  }
  results.push(row);await writeFile(join(root,"results.json"),JSON.stringify(results,null,2));console.log(JSON.stringify(row));
}
const summary=features.map(feature=>{const rows=results.filter(r=>r.feature===feature),a=rows.find(r=>r.route==="manual"),b=rows.find(r=>r.route==="tool"),valid=b?.valid&&(!a||a.valid);return{feature,valid,manual:a?.tokens??null,tool:b?.tokens??null,reductionPercent:a&&valid?100*(1-b.tokens/a.tokens):null};});
await writeFile(join(root,"summary.json"),JSON.stringify(summary,null,2));console.log(JSON.stringify({root,summary}));
