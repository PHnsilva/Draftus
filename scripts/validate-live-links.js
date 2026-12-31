// Prova real descartável, no alvo explicitamente autorizado nesta sessão.
import { mkdtemp, writeFile, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { GitHub, Transport } from "../src/github.js";
import { dispatch } from "../bin/ghpo-mcp.js";
import { compile, assert } from "../src/core.js";
assert(process.argv.includes("--run"), "Exige --run e autorização para o alvo de teste.");
// Mesmo repositório autorizado como base-de-projetos, renomeado no GitHub.
const repo = "PHnsilva/Triangulum", account = "PHnsilva";
const api = new GitHub(new Transport());
assert((await api.transport.request("GET", "/user")).login === account, "Conta incorreta.");
const root = await mkdtemp(resolve("work/live-links-")), namespace = "draftus-links-" + Date.now();
const created = [], result = { namespace, checks: [], cleanup: [] };
let project;
try {
  const seed = await api.transport.request("POST", `/repos/${repo}/issues`, {
    title: `[TESTE ${namespace}] Issue original`, body: "Conteúdo original preservado.",
  }); created.push(seed);
  await api.transport.request("PATCH", `/repos/${repo}/issues/${seed.number}`, { state: "closed" });
  const plan = { namespace, target: { owner: account, ownerType: "user", repositories: [repo], projectTitle: "Draftus teste descartável " + namespace },
    profile: "simple", dependencies: true, views: ["Backlog"], issues: [
      { key: "original", title: seed.title, number: seed.number, preserveContent: true },
      { key: "nova", title: `[TESTE ${namespace}] Segunda entrega`, kind: "task", impact: "high", effort: "small",
        tasks: ["Verificar vínculo"], acceptance: ["Issue nativa associada ao Project"], dependsOn: ["original"] },
    ] };
  const call = (extra) => dispatch({ method: "tools/call", params: { name: "project_organize",
    arguments: { planId: "live", account, apply: true, adoptExisting: true, ...extra } } }, { root, initialized: true });
  const first = (await call({ plan })).structuredContent;
  result.first = { actions: first.actions, pending: first.pending, project: first.project };
  const state = await api.snapshot(compile({ version: 1, ...plan }), account);
  project = state.project;
  const found = state.repos[repo].issues.filter(i => i.body?.includes(`<!-- ghpo:${namespace}:`));
  for (const issue of found) if (issue.node_id !== seed.node_id) created.push(issue);
  assert(found.length === 2, "Quantidade de issues incorreta.");
  const original = found.find(i => i.number === seed.number);
  assert(original?.state === "closed" && original.body.includes("Conteúdo original preservado."), "Estado/conteúdo original divergente.");
  const items = await api.items(project.id);
  assert(items.length === 2 && new Set(items.map(i => i.content?.id)).size === 2 &&
    items.some(i => i.content?.id === seed.node_id), "Vínculos nativos divergentes.");
  const nova = found.find(i => i.number !== seed.number);
  const deps = await api.transport.pages(`/repos/${repo}/issues/${nova.number}/dependencies/blocked_by`);
  assert(deps.length === 1 && deps[0].id === seed.id, "Dependência não vinculada à issue original.");
  const second = (await call({})).structuredContent;
  assert(second.actions === 0, "Reexecução realizou mutações.");
  result.checks.push("duas issues nativas", "adoção pelo número sem duplicação", "conteúdo e fechamento preservados",
    "dois vínculos nativos com o Project", "dependência nativa com original", "reexecução sem mutações");
  result.secondActions = second.actions;
} finally {
  // Se a aplicação falhar após criar o Project, recuperar apenas o alvo pelo namespace.
  if (!project) {
    const data = await api.transport.graphql(`query($login:String!){user(login:$login){projectsV2(first:100){nodes{id title readme}}}}`, { login: account });
    project = data.user.projectsV2.nodes.find(p => p.readme?.includes(`<!-- ghpo-project:${namespace} -->`));
  }
  const all = await api.transport.pages(`/repos/${repo}/issues?state=all`);
  for (const issue of all.filter(i => created.some(c => c.node_id === i.node_id) || i.body?.includes(`<!-- ghpo:${namespace}:`))) {
    await api.mutate("deleteIssue", { issueId: issue.node_id }, "DeleteIssueInput", "clientMutationId");
    result.cleanup.push(`issue:${issue.number}`);
  }
  if (project) {
    assert(project.title?.includes(namespace), "Project de limpeza diverge do teste.");
    await api.mutate("deleteProjectV2", { projectId: project.id }, "DeleteProjectV2Input", "clientMutationId");
    result.cleanup.push("project");
  }
  await writeFile(join(root, "result.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ root, ...result }));
}
