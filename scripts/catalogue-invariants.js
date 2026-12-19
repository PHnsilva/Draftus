import {isDeepStrictEqual} from "node:util";
import {assert,compile} from "../src/core.js";

// Conferência adicional dos artefatos persistidos, sem executar as ações novamente.
export function verifyCatalogueInvariants(feature,config,before,after) {
  if(["init","add","plan","show","options","help","metrics","preview"].includes(feature))return true;
  if(["linkExisting","projectFields","nativeDependencies","viewsPresets"].includes(feature))return true; // verificador de reconciliação já compara invariantes completos
  const p=compile(config);
  for(const spec of p.fields){
    const field=after.state.fields.find(f=>f.name===spec.name);
    assert(field,`Campo ausente: ${spec.name}`);
    for(const name of spec.options??[])assert(field.options?.some(o=>o.name===name),`Opção declarada ausente: ${spec.name}/${name}`);
  }
  if(before.state.project)assert(isDeepStrictEqual(before.state.project,after.state.project),"Project existente substituído.");
  for(const view of before.state.views)assert(after.state.views.some(v=>isDeepStrictEqual(v,view)),"View existente alterada fora da solicitação.");
  for(const field of before.state.fields){
    const current=after.state.fields.find(f=>f.id===field.id);assert(current?.name===field.name,"Identidade de campo existente perdida.");
    for(const option of field.options??[])assert(current.options?.some(o=>isDeepStrictEqual(o,option)),"Opção existente perdida/alterada.");
  }
  const bodyMutable=new Set(["customRules","update","adoption","unschedule","sprints"]);
  for(const [repo,data]of Object.entries(before.state.repos))for(const issue of data.issues){
    const current=after.state.repos[repo].issues.find(i=>i.node_id===issue.node_id);
    assert(current,"Identidade nativa da issue perdida.");
    const ignored=feature==="nativePriority"?["issue_field_values"]:feature==="labels"?["labels"]:feature==="milestones"?["milestone"]:feature==="unschedule"?["title","body","milestone"]:bodyMutable.has(feature)?["title","body"]:[];
    const clean=v=>Object.fromEntries(Object.entries(v).filter(([k])=>!ignored.includes(k)));
    assert(isDeepStrictEqual(clean(issue),clean(current)),"Metadados/conteúdo fora da tarefa alterados.");
  }
  if(feature==="unschedule")for(const [repo,data]of Object.entries(before.state.repos))assert(isDeepStrictEqual(data.milestones,after.state.repos[repo].milestones),"Milestone removido em vez de desassociado.");
  for(const item of before.itemList)assert(after.itemList.some(i=>i.id===item.id&&i.content.id===item.content.id),"Cartão nativo existente recriado.");
  return true;
}
