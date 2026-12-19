import { assert, compile } from "./core.js";

// Reconcilia recursos existentes. Nenhuma operação cria, edita ou fecha uma issue.
export async function reconcile(input, api, { account, apply = false } = {}) {
  assert(input && typeof input === "object" && !Array.isArray(input), "Plano esperado.");
  const { numbers, values, ...declared } = input;
  assert(values === undefined || values && typeof values === "object" && !Array.isArray(values), "values deve ser objeto.");
  assert(numbers === undefined || Array.isArray(numbers) && input.issues === undefined && input.target?.repositories?.length === 1,
    "numbers exige um repositório e substitui issues.");
  input = { version: 1, namespace: "reconcile", ...declared,
    issues: (input.issues ?? numbers?.map(number => ({ key: `i${number}`, number })) ?? []).map(i => ({ ...i,
      ...(values || i.values ? { values: { ...values, ...i.values } } : {}) })) };
  assert(input && input.version === 1, "version deve ser 1.");
  for (const k of Object.keys(input)) assert(["version", "namespace", "target", "issues", "views"].includes(k), `Campo desconhecido: ${k}`);
  assert(input.target?.projectNumber, "Informe um Project existente pelo número.");
  assert(Array.isArray(input.issues) && (input.issues.length || input.views?.length), "Informe issues existentes ou views.");
  for (const i of input.issues) {
    for (const k of Object.keys(i)) assert(["key", "number", "repo", "values", "dependsOn"].includes(k), `Campo de issue desconhecido: ${k}`);
    assert(Number.isInteger(i.number) && i.number > 0, "Issue existente exige number.");
    assert(i.values === undefined || (i.values && typeof i.values === "object" && !Array.isArray(i.values)), "values deve ser objeto.");
  }
  const plan = compile({ ...input, typeMode: "labels", dependencies: true, views: input.views ?? [],
    issues: input.issues.length ? input.issues.map(({ values, ...i }) => ({ ...i, title: "Issue existente", preserveContent: true }))
      : [{ key: "view-scope", title: "Escopo de leitura do quadro" }] });
  const state = await api.snapshot(plan, account);
  assert(state.viewer === account && state.project, "Conta ou Project incorreto.");
  const items = await api.items(state.project.id), resolved = new Map(), operations = [];
  assert(items.every(i => !i.fieldValues?.pageInfo?.hasNextPage), "Leitura incompleta dos campos do cartão.");
  const ids = items.map(i => i.content?.id).filter(Boolean);
  assert(new Set(ids).size === ids.length, "Cartões duplicados no Project.");
  for (const i of input.issues) {
    const repo = i.repo ?? plan.target.repositories[0];
    const issue = state.repos[repo].issues.find(v => v.number === i.number);
    assert(issue && !issue.pull_request, `Issue ${repo}#${i.number} não encontrada.`);
    assert(issue.state_reason !== "duplicate", `Issue ${repo}#${i.number} já foi marcada como duplicada.`);
    assert(![...resolved.values()].some(v => v.issue.node_id === issue.node_id), "Duas chaves selecionam a mesma issue.");
    const item = items.find(v => v.content?.id === issue.node_id);
    resolved.set(i.key, { repo, issue, item });
    if (!item) operations.push({ kind: "link", key: i.key });
    for (const [name, value] of Object.entries(i.values ?? {})) {
      const f = state.fields.find(f => f.name === name);
      assert(f && !f.isIssueField, `Campo ${name} indisponível para edição no Project.`);
      let desired;
      if (f.dataType === "SINGLE_SELECT") {
        const o = f.options.find(o => o.name === value);
        assert(o, `Opção ${value} ausente em ${name}.`);
        desired = { singleSelectOptionId: o.id };
      } else if (f.dataType === "ITERATION") {
        const o = [...f.configuration.iterations, ...f.configuration.completedIterations].find(o => o.title === value);
        assert(o, `Iteração ${value} ausente em ${name}.`);
        desired = { iterationId: o.id };
      } else if (f.dataType === "DATE") {
        assert(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value+"T00:00:00Z").toISOString().slice(0,10) === value, "Data inválida.");
        desired = { date: value };
      } else {
        assert(f.dataType === "NUMBER" && typeof value === "number" && Number.isFinite(value), "Número ou tipo de campo inválido.");
        desired = { number: value };
      }
      const raw = item?.fieldValues?.nodes?.find(v => v.field?.name === name);
      const current = raw && { ...(raw.optionId ? { singleSelectOptionId: raw.optionId } : {}),
        ...(raw.iterationId ? { iterationId: raw.iterationId } : {}),
        ...(raw.date !== undefined ? { date: raw.date } : {}), ...(raw.number !== undefined ? { number: raw.number } : {}) };
      if (JSON.stringify(current) !== JSON.stringify(desired)) operations.push({ kind: "field", key: i.key, fieldId: f.id, value: desired });
    }
  }
  for (const i of input.issues) {
    const r = resolved.get(i.key);
    if (!(i.dependsOn?.length)) continue;
    const path = `/repos/${r.repo}/issues/${i.number}/dependencies/blocked_by`;
    const existing = await api.transport.pages(path);
    for (const k of i.dependsOn) if (!existing.some(v => v.id === resolved.get(k).issue.id))
      operations.push({ kind: "dependency", path, issueId: resolved.get(k).issue.id });
  }
  for (const view of plan.views) {
    const old = state.views.find(v => v.name === view.name);
    assert(!old || old.layout === view.layout && (old.filter ?? "") === (view.filter ?? "") &&
      (!view.group || old.groupByFields?.nodes.some(f => f.name === view.group)) &&
      (!view.columns || old.verticalGroupByFields?.nodes.some(f => f.name === view.columns)), `View ${view.name} diverge. Revise antes de alterar.`);
    for (const name of [view.group, view.columns].filter(Boolean)) assert(state.fields.some(f => f.name === name), `View exige ${name}.`);
    if (!old) operations.push({ kind: "view", view: { ...view, visible: view.visible.filter(n => state.fields.some(f => f.name === n)) } });
  }
  if (apply) for (const o of operations) {
    if (o.kind === "link") {
      const r = resolved.get(o.key); r.item = await api.addItem(state.project.id, r.issue.node_id);
    } else if (o.kind === "field") await api.setValue(state.project.id, resolved.get(o.key).item.id, o.fieldId, o.value);
    else if (o.kind === "dependency") await api.transport.request("POST", o.path, { issue_id: o.issueId });
    else await api.createView(plan, state.project, o.view, state.fields);
  }
  return { mode: apply ? "applied" : "preview", project: state.project.url, issues: resolved.size,
    actions: operations.length, byFeature: Object.fromEntries(["link", "field", "dependency", "view"].map(k => [k, operations.filter(o => o.kind === k).length])) };
}
