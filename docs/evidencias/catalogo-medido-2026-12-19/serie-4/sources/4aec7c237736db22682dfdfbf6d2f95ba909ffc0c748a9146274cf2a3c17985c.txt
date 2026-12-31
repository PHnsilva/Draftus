import { compile, assert } from "../src/core.js";
import { sync } from "../src/sync.js";
import { FakeGitHub } from "../test/fake-github.js";

export function scenario(count, profile) {
  return {
    version: 1,
    namespace: `comparison-${profile}-${count}`,
    target: {
      owner: "octocat",
      ownerType: "user",
      repositories: ["octocat/agenda"],
    },
    profile,
    dependencies: profile === "sprints",
    areas: ["Agenda"],
    ...(profile === "sprints"
      ? { sprints: { start: "2026-12-07", days: 14, count: 2 } }
      : {}),
    issues: Array.from({ length: count }, (_, n) => ({
      key: `t${n + 1}`,
      title: `Entregar item ${n + 1} da agenda`,
      objective: `Permitir operação ${n + 1} da agenda`,
      kind: n % 3 ? "feature" : "task",
      impact: n % 2 ? "normal" : "high",
      effort: n % 2 ? "medium" : "small",
      area: "Agenda",
      ...(profile === "sprints" ? { sprint: n < count / 2 ? "S1" : "S2" } : {}),
      tasks: [`Implementar comportamento do item ${n + 1}`],
      acceptance: [`Comprovar o resultado do item ${n + 1}`],
      labels: ["exemplo"],
      ...(n && profile === "sprints" ? { dependsOn: [`t${n}`] } : {}),
    })),
  };
}
export function serialize(api) {
  return {
    n: api.n,
    state: api.state,
    itemList: api.itemList,
    deps: [...api.deps],
    writes: api.writes,
  };
}
export function fixture(config, saved) {
  const api = new FakeGitHub(compile(config));
  if (saved) Object.assign(api, saved, { deps: new Map(saved.deps) });
  return api;
}

// Importador genérico: recebe conteúdo já expandido, sem regras de metodologia,
// recomendações, renderização de Markdown ou acesso ao compilador do produto.
// Resolve IDs/referências e permite batch, dando essa conveniência à rota manual.
export async function importPayload(payload, api, config) {
  assert(
    Array.isArray(payload.fields) &&
      Array.isArray(payload.views) &&
      Array.isArray(payload.issues),
    "Payload exige fields, views e issues.",
  );
  for (const view of payload.views) {
    assert(
      typeof view.name === "string" &&
        ["TABLE_LAYOUT", "BOARD_LAYOUT", "ROADMAP_LAYOUT"].includes(
          view.layout,
        ),
      "View exige name e layout válido.",
    );
    for (const k of ["group", "columns"])
      assert(
        view[k] === undefined || typeof view[k] === "string",
        `View ${view.name}: ${k} deve ser nome de campo em string.`,
      );
  }
  const repo = config.target.repositories[0];
  let p = api.state.project;
  if (!p) p = await api.createProject();
  for (const field of payload.fields) {
    let f = api.state.fields.find((v) => v.name === field.name);
    if (!f) await api.createField(p.id, field);
    else if (field.options && field.options.some((name) =>
      !f.options?.some((option) => option.name === name)))
      await api.updateField(f, field);
  }
  const resolved = {};
  for (const i of payload.issues) {
    assert(
      typeof i.key === "string" &&
        typeof i.body === "string" &&
        typeof i.title === "string",
      "Conteúdo obrigatório.",
    );
    for (const name of i.labels ?? [])
      if (!api.state.repos[repo].labels.some((l) => l.name === name))
        await api.transport.request("POST", `/repos/${repo}/labels`, { name });
    const found = api.state.repos[repo].issues.find((v) =>
      v.body?.includes(`<!-- ghpo:${config.namespace}:${i.key} -->`),
    );
    const known = Object.fromEntries(api.state.repos[repo].issues.flatMap((issue) => {
      const prefix = `<!-- ghpo:${config.namespace}:`;
      const key = issue.body?.match(/<!-- ghpo:[\w-]+:([\w-]+) -->/)?.[1];
      return key && issue.body.includes(prefix) ? [[key, issue.html_url]] : [];
    }));
    const body = i.body.replace(/@([a-zA-Z][\w-]*)/g, (tag, key) => known[key] ?? tag);
    const content = {
      title: i.title,
      body,
      type: i.type,
      labels: i.labels ?? [],
    };
    let current = found;
    if (!current)
      current = await api.transport.request(
        "POST",
        `/repos/${repo}/issues`,
        content,
      );
    else if (
      current.title !== i.title ||
      current.body !== body ||
      current.type?.name !== i.type
    )
      current = await api.transport.request(
        "PATCH",
        `/repos/${repo}/issues/${current.number}`,
        content,
      );
    resolved[i.key] = current;
  }
  // Referências @key são uma conveniência de transporte, não texto gerado pelo importador.
  for (const i of payload.issues) {
    let issue = resolved[i.key];
    const body = i.body.replace(
      /@([a-zA-Z][\w-]*)/g,
      (tag, key) => resolved[key]?.html_url ?? tag,
    );
    if (body !== issue.body)
      issue = await api.transport.request(
        "PATCH",
        `/repos/${repo}/issues/${issue.number}`,
        { title: i.title, body, type: i.type, labels: i.labels ?? [] },
      );
    let item = api.itemList.find((v) => v.content.id === issue.node_id);
    if (!item) item = await api.addItem(p.id, issue.node_id);
    for (const [name, value] of Object.entries({
      Status: i.status,
      Priority: i.priority,
      Tamanho: i.size,
      Funcionalidade: i.area,
      Sprint: i.sprint,
    })) {
      if (value === undefined || value === null) continue;
      const f = api.state.fields.find((v) => v.name === name);
      assert(f, `Campo ausente: ${name}`);
      const option =
        f.dataType === "ITERATION"
          ? f.configuration.iterations.find((v) => v.title === value)
          : f.options.find((v) => v.name === value);
      assert(option, `Opção ausente: ${name}/${value}`);
      const desired =
        f.dataType === "ITERATION"
          ? { iterationId: option.id }
          : { singleSelectOptionId: option.id };
      const raw = item.fieldValues.nodes.find((v) => v.field.name === name);
      if ((raw?.optionId ?? raw?.iterationId) !== option.id)
        await api.setValue(p.id, item.id, f.id, desired);
    }
    for (const key of i.dependsOn ?? []) {
      assert(resolved[key], `Dependência ausente: ${key}`);
      const path = `/repos/${repo}/issues/${issue.number}/dependencies/blocked_by`;
      if (!(api.deps.get(path) ?? []).some((v) => v.id === resolved[key].id))
        await api.transport.request("POST", path, {
          issue_id: resolved[key].id,
        });
    }
  }
  for (const view of payload.views) {
    const old = api.state.views.find((v) => v.name === view.name);
    if (!old) await api.createView(null, p, { ...view, visible: view.visible ?? [] }, api.state.fields);
    else {
      const wanted = {
        layout: view.layout,
        filter: view.filter ?? "",
        groupByFields: {
          nodes: api.state.fields
            .filter((f) => f.name === view.group)
            .map((f) => ({ id: f.id, name: f.name })),
        },
        verticalGroupByFields: {
          nodes: api.state.fields
            .filter((f) => f.name === view.columns)
            .map((f) => ({ id: f.id, name: f.name })),
        },
      };
      if (
        Object.entries(wanted).some(
          ([k, v]) => JSON.stringify(old[k]) !== JSON.stringify(v),
        )
      ) {
        api.writes.push("view:update");
        Object.assign(old, wanted);
      }
    }
  }
  return {
    issues: payload.issues.length,
    fields: api.state.fields.length,
    views: api.state.views.length,
  };
}
export async function organize(config, api) {
  const r = await sync(compile(config), api, {
    account: "octocat",
    apply: true,
  });
  return {
    issues: Object.keys(r.issues).length,
    mutations: r.actions,
    pending: r.pending,
  };
}
