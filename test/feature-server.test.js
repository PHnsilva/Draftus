import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { featureFixture, verifyFeature } from "../scripts/feature-fixture.js";

for (const feature of ["link", "field", "dependency", "view"]) test(`contratos MCP de ${feature} produzem estados corretos nas duas rotas`, async () => {
  const { api, input } = await featureFixture(feature), issues = api.state.repos["octocat/agenda"].issues;
  let ops;
  if (feature === "link") ops = issues.map(i => ({ method: "addItem", contentId: i.node_id }));
  if (feature === "field") ops = api.itemList.flatMap(item => [["Priority","High"],["Tamanho","S"]].map(([name,value]) => {
    const f = api.state.fields.find(f => f.name === name);
    return { method: "setValue", itemId: item.id, fieldId: f.id, value: { singleSelectOptionId: f.options.find(o => o.name === value).id } };
  }));
  if (feature === "dependency") ops = issues.slice(1).map((i,n) => ({ method: "request", path: `/repos/octocat/agenda/issues/${i.number}/dependencies/blocked_by`, body: { issue_id: issues[n].id } }));
  if (feature === "view") ops = [{name:"Backlog",layout:"TABLE_LAYOUT"},{name:"Kanban",layout:"BOARD_LAYOUT",filter:"is:open",columns:"Status"}].map(view => ({method:"createView",view:{...view,visible:["Title","Status","Labels","Priority","Tamanho"]}}));
  for (const route of ["manual", "tool"]) {
    const root = await mkdtemp(join(tmpdir(), "draftus-feature-"));
    const child = spawn(process.execPath, [resolve("scripts/feature-mcp.js"), root, route, feature], { windowsHide:true,stdio:["pipe","pipe","pipe"] });
    child.stderr.resume(); const lines = createInterface({input:child.stdout})[Symbol.asyncIterator]();
    try {
      const args = route === "manual" ? {operations:ops} : {account:"octocat",apply:true,target:input.target,
        ...(feature==="view"?{views:input.views}:feature==="dependency"?{issues:input.issues}:{numbers:input.issues.map(i=>i.number),...(feature==="field"?{values:{Priority:"High",Tamanho:"S"}}:{})})};
      child.stdin.write(JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:route==="tool"?"project_reconcile":"github_batch",arguments:args}})+"\n");
      const result=JSON.parse((await lines.next()).value);assert.ok(!result.error&&!result.result.isError,JSON.stringify(result));
      const read=async f=>JSON.parse(await readFile(join(root,f),"utf8"));
      await verifyFeature(feature,await read("input.json"),await read("before.json"),await read("after.json"));
    } finally {child.stdin.end();await lines.return();await new Promise(ok=>child.exitCode!==null?ok():child.once("close",ok));await rm(root,{recursive:true,force:true});}
  }
});
