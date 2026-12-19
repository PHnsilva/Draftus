import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {catalogue,verifyCatalogue} from "../scripts/catalogue-fixture.js";
import {catalogueSession} from "../scripts/catalogue-session.js";
import {GitHub} from "../src/github.js";
import {compile} from "../src/core.js";
import {sync} from "../src/sync.js";
import {withLock} from "../src/files.js";
import {verifyCatalogueInvariants} from "../scripts/catalogue-invariants.js";

for(const feature of Object.keys(catalogue))test(`catálogo completo: ${feature}`,async()=>{
  const root=await mkdtemp(join(tmpdir(),"draftus-catalogue-"));
  try{
    const session=await catalogueSession(root,feature);
    await session.product(...session.defaultCall());
    const proof=await session.finish();assert.ok(proof);
    assert.ok(verifyCatalogueInvariants(feature,session.fixture.desired,JSON.parse(JSON.stringify(session.fixture.before)),JSON.parse(JSON.stringify(proof.after))));
    assert.ok(verifyCatalogue(session.fixture,JSON.parse(JSON.stringify(proof.after)),proof.result,proof.files),"Verificação deve aceitar a mesma evidência serializada em JSON");
    if(!["init","add","plan","show","options","help","preview","metrics"].includes(feature)){
      const damaged=structuredClone(proof.after);damaged.itemList.pop();
      assert.throws(()=>verifyCatalogue(session.fixture,damaged,proof.result,proof.files),/Vínculo|Cartões|Item ausente/);
    }
  }finally{await rm(root,{recursive:true,force:true});}
});
test("controle genérico não fornece compilador e mantém APIs/arquivos do caso",async()=>{
  const root=await mkdtemp(join(tmpdir(),"draftus-control-"));
  try{
    const s=await catalogueSession(root,"repeat");
    assert.equal(await s.control("return typeof api.compile;"),"undefined");
    assert.equal(await s.control("return api.snapshot().itemList.length;"),5);
    await assert.rejects(s.control("await files.read('../outside.json')"),/fora do caso/);
    await s.control("return {mode:'applied',actions:0};");await s.finish();
  }finally{await rm(root,{recursive:true,force:true});}
});
test("cópia de template usa contrato nativo, preserva README e torna cópia privada",async()=>{
  const api=new GitHub({}),calls=[];
  api.mutate=async(name,input)=>{calls.push({name,input});return name==="copyProjectV2"?{projectV2:{id:"PVT_COPY",number:2,readme:"Conteúdo do template"}}:{projectV2:{id:"PVT_COPY"}};};
  await api.createProject({namespace:"teste",target:{templateId:"PVT_TEMPLATE",projectTitle:"Cópia"}},"U_1");
  assert.deepEqual(calls[0],{name:"copyProjectV2",input:{ownerId:"U_1",projectId:"PVT_TEMPLATE",title:"Cópia",includeDraftIssues:false}});
  assert.equal(calls[1].input.public,false);assert.match(calls[1].input.readme,/Conteúdo do template\n<!-- ghpo-project:teste -->/);
});
test("retomada após confirmação de mutação incerta relê estado sem repetir escrita",async()=>{
  const root=await mkdtemp(join(tmpdir(),"draftus-uncertain-"));
  try{
    const s=await catalogueSession(root,"repeat"),f=s.fixture;
    f.journal.pending="issue:update:t1";
    await assert.rejects(sync(compile(f.desired),f.api,{account:"octocat",apply:true,journal:f.journal}),/incerto/);
    const result=await sync(compile(f.desired),f.api,{account:"octocat",apply:true,journal:f.journal,ackUncertain:true});
    assert.equal(result.actions,0);assert.equal(f.journal.pending,null);assert.deepEqual(f.api.writes,[]);
  }finally{await rm(root,{recursive:true,force:true});}
});
test("lock impede escrita concorrente e é liberado após a execução",async()=>{
  const root=await mkdtemp(join(tmpdir(),"draftus-lock-")),path=join(root,"journal");
  try{
    await withLock(path,async()=>{
      await assert.rejects(withLock(path,async()=>assert.fail("Não pode entrar")),/Outra execução/);
      assert.equal(await readFile(path+".lock","utf8"),"");
    });
    assert.equal(await withLock(path,async()=>"liberado"),"liberado");
  }finally{await rm(root,{recursive:true,force:true});}
});
test("API simulada aceita PATCH parcial preservando rótulos, como REST",async()=>{
  const root=await mkdtemp(join(tmpdir(),"draftus-partial-patch-"));
  try{
    const s=await catalogueSession(root,"repeat"),issue=s.fixture.api.state.repos["octocat/agenda"].issues[0];
    const labels=structuredClone(issue.labels);
    await s.fixture.api.transport.request("PATCH",`/repos/octocat/agenda/issues/${issue.number}`,{body:"Texto de teste"});
    assert.deepEqual(issue.labels,labels);assert.equal(issue.body,"Texto de teste");
  }finally{await rm(root,{recursive:true,force:true});}
});
test("controle rejeita opções de campo malformadas antes de escrever",async()=>{
  const root=await mkdtemp(join(tmpdir(),"draftus-field-contract-"));
  try{
    const s=await catalogueSession(root,"calendarCreate"),before=structuredClone(s.fixture.api.state);
    await assert.rejects(s.control("await api.createField(api.snapshot().state.project.id,{name:'Novo',dataType:'SINGLE_SELECT',options:[{name:'Backlog'}]});"),/lista de nomes/);
    assert.deepEqual(s.fixture.api.state,before);assert.deepEqual(s.fixture.api.writes,[]);
  }finally{await rm(root,{recursive:true,force:true});}
});
test("auditoria independente rejeita perda de status personalizado e de identidade de campo",async()=>{
  const root=await mkdtemp(join(tmpdir(),"draftus-invariants-"));
  try{
    const s=await catalogueSession(root,"customFields");await s.product(...s.defaultCall());const proof=await s.finish();
    const after=JSON.parse(JSON.stringify(proof.after));after.state.fields.find(f=>f.name==="Status").options=after.state.fields.find(f=>f.name==="Status").options.filter(o=>o.name!=="Concluído");
    assert.throws(()=>verifyCatalogueInvariants("customFields",s.fixture.desired,s.fixture.before,after),/Opção declarada ausente/);
    const repeated=await catalogueSession(root,"repeat"),p=await repeated.product(...repeated.defaultCall()),replay=await repeated.finish();
    const damaged=JSON.parse(JSON.stringify(replay.after));damaged.state.fields[0].id="substituído";
    assert.throws(()=>verifyCatalogueInvariants("repeat",repeated.fixture.desired,repeated.fixture.before,damaged),/Identidade de campo/);
  }finally{await rm(root,{recursive:true,force:true});}
});
