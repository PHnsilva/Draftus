import {assert,hash} from './core.js';

const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const text=(v,n)=>assert(typeof v==='string'&&v.trim()&&!v.includes('\0'),`${n}: texto obrigatório.`);
const unique=(xs,n)=>{assert(Array.isArray(xs),`${n}: lista obrigatória.`);assert(new Set(xs).size===xs.length,`${n}: repetição.`);};
const keys=(v,allowed,n)=>{assert(object(v),`${n}: objeto obrigatório.`);for(const k of Object.keys(v))assert(allowed.includes(k),`${n}.${k}: campo desconhecido.`);};
const canonical=v=>Array.isArray(v)?v.map(canonical):object(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const digest=v=>hash(canonical(v));
export function validateOrganization(input,snapshot){
  keys(input,['version','id','revision','mode','account','repository','project','model','issueIds','blankCount'],'input');
  assert(input.version===1,'Organização v1 esperada.');
  for(const k of ['id','revision','account'])text(input[k],k);
  assert(['guided','existing'].includes(input.mode),'mode deve ser guided ou existing.');
  keys(input.repository,['id','name'],'repository');text(input.repository.id,'Repository ID');text(input.repository.name,'Repository name');
  assert(/^[\w.-]+\/[\w.-]+$/.test(input.repository.name),'Repository deve ser OWNER/REPO.');
  keys(input.project,['id','title'],'project');
  assert(!!input.project.id!==!!input.project.title,'Informe Project ID existente ou título para criar.');
  text(input.project.id??input.project.title,'Project');
  assert(input.mode!=='existing'||input.project.id,'Modo existing exige Project ID.');
  assert(Number.isInteger(input.blankCount)&&input.blankCount>=0&&input.blankCount<=100,'blankCount: inteiro de 0 a 100.');
  assert(input.mode!=='existing'||input.blankCount===0,'Reorganização não cria issues.');
  unique(input.issueIds,'issueIds');input.issueIds.forEach(i=>text(i,'Issue ID'));
  keys(input.model,['id','fields','views'],'model');text(input.model.id,'Model ID');
  for(const category of ['fields','views']){assert(Array.isArray(input.model[category]),`${category}: lista obrigatória.`);unique(input.model[category].map(v=>v.name),category);}
  input.model.fields.forEach(f=>{keys(f,['name','dataType','options'],'field');text(f.name,'Field name');assert(['SINGLE_SELECT','NUMBER','DATE'].includes(f.dataType),'Tipo de campo não suportado neste contrato.');if(f.dataType==='SINGLE_SELECT'){unique(f.options,'Field options');assert(f.options.length,'Opções obrigatórias.');f.options.forEach(v=>text(v,'Option'));}else assert(f.options===undefined,'Options apenas em SINGLE_SELECT.');});
  input.model.views.forEach(v=>{keys(v,['name','layout','filter','group','columns','visible'],'view');text(v.name,'View name');assert(['TABLE_LAYOUT','BOARD_LAYOUT','ROADMAP_LAYOUT'].includes(v.layout),'Layout inválido.');unique(v.visible,'Visible');v.visible.forEach(n=>text(n,'Visible field'));for(const k of ['filter','group','columns'])if(v[k]!==undefined)assert(typeof v[k]==='string',`View ${k}: texto esperado.`);});
  assert(snapshot?.complete===true,'Retrato incompleto: não proponha nem aplique alterações.');
  assert(snapshot.account===input.account,'Conta divergente.');
  assert(snapshot.repository?.id===input.repository.id&&snapshot.repository.name===input.repository.name,'Repositório divergente.');
  if(input.project.id)assert(snapshot.project?.id===input.project.id,'Project divergente.');else assert(snapshot.project===null,'Criação exige retrato sem Project selecionado.');
  for(const k of ['linkedRepositoryIds','fields','views','issues','items'])assert(Array.isArray(snapshot[k]),`Retrato sem ${k}.`);
  for(const k of ['fields','views','issues','items']){unique(snapshot[k].map(v=>v.id),`IDs de ${k}`);snapshot[k].forEach(v=>text(v.id,`${k} ID`));}
  unique(snapshot.items.map(v=>v.contentId).filter(Boolean),'IDs de issues dos cartões');
  for(const k of ['fields','views'])unique(snapshot[k].map(v=>v.name),`Nomes de ${k}`);
  return input;
}

// Não consulta IA. O snapshot é fornecido por um leitor que declare sua completude.
export function organizationPreview(input,snapshot,{journal={bindings:{}}}={}){
  if(journal.scope)assert(journal.scope===digest({id:input.id,account:input.account,repository:input.repository}),'Journal pertence a outra conta ou solicitação.');
  if(journal.project){assert(!input.project.id||input.project.id===journal.project.id,'Project diverge do journal.');input={...input,project:{id:journal.project.id}};}
  validateOrganization(input,snapshot);assert(!journal.pending,'Mutação incerta: releia o recurso e resolva o journal antes de repetir.');
  const operations=[],findings=[],pending=[];
  const add=(kind,data={})=>operations.push({kind,...data});
  if(!snapshot.project)add('create-project',{title:input.project.title});
  if(!snapshot.linkedRepositoryIds.includes(input.repository.id))add('link-repository',{repositoryId:input.repository.id});
  const fields=new Map(snapshot.fields.map(f=>[f.name,f]));
  for(const f of input.model.fields){const old=fields.get(f.name);if(!old){add('create-field',{field:f});fields.set(f.name,f);}else if(old.dataType!==f.dataType||f.options?.some(o=>!old.options?.includes(o)))pending.push({kind:'field-difference',name:f.name,existing:old,requested:f,action:'review-required'});}
  for(const view of input.model.views){
    const old=snapshot.views.find(v=>v.name===view.name);
    const missing=[...view.visible,view.group,view.columns].filter(n=>n&&!fields.has(n));
    if(missing.length){pending.push({kind:'view-missing-fields',name:view.name,fields:missing});continue;}
    const spec=({name,layout,filter='',group='',columns='',visible=[]})=>({name,layout,filter,group,columns,visible});
    if(!old)add('create-view',{view});
    else if(digest(spec(old))!==digest(spec(view)))pending.push({kind:'view-difference',name:view.name,id:old.id,existing:spec(old),requested:spec(view),action:'update-or-replace-requires-supported-adapter'});
    if(view.layout==='ROADMAP_LAYOUT')pending.push({kind:'roadmap-advanced',name:view.name,action:'Selecionar início/alvo na interface ou template; sem seleção avançada neste contrato.'});
  }
  const issues=new Map(snapshot.issues.map(i=>[i.id,i]));
  const link=id=>{if(!snapshot.items.some(i=>i.contentId===id))add('link-issue',{issueId:id,number:issues.get(id)?.number,title:issues.get(id)?.title});};
  for(const id of input.issueIds){assert(issues.has(id),`Issue ID não encontrado no repositório: ${id}`);link(id);}
  for(let index=1;index<=input.blankCount;index++){
    const key=`${input.id}:blank:${index}`,id=journal.bindings?.[key];
    if(id){assert(issues.has(id),`Issue vinculada no journal ausente: ${id}; revise antes de recriar.`);link(id);}
    else add('create-blank-issue',{key,title:`Rascunho ${index}`,body:''});
  }
  const titles=new Map();for(const i of snapshot.issues){const key=i.title?.trim().toLocaleLowerCase();if(!key)continue;const ids=titles.get(key)??[];ids.push(i.id);titles.set(key,ids);}
  for(const [title,ids]of titles)if(ids.length>1)findings.push({kind:'similar-title',title,ids,action:'Revisão humana; nenhuma fusão ou exclusão.'});
  const linking=operations.some(o=>['link-issue','create-blank-issue'].includes(o.kind));
  if(linking)findings.push({kind:'workflow-effect',evidence:'Inclusão de itens pode acionar workflows do GitHub e preencher ou mudar Status.',action:'Conferir automações antes de aprovar; diferenças serão registradas na releitura.'});
  const preview={version:1,kind:'draftus-organization-preview',request:structuredClone(input),stateDigest:digest(snapshot),journalDigest:digest(journal.bindings??{}),operations,findings,pending,requiresApproval:true,githubWrites:0};
  return {...preview,digest:digest(preview)};
}

// Adaptador explícito: readSnapshot(input), execute(operation,context). Sem transporte implícito.
// save deve persistir o journal antes de cada mutação; retorno incerto bloqueia reexecução.
export async function applyOrganization(input,api,{approvedDigest,journal={bindings:{}},save}={}){
  assert(typeof save==='function','Informe persistência do journal.');
  const selection=journal.project?{...input,project:{id:journal.project.id}}:input;
  const before=await api.readSnapshot(selection),preview=organizationPreview(input,before,{journal});
  assert(approvedDigest===preview.digest,'Aprovação ausente ou prévia desatualizada.');
  const executed=[],context={project:before.project,repository:input.repository};
  journal.scope=digest({id:input.id,account:input.account,repository:input.repository});
  for(const operation of preview.operations){
    journal.pending=structuredClone(operation);await save(structuredClone(journal));
    try{
      const result=await api.execute(operation,context);
      if(operation.kind==='create-project'){text(result?.id,'Project criado');context.project=result; journal.project=result;}
      if(operation.kind==='create-blank-issue'){text(result?.id,'Issue criada');journal.bindings??={};journal.bindings[operation.key]=result.id;}
      executed.push({operation,result});
    }catch(error){return {mode:'partial',executed,pending:journal.pending,error:error.message,requiresReview:true};}
    delete journal.pending;await save(structuredClone(journal));
  }
  // O adaptador deve incluir cada nova issue no Project na operação create-blank-issue.
  const target={...input,project:context.project?{id:context.project.id}:input.project};
  const after=await api.readSnapshot(target);
  const statusChanges=before.items.map(i=>({itemId:i.id,before:i.status,after:after.items.find(v=>v.id===i.id)?.status})).filter(i=>i.before!==i.after);
  const preservationChanges=before.issues.filter(i=>digest(i)!==digest(after.issues.find(v=>v.id===i.id)??null)).map(i=>({issueId:i.id,evidence:'Conteúdo ou metadados diferem do retrato aprovado; conferir alteração concorrente ou automação.'}));
  const remaining=organizationPreview(target,after,{journal});
  return {mode:remaining.operations.length||preservationChanges.length?'partial':'applied',executed,project:context.project,statusChanges,preservationChanges,after,remaining,requiresReview:!!(remaining.operations.length||statusChanges.length||preservationChanges.length),bindings:structuredClone(journal.bindings??{})};
}

const md=v=>String(v??'').replaceAll('|','\\|').replaceAll('\n','<br>');
export function organizationMarkdown(preview){return ['# Prévia de organização',`Revisão: ${md(preview.request.revision)}`,`Modelo: ${md(preview.request.model.id)}`,`Digest para aprovação: ${preview.digest}`,'','| Operação | Alvo |','| --- | --- |',...preview.operations.map(o=>`| ${o.kind} | ${md(o.issueId??o.repositoryId??o.field?.name??o.view?.name??o.title)} |`),'','## Pendências',...preview.pending.map(p=>`- ${md(JSON.stringify(p))}`),'','## Achados',...preview.findings.map(f=>`- ${md(JSON.stringify(f))}`),'','Aplicação externa exige aprovação própria. Não altera Status explicitamente.',''].join('\n');}
