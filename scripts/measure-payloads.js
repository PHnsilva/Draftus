// Compara representações MCP equivalentes, sem modelo, rede ou GitHub real.
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { dispatch } from "../bin/ghpo-mcp.js";
import { compile, assert } from "../src/core.js";
import { sync, emptyJournal } from "../src/sync.js";
import { FakeGitHub } from "../test/fake-github.js";
import { scenario, serialize } from "./comparison-fixture.js";

const oldTools = JSON.parse(await readFile("docs/evidencias/investigacao-tokens-2026-12-17/schemas-before.json", "utf8"));
const newTools = (await dispatch({ method: "tools/list" }, { initialized: true })).tools;
const sourceTools = (await dispatch({ method: "tools/list" }, { initialized: true, catalog: "source" })).tools;
const results = [];

for (const profile of ["simple", "sprints", "simple-unique"]) for (const count of [5, 20, 50]) {
  const unique = profile === "simple-unique";
  const source = scenario(count, unique ? "simple" : profile);
  if (unique) {
    const examples = [
      ["Importar contatos", "Ler CSV com nomes e telefones", "Rejeitar telefone inválido", "CSV inválido gera erro por linha"],
      ["Cancelar reserva", "Liberar o horário reservado", "Registrar motivo de cancelamento", "Horário volta à disponibilidade"],
      ["Exportar agenda", "Gerar arquivo com eventos do período", "Ordenar eventos por data", "Arquivo contém apenas o período solicitado"],
      ["Revisar acesso", "Limitar edição aos responsáveis", "Verificar perfil do usuário", "Leitor não consegue editar"],
      ["Notificar atraso", "Avisar responsáveis por eventos vencidos", "Agrupar notificações por pessoa", "Cada responsável recebe um resumo"],
    ];
    source.issues.forEach((issue, i) => {
      const [title, objective, task, acceptance] = examples[i % examples.length];
      const context = i < examples.length ? "" : ` para grupo ${Math.floor(i / examples.length) + 1}`;
      Object.assign(issue, { title: title + context, objective: objective + context,
        tasks: [task + context], acceptance: [acceptance + context] });
    });
  }
  const { version, ...base } = structuredClone(source);
  // Regras explicitamente repetidas no cenário sintético. Nenhum conteúdo é inferido.
  const shared = unique ? {} : { tasks: ["Revisar permissões de acesso"], acceptance: ["A revisão está registrada"] };
  const improved = structuredClone(base);
  improved.common = shared;
  improved.issues.forEach((issue) => { delete issue.area; delete issue.labels; });
  improved.common = { ...shared, area: "Agenda", labels: ["exemplo"] };
  if (!unique) improved.templates = { item: {
    title: "Entregar item {{n}} da agenda", objective: "Permitir operação {{n}} da agenda",
    tasks: ["Implementar comportamento do item {{n}}"],
    acceptance: ["Comprovar o resultado do item {{n}}"],
  } };
  if (!unique) improved.issues.forEach((issue, index) => {
    for (const key of ["title", "objective", "tasks", "acceptance"]) delete issue[key];
    issue.template = "item";
    issue.values = { n: String(index + 1) };
  });
  if (profile === "sprints") {
    improved.chains = [improved.issues.map((issue) => issue.key)];
    improved.issues.forEach((issue) => delete issue.dependsOn);
  }
  // A versão anterior recebe os mesmos fatos completos.
  const previous = structuredClone(base);
  previous.common = { area: "Agenda", labels: ["exemplo"] };
  previous.issues.forEach((issue) => {
    delete issue.area;
    delete issue.labels;
    issue.tasks = [...(shared.tasks ?? []), ...issue.tasks];
    issue.acceptance = [...(shared.acceptance ?? []), ...issue.acceptance];
  });
  const routes = {};
  let reference, sourceText;
  for (const route of ["previous", "compact", "source"]) {
    const root = await mkdtemp(join(tmpdir(), "draftus-payload-"));
    try {
      const api = new FakeGitHub(compile(source));
      let journal;
      const run = async (args) => {
        const plan = compile(JSON.parse(await readFile(args[1], "utf8")));
        journal ??= emptyJournal(plan, "octocat");
        const r = await sync(plan, api, { account: "octocat", apply: true, journal,
          save: async (j) => { journal = structuredClone(j); } });
        // Mesmo formato de organize sem --full, incluindo URLs e journal.
        return { ...r, operations: undefined, journal: "C:/workspace/.draftus/plans/agenda.json.journal.json" };
      };
      const context = { root: resolve(root), initialized: true, run, catalog: route === "source" ? "source" : "full" };
      const common = { planId: "agenda", account: "octocat", apply: true,
        ...(route !== "previous" ? { response: "compact" } : {}) };
      let initial = route === "compact" ? improved : previous;
      if (route === "source") {
        const lines = ["# Backlog sintético"];
        for (const issue of previous.issues) {
          lines.push(`## ${issue.key} | ${issue.title}`, "### Objetivo", issue.objective,
            "### Planejamento");
          for (const key of ["kind", "impact", "effort", "area", "sprint", "labels", "dependsOn"]) {
            const value = issue[key] ?? previous.common[key];
            if (value?.length || typeof value === "string")
              lines.push(`- ${key}: ${Array.isArray(value) ? value.join(", ") : value}`);
          }
          for (const [section, key] of [["Tarefas", "tasks"], ["Aceite", "acceptance"]])
            lines.push(`### ${section}`, ...issue[key].map((v) => `- ${v}`));
        }
        sourceText = lines.join("\n");
        await writeFile(join(root, "backlog.md"), sourceText);
        initial = { namespace: previous.namespace, target: previous.target, profile: previous.profile,
          dependencies: previous.dependencies, ...(previous.sprints ? { sprints: previous.sprints } : {}), sourcePath: "backlog.md" };
      }
      const calls = [
        { ...common, plan: initial },
        { ...common, changes: { issues: [{ key: "t1", title: "Revisar o primeiro item da agenda" }, { key: "t2", impact: "low" }] } },
        common,
      ];
      const exchanges = [], states = [];
      for (const args of calls) {
        const result = await dispatch({ method: "tools/call", params: { name: "project_organize", arguments: args } }, context);
        exchanges.push({ call: { name: "project_organize", arguments: args }, result });
        states.push(serialize(api));
        // serialize retorna referências vivas. A cópia mantém o estado desta fase.
        states[states.length - 1] = structuredClone(states.at(-1));
      }
      if (route === "previous") reference = states;
      else assert(JSON.stringify(states) === JSON.stringify(reference), "Estados das rotas divergentes.");
      routes[route] = exchanges;
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
  results.push({ profile, count, ...routes, sourceText });
}
process.stdout.write(JSON.stringify({ schemas: { previous: oldTools, compact: newTools, source: sourceTools,
  previous_organize: oldTools.filter((t) => t.name === "project_organize"),
  compact_organize: newTools.filter((t) => t.name === "project_organize") }, results }));
