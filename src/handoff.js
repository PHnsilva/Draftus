import {assert,compile,hash} from "./core.js";

const categories=["sources","requirements","useCases","architecture","workItems","uiFlows","openQuestions"];
const text=(v,label)=>{assert(typeof v==="string"&&v.trim(),`${label}: texto obrigatório.`);return v.trim();};
const id=v=>{assert(typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(v),"ID inválido na passagem.");return v;};
function strings(v,label,min=0){assert(Array.isArray(v)&&v.length>=min,`${label}: lista inválida.`);const normalized=v.map(s=>text(s,label));assert(new Set(normalized).size===v.length,`${label}: repetição.`);return v;}
function acyclic(items){const map=new Map(items.map(i=>[i.id,i])),active=new Set(),done=new Set();const visit=k=>{assert(!active.has(k),"Ciclo de dependências na passagem.");if(done.has(k))return;active.add(k);map.get(k).dependsOn.forEach(visit);active.delete(k);done.add(k);};items.forEach(i=>visit(i.id));}
export function validateHandoff(data){
  assert(data?.version===1,"Passagem MyTools v1 esperada.");id(data.project?.id);text(data.project?.name,"Projeto");text(data.revision,"Revisão");
  const all=new Set(),sets={};
  for(const c of categories){assert(Array.isArray(data[c])&&(!["sources","requirements"].includes(c)||data[c].length),`${c}: lista obrigatória.`);sets[c]=new Set();for(const i of data[c]){id(i.id);assert(!all.has(i.id),`ID repetido: ${i.id}`);all.add(i.id);sets[c].add(i.id);}}
  const refs=(values,c,min=0)=>{strings(values,c,min);for(const v of values){id(v);assert(sets[c].has(v),`Referência inexistente: ${v}`);}};
  data.sources.forEach(i=>text(i.reference,"Fonte"));
  data.requirements.forEach(i=>{text(i.statement,"Requisito");strings(i.acceptance,"Aceite");refs(i.sourceIds,"sources",1);refs(i.dependsOn,"requirements");});
  data.workItems.forEach(i=>{text(i.title,"Item");refs(i.requirementIds,"requirements",1);refs(i.dependsOn,"workItems");if(i.sourceIds!==undefined)refs(i.sourceIds,"sources");});
  data.useCases.forEach(i=>{text(i.name,"Caso de uso");strings(i.steps,"Passos",1);refs(i.requirementIds,"requirements",1);});
  data.architecture.forEach(i=>{text(i.statement,"Arquitetura");refs(i.requirementIds,"requirements");refs(i.sourceIds,"sources",1);});
  data.uiFlows.forEach(i=>{text(i.name,"Jornada");strings(i.steps,"Passos",1);refs(i.useCaseIds,"useCases",1);});
  data.openQuestions.forEach(i=>{text(i.question,"Pergunta");refs(i.sourceIds,"sources");});
  acyclic(data.requirements);acyclic(data.workItems);return data;
}
const nativeKey=s=>/^[A-Za-z][\w-]{0,63}$/.test(s)?s:`id-${hash(s).slice(0,16)}`;
const milestoneKey=nativeKey;
export function handoffPreview(input,{target,namespace,reference="passagem.json",profile="kanban",planning={}}={}){
  const data=validateHandoff(input);assert(target,"Informe --repo e --owner-type para definir o alvo da prévia local.");
  assert(["kanban","simple"].includes(profile),"Perfil de passagem deve ser kanban ou simple.");
  assert(planning && typeof planning==="object" && !Array.isArray(planning),"Planejamento deve ser objeto.");
  for(const k of Object.keys(planning))assert(["milestones","items","preserveMilestones","existingMilestones"].includes(k),`Planejamento: campo desconhecido ${k}.`);
  const annotations=planning.items??{};
  assert(annotations && typeof annotations==="object" && !Array.isArray(annotations),"Planejamento items deve ser objeto por ID.");
  assert(planning.milestones===undefined||Array.isArray(planning.milestones),"Milestones deve ser uma lista explícita.");
  const suppliedMilestones=data.milestones??[];
  assert(Array.isArray(suppliedMilestones),"milestones: lista esperada.");
  const milestoneIds=new Set();
  for(const m of suppliedMilestones){
    assert(m&&typeof m==="object", "Milestone inválido.");
    id(m.id);text(m.title,"Título do milestone");
    assert(!milestoneIds.has(m.id),`Milestone repetido: ${m.id}.`);milestoneIds.add(m.id);
    if(m.description!==undefined)text(m.description,"Descrição do milestone");
    if(m.sourceIds!==undefined){strings(m.sourceIds,"Fontes do milestone");for(const s of m.sourceIds)assert(data.sources.some(v=>v.id===s),`Fonte inexistente: ${s}.`);}
  }
  assert(new Set(suppliedMilestones.map(m=>milestoneKey(m.id))).size===suppliedMilestones.length,"Colisão de chaves de milestones.");
  const preserveMilestones=planning.preserveMilestones??[];
  strings(preserveMilestones,"preserveMilestones");
  for(const k of preserveMilestones)assert(milestoneIds.has(k),`Milestone inexistente para preservação: ${k}.`);
  const existingMilestones=planning.existingMilestones??{};
  assert(existingMilestones&&typeof existingMilestones==="object"&&!Array.isArray(existingMilestones),"existingMilestones deve mapear IDs para números.");
  for(const [k,n] of Object.entries(existingMilestones)){
    assert(milestoneIds.has(k)&&Number.isInteger(n)&&n>0,`Milestone existente inválido: ${k}.`);
  }
  assert(new Set(Object.values(existingMilestones)).size===Object.keys(existingMilestones).length,"Milestone existente repetido.");
  for(const w of data.workItems)if(w.milestoneId!==undefined&&w.milestoneId!==null)
    assert(milestoneIds.has(w.milestoneId),`Milestone inexistente em ${w.id}: ${w.milestoneId}.`);
  assert(!suppliedMilestones.length||planning.milestones===undefined,"Declare milestones na passagem ou no planejamento, sem misturar fontes.");
  const requirements=new Map(data.requirements.map(r=>[r.id,r])),sources=new Map(data.sources.map(s=>[s.id,s.reference]));
  const items=data.workItems.map(w=>structuredClone(w));
  const covered=new Set(items.flatMap(w=>w.requirementIds));
  for(const r of data.requirements)if(!covered.has(r.id))items.push({id:r.id,title:Array.from(r.statement).slice(0,160).join(""),requirementIds:[r.id],dependsOn:[]});
  for(const [id,values] of Object.entries(annotations)){
    assert(items.some(w=>w.id===id),`Planejamento: item inexistente ${id}.`);
    assert(values && typeof values==="object" && !Array.isArray(values),`Planejamento inválido para ${id}.`);
    for(const k of Object.keys(values))assert(["milestone","priority","size","area","number","preserveContent"].includes(k),`Planejamento: campo desconhecido ${k}.`);
    const supplied=data.workItems.find(w=>w.id===id)?.milestoneId;
    if(supplied&&values.milestone!==undefined)assert(values.milestone===milestoneKey(supplied),`Milestone conflitante para ${id}.`);
    if(values.number!==undefined||values.preserveContent!==undefined)
      assert(Number.isInteger(values.number)&&values.number>0&&values.preserveContent===true,
        `Adoção de ${id} exige number e preserveContent: true.`);
  }
  const numbers=Object.values(annotations).map(v=>v.number).filter(n=>n!==undefined);
  assert(new Set(numbers).size===numbers.length,"Número de issue repetido no planejamento.");
  const mapping=items.map(w=>({id:w.id,key:nativeKey(w.id),requirementIds:w.requirementIds}));
  assert(new Set(mapping.map(m=>m.key)).size===mapping.length,"Colisão de chaves: escolha IDs distintos.");
  const keys=new Map(mapping.map(m=>[m.id,m.key])),owners=new Map();
  items.forEach(w=>w.requirementIds.forEach(r=>owners.set(r,[...(owners.get(r)??[]),w.id])));
  const findings=data.openQuestions.map(q=>({id:q.id,severity:"warning",location:`openQuestions/${q.id}`,evidence:q.question,sourceIds:q.sourceIds,impact:"Decisão de origem pendente.",suggestion:"Resolver com o responsável sem inventar resposta."}));
  // A relação explícita é a autoridade. Uma dependência inferida só entra se
  // houver um único item de origem e se não fechar um caminho já existente.
  const graph=new Map(items.map(w=>[w.id,new Set(w.dependsOn)]));
  function reaches(from,to,seen=new Set()){
    if(from===to)return true;
    if(seen.has(from))return false;
    seen.add(from);
    return [...graph.get(from)].some(next=>reaches(next,to,seen));
  }
  for(const w of items)for(const rId of w.requirementIds){
    const r=requirements.get(rId);
    for(const dependency of r.dependsOn){
      const candidates=owners.get(dependency)??[];
      if(candidates.length===1&&candidates[0]===w.id)continue;
      const conflict=candidates.length===1&&reaches(candidates[0],w.id);
      if(candidates.length!==1||conflict){
        findings.push({id:`DEP-${w.id}-${dependency}`,severity:"warning",location:`workItems/${w.id}`,evidence:`${r.id} depende de ${dependency}; candidatos: ${candidates.join(", ")||"nenhum"}${conflict?"; a relação fecharia um ciclo no plano":""}.`,impact:conflict?"Inferência conflitante com as dependências do plano; relação não adicionada.":"Dependência de requisito sem associação unívoca a item.",suggestion:"Revisar a relação e definir explicitamente a dependência entre itens, se necessária."});
      }else graph.get(w.id).add(candidates[0]);
    }
  }
  const issues=items.map(w=>{
    const reqs=w.requirementIds.map(k=>requirements.get(k)),dependencies=graph.get(w.id);
    return {key:keys.get(w.id),title:w.title,...(w.milestoneId?{milestone:milestoneKey(w.milestoneId)}:{}),...(annotations[w.id]??{}),sourceIds:[...new Set([...reqs.flatMap(r=>r.sourceIds),...(w.sourceIds??[]),...(suppliedMilestones.find(m=>m.id===w.milestoneId)?.sourceIds??[])])],objective:reqs.map(r=>r.statement).join("\n"),acceptance:[...new Set(reqs.flatMap(r=>r.acceptance))],dependsOn:[...dependencies].map(k=>keys.get(k)),refs:[
      `MyTools ${data.project.id} | revisão ${data.revision} | ${reference}`,
      `Item ${w.id} | requisitos ${w.requirementIds.join(", ")}`,
      ...[...new Set(reqs.flatMap(r=>r.sourceIds))].map(k=>`${k} | ${sources.get(k)}`),
      ...(suppliedMilestones.find(m=>m.id===w.milestoneId)?.sourceIds??[]).map(k=>`${k} | ${sources.get(k)}`),
      ...reqs.filter(r=>r.dependsOn.length).map(r=>`${r.id} depende de ${r.dependsOn.join(", ")}`),
    ]};
  });
  const config={version:1,namespace:namespace??nativeKey(data.project.id),target,profile,
    defaults:{priority:null,size:null},...(suppliedMilestones.length?{milestones:suppliedMilestones.map(m=>({key:milestoneKey(m.id),title:m.title,...(m.description!==undefined?{description:m.description}:{}),...(m.dueDate!=null?{dueOn:m.dueDate}:{}),...(preserveMilestones.includes(m.id)||existingMilestones[m.id]?{preserveExisting:true}:{}),...(existingMilestones[m.id]?{existingNumbers:Object.fromEntries(target.repositories.map(repo=>[repo,existingMilestones[m.id]]))}:{})}))}:planning.milestones!==undefined?{milestones:planning.milestones}:{}),
    ...(profile==="kanban"?{views:["Kanban","Backlog",...(issues.some(i=>i.area)?["Por funcionalidade"]:[])]}:{}),
    ...(target.ownerType==="user"?{typeMode:"labels"}:{}),dependencies:true,issues};
  const plan=compile(config);
  if(numbers.length)findings.push({id:"EXISTING-ISSUES",severity:"info",location:"config.issues",evidence:`${numbers.length} issues identificadas por número.`,impact:"Adoção exige --adopt-existing e aprovação da escrita; o marcador de gestão será acrescentado ao corpo.",suggestion:"Conferir a prévia e os vínculos reais antes de aplicar."});
  findings.push({id:"PLANNING-DEFAULTS",severity:"info",location:"config",evidence:`Perfil ${profile}; prioridade e tamanho somente quando fornecidos no planejamento.`,impact:"Itens sem estimativa permanecem sem valor atribuído.",suggestion:"Revisar perfil, marcos e metadados fornecidos antes da aplicação."});
  return {config,review:{version:1,kind:"draftus-handoff-review",project:data.project,revision:data.revision,source:{reference,digest:hash(data)},mapping,sources:data.sources,openQuestions:data.openQuestions,findings,requiresApproval:true,githubWrites:0,validation:{issues:plan.issues.length,dependencies:plan.issues.reduce((n,i)=>n+i.dependsOn.length,0),profile,views:plan.views.map(v=>v.name),milestones:plan.milestones.length,limitations:["Não valida semanticamente fontes ou documentos.","Não extrai requisitos de prosa.","Não escreve no GitHub.","Issues existentes exigem number, preserveContent e adoção explícita; títulos não estabelecem identidade.","Views e workflows dependem das capacidades da API; agrupamentos não garantem sincronização de status.","Arquitetura e jornadas não são convertidas automaticamente em novas tarefas."]}}};
}
