// Integração sintética; ambas as rotas partem do mesmo estado. Sem rede/credenciais.
import { createInterface } from "node:readline";
import { readFile, writeFile, appendFile } from "node:fs/promises";
import { join } from "node:path";
import { dispatch } from "../bin/ghpo-mcp.js";
import { compile, assert } from "../src/core.js";
import { sync } from "../src/sync.js";
import { compactPlanLocation } from "../src/compact-plan.js";
import { readJson, writeJson } from "../src/files.js";
import { serialize } from "./comparison-fixture.js";
import { operationFixture } from "./operation-fixture.js";
const [root,route,feature] = process.argv.slice(2);
const {api,initial,desired,journal,before} = await operationFixture(feature);
await writeJson(join(root,"before.json"),before);
await writeJson(join(root,"input.json"),desired);
const path = compactPlanLocation(root,"agenda");
if(feature !== "creation") await writeJson(path,initial);
await writeJson(path+".journal.json",journal);
const run = async args => {
  const config=await readJson(args[1]), j=await readJson(path+".journal.json");
  return sync(compile(config),api,{account:"octocat",apply:args.includes("--yes"),journal:j,
    save: value=>writeJson(path+".journal.json",value)});
};
const manual = {name:"github_batch",description:"Lote de operações explícitas. createIssue recebe key,title,body,type,labels e fields (nome:valor); cria issue e cartão nativo com campos declarados. editIssue recebe number e labels, milestone ou title/body. createMilestone recebe spec. milestone pode referenciar o título recém-criado. Não gera conteúdo, recomendações ou configuração.",
  inputSchema:{type:"object",properties:{operations:{type:"array",items:{type:"object",properties:{
    method:{type:"string",enum:["createIssue","editIssue","createMilestone","setValue"]},key:{type:"string"},number:{type:"integer"},
    title:{type:"string"},body:{type:"string"},type:{type:"string"},labels:{type:"array",items:{type:"string"}},
    fields:{type:"object",additionalProperties:{type:"string"}},milestone:{type:"string"},field:{type:"string"},value:{type:"string"},
    spec:{type:"object",properties:{title:{type:"string"},description:{type:"string"},dueOn:{type:"string"}},required:["title"]}
  },required:["method"],additionalProperties:false}}},required:["operations"],additionalProperties:false},
  annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}};
const writer={name:"write_config",description:"Grava config JSON completo em desired.json dentro da simulação. Não expande fatos nem aplica ações. Em seguida use project_organize com configPath desired.json.",inputSchema:{type:"object",properties:{config:{type:"object"}},required:["config"],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}};
async function setValue(issue,name,value) {
  const field=api.state.fields.find(f=>f.name===name),item=api.itemList.find(i=>i.content.id===issue.node_id);
  assert(field&&item,"Campo ou cartão ausente.");
  const iteration=field.dataType==="ITERATION", option=(iteration?field.configuration.iterations:field.options).find(o=>(o.name??o.title)===value);
  assert(option,"Opção ausente.");
  await api.setValue(api.state.project.id,item.id,field.id,iteration?{iterationId:option.id}:{singleSelectOptionId:option.id});
}
async function execute(ops) {
  const repo="octocat/agenda", state=api.state.repos[repo];
  for(const op of ops) {
    if(op.method==="createMilestone") {await api.createMilestone(repo,op.spec);continue;}
    if(op.method==="createIssue") {
      assert([op.title,op.body,op.type].every(v=>typeof v==="string")&&Array.isArray(op.labels),"Conteúdo completo obrigatório.");
      for(const name of op.labels) if(!state.labels.some(l=>l.name===name)) await api.transport.request("POST",`/repos/${repo}/labels`,{name});
      const issue=await api.transport.request("POST",`/repos/${repo}/issues`,{title:op.title,body:op.body,type:op.type,labels:op.labels});
      await api.addItem(api.state.project.id,issue.node_id);
      for(const [name,value] of Object.entries(op.fields??{})) await setValue(issue,name,value);
      continue;
    }
    const issue=state.issues.find(i=>i.number===op.number);assert(issue,"Issue ausente.");
    if(op.method==="setValue") {await setValue(issue,op.field,op.value);continue;}
    assert(op.method==="editIssue","Operação inválida.");
    if(op.labels) for(const name of op.labels) if(!state.labels.some(l=>l.name===name)) await api.transport.request("POST",`/repos/${repo}/labels`,{name});
    const patch={labels:op.labels??issue.labels.map(l=>l.name)};
    for(const k of ["title","body"]) if(op[k]!==undefined) patch[k]=op[k];
    if(op.milestone!==undefined) {const m=state.milestones.find(m=>m.title===op.milestone);assert(m,"Milestone ausente.");patch.milestone=m.number;}
    await api.transport.request("PATCH",`/repos/${repo}/issues/${issue.number}`,patch);
  }
  return {content:[{type:"text",text:JSON.stringify({actions:ops.length})}]};
}
for await (const line of createInterface({input:process.stdin})) {
  let m;
  try {
    m=JSON.parse(line);if(!("id" in m))continue;
    let result;
    if(m.method==="initialize") result={protocolVersion:m.params?.protocolVersion??"2025-06-18",capabilities:{tools:{}},serverInfo:{name:"draftus-operation-test",version:"1.0.0"}};
    else if(m.method==="ping")result={};
    else if(m.method==="tools/list") {
      const all=(await dispatch({method:"tools/list"},{initialized:true})).tools;
      result={tools:route==="manual"?[manual]:[...all.filter(t=>t.name==="project_organize").map(t=>({...t,annotations:{...t.annotations,openWorldHint:false}})),...(feature==="milestones"?[writer]:[])]};
    } else {
      assert(m.method==="tools/call","Método inválido.");
      if(route==="manual") {assert(m.params.name==="github_batch","Ferramenta inválida.");result=await execute(m.params.arguments.operations);}
      else if(m.params.name==="write_config"&&feature==="milestones") {await writeJson(join(root,"desired.json"),m.params.arguments.config);result={content:[{type:"text",text:"desired.json gravado"}]};}
      else result=await dispatch(m,{root,initialized:true,run});
      await writeJson(join(root,"after.json"),serialize(api));
      await appendFile(join(root,"calls.jsonl"),JSON.stringify(m.params)+"\n");
    }
    process.stdout.write(JSON.stringify({jsonrpc:"2.0",id:m.id,result})+"\n");
  } catch(e) {process.stdout.write(JSON.stringify({jsonrpc:"2.0",id:m?.id??null,result:{isError:true,content:[{type:"text",text:e.message}]}})+"\n");}
}
