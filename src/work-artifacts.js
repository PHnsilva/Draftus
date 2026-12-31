import {handoffPreview} from './handoff.js';
import {assert,compile} from './core.js';
const md=v=>String(v).replaceAll('|','\\|').replaceAll('\n','<br>');
// O plano de passagem é distinto da configuração executável da CLI.
export function nativeWorkPlan(data,result){
  compile(result.config);
  return {version:1,kind:'draftus-work-plan',project:data.project,revision:data.revision,
    config:result.config,mapping:result.review.mapping,source:result.review.source,requiresApproval:true};
}
// Documentos são tarefas declaradas pelo produtor; nenhuma inferência de escopo.
export function workArtifacts(data,options,documents=[]){
  assert(Array.isArray(documents),'documents: lista esperada.');
  const result=handoffPreview(data,options),seen=new Set();
  for(const d of documents){assert(d&&['create','complement','review'].includes(d.action),'Ação documental inválida.');for(const k of ['id','name'])assert(typeof d[k]==='string'&&d[k].trim(),`Documento sem ${k}.`);assert(!seen.has(d.id),'Documento repetido.');seen.add(d.id);assert(Array.isArray(d.missing)&&d.missing.every(v=>typeof v==='string'&&v.trim()),'Documento exige lista explícita missing.');}
  if(documents.length){
    assert(!result.config.issues.some(i=>i.key==='documentation'),'Chave documentation já utilizada.');
    result.config.issues.push({key:'documentation',title:'Documentação',objective:'Executar as tarefas documentais declaradas na entrada.',tasks:documents.flatMap(d=>[`${d.action}: ${d.name} [${d.id}]`,...d.missing.map(m=>`${d.name}: ${m}`)]),refs:documents.map(d=>`${d.id} | ${d.name}`)});
    result.review.mapping.push({id:'documentation',key:'documentation',documentIds:documents.map(d=>d.id)});
  }
  compile(result.config);
  const markdown=['# Planejamento',`Projeto: ${md(data.project.name)} | Revisão: ${md(data.revision)}`,'','Prévia local; aplicação externa requer aprovação própria.','','| ID | Título | Dependências |','| --- | --- | --- |',...result.config.issues.map(i=>`| ${md(i.key)} | ${md(i.title)} | ${(i.dependsOn??[]).map(md).join(', ')} |`),'',...result.config.issues.flatMap(i=>[`## ${md(i.key)} — ${md(i.title)}`,i.objective??'',...(i.tasks??[]).map(t=>`- [ ] ${t}`),...(i.acceptance??[]).map(a=>`- Aceite: ${a}`),...(i.refs??[]).map(r=>`- Fonte: ${r}`),''])].join('\n');
  return {...result,markdown,workPlan:nativeWorkPlan(data,result)};
}
