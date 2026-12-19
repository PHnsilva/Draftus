// Publica somente evidências sintéticas selecionadas; eventos completos ficam em work.
import {readFile,writeFile,mkdir,copyFile,readdir} from "node:fs/promises";
import {join,resolve} from "node:path";
import {assert} from "../src/core.js";
const [input,name,note=""]=process.argv.slice(2);
assert(input&&/^[a-z0-9-]+$/.test(name??""),"Informe diretório de origem e nome da série.");
const source=resolve(input),root=resolve("docs/evidencias/catalogo-medido-2026-12-19"),out=join(root,name);
await mkdir(join(out,"sources"),{recursive:true});
const clean=(value,caseRoot=source)=>{
  if(Array.isArray(value))return value.map(v=>clean(v,caseRoot));
  if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,clean(v,caseRoot)]));
  if(typeof value==="string")for(const prefix of [caseRoot,source])for(const p of [prefix,JSON.stringify(prefix).slice(1,-1),prefix.replaceAll("\\","/")])value=value.split(p).join("<case>");
  return value;
};
const read=async p=>JSON.parse(await readFile(p,"utf8"));
for(const file of ["protocol.json","results.json","summary.json","stopped.json"]){
  try{await writeFile(join(out,file),JSON.stringify(clean(await read(join(source,file))),null,2));}catch(e){if(e.code!=="ENOENT")throw e;}
}
for(const file of await readdir(join(source,"sources")))await copyFile(join(source,"sources",file),join(out,"sources",file));
const rows=await read(join(source,"results.json"));
for(const row of rows){
  const part=row.feature+"-"+row.route,caseRoot=join(source,part),target=join(out,part);await mkdir(target,{recursive:true});
  for(const file of ["before.json","after.json","input.json","result.json","config.json","plan.json","usage.json","tool-calls.json","valid.json","verification-attempts.json","observed-pending.json","assistant-messages.json"])
    try{await writeFile(join(target,file),JSON.stringify(clean(await read(join(caseRoot,file)),caseRoot),null,2));}catch(e){if(e.code!=="ENOENT")throw e;}
  for(const file of ["prompt.txt","backlog.md"])
    try{await writeFile(join(target,file),clean(await readFile(join(caseRoot,file),"utf8"),caseRoot));}catch(e){if(e.code!=="ENOENT")throw e;}
}
let manifest={series:[]};try{manifest=await read(join(root,"manifest.json"));}catch(e){if(e.code!=="ENOENT")throw e;}
manifest.series=manifest.series.filter(s=>s.name!==name);manifest.series.push({name,note});
await writeFile(join(root,"manifest.json"),JSON.stringify(manifest,null,2));
console.log(JSON.stringify({series:name,samples:rows.length,totalTokens:rows.reduce((n,r)=>n+(r.tokens??0),0)}));
