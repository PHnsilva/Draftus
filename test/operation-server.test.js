import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {compile,renderIssue} from "../src/core.js";
import {operations,operationFixture,verifyOperation} from "../scripts/operation-fixture.js";

for(const feature of operations) test(`benchmark de ${feature}: ambas as rotas e verificação de qualidade`,async()=>{
  const {api,initial,desired}=await operationFixture(feature),plan=compile(desired),issues=api.state.repos["octocat/agenda"].issues;
  const ops=feature==="creation"?plan.issues.map(i=>({method:"createIssue",key:i.key,...renderIssue(plan,i),type:i.type,labels:i.labels,fields:{Status:"Backlog",Priority:i.priority,Tamanho:i.size,Funcionalidade:i.area}})):
    feature==="labels"?issues.map(i=>({method:"editIssue",number:i.number,labels:["exemplo","triagem"]})):
    feature==="milestones"?[{method:"createMilestone",spec:desired.milestones[0]},...issues.map(i=>({method:"editIssue",number:i.number,milestone:"Entrega inicial"}))]:
    issues.flatMap((i,n)=>[{method:"editIssue",number:i.number,...renderIssue(plan,plan.issues[n])},{method:"setValue",number:i.number,field:"Sprint",value:"S2"}]);
  for(const mode of ["manual","tool",...(feature==="milestones"?["inline"]:[])]){
    const route=mode==="manual"?"manual":"tool";
    const root=await mkdtemp(join(tmpdir(),"draftus-operation-")),child=spawn(process.execPath,[resolve("scripts/operation-mcp.js"),root,route,feature],{windowsHide:true,stdio:["pipe","pipe","pipe"]});
    child.stderr.resume();const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();let id=0;
    const call=async(name,args)=>{child.stdin.write(JSON.stringify({jsonrpc:"2.0",id:++id,method:"tools/call",params:{name,arguments:args}})+"\n");const r=JSON.parse((await lines.next()).value);assert.ok(!r.error&&!r.result.isError,JSON.stringify(r));};
    try{
      if(route==="manual")await call("github_batch",{operations:ops});
      else if(feature==="milestones"&&mode==="inline") await call("project_organize",{account:"octocat",planId:"agenda",apply:true,response:"compact",changes:{milestones:desired.milestones,issues:desired.issues.map(i=>({key:i.key,milestone:i.milestone}))}});
      else if(feature==="milestones") {await call("write_config",{config:desired});await call("project_organize",{account:"octocat",configPath:"desired.json",apply:true,response:"compact"});}
      else await call("project_organize",{account:"octocat",planId:"agenda",apply:true,response:"compact",...(feature==="creation"?{plan:desired}:{changes:{issues:desired.issues.map(i=>({key:i.key,...(feature==="labels"?{labels:i.labels}:{sprint:i.sprint})}))}})});
      const read=async f=>JSON.parse(await readFile(join(root,f),"utf8"));
      const before=await read("before.json"),after=await read("after.json");
      assert.ok(verifyOperation(feature,desired,before,after));
      const damaged=structuredClone(after);damaged.itemList.pop();assert.throws(()=>verifyOperation(feature,desired,before,damaged));
      const lost=structuredClone(after);lost.state.repos["octocat/agenda"].issues[0].body="perdido";assert.throws(()=>verifyOperation(feature,desired,before,lost));
      const dup=structuredClone(after);dup.state.repos["octocat/agenda"].issues.push(dup.state.repos["octocat/agenda"].issues[0]);assert.throws(()=>verifyOperation(feature,desired,before,dup));
    }finally{child.stdin.end();await lines.return();await new Promise(ok=>child.exitCode!==null?ok():child.once("close",ok));await rm(root,{recursive:true,force:true});}
  }
});
