import {join,resolve,relative,isAbsolute} from "node:path";
import {readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {main} from "../bin/ghpo.js";
import {dispatch} from "../bin/ghpo-mcp.js";
import {compile,assert} from "../src/core.js";
import {sync} from "../src/sync.js";
import {summarizeFlow} from "../src/metrics.js";
import {readJson,writeJson} from "../src/files.js";
import {serialize} from "./comparison-fixture.js";
import {catalogueFixture,verifyCatalogue} from "./catalogue-fixture.js";

export async function catalogueSession(root,feature) {
  root=resolve(root);const f=await catalogueFixture(feature);
  const within=name=>{const p=resolve(root,name),r=relative(root,p);assert(r&&!r.startsWith("..")&&!isAbsolute(r),"Arquivo fora do caso sintético.");return p;};
  if(feature!=="init")await writeJson(within("config.json"),f.desired);
  if(feature==="add")await writeJson(within("config.json"),f.initial);
  if(feature==="show")await writeJson(within("plan.json"),compile(f.desired));
  if(f.source)await writeFile(within("backlog.md"),f.source);
  const run=async args=>{
    if(args[0]==="plan")return main(args);
    const config=await readJson(args[1]);
    if(args[0]==="metrics")return summarizeFlow(f.flowData,compile(config).flow,f.now);
    return sync(compile(config),f.api,{account:"octocat",apply:args.includes("--yes"),journal:f.journal,adoptExisting:args.includes("--adopt-existing")});
  };
  let result;
  const product=async(name,args)=>{
    if(name==="draftus_cli") {
      assert(["init","add","show","options","help"].includes(args.args[0]),"CLI de teste aceita somente comandos locais do catálogo.");
      const actual=[...args.args];if(!["options","help"].includes(actual[0]))actual[1]=within(actual[1]);
      result=actual[0]==="help"?execFileSync(process.execPath,[fileURLToPath(new URL("../bin/ghpo.js",import.meta.url)),"--help"],{encoding:"utf8",windowsHide:true}):await main(actual);return result;
    }
    const response=await dispatch({method:"tools/call",params:{name,arguments:args}},{root,initialized:true,run});
    result=JSON.parse(response.content[0].text);return result;
  };
  const defaultCall=()=>{
    if(feature==="options"||feature==="help")return ["draftus_cli",{args:[feature]}];
    if(feature==="init")return ["draftus_cli",{args:["init","config.json","--repo","octocat/agenda","--owner-type","user","--profile","simple"]}];
    if(feature==="add")return ["draftus_cli",{args:["add","config.json","--key","nova","--title","Registrar evento","--accept","Persistir registro"]}];
    if(feature==="show")return ["draftus_cli",{args:["show","plan.json"]}];
    if(feature==="plan")return ["project_plan",{configPath:"config.json",outputPath:"plan.json"}];
    if(feature==="metrics")return ["project_metrics",{account:"octocat",configPath:"config.json"}];
    const base={account:"octocat",apply:feature!=="preview",response:"compact"};
    if(feature==="markdown") {const {version,issues,...settings}=f.desired;return ["project_organize",{...base,planId:"agenda",plan:{...settings,sourcePath:"backlog.md"}}];}
    if(feature==="templates")return ["project_organize",{...base,planId:"agenda",plan:f.compact}];
    return ["project_organize",{...base,configPath:"config.json",...(feature==="adoption"?{adoptExisting:true}:{})}];
  };
  // Controle de propósito geral: APIs sintéticas e arquivos do caso, sem acesso ao
  // compilador, renderizador, presets ou funções de organização do produto.
  // O código usado nos testes é local e controlado; não é um recurso de produção.
  const api={snapshot:()=>structuredClone(serialize(f.api)),history:()=>structuredClone(f.flowData)};
  for(const name of ["createProject","createField","updateField","createView","addItem","setValue","clearValue"])
    api[name]=(...args)=>f.api[name](...args);
  api.request=(...args)=>f.api.transport.request(...args);
  const files={read:name=>readJson(within(name)),write:(name,value)=>writeJson(within(name),value),text:name=>readFile(within(name),"utf8")};
  const hash=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
  const control=async code=>{
    assert(typeof code==="string"&&code.length<100000,"Código de teste inválido.");
    const AsyncFunction=Object.getPrototypeOf(async()=>{}).constructor;
    result=await new AsyncFunction("api","files","facts","hash",'"use strict";\n'+code)(api,files,{config:structuredClone(f.desired),now:f.now},hash);
    return result;
  };
  const finish=async()=>{
    const after=structuredClone(serialize(f.api)),files={};
    for(const key of ["config","plan"])try{files[key]=await readJson(within(key+".json"));}catch(e){if(e.code!=="ENOENT")throw e;}
    verifyCatalogue(f,after,result,files);return {after,result,files};
  };
  return {fixture:f,product,control,defaultCall,finish};
}
