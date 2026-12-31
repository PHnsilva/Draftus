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
  data.workItems.forEach(i=>{text(i.title,"Item");refs(i.requirementIds,"requirements",1);refs(i.dependsOn,"workItems");});
  data.useCases.forEach(i=>{text(i.name,"Caso de uso");strings(i.steps,"Passos",1);refs(i.requirementIds,"requirements",1);});
  data.architecture.forEach(i=>{text(i.statement,"Arquitetura");refs(i.requirementIds,"requirements");refs(i.sourceIds,"sources",1);});
  data.uiFlows.forEach(i=>{text(i.name,"Jornada");strings(i.steps,"Passos",1);refs(i.useCaseIds,"useCases",1);});
  data.openQuestions.forEach(i=>{text(i.question,"Pergunta");refs(i.sourceIds,"sources");});
  acyclic(data.requirements);acyclic(data.workItems);return data;
}
const nativeKey=s=>/^[A-Za-z][\w-]{0,63}$/.test(s)?s:`id-${hash(s).slice(0,16)}`;
export function handoffPreview(input,{target,namespace,reference="passagem.json"}={}){
  const data=validateHandoff(input);assert(target,"Informe --repo e --owner-type para definir o alvo da prévia local.");
  const requirements=new Map(data.requirements.map(r=>[r.id,r])),sources=new Map(data.sources.map(s=>[s.id,s.reference]));
  const items=data.workItems.map(w=>structuredClone(w));
  const covered=new Set(items.flatMap(w=>w.requirementIds));
  for(const r of data.requirements)if(!covered.has(r.id))items.push({id:r.id,title:Array.from(r.statement).slice(0,160).join(""),requirementIds:[r.id],dependsOn:[]});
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
    return {key:keys.get(w.id),title:w.title,objective:reqs.map(r=>r.statement).join("\n"),acceptance:[...new Set(reqs.flatMap(r=>r.acceptance))],dependsOn:[...dependencies].map(k=>keys.get(k)),refs:[
      `MyTools ${data.project.id} | revisão ${data.revision} | ${reference}`,
      `Item ${w.id} | requisitos ${w.requirementIds.join(", ")}`,
      ...[...new Set(reqs.flatMap(r=>r.sourceIds))].map(k=>`${k} | ${sources.get(k)}`),
      ...reqs.filter(r=>r.dependsOn.length).map(r=>`${r.id} depende de ${r.dependsOn.join(", ")}`),
    ]};
  });
  const config={version:1,namespace:namespace??nativeKey(data.project.id),target,profile:"simple",...(target.ownerType==="user"?{typeMode:"labels"}:{}),dependencies:true,issues};
  const plan=compile(config);
  findings.push({id:"PLANNING-DEFAULTS",severity:"info",location:"config",evidence:"Perfil simple; padrões Task/Medium/M do Draftus, sem estimativas fornecidas pela passagem.",impact:"Padrões não representam estimativas aprovadas.",suggestion:"Revisar metodologia, tipo, prioridade, tamanho e calendário antes da aplicação."});
  return {config,review:{version:1,kind:"draftus-handoff-review",project:data.project,revision:data.revision,source:{reference,digest:hash(data)},mapping,sources:data.sources,openQuestions:data.openQuestions,findings,requiresApproval:true,githubWrites:0,validation:{issues:plan.issues.length,dependencies:plan.issues.reduce((n,i)=>n+i.dependsOn.length,0),limitations:["Não valida semanticamente fontes ou documentos.","Não extrai requisitos de prosa.","Não escreve no GitHub.","Arquitetura e jornadas não são convertidas automaticamente em novas tarefas."]}}};
}
