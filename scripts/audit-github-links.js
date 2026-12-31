// Auditoria somente leitura. Dados pessoais ficam em work/, fora do Git.
import { writeFile, mkdir } from "node:fs/promises";
import { GitHub, Transport } from "../src/github.js";
const api = new GitHub(new Transport()), t = api.transport;
const viewer = await t.request("GET", "/user");
const repos = await t.pages("/user/repos?affiliation=owner&sort=updated");
const projects = []; let after = null;
do {
  const d = await t.graphql(`query($after:String){viewer{projectsV2(first:100,after:$after){nodes{id number title url repositories(first:100){nodes{nameWithOwner}pageInfo{hasNextPage}}}pageInfo{hasNextPage endCursor}}}}`, { after });
  projects.push(...d.viewer.projectsV2.nodes); const page = d.viewer.projectsV2.pageInfo; after = page.hasNextPage ? page.endCursor : null;
} while(after);
const report = { account: viewer.login, repositories: [], projects: [], limits: [] };
for (const repo of repos.filter(r => !r.archived && !r.disabled)) {
  const issues = (await t.pages(`/repos/${repo.full_name}/issues?state=all`)).filter(i => !i.pull_request);
  report.repositories.push({ repo: repo.full_name, issues: issues.map(i => ({ number: i.number, title: i.title, nodeId: i.node_id, state: i.state, url: i.html_url })) });
}
for (const project of projects) {
  let cursor = null; const items = [];
  do {
    const d = await t.graphql(`query($id:ID!,$after:String){node(id:$id){... on ProjectV2{items(first:100,after:$after){nodes{id type fieldValueByName(name:"Status"){... on ProjectV2ItemFieldSingleSelectValue{name}} content{... on Issue{id number title state url repository{nameWithOwner}} ... on DraftIssue{title}}}pageInfo{hasNextPage endCursor}}}}}`, { id: project.id, after: cursor });
    items.push(...d.node.items.nodes); const p = d.node.items.pageInfo; cursor = p.hasNextPage ? p.endCursor : null;
  } while(cursor);
  if(project.repositories.pageInfo.hasNextPage) report.limits.push(`Lista de repositórios truncada no Project ${project.number}`);
  report.projects.push({ ...project, items });
}
const allItems = report.projects.flatMap(p => p.items.map(i => ({ ...i, project: p.number })));
const linked = new Set(allItems.filter(i => i.type === "ISSUE").map(i => i.content?.id));
report.unlinked = report.repositories.flatMap(r => r.issues.filter(i => !linked.has(i.nodeId)).map(i => ({repo:r.repo,...i})));
report.duplicates = report.projects.flatMap(p => p.items.filter((i,n,a) => i.type === "ISSUE" && a.findIndex(j => j.content?.id === i.content?.id) !== n).map(i => ({project:p.number,item:i.id,issue:i.content?.url})));
report.drafts = allItems.filter(i => i.type === "DRAFT_ISSUE").map(i => ({project:i.project,id:i.id,title:i.content?.title}));
const normalize = (s) => s.replace(/^(?:\[(?:S\d+|P\d+|P|S|M|L|XL)\]\s*)+/i, "").trim().normalize("NFKC").toLocaleLowerCase();
report.possibleDuplicateIssues = report.repositories.flatMap(r => {
  const groups = new Map();
  for (const i of r.issues) { const k = normalize(i.title); groups.set(k, [...(groups.get(k) ?? []), i]); }
  return [...groups.values()].filter(g => g.length > 1).map(issues => ({repo:r.repo,issues}));
});
report.statusDifferences = allItems.filter(i => i.type === "ISSUE" && ((i.content?.state === "OPEN" && ["Done","Concluído","Concluída"].includes(i.fieldValueByName?.name)) ||
  (i.content?.state === "CLOSED" && ["Backlog","Todo","Ready","In progress"].includes(i.fieldValueByName?.name))))
  .map(i => ({project:i.project,issue:i.content.url,state:i.content.state,status:i.fieldValueByName.name}));
report.limits.push("Ausência de vínculo considera os Projects pessoais acessíveis. Projetos de organizações e itens apagados ou inacessíveis não estão cobertos. Diferença de Status não prova duplicação. Nomes localizados de Status exigem configuração.");
await mkdir("work",{recursive:true}); await writeFile("work/github-link-audit.json",JSON.stringify(report,null,2));
console.log(JSON.stringify({account:report.account,repositories:report.repositories.length,projects:report.projects.length,
  issues:report.repositories.reduce((s,r)=>s+r.issues.length,0),unlinked:report.unlinked.length,drafts:report.drafts.length,
  duplicates:report.duplicates.length,possibleDuplicateIssues:report.possibleDuplicateIssues.length,statusDifferences:report.statusDifferences.length,report:"work/github-link-audit.json"}));
