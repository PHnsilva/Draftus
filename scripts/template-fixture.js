// Cópia em transporte emulado, usando createProject/mutate reais do adaptador GitHub.
import {GitHub} from "../src/github.js";
import {assert} from "../src/core.js";
import {catalogueFixture,verifyCatalogue} from "./catalogue-fixture.js";
import {serialize} from "./comparison-fixture.js";
import {emptyJournal} from "../src/sync.js";
import {compile} from "../src/core.js";

export const templateCatalogue={templateCopy:"Recriar um Project a partir do template autorizado PVT_TEMPLATE, preservando o README e as cinco issues nativas existentes; tornar a cópia privada, acrescentar o marcador de namespace ao README, não copiar rascunhos e repor vínculos/campos"};
export async function templateFixture(){
  const f=await catalogueFixture("recreate"),api=f.api;
  f.feature="templateCopy";
  // Fonte genérica independente, sem conteúdo de organizações reais.
  const source=await catalogueFixture("repeat");
  const template=structuredClone({readme:"Template genérico de agenda",fields:source.api.state.fields,views:source.api.state.views});
  const original=JSON.stringify(template);
  f.desired.target.templateId="PVT_TEMPLATE";f.desired.target.projectTitle="Agenda copiada";
  f.journal=emptyJournal(compile(f.desired),"octocat");
  const graphql=async(query,variables)=>{
    api.transport.calls++;const input=variables.input;
    if(/copyProjectV2\s*\(/.test(query)){
      assert(input.projectId==="PVT_TEMPLATE"&&input.ownerId==="U_1"&&input.includeDraftIssues===false,"Cópia exige template/owner autorizados e includeDraftIssues=false.");
      api.writes.push("graphql:copyProjectV2");
      const fields=structuredClone(template.fields);
      for(const field of fields){field.id=api.id();field.databaseId=Number(field.id);for(const option of field.options??[])option.id=api.id();}
      api.state.fields=fields;
      const ref=old=>({id:fields.find(f=>f.name===old.name).id,name:old.name});
      api.state.views=template.views.map(view=>({...structuredClone(view),id:api.id(),groupByFields:{nodes:view.groupByFields.nodes.map(ref)},verticalGroupByFields:{nodes:view.verticalGroupByFields.nodes.map(ref)},visibleFields:view.visibleFields.map(ref)}));
      // Forçar ajuste explícito de privacidade na prova do adaptador.
      api.state.project={id:"PVT_COPY",number:2,url:"https://github.com/users/octocat/projects/2",title:input.title,public:true,readme:template.readme};
      api.itemList=[];return {copyProjectV2:{projectV2:structuredClone(api.state.project)}};
    }
    assert(/updateProjectV2\s*\(/.test(query)&&input.projectId===api.state.project?.id,"Mutação de Project desconhecida.");
    api.writes.push("graphql:updateProjectV2");
    for(const key of ["public","readme"])if(Object.hasOwn(input,key))api.state.project[key]=input[key];
    return {updateProjectV2:{projectV2:structuredClone(api.state.project)}};
  };
  const request=api.request.bind(api);
  api.request=(method,path,body)=>path==="/graphql"?graphql(body.query,body.variables):request(method,path,body);
  api.transport.graphql=graphql;api.mutate=GitHub.prototype.mutate;
  api.createProject=GitHub.prototype.createProject;
  f.before=structuredClone(serialize(api));f.templateUntouched=()=>JSON.stringify(template)===original;
  return f;
}
export function verifyTemplate(f,after,result,files={}) {
  verifyCatalogue(f,after,result,files);
  assert(after.state.project.public===false,"Cópia não privada.");
  assert(after.state.project.readme===`Template genérico de agenda\n<!-- ghpo-project:${f.desired.namespace} -->`,"README ou marcador perdido.");
  assert(after.writes.includes("graphql:copyProjectV2")&&after.writes.includes("graphql:updateProjectV2"),"Contrato nativo de cópia não executado.");
  assert(f.templateUntouched(),"Fonte do template foi alterada.");return true;
}
