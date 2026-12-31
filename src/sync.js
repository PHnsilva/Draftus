import { assert, hash, marker, renderIssue, verifyPlan } from "./core.js";
import { resolveViewFields } from "./view-fields.js";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const day = (timestamp) => timestamp?.slice?.(0, 10) ?? null;
const uniqueLabels = (labels) =>
  [...new Map(labels.map((name) => [name.toLowerCase(), name])).values()];
function sameOption(field, expected, actual) {
  return field.name === "Status"
    ? actual.toLowerCase() === expected.toLowerCase()
    : actual === expected;
}
function projectFieldUpdate(field, spec) {
  if (spec.options) {
    field.options ??= [];
    for (const name of spec.options)
      if (!field.options.some((option) => sameOption(field, name, option.name)))
        field.options.push({
          id: `pending:${field.name}:${name}`,
          name,
          color: "GRAY",
          description: "",
        });
  }
  if (spec.calendar) {
    const configuration = field.configuration ?? {};
    const completedIterations = configuration.completedIterations ?? [];
    const old = [...completedIterations, ...(configuration.iterations ?? [])];
    const iterations = [...(configuration.iterations ?? [])];
    for (const sprint of spec.calendar)
      if (!old.some((iteration) => iteration.title === sprint.name))
        iterations.push({
          id: `pending:${field.name}:${sprint.name}`,
          title: sprint.name,
          startDate: sprint.start,
          duration: sprint.days,
        });
    field.configuration = {
      ...configuration,
      duration: configuration.duration ?? spec.calendar[0].days,
      startDate:
        old.map((iteration) => iteration.startDate).filter(Boolean).sort()[0] ??
        spec.calendar[0].start,
      iterations,
      completedIterations,
    };
  }
  return field;
}
function assignments(i, fm) {
  return {
    ...(i.priority !== null ? { [fm.Priority]: i.priority } : {}),
    ...(i.size !== null ? { [fm.Tamanho]: i.size } : {}),
    [fm.Funcionalidade]: i.area,
    [fm.Sprint]: i.sprint,
    ...Object.fromEntries(
      Object.entries(i.planning).map(([k, v]) => [
        fm[
          {
            weight: "Peso",
            start: "Início planejado",
            end: "Entrega planejada",
          }[k]
        ],
        v,
      ]),
    ),
  };
}
function currentValue(raw, f) {
  if (!raw) return null;
  if (f?.dataType === "NUMBER") return { number: raw.number };
  if (f?.dataType === "DATE") return { date: raw.date };
  return f?.dataType === "ITERATION"
    ? { iterationId: raw.iterationId }
    : { singleSelectOptionId: raw.optionId };
}
function desiredValue(value, f) {
  if (value === null || value === undefined) return null;
  if (f?.dataType === "NUMBER") return { number: value };
  if (f?.dataType === "DATE") return { date: value };
  if (f?.dataType === "ITERATION")
    return {
      iterationId: [
        ...(f.configuration.iterations ?? []),
        ...(f.configuration.completedIterations ?? []),
      ].find((v) => v.title === value)?.id,
    };
  return {
    singleSelectOptionId: f?.options?.find((v) => sameOption(f, value, v.name))
      ?.id,
  };
}
export function emptyJournal(plan, account) {
  return {
    version: 1,
    namespace: plan.namespace,
    target: hash(plan.target),
    account,
    issues: {},
    values: {},
    pending: null,
  };
}
export async function sync(
  plan,
  api,
  {
    account,
    apply = false,
    journal = emptyJournal(plan, account),
    save = async () => {},
    ackUncertain = false,
    adoptExisting = false,
  } = {},
) {
  verifyPlan(plan);
  assert(
    typeof account === "string" && /^[\w-]+$/.test(account),
    "Informe a conta GitHub explicitamente.",
  );
  assert(
    journal.version === 1 &&
      journal.namespace === plan.namespace &&
      journal.target === hash(plan.target) &&
      journal.account === account,
    "Journal pertence a outra conta ou alvo.",
  );
  if (journal.pending && !ackUncertain)
    throw new Error(
      `Resultado remoto incerto em ${journal.pending}. Inspecione o GitHub antes de usar --ack-uncertain; o journal foi preservado.`,
    );
  const state = await api.snapshot(plan, account),
    t = api.transport;
  journal.bindings ??= {};
  for (const issue of plan.issues) {
    const binding = journal.bindings[issue.key];
    if (!binding) continue;
    assert(binding.repo === issue.repo, "Identidade da issue pertence a outro repositório.");
    assert(!issue.number || issue.number === binding.number, "Número selecionado diverge da identidade salva.");
    const current = await t.request("GET", `/repos/${issue.repo}/issues/${binding.number}`);
    assert(current?.node_id === binding.nodeId && !current.pull_request, "Identidade remota diverge da issue salva.");
    state.repos[issue.repo].issues = state.repos[issue.repo].issues.filter((i) => i.number !== binding.number);
    state.repos[issue.repo].issues.push(current);
  }
  const fm = plan.fieldNames;
  const plannedFieldNames = new Set(plan.fields.map((field) => field.name));
  const projectChanged =
    Boolean(journal.projectResetRequired) ||
    (state.project
      ? Boolean(journal.projectId && journal.projectId !== state.project.id)
      : Object.keys(journal.values).some((key) =>
          plannedFieldNames.has(key.slice(key.lastIndexOf(":") + 1)),
        ));
  if (plan.target.ownerType === "user")
    assert(
      plan.target.owner.toLowerCase() === account.toLowerCase(),
      "Projects de usuário exigem o owner autenticado nesta versão.",
    );
  const actions = [],
    pending = [],
    notices = [],
    resolved = {},
    issueStates = {};
  const milestoneSpecs = new Map();
  for (const spec of plan.milestones)
    for (const repo of spec.repositories) {
      const selectedNumber=spec.existingNumbers?.[repo];
      const matches = (state.repos[repo].milestones ?? []).filter(
        (m) => selectedNumber!==undefined ? m.number===selectedNumber : m.title.toLowerCase() === spec.title.toLowerCase(),
      );
      assert(selectedNumber===undefined||matches.length===1,`Milestone #${selectedNumber} não encontrado em ${repo}.`);
      assert(
        matches.length <= 1,
        "Milestone duplicado: " + spec.title + " em " + repo + ".",
      );
      const existing = matches[0];
      if (existing) {
        assert(
          existing.state === "open",
          "Milestone " + spec.title + " está fechado em " + repo + ".",
        );
        if (spec.preserveExisting) {
          if (existing.title!==spec.title || (spec.description!==undefined && (existing.description??"")!==spec.description) ||
              (spec.dueOn!==undefined && day(existing.due_on)!==spec.dueOn))
            notices.push({resource:`${repo}:${spec.key}`,reason:"Milestone existente preservado com metadados diferentes do proposto; revisar na interface."});
        }
        if (!spec.preserveExisting && spec.description !== undefined)
          assert(
            (existing.description ?? "") === spec.description,
            "Milestone " + spec.title + " tem outra descrição em " + repo + "; revise antes de aplicar.",
          );
        if (!spec.preserveExisting && spec.dueOn !== undefined)
          assert(
            day(existing.due_on) === spec.dueOn,
            "Milestone " + spec.title + " tem outra data em " + repo + "; revise antes de aplicar.",
          );
      }
      milestoneSpecs.set(spec.key + ":" + repo, { spec, repo, existing });
    }
  const remoteItems = state.project ? await api.items(state.project.id) : [];
  const linkedIds = remoteItems.map((item) => item.content?.id).filter(Boolean);
  assert(new Set(linkedIds).size === linkedIds.length,
    "Project contém cartões duplicados para a mesma issue. Revise os vínculos antes de aplicar.");
  for (const item of remoteItems)
    assert(
      !item.fieldValues?.pageInfo?.hasNextPage,
      "Item com campos demais: leitura incompleta.",
    );
  async function write(key, fn) {
    actions.push(key);
    if (!apply) return;
    journal.pending = key;
    await save(journal);
    try {
      const value = await fn();
      journal.pending = null;
      await save(journal);
      return value;
    } catch (error) {
      if (error.status >= 400 && error.status < 500) {
        journal.pending = null;
        await save(journal);
      }
      throw error;
    }
  }
  function findIssue(i) {
    const matches = state.repos[i.repo].issues.filter((v) =>
      v.body?.includes(marker(plan.namespace, i.key)),
    );
    assert(matches.length <= 1, `Marcador duplicado: ${i.key}.`);
    const found = matches[0];
    if (i.number) {
      const selected = state.repos[i.repo].issues.find(
        (v) => v.number === i.number,
      );
      assert(selected, `Issue #${i.number} não encontrada no alvo.`);
      assert(
        selected.body?.includes(marker(plan.namespace, i.key)) ||
          (adoptExisting && i.preserveContent),
        `Issue #${i.number} não está gerenciada. Inclua o marcador explicitamente antes de adotá-la.`,
      );
      assert(!found || found.id === selected.id, "Número diverge do marcador.");
      return selected;
    }
    if (!found) {
      const normalize = (title) => title.replace(/^(?:\[(?:S\d+|P\d+|P|S|M|L|XL)\]\s*)+/i, "").trim().normalize("NFKC").toLocaleLowerCase();
      const title = normalize(i.title);
      const candidates = state.repos[i.repo].issues.filter((v) => normalize(v.title) === title);
      assert(!candidates.length,
        `Possível duplicação de ${i.key}: ${candidates.map((v) => `${i.repo}#${v.number}`).join(", ")}. Informe number e preserveContent e autorize adoptExisting para vincular a issue existente.`);
      const drafts = remoteItems.filter((v) => v.type === "DRAFT_ISSUE" && normalize(v.content?.title ?? "") === title);
      assert(!drafts.length, `Rascunho correspondente a ${i.key} já existe no Project. Resolva o vínculo antes de criar outra issue.`);
    }
    return found;
  }
  // Todas as validações previsíveis ocorrem antes da primeira escrita.
  for (const f of plan.fields) {
    const matches = state.fields.filter((v) => v.name === f.name);
    assert(matches.length <= 1, `Campo duplicado ${f.name}.`);
    const old = matches[0];
    if (old) {
      assert(
        old.dataType === f.dataType,
        `Campo ${f.name} tem tipo incompatível.`,
      );
      if (old.isIssueField) {
        assert(
          old.dataType === "SINGLE_SELECT",
          `Campo nativo ${f.name}: esta versão só escreve seleção única; definição preservada.`,
        );
        assert(old.nativeId, `ID global de ${f.name} indisponível.`);
        const needed = plan.issues
          .map(
            (i) =>
              ({
                Priority: i.priority,
                Tamanho: i.size,
                Funcionalidade: i.area,
              })[Object.keys(fm).find((k) => fm[k] === f.name)],
          )
          .filter(Boolean);
        assert(
          needed.every((n) => old.options.some((o) => o.name === n)),
          `Opção de ${f.name} ausente no campo global; configure valor existente. Nenhuma definição global será alterada.`,
        );
      }
      if (f.calendar) {
        const oldSprints = [
          ...old.configuration.iterations,
          ...old.configuration.completedIterations,
        ];
        for (const s of f.calendar) {
          const v = oldSprints.find((v) => v.title === s.name);
          assert(
            !v || (v.startDate === s.start && v.duration === s.days),
            `Sprint ${s.name} tem datas divergentes. Não será substituída.`,
          );
        }
      }
    }
  }
  const selectedIds = new Set();
  const identityConflicts = [];
  for (const i of plan.issues) {
    let found;
    try { found = findIssue(i); }
    catch (error) { identityConflicts.push(error.message); continue; }
    if (found) {
      assert(!selectedIds.has(found.node_id), "Duas chaves apontam para a mesma issue existente.");
      selectedIds.add(found.node_id);
      const baseline = journal.issues[i.key];
      if (baseline)
        assert(
          hash({ title: found.title, body: found.body }) === baseline,
          `Conflito em ${i.key}: título/corpo mudou desde a última execução. Revise antes de aplicar.`,
        );
    }
    resolved[i.key] = found ?? {
      id: `pending:${i.key}`,
      node_id: `pending:${i.key}`,
      number: 0,
      html_url: `@${i.key}`,
    };
    issueStates[i.key] = found;
    if (found && plan.typeMode === "labels") {
      const otherTypeLabels = (found.labels ?? [])
        .map((label) => label.name)
        .filter((name) => name.toLowerCase().startsWith("type:"))
        .filter((name) => name.toLowerCase() !== i.typeLabel.toLowerCase());
      assert(
        otherTypeLabels.length === 0,
        "Issue " + i.key + " já tem outro rótulo type:* (" +
          otherTypeLabels.join(", ") +
          "); remova o conflito explicitamente.",
      );
    }
  }
  assert(identityConflicts.length === 0, identityConflicts.join("\n"));
  for (const i of plan.issues) {
    const found = issueStates[i.key];
    if (
      found &&
      !journal.issues[i.key] &&
      !(adoptExisting && i.preserveContent)
    ) {
      const desired = renderIssue(plan, i, resolved);
      assert(
        found.title === desired.title && found.body === desired.body,
        `Issue ${i.key} já existe sem baseline e tem conteúdo divergente. Preserve-a e recupere o journal anterior.`,
      );
    }
  }
  for (const i of plan.issues) {
    const item = remoteItems.find(
      (v) => v.content?.id === resolved[i.key].node_id,
    );
    if (item) {
      const statusField = state.fields.find((f) => f.name === fm.Status);
      const raw = item.fieldValues?.nodes?.find((v) => v.field?.name === fm.Status);
      const status = statusField?.options?.find((o) => o.id === raw?.optionId)?.name;
      if (resolved[i.key].state === "open" && plan.flow.doneStatuses.includes(status))
        pending.push({ resource: i.key, reason: "Cartão concluído e issue nativa aberta. Status do Project não fecha a issue automaticamente; configure o workflow de fechamento ou feche a issue explicitamente." });
    }
    for (const [name, value] of Object.entries(assignments(i, fm))) {
      const f = state.fields.find((v) => v.name === name);
      if (f?.isIssueField) {
        const current =
          resolved[i.key].issue_field_values?.find(
            (v) => v.issue_field_id === f.nativeId,
          )?.single_select_option?.name ?? null;
        if (
          adoptExisting &&
          i.preserveContent &&
          journal.values[`${i.key}:${name}`] === undefined
        )
          journal.values[`${i.key}:${name}`] = current;
        const baseline = journal.values[`${i.key}:${name}`];
        if (baseline !== undefined)
          assert(
            current === baseline || current === value,
            `Conflito no campo nativo ${i.key}:${name}.`,
          );
        else
          assert(
            !current || current === value,
            `Campo nativo ${i.key}:${name} tem valor sem baseline.`,
          );
        continue;
      }
      if (!item) continue;
      const raw = item.fieldValues?.nodes?.find((v) => v.field?.name === name);
      const current = currentValue(raw, f);
      const desired = desiredValue(value, f);
      const key = `${i.key}:${name}`;
      if (
        adoptExisting &&
        i.preserveContent &&
        journal.values[key] === undefined
      )
        journal.values[key] = current;
      const baseline = projectChanged && !f?.isIssueField
        ? undefined
        : journal.values[key];
      if (baseline)
        assert(
          same(current, baseline) || same(current, desired),
          `Conflito no campo ${key}.`,
        );
      if (current && !baseline && !same(current, desired))
        throw new Error(`Campo ${key} já tem outro valor sem baseline.`);
    }
  }
  let project = state.project;
  if (!project) {
    project =
      (await write("project:create", async () => {
        const created = await api.createProject(plan, state.owner.node_id);
        if (plan.target.ownerType === "user") journal.statusSyncReviewProjectId = created.id;
        if (apply && projectChanged) {
          journal.projectResetRequired = true;
          await save(journal);
        }
        return created;
      })) ?? { id: "pending:project", number: 0 };
    if (apply) {
      const refreshed = await api.snapshot(plan, account);
      state.fields = refreshed.fields;
      state.views = refreshed.views;
      state.linkedRepositories = refreshed.linkedRepositories;
    }
  }
  if (plan.target.ownerType === "user" &&
      (!state.project || journal.statusSyncReviewProjectId === project.id))
    pending.push({
      resource: project.url ?? "project:create",
      reason: "A API não confirma Sync with issue status. Codex deve verificar no GitHub em Workflows → Statuses → Sync with issue status e ativar se necessário. Confira se o Project e os repositórios têm o mesmo owner e se os nomes das opções de Status correspondem aos status das issues. A ativação pode fechar ou reabrir issues em mudanças posteriores e não sincroniza imediatamente os itens existentes.",
    });
  // Vincular o repositório ao Project é independente de adicionar seus cartões.
  for (const repo of plan.target.repositories) {
    const repositoryId = state.repos[repo].meta.node_id;
    assert(repositoryId, `ID nativo do repositório ${repo} indisponível.`);
    if (!(state.linkedRepositories ?? []).some(r => r.id === repositoryId))
      await write(`repository:link:${repo}`, () => api.linkRepository(project.id, repositoryId));
  }
  if (apply && project.id) {
    if (projectChanged) journal.projectResetRequired = true;
    if (journal.projectId !== project.id || projectChanged) {
      journal.projectId = project.id;
      await save(journal);
    }
  }
  const fields = [...state.fields];
  for (const spec of plan.fields) {
    let f = fields.find((v) => v.name === spec.name);
    if (f) {
      assert(
        f.dataType === spec.dataType,
        `Campo ${spec.name} incompatível no projeto criado/copiadо.`,
      );
      if (f.isIssueField)
        assert(
          f.nativeId && f.options,
          `Definição nativa ${spec.name} inacessível.`,
        );
    }
    if (!f) {
      f = await write(`field:create:${spec.name}`, () =>
        api.createField(project.id, spec),
      );
      if (!f)
        f = {
          id: `pending:${spec.name}`,
          name: spec.name,
          dataType: spec.dataType,
          options: spec.options?.map((name) => ({
            name,
            id: `pending:${name}`,
          })),
          configuration: {
            iterations:
              spec.calendar?.map((s) => ({
                title: s.name,
                id: `pending:${s.name}`,
              })) ?? [],
            completedIterations: [],
          },
        };
      fields.push(f);
    } else if (!f.isIssueField) {
      const missing =
        spec.options?.some(
          (n) => !f.options.some((o) => sameOption(f, n, o.name)),
        ) ||
        spec.calendar?.some(
          (s) =>
            ![
              ...f.configuration.iterations,
              ...f.configuration.completedIterations,
            ].some((v) => v.title === s.name),
        );
      if (missing) {
        const updated = await write(`field:extend:${spec.name}`, () =>
          api.updateField({ ...f, projectId: project.id }, spec),
        );
        if (updated) Object.assign(f, updated);
        else projectFieldUpdate(f, spec);
      }
    }
  }
  if (apply && project.id) {
    if (projectChanged) {
      const projectFieldNames = new Set(
        fields.filter((field) => !field.isIssueField).map((field) => field.name),
      );
      for (const key of Object.keys(journal.values))
        if (projectFieldNames.has(key.slice(key.lastIndexOf(":") + 1)))
          delete journal.values[key];
    }
    journal.projectId = project.id;
    delete journal.projectResetRequired;
    await save(journal);
  }
  // Rótulos existentes são preservados; somente os que faltam são criados.
  for (const repo of plan.target.repositories) {
    const names = uniqueLabels(
      plan.issues.filter((i) => i.repo === repo).flatMap((i) => i.labels),
    );
    for (const name of names)
      if (
        !state.repos[repo].labels.some(
          (l) => l.name.toLowerCase() === name.toLowerCase(),
        )
      )
        await write(`label:create:${repo}:${name}`, () =>
          t.request("POST", `/repos/${repo}/labels`, { name, color: "517F74" }),
        );
  }
  const milestoneNumbers = new Map();
  for (const [key, { spec, repo, existing }] of milestoneSpecs) {
    if (existing) {
      milestoneNumbers.set(key, existing.number);
      continue;
    }
    const created = await write("milestone:create:" + repo + ":" + spec.key, () =>
      api.createMilestone(repo, spec),
    );
    milestoneNumbers.set(key, created?.number ?? 0);
    if (created) state.repos[repo].milestones.push(created);
  }
  for (const key of plan.ordered) {
    const i = plan.issues.find((v) => v.key === key);
    let found = issueStates[key];
    const content = renderIssue(plan, i, resolved);
    if (!found) {
      found =
        (await write(`issue:create:${key}`, () =>
          t.request("POST", `/repos/${i.repo}/issues`, {
            ...content,
            ...(plan.typeMode === "native" ? { type: i.type } : {}),
            labels: i.labels,
            ...(typeof i.milestone === "string"
              ? { milestone: milestoneNumbers.get(i.milestone + ":" + i.repo) }
              : {}),
          }),
        )) ?? resolved[key];
      resolved[key] = found;
    } else {
      const labels = uniqueLabels([
        ...(found.labels ?? []).map((l) => l.name),
        ...i.labels,
      ]);
      const milestoneNumber =
        typeof i.milestone === "string"
          ? milestoneNumbers.get(i.milestone + ":" + i.repo)
          : undefined;
      const milestoneChanged =
        i.milestone === null
          ? found.milestone?.number !== undefined
          : milestoneNumber !== undefined &&
            found.milestone?.number !== milestoneNumber;
      if (
        found.title !== content.title ||
        found.body !== content.body ||
        (plan.typeMode === "native" && found.type?.name !== i.type) ||
        labels.length !== (found.labels ?? []).length ||
        milestoneChanged
      ) {
        found =
          (await write(`issue:update:${key}`, () =>
            t.request("PATCH", `/repos/${i.repo}/issues/${found.number}`, {
              ...content,
              ...(plan.typeMode === "native" ? { type: i.type } : {}),
              labels,
              ...(i.milestone === null
                ? { milestone: null }
                : milestoneNumber !== undefined
                  ? { milestone: milestoneNumber }
                  : {}),
            }),
          )) ?? found;
        resolved[key] = found;
      }
    }
    if (apply) {
      journal.issues[key] = hash({ title: found.title, body: found.body });
      journal.bindings[key] = { repo: i.repo, number: found.number, nodeId: found.node_id };
      await save(journal);
    }
  }
  if (plan.dependencies)
    for (const i of plan.issues) {
      if (!i.dependsOn.length) continue;
      const existing = issueStates[i.key]
        ? await t.pages(
            `/repos/${i.repo}/issues/${resolved[i.key].number}/dependencies/blocked_by`,
          )
        : [];
      for (const dep of i.dependsOn) {
        if (!existing.some((v) => v.id === resolved[dep].id))
          await write(`dependency:${i.key}:${dep}`, () =>
            t.request(
              "POST",
              `/repos/${i.repo}/issues/${resolved[i.key].number}/dependencies/blocked_by`,
              { issue_id: resolved[dep].id },
            ),
          );
      }
      const removed = existing.filter(
        (v) =>
          Object.values(resolved).some((r) => r.id === v.id) &&
          !i.dependsOn.some((k) => resolved[k].id === v.id),
      );
      if (removed.length)
        pending.push({
          resource: i.key,
          reason:
            "Há dependências antigas. Remoção exige decisão explícita; nenhuma relação foi apagada.",
        });
    }
  let items = remoteItems;
  for (const item of items)
    assert(
      !item.fieldValues?.pageInfo?.hasNextPage,
      "Item com campos demais: leitura incompleta.",
    );
  for (const i of plan.issues) {
    const issue = resolved[i.key];
    let item = items.find((v) => v.content?.id === issue.node_id);
    const isNew = !item;
    if (!item)
      item = (await write(`item:add:${i.key}`, () =>
        api.addItem(project.id, issue.node_id),
      )) ?? { id: `pending:item:${i.key}` };
    const assignments = {
      ...Object.fromEntries(
        Object.entries(i.planning).map(([k, v]) => [
          fm[
            {
              weight: "Peso",
              start: "Início planejado",
              end: "Entrega planejada",
            }[k]
          ],
          v,
        ]),
      ),
      ...(i.priority !== null ? { [fm.Priority]: i.priority } : {}),
      ...(i.size !== null ? { [fm.Tamanho]: i.size } : {}),
      ...(isNew ? { [fm.Status]: issue.state === "closed" ? plan.flow.doneStatuses[0] : "Backlog" } : {}),
      [fm.Funcionalidade]: i.area,
      [fm.Sprint]: i.sprint,
    };
    for (const [name, value] of Object.entries(assignments)) {
      const f = fields.find((v) => v.name === name);
      if (!f) continue;
      if (f.isIssueField) {
        const current =
          issue.issue_field_values?.find((v) => v.issue_field_id === f.nativeId)
            ?.single_select_option?.name ?? null;
        if (current !== value)
          await write(`issue-field:set:${i.key}:${name}`, () =>
            value
              ? t.request(
                  "POST",
                  `/repos/${i.repo}/issues/${issue.number}/issue-field-values`,
                  { issue_field_values: [{ field_id: f.nativeId, value }] },
                )
              : t.request(
                  "DELETE",
                  `/repos/${i.repo}/issues/${issue.number}/issue-field-values/${f.nativeId}`,
                ),
          );
        if (apply) {
          journal.values[`${i.key}:${name}`] = value;
          await save(journal);
        }
        continue;
      }
      const desired = desiredValue(value, f);
      assert(
        desired === null ||
          Object.values(desired).every((v) => v !== undefined),
        `Valor ${value} não disponível em ${name}.`,
      );
      const raw = item.fieldValues?.nodes?.find((v) => v.field?.name === name);
      const current = currentValue(raw, f);
      const valueKey = `${i.key}:${name}`,
        baseline =
          projectChanged && !f.isIssueField
            ? undefined
            : journal.values[valueKey];
      if (baseline)
        assert(
          same(current, baseline) || same(current, desired),
          `Conflito no campo ${valueKey}.`,
        );
      // Não reverter campos de itens existentes sem baseline; apresentar conflito.
      if (current && !baseline && !same(current, desired))
        throw new Error(
          `Campo ${valueKey} já tem outro valor. Revise a configuração/journal antes de alterar.`,
        );
      if (!same(current, desired))
        await write(`value:set:${valueKey}`, () =>
          desired
            ? api.setValue(project.id, item.id, f.id, desired)
            : api.clearValue(project.id, item.id, f.id),
        );
      if (apply) {
        journal.values[valueKey] = desired;
        await save(journal);
      }
    }
  }
  for (const view of plan.views) {
    const matches = state.views.filter((v) => v.name === view.name);
    assert(matches.length <= 1, `View duplicada: ${view.name}.`);
    const createdView = matches.length === 0;
    if (!matches.length) {
      // Na prévia, campos planejados ainda não possuem databaseId.
      const availableFields = apply ? fields : fields.map(f =>
        f.id?.startsWith("pending:") ? { ...f, databaseId: 0 } : f);
      const { view: resolvedView, unavailable } = resolveViewFields(
        view.layout === "ROADMAP_LAYOUT" ? { ...view, visible: [] } : view, availableFields);
      const optional = unavailable.filter(n => ["Title", "Type", "Labels"].includes(n));
      if (optional.length) notices.push({ resource: view.name,
        reason: `Campos de sistema sem ID REST disponível: ${optional.join(", ")}. A view usa os demais campos; o tipo permanece registrado na issue.` });
      await write(`view:create:${view.name}`, () =>
        api.createView(plan, project, resolvedView, fields),
      );
      const missing = unavailable.filter(n => !optional.includes(n));
      if (missing.length)
        pending.push({
          resource: view.name,
          reason: `Campos visíveis indisponíveis na API: ${missing.join(", ")}. Confira na interface.`,
        });
    } else {
      const old = matches[0];
      if (
        old.layout !== view.layout ||
        (old.filter ?? "") !== (view.filter ?? "") ||
        (view.group &&
          !old.groupByFields?.nodes?.some((f) => f.name === view.group)) ||
        (view.columns &&
          !old.verticalGroupByFields?.nodes?.some(
            (f) => f.name === view.columns,
          ))
      )
        pending.push({
          resource: view.name,
          reason:
            "View existente difere de layout, filtro ou agrupamento; preservada para revisão.",
        });
    }
    if (view.layout === "ROADMAP_LAYOUT" && createdView)
      pending.push({
        resource: view.name,
        reason:
          "Conferir datas e marcadores do Roadmap na interface ou usar template configurado.",
      });
  }
  if (apply && journal.pending && ackUncertain) {
    journal.pending = null;
    await save(journal);
  }
  return {
    mode: apply ? "applied" : "preview",
    project: project.url ?? null,
    actions: actions.length,
    operations: actions,
    pending,
    ...(notices.length ? { notices } : {}),
    issues: Object.fromEntries(
      Object.entries(resolved).map(([k, v]) => [k, v.html_url]),
    ),
    apiCalls: t.calls ?? null,
  };
}
