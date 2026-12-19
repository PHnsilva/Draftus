import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {mkdtemp,rm,readFile} from "node:fs/promises";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {catalogueSession} from "../scripts/catalogue-session.js";
import {catalogue} from "../scripts/catalogue-fixture.js";

for(const feature of Object.keys(catalogue))test(`MCP de medição de ${feature}: contrato e resultado do produto`,async()=>{
  const root=await mkdtemp(join(tmpdir(),"draftus-catalogue-server-"));
  const preparation=await mkdtemp(join(tmpdir(),"draftus-catalogue-args-"));
  const s=await catalogueSession(preparation,feature),[name,args]=s.defaultCall();
  const child=spawn(process.execPath,[resolve("scripts/catalogue-mcp.js"),root,"tool",feature],{windowsHide:true,stdio:["pipe","pipe","pipe"]});child.stderr.resume();
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();let id=0;
  const call=async(method,params)=>{child.stdin.write(JSON.stringify({jsonrpc:"2.0",id:++id,method,params})+"\n");return JSON.parse((await lines.next()).value);};
  try{
    const list=await call("tools/list",{});assert.deepEqual(list.result.tools.map(t=>t.name),[name]);
    const response=await call("tools/call",{name,arguments:args});assert.ok(!response.error&&!response.result.isError,JSON.stringify(response));
    assert.equal(JSON.parse(await readFile(join(root,"valid.json"),"utf8")),true);
  }finally{child.stdin.end();await lines.return();await new Promise(ok=>child.exitCode!==null?ok():child.once("close",ok));await rm(root,{recursive:true,force:true});await rm(preparation,{recursive:true,force:true});}
});
