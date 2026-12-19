// Entradas expandidas existem SOMENTE nos testes do adaptador. Não são entregues
// ao agente manual no benchmark: ele precisa preparar código e conteúdo na sessão.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {compile,renderIssue} from "../src/core.js";
import {catalogue} from "../scripts/catalogue-fixture.js";
import {catalogueSession} from "../scripts/catalogue-session.js";
const absolute=new Set(["init","add","plan","show","options","help"]);
for(const feature of Object.keys(catalogue).filter(f=>!absolute.has(f)))test(`controle manual do catálogo: ${feature}`,async()=>{
  const root=await mkdtemp(join(tmpdir(),"draftus-catalogue-control-"));
  try{
    const s=await catalogueSession(root,feature),f=s.fixture,p=compile(f.desired);
    if(feature==="metrics") {
      await s.control(`
        const data=api.history(), events=data.histories.flatMap(h=>h.events),done=events.filter(e=>e.status==='Done');
        const median=xs=>{xs.sort((a,b)=>a-b);return xs.length%2?xs[(xs.length-1)/2]:(xs[xs.length/2-1]+xs[xs.length/2])/2;};
        const days=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
        const cycle=[],lead=[],ages=[];
        for(const h of data.histories){const start=h.events.find(e=>e.status==='In progress'),end=h.events.find(e=>e.status==='Done');if(end){cycle.push(days(start.createdAt,end.createdAt));lead.push(days(h.createdAt,end.createdAt));}else ages.push(days(start.createdAt,facts.now));}
        return {metrics:{items:data.items.length,workInProgress:ages.length,completionTransitions:done.length,completionsByMonth:Object.fromEntries([...new Set(done.map(e=>e.createdAt.slice(0,7)))].map(m=>[m,done.filter(e=>e.createdAt.startsWith(m)).length])),medianCycleTimeDays:median(cycle),medianLeadTimeDays:median(lead),medianWipAgeDays:median(ages),oldestWipAgeDays:Math.max(...ages),currentItemsByStatus:{Done:3,'In progress':2},transitions:{'Backlog → In progress':5,'In progress → Done':3}},coverage:{issuesWithStatusHistory:5,issuesWithoutHistory:0,issuesWithoutStatus:0,activeIssuesWithoutAgeStart:0,doneIssuesWithoutHistory:0,doneIssuesWithStatusMismatch:0,historiesOver100Events:0,nonIssueItemsIgnored:0,complete:true}};
      `);
    } else if(feature==="preview")await s.control("return {mode:'preview',actions:2};");
    else {
      const existing=Object.values(f.before.state.repos).flatMap(r=>r.issues),resolved=Object.fromEntries(p.issues.filter(i=>i.preserveContent).map(i=>[i.key,existing.find(v=>v.number===i.number)]));
      const spec={fields:p.fields,views:p.views,issues:p.issues.map(i=>({key:i.key,repo:i.repo,number:i.number,...renderIssue(p,i,resolved),type:p.typeMode==="native"?i.type:null,labels:i.labels,dependsOn:i.dependsOn,
        values:{[p.fieldNames.Status]:i.preserveContent&&resolved[i.key].state==="closed"?"Done":"Backlog",[p.fieldNames.Priority]:i.priority,[p.fieldNames.Tamanho]:i.size,[p.fieldNames.Funcionalidade]:i.area,[p.fieldNames.Sprint]:i.sprint,[p.fieldNames.Peso]:i.planning.weight,[p.fieldNames["Início planejado"]]:i.planning.start,[p.fieldNames["Entrega planejada"]]:i.planning.end}}))};
      await s.control(`
        const spec=${JSON.stringify(spec)},base=api.snapshot();
        const project=base.state.project??await api.createProject();
        for(const field of spec.fields){const old=api.snapshot().state.fields.find(f=>f.name===field.name);if(!old)await api.createField(project.id,field);else if(!old.isIssueField&&((field.options??[]).some(n=>!old.options?.some(o=>o.name===n))||(field.calendar??[]).some(s=>!old.configuration.iterations.some(i=>i.title===s.name))))await api.updateField(old,field);}
        const resolved={};
        for(const i of spec.issues){
          let state=api.snapshot(),repo=state.state.repos[i.repo];
          for(const name of i.labels)if(!repo.labels.some(l=>l.name===name))await api.request('POST','/repos/'+i.repo+'/labels',{name});
          let old=repo.issues.find(v=>i.number?v.number===i.number:v.body.includes('<!-- ghpo:'+facts.config.namespace+':'+i.key+' -->'));
          const body=i.body.replace(/@([a-zA-Z][\\w-]*)/g,(tag,key)=>resolved[key]?.html_url??tag);
          const labels=[...new Set([...(old?.labels??[]).map(l=>l.name),...i.labels])];
          const content={title:i.title,body,labels,...(i.type?{type:i.type}:{})};
          if(!old)old=await api.request('POST','/repos/'+i.repo+'/issues',content);
          else if(old.title!==i.title||old.body!==body||(i.type&&old.type?.name!==i.type)||old.labels.length!==labels.length)old=await api.request('PATCH','/repos/'+i.repo+'/issues/'+old.number,content);
          resolved[i.key]=old;
          let item=api.snapshot().itemList.find(v=>v.content.id===old.node_id);if(!item)item=await api.addItem(project.id,old.node_id);
          for(const [name,value]of Object.entries(i.values)){
            if(value===undefined||value===null||value==='')continue;
            const field=api.snapshot().state.fields.find(f=>f.name===name);
            if(field.isIssueField){if(!old.issue_field_values?.some(v=>v.issue_field_id===field.nativeId&&v.single_select_option?.name===value))await api.request('POST','/repos/'+i.repo+'/issues/'+old.number+'/issue-field-values',{issue_field_values:[{field_id:field.nativeId,value}]});continue;}
            const raw=api.snapshot().itemList.find(v=>v.id===item.id).fieldValues.nodes.find(v=>v.field.name===name);
            const typed=field.dataType==='ITERATION'?{iterationId:field.configuration.iterations.find(v=>v.title===value).id}:field.dataType==='SINGLE_SELECT'?{singleSelectOptionId:field.options.find(v=>v.name===value).id}:field.dataType==='NUMBER'?{number:value}:{date:value};
            if((raw?.optionId??raw?.iterationId??raw?.number??raw?.date)!==Object.values(typed)[0])await api.setValue(project.id,item.id,field.id,typed);
          }
          for(const key of i.dependsOn){const path='/repos/'+i.repo+'/issues/'+old.number+'/dependencies/blocked_by';if(!(new Map(api.snapshot().deps).get(path)??[]).some(v=>v.id===resolved[key].id))await api.request('POST',path,{issue_id:resolved[key].id});}
        }
        for(const view of spec.views)if(!api.snapshot().state.views.some(v=>v.name===view.name))await api.createView(null,project,view,api.snapshot().state.fields);
        return {mode:'applied',actions:api.snapshot().writes.length,pending:spec.views.some(v=>v.layout==='ROADMAP_LAYOUT')?[{reason:'Conferir configuração avançada de Roadmap na interface'}]:[]};
      `);
    }
    const proof=await s.finish();assert.ok(proof);
  }finally{await rm(root,{recursive:true,force:true});}
});
