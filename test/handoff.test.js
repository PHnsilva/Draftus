import test from "node:test";
import assert from "node:assert/strict";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {handoffPreview,validateHandoff} from "../src/handoff.js";
import {compile} from "../src/core.js";
import {main} from "../bin/ghpo.js";
import {sync,emptyJournal} from "../src/sync.js";
import {FakeGitHub} from "./fake-github.js";
import {execFileSync} from "node:child_process";
import {createRequire} from "node:module";
const source=JSON.parse(await readFile(new URL("./fixtures/mytools-v1.json",import.meta.url),"utf8"));
const target={owner:"octocat",ownerType:"user",repositories:["octocat/agenda"]};
test("exemplo real do contrato MyTools v1 preserva agrupamento, critérios, IDs, revisão e dúvidas",()=>{
  const before=structuredClone(source),{config,review}=handoffPreview(source,{target});
  assert.equal(config.issues.length,2);assert.deepEqual(config.issues[1].dependsOn,["WI-01"]);
  assert.equal(config.issues[1].acceptance.length,2);assert.match(config.issues[1].objective,/horários ocupados/);
  assert.ok(config.issues[0].refs.some(r=>r.includes("SRC-01")));assert.ok(config.issues[0].refs.some(r=>r.includes(source.revision)));
  assert.deepEqual(review.openQuestions,source.openQuestions);assert.equal(review.githubWrites,0);assert.equal(review.requiresApproval,true);
  assert.deepEqual(source,before);assert.equal(compile(config).issues.length,2);
  assert.equal(compile(config).typeMode,"labels");
  assert.equal(config.profile,"kanban");
  assert.deepEqual(compile(config).views.map(v=>v.name),["Kanban","Backlog"]);
  assert.equal(compile(config).views[0].columns,"Status");
  assert.ok(compile(config).issues.every(i=>i.priority===null&&i.size===null));
  assert.ok(compile(config).views.every(v=>v.visible.includes("Labels")&&!v.visible.includes("Type")));
});

test("planejamento explícito associa marcos sem datas e adota issues por número sem duplicar",async()=>{
  const planning={milestones:[{key:"mvp",title:"Entrega inicial"}],items:{
    "WI-01":{number:11,preserveContent:true,milestone:"mvp"},
    "WI-02":{number:12,preserveContent:true,milestone:"mvp",priority:"High",size:"S"}
  }};
  const {config,review}=handoffPreview(source,{target,planning});
  const plan=compile(config),api=new FakeGitHub(plan),journal=emptyJournal(plan,"octocat");
  assert.equal(review.validation.milestones,1);assert.ok(!plan.milestones[0].dueOn);
  assert.equal(plan.issues[0].priority,null);assert.equal(plan.issues[1].priority,"High");
  const repo=api.state.repos["octocat/agenda"];
  repo.issues=[11,12].map((number)=>({id:number,node_id:`I_${number}`,number,title:`Original ${number}`,body:"Texto humano",state:"open",labels:[]}));
  await assert.rejects(sync(plan,api,{account:"octocat",journal}),/não está gerenciada/);
  const preview=await sync(plan,api,{account:"octocat",journal,adoptExisting:true});
  assert.equal(api.writes.length,0);assert.ok(!preview.operations.some(o=>o.startsWith("issue:create:")));
  await sync(plan,api,{account:"octocat",journal,adoptExisting:true,apply:true});
  assert.equal(repo.issues.length,2);assert.equal(api.itemList.length,2);
  assert.equal(api.state.linkedRepositories.length,1);assert.equal(repo.milestones.length,1);
  assert.ok(repo.issues.every(i=>i.title.startsWith("Original")&&i.body.includes("Texto humano")&&i.milestone));
  assert.equal((await sync(plan,api,{account:"octocat",journal,adoptExisting:true,apply:true})).actions,0);
});

test("perfil simples é opcional e rejeita anotações sem identidade ou marco declarado",()=>{
  assert.deepEqual(compile(handoffPreview(source,{target,profile:"simple"}).config).views.map(v=>v.name),["Backlog"]);
  assert.throws(()=>handoffPreview(source,{target,planning:{items:{"WI-01":{number:11}}}}),/preserveContent/);
  assert.throws(()=>handoffPreview(source,{target,planning:{items:{"WI-01":{milestone:"missing"}}}}),/não declarado/);
});

test("marcos opcionais da passagem preservam IDs, fontes, datas explícitas e vínculos",()=>{
  const data=structuredClone(source);
  data.milestones=[{id:"M-01",title:"Entrega inicial",description:"Escopo aprovado",sourceIds:["SRC-01"]},
    {id:"M-02",title:"Revisão",dueDate:"2027-03-10"}];
  data.workItems[0].milestoneId="M-01";data.workItems[1].milestoneId="M-02";
  const {config,review}=handoffPreview(data,{target}),plan=compile(config);
  assert.equal(plan.milestones.length,2);assert.equal(plan.milestones[0].dueOn,undefined);
  assert.equal(plan.milestones[1].dueOn,"2027-03-10");
  assert.deepEqual(plan.issues.map(i=>i.milestone),["M-01","M-02"]);
  assert.ok(plan.issues[0].refs.some(r=>r.includes("SRC-01")));assert.equal(review.validation.milestones,2);
  const bad=structuredClone(data);bad.workItems[0].milestoneId="MISSING";
  assert.throws(()=>handoffPreview(bad,{target}),/Milestone inexistente/);
  bad.workItems[0].milestoneId="M-01";bad.milestones[0].sourceIds=["MISSING"];
  assert.throws(()=>handoffPreview(bad,{target}),/Fonte inexistente/);
});

test("reutiliza marco existente por número somente com seleção explícita e preserva metadados",async()=>{
  const data=structuredClone(source);data.milestones=[{id:"M-01",title:"Proposta",description:"Descrição proposta"}];
  data.workItems[0].milestoneId="M-01";
  const plan=compile(handoffPreview(data,{target,planning:{existingMilestones:{"M-01":5}}}).config);
  const api=new FakeGitHub(plan);api.state.repos["octocat/agenda"].milestones=[{number:5,title:"Marco humano",description:"Original",state:"open"}];
  const preview=await sync(plan,api,{account:"octocat"});
  assert.ok(preview.notices.some(n=>n.reason.includes("preservado")));
  assert.ok(!preview.operations.some(o=>o.startsWith("milestone:create:")));
  await sync(plan,api,{account:"octocat",apply:true});
  assert.equal(api.state.repos["octocat/agenda"].milestones[0].description,"Original");
  assert.equal(api.state.repos["octocat/agenda"].issues.find(i=>i.milestone)?.milestone?.number,5);
});
test("sem workItems gera itens de requisitos e preserva dependências",()=>{
  const data=structuredClone(source);data.workItems=[];const {config}=handoffPreview(data,{target});
  assert.equal(config.issues.length,3);assert.deepEqual(config.issues.find(i=>i.key==="RF-02").dependsOn,["RF-01"]);
});
test("requisitos sem cobertura não desaparecem e IDs incompatíveis têm associação estável",()=>{
  const data=structuredClone(source);data.workItems=data.workItems.slice(0,1);data.workItems[0].id="1.item";
  const a=handoffPreview(data,{target}),b=handoffPreview(data,{target});
  assert.equal(a.config.issues.length,3);assert.match(a.config.issues[0].key,/^id-/);assert.deepEqual(a.config,b.config);
  assert.equal(a.review.mapping[0].id,"1.item");
});
test("dependência ambígua permanece como achado verificável",()=>{
  const data=structuredClone(source);data.workItems.push({id:"WI-03",title:"Outra entrega",requirementIds:["RF-01"],dependsOn:[]});
  const {review}=handoffPreview(data,{target});assert.ok(review.findings.some(f=>f.id.startsWith("DEP-")&&f.evidence.includes("RF-01")));
});
test("preserva dependências explícitas e sinaliza inferência que fecharia ciclo",()=>{
  const data=structuredClone(source);
  data.requirements=[
    {...data.requirements[0],id:"R1",dependsOn:[]},
    {...data.requirements[1],id:"R2",dependsOn:["R1"]},
  ];
  data.useCases=[];data.uiFlows=[];
  data.workItems=[
    {id:"A",title:"Item A",requirementIds:["R2"],dependsOn:[]},
    {id:"B",title:"Item B",requirementIds:["R1"],dependsOn:["A"]},
  ];
  const before=structuredClone(data),{config,review}=handoffPreview(data,{target});
  assert.deepEqual(config.issues.map(i=>[i.key,i.dependsOn]),[["A",[]],["B",["A"]]]);
  assert.ok(review.findings.some(f=>f.id==="DEP-A-R1"&&f.evidence.includes("ciclo")));
  assert.equal(compile(config).issues.length,2);assert.deepEqual(data,before);
});
test("mantém inferências seguras e rejeita ciclos explícitos de itens",()=>{
  const data=structuredClone(source);
  data.workItems=[
    {id:"A",title:"Item A",requirementIds:["RF-02"],dependsOn:[]},
    {id:"B",title:"Item B",requirementIds:["RF-01"],dependsOn:[]},
  ];
  const {config}=handoffPreview(data,{target});
  assert.ok(config.issues.find(i=>i.key==="A").dependsOn.includes("B"));
  data.workItems[0].dependsOn=["B"];data.workItems[1].dependsOn=["A"];
  assert.throws(()=>handoffPreview(data,{target}),/Ciclo de dependências/);
});
test("rejeita ciclos, referências inexistentes, IDs duplicados e falta de destino",()=>{
  for(const mutate of [d=>d.requirements[0].dependsOn.push("RF-02"),d=>d.requirements[0].sourceIds.push("INEXISTENTE"),d=>d.workItems[0].id="RF-01"]){const d=structuredClone(source);mutate(d);assert.throws(()=>validateHandoff(d));}
  assert.throws(()=>handoffPreview(source),/--repo/);
});
test("CLI escreve configuração nativa e revisão separada sem rede ou alteração de originais",async()=>{
  const root=await mkdtemp(join(tmpdir(),"draftus-handoff-")),input=join(root,"input.json"),out=join(root,"plan.json");
  const fs=await import("node:fs/promises");await fs.writeFile(input,JSON.stringify(source));const before=await readFile(input,"utf8");
  const fetchBefore=global.fetch;global.fetch=()=>{throw Error("Rede proibida neste teste");};
  try{
    const result=await main(["handoff-preview",input,"--out",out,"--repo","octocat/agenda","--owner-type","user","--result",join(root,"result.json"),"--project-root",root]);
    const stage=JSON.parse(await readFile(result.result));assert.equal(stage.stage,"planning");assert.deepEqual(stage.outputs.map(i=>i.kind),["work-plan","review"]);assert.equal(stage.outputs[0].path,"plan.json.work-plan.json");assert.match(stage.validation,/Zero escrita GitHub/);
    const native=JSON.parse(await readFile(result.workPlan,"utf8"));
    assert.equal(native.kind,"draftus-work-plan");assert.deepEqual(native.project,source.project);
    assert.equal(native.revision,source.revision);assert.deepEqual(native.config,JSON.parse(await readFile(out,"utf8")));
    assert.equal(compile(native.config).issues.length,2);
    assert.equal(result.githubWrites,0);assert.equal((JSON.parse(await readFile(result.review))).findings.length,2);
    assert.equal(compile(JSON.parse(await readFile(out))).issues.length,2);assert.equal(await readFile(input,"utf8"),before);
    await assert.rejects(main(["handoff-preview",input,"--out",out,"--repo","octocat/agenda","--owner-type","user"]),/já existe/);
    await assert.rejects(main(["handoff-preview",input,"--out",input,"--repo","octocat/agenda","--owner-type","user"]),/Preserve/);
    await assert.rejects(main(["handoff-preview",input,"--out",join(root,"new.json"),"--repo","octocat/agenda","--owner-type","user","--yes"]),/inválida/);
  }finally{global.fetch=fetchBefore;await rm(root,{recursive:true,force:true});}
});
test("CLI e Dodocx preparam a passagem nativa sem publicar",{skip:!process.env.DODOCX_DIR},async()=>{
  const root=await mkdtemp(join(tmpdir(),"draftus-dodocx-")),lib=process.env.DODOCX_DIR;
  try{
    const dodocx=join(lib,"bin","dodocx.cjs"),project=join(root,"project"),fs=await import("node:fs/promises");
    // O perfil documental real produz passagem e perfil em .mytools/.
    const require=createRequire(import.meta.url),input=require(join(lib,"tests","profile-fixture.cjs")).fixture("aplicacao");
    const inputPath=join(root,"input.json");await fs.writeFile(inputPath,JSON.stringify(input));
    execFileSync(process.execPath,[dodocx,"generate","--input",inputPath,"--out",project,"--handoff","--json"],{stdio:"pipe"});
    const out=join(project,".mytools","draftus","config.json"),stage=join(project,".mytools","draftus","etapa.json");
    const result=await main(["handoff-preview",join(project,".mytools","passagem.json"),"--out",out,"--repo","octocat/agenda","--owner-type","user","--result",stage,"--project-root",project]);
    const prepared=JSON.parse(execFileSync(process.execPath,[dodocx,"sync-prepare","--root",project,"--results",".mytools/draftus/etapa.json","--out",".mytools/manifesto.json","--json"],{encoding:"utf8"}));
    assert.equal(prepared.results[0].revision,"r1");assert.equal(prepared.results[0].approval,"pending");
    const manifest=JSON.parse(await readFile(join(project,".mytools","manifesto.json"),"utf8"));
    assert.deepEqual(manifest.results[0].sourceIds,["SRC-01"]);
    assert.equal(JSON.parse(await readFile(result.workPlan)).kind,"draftus-work-plan");
    assert.equal(compile(JSON.parse(await readFile(out))).issues.length,1);
  }finally{await rm(root,{recursive:true,force:true});}
});

test("resultado recusa escape por junction e colisão física entre saídas",async t=>{
  const fs=await import("node:fs/promises"),root=await mkdtemp(join(tmpdir(),"draftus-handoff-links-")),outside=await mkdtemp(join(tmpdir(),"draftus-outside-"));
  try{
    const input=join(root,"input.json");await fs.writeFile(input,JSON.stringify(source));
    try{await fs.symlink(outside,join(root,"escape"),process.platform==="win32"?"junction":"dir");await fs.symlink(root,join(root,"alias"),process.platform==="win32"?"junction":"dir");}catch(e){if(["EPERM","ENOTSUP","EACCES"].includes(e.code)){t.skip("Sistema não permite criar links de teste");return;}throw e;}
    const args=["--repo","octocat/agenda","--owner-type","user","--result",join(root,"result.json"),"--project-root",root];
    await assert.rejects(main(["handoff-preview",input,"--out",join(root,"escape","sub","plan.json"),...args]),/fora da pasta real/);
    assert.deepEqual(await fs.readdir(outside),[]);
    await assert.rejects(main(["handoff-preview",input,"--out",join(root,"plan.json"),"--review-out",join(root,"alias","plan.json"),...args]),/colidem/);
    await assert.rejects(fs.stat(join(root,"plan.json")),{code:"ENOENT"});
  }finally{await rm(root,{recursive:true,force:true});await rm(outside,{recursive:true,force:true});}
});
