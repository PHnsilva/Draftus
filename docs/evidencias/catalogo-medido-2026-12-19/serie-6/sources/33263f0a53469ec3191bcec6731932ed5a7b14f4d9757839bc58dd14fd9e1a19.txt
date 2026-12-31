// Casos novos do catálogo. Transporte sintético; nenhum acesso ao GitHub.
import {isDeepStrictEqual} from "node:util";
import {assert,compile,renderIssue,summary,verifyPlan,addDays} from "../src/core.js";
import {sync,emptyJournal} from "../src/sync.js";
import {summarizeFlow} from "../src/metrics.js";
import {scenario,serialize} from "./comparison-fixture.js";
import {FakeGitHub} from "../test/fake-github.js";
import {verifyOperation} from "./operation-fixture.js";
import {verifyFeature} from "./feature-fixture.js";

export const catalogue = {
  init:"Criar configuração local por finalidade, sem publicar ou criar recursos remotos",
  add:"Adicionar fatos de uma issue à configuração local",
  plan:"Compilar configuração em plano local revisável",
  show:"Consultar resumo de um plano existente",
  options:"Consultar perfis, padrões e convenções disponíveis",
  help:"Consultar os comandos e opções da CLI",
  kanban:"Organizar um Project novo com perfil Kanban e cinco issues",
  sprintProfile:"Organizar um Project novo com calendário e quatro views de sprints",
  typeLabels:"Organizar cinco issues usando tipos por rótulos",
  datesWeight:"Aplicar peso, incluindo zero, e datas explícitas de início/entrega",
  calendarCreate:"Criar calendário de iteração sem alterar conteúdo de issues existentes",
  calendarExtend:"Ampliar calendário existente preservando IDs e períodos",
  customRules:"Aplicar mapeamentos de impacto/esforço e overrides de uma issue",
  customFields:"Organizar com nomes locais de campos e status ativos/concluídos próprios",
  multipleRepos:"Organizar issues de dois repositórios do mesmo owner em um Project",
  adoption:"Adotar issues existentes por número preservando conteúdo e estado",
  update:"Alterar título e aceite de uma issue já gerenciada",
  repeat:"Reexecutar configuração existente sem alterações nem duplicação",
  preview:"Consultar operações pendentes sem escrever no estado remoto",
  recreate:"Recriar Project removido reaproveitando as issues existentes",
  markdown:"Importar backlog Markdown já existente e organizar os recursos nativos",
  templates:"Expandir common/templates/chains e aplicar conteúdo e dependências nativas",
  nativePriority:"Preencher Priority nativo da issue preservando outros campos globais",
  roadmap:"Criar layout Roadmap, campos de datas e valores explícitos",
  metrics:"Consultar throughput, ciclo, lead, envelhecimento e cobertura sob demanda",
  customViews:"Criar views por presets com nomes/filtros próprios: Bloqueadas (Dependências) agrupada por Sprint e Trabalho real (Evolução do acervo) agrupada por Status, preservando as issues",
  unschedule:"Remover alocação de sprint e associação ao milestone das cinco issues; atualizar prefixos/corpos, preservar milestone, calendário, views e demais dados",
  templateCopy:"Recriar Project a partir do template autorizado PVT_TEMPLATE, preservando README e cinco issues existentes; cópia privada, marcador de namespace, sem rascunhos, vínculos e campos repostos",
  creation:"Criar cinco issues completas com conteúdo, tipo nativo, rótulos, links e campos em Project já estruturado",
  labels:"Acrescentar triagem às cinco issues existentes sem perder rótulos ou conteúdo",
  milestones:"Criar e associar milestone Entrega inicial, descrição Agenda utilizável e vencimento 2027-01-15 às cinco issues",
  sprints:"Mover as cinco issues de S1 para S2 nos campos nativos e atualizar prefixos/períodos no conteúdo",
  linkExisting:"Vincular as cinco issues existentes ao Project preservando todo o restante",
  projectFields:"Preencher Priority=High e Tamanho=S nos cinco cartões, preservando conteúdo e outros campos",
  nativeDependencies:"Aplicar cadeia nativa t1 bloqueia t2, t2 bloqueia t3, t3 bloqueia t4, t4 bloqueia t5, sem reescrever issues",
  viewsPresets:"Criar Backlog TABLE_LAYOUT e Kanban BOARD_LAYOUT columns Status filter is:open; visible Title,Status,Labels,Priority,Tamanho; não alterar outros recursos",
};

class MatrixGitHub extends FakeGitHub {
  async request(method,path,body) {
    const match=path.match(/^\/repos\/([^/]+\/[^/]+)\/issues\/(\d+)$/);
    if(method==="PATCH"&&match&&body.labels===undefined){
      const issue=this.state.repos[match[1]].issues.find(i=>i.number===Number(match[2]));
      body={...body,labels:issue.labels.map(l=>l.name)};
    }
    return super.request(method,path,body);
  }
  async updateField(field,spec) {
    await super.updateField(field,spec);
    const current=this.state.fields.find(f=>f.id===field.id);
    for(const entry of spec.calendar??[]) if(!current.configuration.iterations.some(i=>i.title===entry.name))
      current.configuration.iterations.push({id:this.id(),title:entry.name,startDate:entry.start,duration:entry.days});
    return structuredClone(current);
  }
}
const fresh = new Set(["kanban","sprintProfile","typeLabels","customFields","multipleRepos","markdown","templates","roadmap"]);
export async function catalogueFixture(feature) {
  assert(Object.hasOwn(catalogue,feature),"Caso desconhecido.");
  if(feature==="templateCopy")return (await import("./template-fixture.js")).templateFixture();
  const operationNames={creation:"creation",labels:"labels",milestones:"milestones",sprints:"sprints"};
  if(operationNames[feature]){
    const f=await (await import("./operation-fixture.js")).operationFixture(operationNames[feature]);
    Object.setPrototypeOf(f.api,MatrixGitHub.prototype);
    return {...f,before:structuredClone(f.before),feature,now:"2026-12-19T00:00:00Z"};
  }
  const reconcileNames={linkExisting:"link",projectFields:"field",nativeDependencies:"dependency",viewsPresets:"view"};
  if(reconcileNames[feature]){
    const f=await (await import("./feature-fixture.js")).featureFixture(reconcileNames[feature]);
    Object.setPrototypeOf(f.api,MatrixGitHub.prototype);
    return {...f,before:structuredClone(f.before),feature,reconcile:true,desired:scenario(5,"simple"),now:"2026-12-19T00:00:00Z"};
  }
  const initial=scenario(5,["sprintProfile","unschedule"].includes(feature)?"sprints":feature==="kanban"?"kanban":"simple");
  initial.dependencies=false;initial.issues.forEach(i=>delete i.dependsOn);
  if(["init","add"].includes(feature)) initial.issues=[];
  if(feature==="multipleRepos") {
    initial.target.repositories.push("octocat/consulta");
    initial.issues.forEach((i,n)=>{i.repo=initial.target.repositories[n%2];});
  }
  if(feature==="typeLabels")initial.typeMode="labels";
  if(feature==="customFields") {
    initial.fieldNames={Priority:"Prioridade",Tamanho:"Esforço"};
    initial.flow={activeStatuses:["Em execução"],doneStatuses:["Concluído"]};
  }
  if(feature==="calendarExtend")initial.sprints={start:"2026-12-07",days:14,count:1};
  if(feature==="customViews")initial.sprints={start:"2026-12-07",days:14,count:2};
  if(feature==="unschedule"){
    initial.milestones=[{key:"release",title:"Entrega inicial"}];
    initial.issues.forEach(i=>{i.sprint="S1";i.milestone="release";});
  }
  const desired=structuredClone(initial);
  if(feature==="unschedule")desired.issues.forEach(i=>{i.sprint=null;i.milestone=null;});
  if(feature==="customViews")desired.views=[{preset:"Dependências",name:"Bloqueadas",filter:"is:open is:blocked"},{preset:"Evolução do acervo",name:"Trabalho real",filter:"is:open -label:exemplo"}];
  if(feature==="datesWeight"||feature==="roadmap")desired.issues.forEach((i,n)=>{i.planning={weight:n,start:"2026-12-07",end:"2026-12-18"};});
  if(feature==="roadmap") {desired.sprints={start:"2026-12-07",days:14,count:2};desired.views=["Roadmap"];}
  if(feature==="calendarCreate"||feature==="calendarExtend")desired.sprints={start:"2026-12-07",days:14,count:2};
  if(feature==="customRules") {
    desired.rules={priorityByImpact:{high:"Urgent"},sizeByEffort:{small:"L"}};
    desired.issues[1].priority="Low";desired.issues[1].size="S";
  }
  if(feature==="update") {
    desired.issues[0].title="Revisar agenda existente";
    desired.issues[0].acceptance.push("Preservar dados registrados");
  }
  if(feature==="templates") {
    desired.dependencies=true;
    desired.issues.forEach((i,n)=>{if(n)i.dependsOn=[`t${n}`];});
  }
  const seed=compile({...initial,issues:initial.issues.length?initial.issues:[{key:"seed",title:"Validação local"}]}),api=new MatrixGitHub(seed);
  const journal=emptyJournal(seed,"octocat");
  if(!fresh.has(feature)&&!["init","add","plan","show","options","help"].includes(feature))
    await sync(seed,api,{account:"octocat",apply:true,journal});
  if(feature==="preview")desired.issues[0].labels.push("triagem");
  if(feature==="customViews")api.state.views=[];
  if(feature==="recreate") {
    api.state.project=null;api.state.fields=[];api.state.views=[];api.itemList=[];
  }
  if(feature==="adoption") {
    const issues=api.state.repos["octocat/agenda"].issues;
    issues.forEach((i,n)=>{i.title=`Registro humano ${n+1}`;i.body=`Anotações preservadas ${n+1}`;i.state=n%2?"open":"closed";});
    desired.issues.forEach((i,n)=>{i.number=issues[n].number;i.preserveContent=true;});
    Object.assign(journal,emptyJournal(compile(desired),"octocat"));
    api.itemList=[];
  }
  if(feature==="nativePriority") {
    const f=api.state.fields.find(f=>f.name==="Priority");f.isIssueField=true;f.nativeId=500;
    initial.issues.forEach(i=>delete journal.values[`${i.key}:Priority`]);
    for(const issue of api.state.repos["octocat/agenda"].issues)
      issue.issue_field_values=[{issue_field_id:999,single_select_option:{name:"Preservado"}}];
    api.itemList.forEach(i=>{i.fieldValues.nodes=i.fieldValues.nodes.filter(v=>v.field.name!=="Priority");});
  }
  let source;
  if(feature==="markdown")source=desired.issues.map(i=>`## ${i.key} | ${i.title}\n### Objetivo\n${i.objective}\n### Planejamento\n- kind: ${i.kind}\n- impact: ${i.impact}\n- effort: ${i.effort}\n- area: Agenda\n- labels: exemplo\n### Tarefas\n- ${i.tasks[0]}\n### Aceite\n- ${i.acceptance[0]}`).join("\n\n");
  let compact;
  if(feature==="templates") {
    const {version,issues,...settings}=desired;
    compact={...settings,common:{area:"Agenda",labels:["exemplo"]},
      templates:{item:{title:"Entregar item {{n}} da agenda",objective:"Permitir operação {{n}} da agenda",tasks:["Implementar comportamento do item {{n}}"],acceptance:["Comprovar o resultado do item {{n}}"]}},
      chains:[issues.map(i=>i.key)],issues:issues.map((i,n)=>({key:i.key,template:"item",values:{n:String(n+1)},kind:i.kind,impact:i.impact,effort:i.effort}))};
  }
  const now="2026-12-19T00:00:00Z",flowData=feature==="metrics"?metricData():null;
  api.writes=[];api.transport.calls=0;
  return {feature,initial,desired,api,journal,source,compact,now,flowData,before:structuredClone(serialize(api))};
}

export function metricData() {
  const project={id:"P_METRICS",number:1,title:"Agenda",url:"https://github.com/users/octocat/projects/1"};
  const items=[],histories=[];
  for(let n=0;n<5;n++) {
    const id=`I_${n+1}`,done=n<3;
    items.push({content:{__typename:"Issue",id},fieldValues:{nodes:[{field:{name:"Status"},optionId:done?"done":"active"}]}});
    histories.push({id,createdAt:"2026-12-01T00:00:00Z",truncated:false,events:[
      {previousStatus:"Backlog",status:"In progress",createdAt:"2026-12-03T00:00:00Z",project:{id:project.id}},
      ...(done?[{previousStatus:"In progress",status:"Done",createdAt:"2026-12-08T00:00:00Z",project:{id:project.id}}]:[]),
    ]});
  }
  return {project,statusField:{name:"Status",options:[{id:"active",name:"In progress"},{id:"done",name:"Done"}]},items,histories,apiCalls:3};
}

// Compara os efeitos declarados e invariantes. Não é uma medição de tokens.
export function verifyCatalogue(fixture,after,result,files={}) {
  const {feature,desired}=fixture;
  // O transporte JSON elimina propriedades undefined. Compare no mesmo formato
  // persistido, tanto em testes locais como nos eventos de sessões do Codex.
  const before=JSON.parse(JSON.stringify(fixture.before));
  after=JSON.parse(JSON.stringify(after));
  if(["creation","labels","milestones","sprints"].includes(feature)){
    // Validação equivalente aos casos originais, com transporte JSON normalizado.
    // A função é carregada estaticamente abaixo para manter o verificador síncrono.
    return verifyOperation(feature,desired,before,after);
  }
  if(fixture.reconcile)return verifyFeature(fixture.input.views.length?"view":feature==="linkExisting"?"link":feature==="projectFields"?"field":"dependency",fixture.input,before,after);
  if(["init","add","plan","show","options","help"].includes(feature)) {
    assert(isDeepStrictEqual(before,after),"Comando local alterou recursos remotos.");
    if(feature==="init") {
      assert(files.config?.profile==="simple"&&files.config.target.repositories[0]==="octocat/agenda"&&files.config.issues.length===0,"Configuração local inválida.");
    } else if(feature==="add") assert(files.config.issues.length===1&&files.config.issues[0].key==="nova"&&files.config.issues[0].acceptance.includes("Persistir registro"),"Fatos locais ausentes.");
    else if(feature==="plan")assert(isDeepStrictEqual(verifyPlan(files.plan),compile(desired)),"Plano local divergente.");
    else if(feature==="show")assert(isDeepStrictEqual(result,summary(compile(desired))),"Resumo divergente.");
    else if(feature==="options")assert(result.profiles.simple&&result.profiles.kanban&&result.profiles.sprints&&result.defaults.priority==="Medium"&&result.typeModes.labels,"Catálogo de opções incompleto.");
    else assert(typeof result==="string"&&result.includes("reconcile")&&result.includes("metrics")&&result.includes("--adopt-existing"),"Ajuda incompleta.");
    return true;
  }
  if(feature==="preview") {
    assert(isDeepStrictEqual(before,after),"Prévia escreveu recursos remotos.");
    assert(result.mode==="preview"&&result.actions===2,"Prévia não mostrou as duas ações previstas.");return true;
  }
  if(feature==="metrics") {
    assert(isDeepStrictEqual(before,after),"Consulta de métricas alterou estado.");
    const expected=summarizeFlow(fixture.flowData,compile(desired).flow,fixture.now);
    assert(isDeepStrictEqual(result.metrics,expected.metrics)&&isDeepStrictEqual(result.coverage,expected.coverage),"Métricas ou cobertura divergentes.");
    // Valores independentes do cálculo do produto neste fixture.
    assert(result.metrics.completionTransitions===3&&result.metrics.workInProgress===2&&result.metrics.medianCycleTimeDays===5&&result.metrics.medianLeadTimeDays===7&&result.metrics.medianWipAgeDays===16,"Métricas factuais incorretas.");return true;
  }
  const plan=compile(desired),actual=after.state;
  assert(actual.project,"Project ausente.");
  assert(Object.values(actual.repos).reduce((n,r)=>n+r.issues.length,0)===desired.issues.length,"Issues ausentes ou duplicadas.");
  const resolved={};
  for(const i of plan.issues) {
    const candidates=actual.repos[i.repo].issues.filter(v=>v.body.includes(`<!-- ghpo:${plan.namespace}:${i.key} -->`));
    assert(candidates.length===1,`Identidade ausente/duplicada: ${i.key}`);resolved[i.key]=candidates[0];
  }
  for(const i of plan.issues) {
    const issue=resolved[i.key],rendered=renderIssue(plan,i,resolved);
    assert(issue.title===rendered.title,`Título divergente: ${i.key}`);
    if(!i.preserveContent){
      for(const fact of [`<!-- ghpo:${plan.namespace}:${i.key} -->`,i.objective,...i.tasks,...i.acceptance,...i.refs,i.type,i.priority,i.size,...i.dependsOn.map(k=>resolved[k].html_url)])
        assert(issue.body.includes(fact),`Fato ausente no corpo: ${i.key}`);
      for(const heading of ["Objetivo","Planejamento",...(i.tasks.length?["Tarefas"]:[]),...(i.acceptance.length?["Critérios de aceitação"]:[]),...(i.dependsOn.length?["Dependências"]:[])])
        assert(issue.body.includes("## "+heading),"Seção obrigatória ausente.");
      for(const fact of [...i.tasks,...i.acceptance])assert(issue.body.includes("- [ ] "+fact),"Checklist ausente.");
      assert((issue.body.match(/^- \[ \] /gm)??[]).length===i.tasks.length+i.acceptance.length,"Checklist inventado.");
      if(i.sprint){const sprint=plan.calendar.find(s=>s.name===i.sprint);assert(issue.body.includes(i.sprint)&&issue.body.includes(sprint.start)&&issue.body.includes(addDays(sprint.start,sprint.days-1)),"Sprint ou intervalo ausente.");}
    }
    if(["datesWeight","calendarCreate","calendarExtend","nativePriority","repeat","recreate"].includes(feature)){
      const old=before.state.repos[i.repo].issues.find(v=>v.node_id===issue.node_id);
      assert(old&&old.title===issue.title&&old.body===issue.body,"Conteúdo fora da tarefa alterado.");
    }
    if(feature==="adoption") {
      const old=before.state.repos[i.repo].issues.find(v=>v.number===i.number);
      assert(old&&issue.id===old.id&&issue.title===old.title&&issue.body===`<!-- ghpo:${plan.namespace}:${i.key} -->\n\n${old.body}`&&issue.state===old.state,"Adoção perdeu identidade/conteúdo/estado.");
    }
    if(plan.typeMode==="native")assert(issue.type?.name===i.type,"Tipo nativo divergente.");
    assert(i.labels.every(n=>issue.labels.some(l=>l.name===n)),"Rótulo ausente.");
    const item=after.itemList.find(v=>v.content.id===issue.node_id);assert(item,"Vínculo nativo ausente.");
    if(feature==="unschedule")assert(issue.milestone===null&&!item.fieldValues.nodes.some(v=>v.field.name===plan.fieldNames.Sprint)&&issue.body.includes("Sem sprint"),"Sprint/milestone não desalocados.");
    for(const [logical,value] of Object.entries({Status:feature==="adoption"&&issue.state==="closed"?"Done":"Backlog",Priority:i.priority,Tamanho:i.size,Funcionalidade:i.area,Sprint:i.sprint,Peso:i.planning.weight,"Início planejado":i.planning.start,"Entrega planejada":i.planning.end})) {
      if(value===null||value===undefined||value==="")continue;
      const name=plan.fieldNames[logical],field=actual.fields.find(f=>f.name===name);assert(field,`Campo ausente ${name}`);
      if(field.isIssueField) {
        assert(issue.issue_field_values.some(v=>v.issue_field_id===field.nativeId&&v.single_select_option.name===value),"Priority nativo incorreto.");
        assert(issue.issue_field_values.some(v=>v.issue_field_id===999&&v.single_select_option.name==="Preservado"),"Outro campo global perdido.");continue;
      }
      const raw=item.fieldValues.nodes.find(v=>v.field.name===name);
      const expected=field.dataType==="ITERATION"?field.configuration.iterations.find(v=>v.title===value)?.id:field.dataType==="SINGLE_SELECT"?field.options.find(v=>v.name===value)?.id:value;
      assert((raw?.optionId??raw?.iterationId??raw?.number??raw?.date)===expected,`Valor incorreto ${name}`);
    }
    const deps=new Map(after.deps).get(`/repos/${i.repo}/issues/${issue.number}/dependencies/blocked_by`)??[];
    assert(deps.length===i.dependsOn.length&&i.dependsOn.every(k=>deps.some(v=>v.id===resolved[k].id)),"Dependências incorretas.");
  }
  assert(after.itemList.length===plan.issues.length&&new Set(after.itemList.map(i=>i.content.id)).size===plan.issues.length,"Cartões duplicados.");
  for(const f of plan.fields) {
    const actualField=actual.fields.find(v=>v.name===f.name);assert(actualField?.dataType===f.dataType,`Definição divergente ${f.name}`);
    for(const s of f.calendar??[])assert(actualField.configuration.iterations.some(v=>v.title===s.name&&v.startDate===s.start&&v.duration===s.days),"Calendário divergente.");
  }
  for(const view of plan.views) assert(actual.views.some(v=>v.name===view.name&&v.layout===view.layout&&v.filter===(view.filter??"")&&(!view.group||v.groupByFields.nodes.some(f=>f.name===view.group))&&(!view.columns||v.verticalGroupByFields.nodes.some(f=>f.name===view.columns))),"View ausente/divergente.");
  assert(actual.views.length===plan.views.length,"Views extras ou duplicadas.");
  if(feature==="calendarExtend") for(const old of before.state.fields.find(f=>f.name==="Sprint").configuration.iterations)
    assert(actual.fields.find(f=>f.name==="Sprint").configuration.iterations.some(v=>isDeepStrictEqual(v,old)),"Iteração existente alterada.");
  if(feature==="repeat")assert(after.writes.length===0,"Reexecução escreveu.");
  if(feature==="roadmap")assert(Array.isArray(result.pending)&&result.pending.some(p=>/Roadmap/i.test((p.resource??"")+" "+p.reason)),"Limitação avançada de Roadmap não registrada nas observações.");
  if(feature==="templateCopy"){
    assert(actual.project.public===false&&actual.project.readme===`Template genérico de agenda\n<!-- ghpo-project:${plan.namespace} -->`,"Cópia privada/README divergente.");
    assert(after.writes.includes("graphql:copyProjectV2")&&after.writes.includes("graphql:updateProjectV2"),"Contrato nativo de cópia não usado.");
  }
  return true;
}
