import { createHash } from "node:crypto";

export function assert(condition, message) {
  if (!condition) throw new Error(message);
}
export function hash(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
const text = (x, name, max = 2000) => {
  assert(
    typeof x === "string" && x.trim() && x.length <= max && !x.includes("\0"),
    `${name}: texto obrigatório (até ${max}).`,
  );
  return x.trim();
};
const list = (x, name) => {
  assert(Array.isArray(x), `${name}: lista esperada.`);
  return x;
};
const strings = (x, name) => list(x ?? [], name).map((v) => text(v, name));
const choice = (x, values, name) => {
  assert(values.includes(x), `${name}: escolha ${values.join(", ")}.`);
  return x;
};
const integer = (x, min, max, name) => {
  assert(
    Number.isInteger(x) && x >= min && x <= max,
    `${name}: inteiro de ${min} a ${max}.`,
  );
  return x;
};
const keys = (obj, allowed, name) => {
  assert(
    obj && typeof obj === "object" && !Array.isArray(obj),
    `${name}: objeto esperado.`,
  );
  for (const k of Object.keys(obj))
    assert(allowed.includes(k), `${name}.${k}: campo desconhecido.`);
};
export function date(value) {
  assert(
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value),
    "Data deve ser YYYY-MM-DD.",
  );
  assert(
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value,
    "Data inválida.",
  );
  return value;
}
export function addDays(value, days) {
  const d = new Date(`${date(value)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export const profiles = {
  sprints: {
    label: "Entregas por sprints",
    views: ["Kanban por sprints", "Sprints", "Roadmap", "Por funcionalidade"],
    dependencies: true,
  },
  kanban: {
    label: "Fluxo contínuo",
    views: ["Kanban", "Por funcionalidade"],
    dependencies: false,
  },
  simple: {
    label: "Backlog simples / projeto curto",
    views: ["Backlog"],
    dependencies: false,
  },
};
export const capabilityNotes = [
  "Tipos nativos existentes são reutilizados; o modo por rótulos type:* dispensa tipos globais e exibe Labels nas views.",
  "Milestones são criados ou reutilizados por repositório e associados às issues declaradas; a API não define os marcadores do Roadmap.",
  "Roadmap recebe campos de data quando selecionado. Datas não são inferidas; um template configurado preserva sua seleção de datas, marcadores e workflows.",
  "Workflows internos não são criados/editados por esta versão; projetos copiados preservam workflows configurados, exceto auto-add.",
  "Métricas de fluxo são consultadas somente quando solicitadas e retornam um resumo compacto; não são geradas em cada organização.",
  "Relação de bloqueio representa dependência e não impede tecnicamente iniciar ou fechar uma issue.",
];
export function marker(namespace, key) {
  return `<!-- ghpo:${namespace}:${key} -->`;
}

export function compile(input) {
  keys(
    input,
    [
      "version",
      "namespace",
      "target",
      "profile",
      "dependencies",
      "sprints",
      "areas",
      "typeMode",
      "defaults",
      "rules",
      "flow",
      "milestones",
      "issues",
      "views",
      "fieldNames",
    ],
    "config",
  );
  assert(input.version === 1, "version deve ser 1.");
  const namespace = text(input.namespace, "namespace", 64);
  assert(
    /^[a-zA-Z][\w-]*$/.test(namespace),
    "namespace deve ser um identificador estável.",
  );
  keys(
    input.target,
    [
      "owner",
      "ownerType",
      "repositories",
      "projectNumber",
      "projectTitle",
      "templateId",
    ],
    "target",
  );
  const target = { ...input.target };
  assert(/^[\w-]+$/.test(target.owner), "target.owner inválido.");
  choice(target.ownerType, ["user", "organization"], "target.ownerType");
  target.repositories = strings(target.repositories, "target.repositories");
  assert(
    target.repositories.length > 0 && target.repositories.length <= 100,
    "Informe entre 1 e 100 repositórios.",
  );
  for (const repo of target.repositories)
    assert(
      /^[\w.-]+\/[\w.-]+$/.test(repo) &&
        repo.split("/")[0].toLowerCase() === target.owner.toLowerCase(),
      "Repositórios devem pertencer ao owner explícito.",
    );
  assert(
    new Set(target.repositories).size === target.repositories.length,
    "Repositórios duplicados.",
  );
  if (target.projectNumber !== undefined)
    integer(target.projectNumber, 1, 10000000, "projectNumber");
  target.projectTitle = text(
    target.projectTitle ?? namespace,
    "projectTitle",
    200,
  );
  if (target.templateId !== undefined)
    assert(
      /^PVT_[\w-]+$/.test(target.templateId),
      "templateId deve ser um node ID de ProjectV2 autorizado.",
    );
  const profile = choice(
    input.profile ?? "simple",
    Object.keys(profiles),
    "profile",
  );
  const dependencies = input.dependencies ?? profiles[profile].dependencies;
  assert(typeof dependencies === "boolean", "dependencies deve ser booleano.");
  const typeMode = choice(input.typeMode ?? "native", ["native", "labels"], "typeMode");
  const flowInput = input.flow ?? {};
  keys(flowInput, ["activeStatuses", "doneStatuses"], "flow");
  const flow = {
    activeStatuses: strings(flowInput.activeStatuses ?? ["In progress"], "flow.activeStatuses"),
    doneStatuses: strings(flowInput.doneStatuses ?? ["Done"], "flow.doneStatuses"),
  };
  assert(flow.activeStatuses.length > 0, "flow.activeStatuses não pode ficar vazio.");
  assert(flow.doneStatuses.length > 0, "flow.doneStatuses não pode ficar vazio.");
  assert(
    !flow.activeStatuses.some((status) => flow.doneStatuses.includes(status)),
    "Um status não pode ser ativo e concluído ao mesmo tempo.",
  );
  const defaults = {
    type: "Task",
    priority: "Medium",
    size: "M",
    ...input.defaults,
  };
  keys(defaults, ["type", "priority", "size"], "defaults");
  for (const [k, v] of Object.entries(defaults)) {
    if (v === null && (k === "priority" || k === "size")) continue;
    text(v, `defaults.${k}`, 60);
  }
  const rules = input.rules ?? {};
  keys(rules, ["typeByKind", "priorityByImpact", "sizeByEffort"], "rules");
  const mappings = {
    typeByKind: {
      feature: "Feature",
      bug: "Bug",
      task: "Task",
      test: "Task",
      docs: "Task",
    },
    priorityByImpact: {
      critical: "Urgent",
      high: "High",
      normal: "Medium",
      low: "Low",
    },
    sizeByEffort: { small: "S", medium: "M", large: "L" },
  };
  for (const k of Object.keys(mappings)) {
    keys(rules[k] ?? {}, Object.keys({ ...mappings[k], ...rules[k] }), k);
    mappings[k] = { ...mappings[k], ...rules[k] };
    for (const v of Object.values(mappings[k])) text(v, k, 60);
  }
  const calendar = [];
  if (input.sprints) {
    keys(input.sprints, ["start", "days", "count", "calendar"], "sprints");
    if (input.sprints.calendar) {
      for (const s of list(input.sprints.calendar, "calendar")) {
        keys(s, ["name", "start", "days"], "calendar");
        calendar.push({
          name: text(s.name, "sprint.name", 60),
          start: date(s.start),
          days: integer(s.days, 1, 90, "sprint.days"),
        });
      }
    } else {
      const start = date(input.sprints.start),
        days = integer(input.sprints.days ?? 14, 1, 90, "sprints.days"),
        count = integer(input.sprints.count ?? 6, 1, 60, "sprints.count");
      for (let i = 0; i < count; i++)
        calendar.push({
          name: `S${i + 1}`,
          start: addDays(start, i * days),
          days,
        });
    }
    assert(
      calendar.length > 0 && calendar.length <= 60,
      "Calendário deve ter 1 a 60 sprints.",
    );
    for (let i = 0; i < calendar.length; i++) {
      assert(
        !calendar.slice(0, i).some((s) => s.name === calendar[i].name),
        "Sprint duplicada.",
      );
      if (i)
        assert(
          calendar[i].start >=
            addDays(calendar[i - 1].start, calendar[i - 1].days),
          "Sprints sobrepostas ou fora de ordem.",
        );
    }
  }
  if (profile === "sprints")
    assert(calendar.length > 0, "Perfil sprints exige calendário explícito.");
  const milestones = list(input.milestones ?? [], "milestones").map((m) => {
    keys(m, ["key", "title", "description", "dueOn", "repositories", "preserveExisting", "existingNumbers"], "milestone");
    assert(m.preserveExisting===undefined||typeof m.preserveExisting==="boolean","preserveExisting deve ser booleano.");
    const repositories = strings(m.repositories ?? target.repositories, "milestone.repositories");
    assert(
      repositories.length > 0 && repositories.every((repo) => target.repositories.includes(repo)),
      "Milestone deve apontar para repositórios do alvo.",
    );
    if(m.existingNumbers!==undefined){
      assert(m.existingNumbers&&typeof m.existingNumbers==="object"&&!Array.isArray(m.existingNumbers),"existingNumbers deve mapear repositórios para números.");
      for(const [repo,n] of Object.entries(m.existingNumbers)){
        assert(repositories.includes(repo),"Repositório do milestone fora do alvo.");
        integer(n,1,2147483647,"milestone.existingNumbers");
      }
      assert(m.preserveExisting===true,"existingNumbers exige preserveExisting: true.");
    }
    const result = {
      key: text(m.key, "milestone.key", 64),
      title: text(m.title, "milestone.title", 200),
      repositories,
      ...(m.preserveExisting!==undefined?{preserveExisting:m.preserveExisting}:{}),
      ...(m.existingNumbers!==undefined?{existingNumbers:m.existingNumbers}:{}),
      ...(m.description !== undefined
        ? { description: text(m.description, "milestone.description", 1000) }
        : {}),
      ...(m.dueOn !== undefined ? { dueOn: date(m.dueOn) } : {}),
    };
    assert(/^[a-zA-Z][\w-]*$/.test(result.key), "Chave de milestone inválida.");
    return result;
  });
  assert(
    new Set(milestones.map((m) => m.key)).size === milestones.length,
    "Chaves de milestone duplicadas.",
  );
  for (const repo of target.repositories) {
    const titles = milestones.filter((m) => m.repositories.includes(repo)).map((m) => m.title.toLowerCase());
    assert(new Set(titles).size === titles.length, `Milestone duplicado em ${repo}.`);
  }
  const areas = strings(input.areas, "areas");
  const sourceIssues = list(input.issues, "issues");
  assert(
    sourceIssues.length > 0 && sourceIssues.length <= 1000,
    "Informe 1 a 1000 issues.",
  );
  const issues = sourceIssues.map((i, index) => {
    keys(
      i,
      [
        "key",
        "title",
        "objective",
        "kind",
        "impact",
        "effort",
        "type",
        "priority",
        "size",
        "area",
        "repo",
        "sprint",
        "dependsOn",
        "tasks",
        "acceptance",
        "refs",
        "sourceIds",
        "labels",
        "number",
        "preserveContent",
        "planning",
        "milestone",
      ],
      "issue",
    );
    const key = text(i.key, "issue.key", 64);
    assert(/^[a-zA-Z][\w-]*$/.test(key), "Chave de issue inválida.");
    const repo = i.repo ?? target.repositories[0];
    assert(target.repositories.includes(repo), "Repositório fora do alvo.");
    const value = (explicit, map, keyName, fallback) => {
      if (explicit === null && fallback === null) return null;
      if (explicit !== undefined) return text(explicit, keyName, 60);
      if (i[keyName] !== undefined) {
        assert(Object.hasOwn(map, i[keyName]), `${keyName}: valor sem regra.`);
        return map[i[keyName]];
      }
      return fallback;
    };
    const type = value(i.type, mappings.typeByKind, "kind", defaults.type),
      priority = value(
        i.priority,
        mappings.priorityByImpact,
        "impact",
        defaults.priority,
      ),
      size = value(i.size, mappings.sizeByEffort, "effort", defaults.size);
    const sprint = i.sprint ?? null;
    assert(
      sprint === null || calendar.some((s) => s.name === sprint),
      "Sprint inexistente.",
    );
    const dependsOn = strings(i.dependsOn, "dependsOn");
    assert(
      dependencies || !dependsOn.length,
      "Dependências desativadas: remova dependsOn ou habilite o recurso.",
    );
    const area = i.area ?? null;
    if (area) {
      text(area, "area", 100);
      if (!areas.includes(area)) areas.push(area);
    }
    if (i.number !== undefined)
      integer(i.number, 1, 2147483647, "issue.number");
    assert(
      i.preserveContent === undefined || typeof i.preserveContent === "boolean",
      "preserveContent deve ser booleano.",
    );
    assert(
      !i.preserveContent || i.number,
      "preserveContent exige número explícito de issue.",
    );
    const planning = {};
    if (i.planning) {
      keys(i.planning, ["weight", "start", "end"], "planning");
      if (i.planning.weight !== undefined) {
        assert(
          typeof i.planning.weight === "number" &&
            Number.isFinite(i.planning.weight) &&
            i.planning.weight >= 0,
          "Peso deve ser número não negativo.",
        );
        planning.weight = i.planning.weight;
      }
      for (const n of ["start", "end"])
        if (i.planning[n] !== undefined) planning[n] = date(i.planning[n]);
      assert(
        !planning.start || !planning.end || planning.start <= planning.end,
        "Fim anterior ao início planejado.",
      );
    }
    const milestone = i.milestone;
    assert(
      milestone === undefined || milestone === null || typeof milestone === "string",
      "milestone deve ser uma chave definida ou null.",
    );
    if (typeof milestone === "string") {
      const spec = milestones.find((m) => m.key === milestone);
      assert(spec, `Milestone ${milestone} não declarado.`);
      assert(spec.repositories.includes(repo), `Milestone ${milestone} não se aplica a ${repo}.`);
    }
    const typeLabel = `type:${type.toLowerCase()}`;
    assert(typeMode !== "labels" || typeLabel.length <= 50, "O rótulo de tipo excede 50 caracteres.");
    const labels = [
      ...new Map(
        strings(i.labels, "labels").map((label) => [label.toLowerCase(), label]),
      ).values(),
    ];
    if (typeMode === "labels" && !labels.some((label) => label.toLowerCase() === typeLabel))
      labels.push(typeLabel);
    return {
      key,
      repo,
      title: text(i.title, "title", 200),
      objective: text(i.objective ?? i.title, "objective", 10000),
      type,
      typeLabel: typeMode === "labels" ? typeLabel : null,
      priority,
      size,
      area,
      sprint,
      dependsOn,
      tasks: strings(i.tasks, "tasks"),
      acceptance: strings(i.acceptance, "acceptance"),
      refs: strings(i.refs, "refs"),
      ...(i.sourceIds!==undefined?{sourceIds:strings(i.sourceIds,"sourceIds")}:{}),
      labels: labels.map((name) => {
        assert(
          name.length <= 50 && !/[\r\n]/.test(name),
          "Rótulo inválido (máximo 50 caracteres).",
        );
        return name;
      }),
      ...(i.number ? { number: i.number } : {}),
      preserveContent: i.preserveContent ?? false,
      planning,
      ...(milestone !== undefined ? { milestone } : {}),
      order: index,
    };
  });
  const byKey = new Map(issues.map((i) => [i.key, i]));
  assert(byKey.size === issues.length, "Chaves duplicadas.");
  const visited = new Set(),
    active = new Set(),
    ordered = [];
  function visit(i) {
    if (visited.has(i.key)) return;
    assert(!active.has(i.key), `Ciclo de dependências em ${i.key}.`);
    active.add(i.key);
    for (const dep of i.dependsOn) {
      assert(byKey.has(dep), `Dependência ${dep} inexistente.`);
      visit(byKey.get(dep));
    }
    active.delete(i.key);
    visited.add(i.key);
    ordered.push(i.key);
  }
  issues.forEach(visit);
  const warnings = [];
  for (const i of issues) {
    if (!i.acceptance.length && !i.preserveContent)
      warnings.push(
        `${i.key}: sem critérios específicos; não foram inventados.`,
      );
    for (const d of i.dependsOn) {
      const dep = byKey.get(d);
      if (
        i.sprint &&
        dep.sprint &&
        calendar.findIndex((s) => s.name === dep.sprint) >
          calendar.findIndex((s) => s.name === i.sprint)
      )
        warnings.push(`${i.key}: depende de ${d} alocada em sprint posterior.`);
    }
  }
  const selected = list(
    input.views ??
      profiles[profile].views.filter(
        (n) => n !== "Por funcionalidade" || areas.length,
      ),
    "views",
  );
  const roadmapSelected = selected.some(
    (entry) => (typeof entry === "string" ? entry : entry?.preset) === "Roadmap",
  );
  const fields = [
    {
      name: "Status",
      dataType: "SINGLE_SELECT",
      options: [
        ...new Set([
          "Backlog",
          "Ready",
          "In progress",
          "In review",
          "Done",
          ...flow.activeStatuses,
          ...flow.doneStatuses,
        ]),
      ],
    },
    {
      name: "Priority",
      dataType: "SINGLE_SELECT",
      options: [
        ...new Set([
          ...Object.values(mappings.priorityByImpact),
          defaults.priority,
          ...issues.map((i) => i.priority),
        ].filter((v) => v !== null)),
      ],
    },
    {
      name: "Tamanho",
      dataType: "SINGLE_SELECT",
      options: [
        ...new Set([
          ...Object.values(mappings.sizeByEffort),
          defaults.size,
          ...issues.map((i) => i.size),
        ].filter((v) => v !== null)),
      ],
    },
  ];
  if (areas.length)
    fields.push({
      name: "Funcionalidade",
      dataType: "SINGLE_SELECT",
      options: [...new Set(areas)],
    });
  if (calendar.length)
    fields.push({ name: "Sprint", dataType: "ITERATION", calendar });
  for (const [key, name, dataType] of [
    ["weight", "Peso", "NUMBER"],
    ["start", "Início planejado", "DATE"],
    ["end", "Entrega planejada", "DATE"],
  ])
    if (
      issues.some((i) => i.planning[key] !== undefined) ||
      (roadmapSelected && (key === "start" || key === "end"))
    )
      fields.push({ name, dataType });
  const visible = [
    "Title",
    "Status",
    ...(typeMode === "native" ? ["Type"] : ["Labels"]),
    "Priority",
    ...(calendar.length ? ["Sprint"] : []),
    "Tamanho",
    ...(areas.length ? ["Funcionalidade"] : []),
  ];
  const definitions = {
    "Kanban por sprints": {
      layout: "BOARD_LAYOUT",
      filter: "is:open",
      group: "Sprint",
      columns: "Status",
    },
    Sprints: { layout: "TABLE_LAYOUT", group: "Sprint" },
    Roadmap: { layout: "ROADMAP_LAYOUT", filter: "is:open", group: "Sprint" },
    "Por funcionalidade": { layout: "TABLE_LAYOUT", group: "Funcionalidade" },
    Kanban: { layout: "BOARD_LAYOUT", filter: "is:open", columns: "Status" },
    Backlog: { layout: "TABLE_LAYOUT" },
    Dependências: {
      layout: "TABLE_LAYOUT",
      filter: "is:open is:blocked",
      group: "Sprint",
    },
    "Evolução do acervo": {
      layout: "TABLE_LAYOUT",
      filter: "is:open -label:exemplo",
      group: "Status",
    },
  };
  const views = list(selected, "views").map((entry) => {
    const spec = typeof entry === "string" ? { preset: entry } : entry;
    keys(spec, ["preset", "name", "filter"], "view");
    const name = spec.preset;
    assert(definitions[name], `View desconhecida: ${name}.`);
    const v = {
      name: text(spec.name ?? name, "view.name", 100),
      preset: name,
      ...definitions[name],
      ...(spec.filter !== undefined ? { filter: spec.filter } : {}),
      visible: visible.filter(
        (n) => n !== "Funcionalidade" || name !== "Por funcionalidade",
      ),
    };
    assert(
      !v.group || fields.some((f) => f.name === v.group),
      "View exige campo ausente.",
    );
    return v;
  });
  const logicalNames = [
    "Status",
    "Priority",
    "Tamanho",
    "Funcionalidade",
    "Sprint",
    "Peso",
    "Início planejado",
    "Entrega planejada",
  ];
  keys(input.fieldNames ?? {}, logicalNames, "fieldNames");
  const fieldNames = Object.fromEntries(
    logicalNames.map((n) => [
      n,
      text(input.fieldNames?.[n] ?? n, "fieldNames", 100),
    ]),
  );
  assert(
    new Set(Object.values(fieldNames)).size === logicalNames.length,
    "Nomes de campos devem ser distintos.",
  );
  for (const f of fields) f.name = fieldNames[f.name] ?? f.name;
  for (const v of views) {
    v.visible = v.visible.map((n) => fieldNames[n] ?? n);
    if (v.group) v.group = fieldNames[v.group] ?? v.group;
    if (v.columns) v.columns = fieldNames[v.columns] ?? v.columns;
  }
  assert(
    new Set(views.map((v) => v.name)).size === views.length,
    "Views duplicadas.",
  );
  const plan = {
    version: 1,
    namespace,
    target,
    profile,
    typeMode,
    flow,
    dependencies,
    milestones,
    fieldNames,
    defaults,
    rules: mappings,
    calendar,
    fields,
    views,
    issues,
    ordered,
    warnings,
    limitations: capabilityNotes,
  };
  for (const issue of issues) renderIssue(plan, issue);
  plan.digest = hash(plan);
  return plan;
}
export function verifyPlan(plan) {
  const { digest, ...data } = plan;
  assert(hash(data) === digest, "Plano alterado ou inválido: gere novamente.");
  const regenerated = compile({ ...toInput(plan) });
  assert(
    regenerated.digest === digest,
    "Plano não corresponde ao contrato compilado.",
  );
  return plan;
}
function toInput(p) {
  return {
    version: 1,
    namespace: p.namespace,
    target: p.target,
    profile: p.profile,
    typeMode: p.typeMode,
    flow: p.flow,
    dependencies: p.dependencies,
    milestones: p.milestones,
    sprints: p.calendar.length ? { calendar: p.calendar } : undefined,
    areas: p.fields.find((f) => f.name === p.fieldNames.Funcionalidade)
      ?.options,
    fieldNames: p.fieldNames,
    defaults: p.defaults,
    rules: p.rules,
    views: p.views.map((v) => ({
      preset: v.preset,
      name: v.name,
      ...(v.filter !== undefined ? { filter: v.filter } : {}),
    })),
    issues: p.issues.map(({ order, typeLabel, ...i }) => i),
  };
}
export function renderIssue(plan, issue, resolved = {}) {
  if (issue.preserveContent) {
    const current = resolved[issue.key];
    const tag = marker(plan.namespace, issue.key);
    const original =
      current?.body ??
      "[Conteúdo existente será preservado durante a leitura remota.]";
    return {
      title: current?.title ?? issue.title,
      body: original.startsWith(tag) ? original : `${tag}\n\n${original}`,
    };
  }
  const sprint = plan.calendar.find((s) => s.name === issue.sprint);
  const prefix = `${issue.sprint ? `[${issue.sprint}]` : ""}${issue.size ? `[${issue.size}]` : ""}`;
  const title = `${prefix ? prefix + " " : ""}${issue.title}`;
  const section = (name, lines) =>
    lines.length ? `\n\n## ${name}\n\n${lines.join("\n")}` : "";
  const deps = issue.dependsOn.map((k) => resolved[k]?.html_url ?? `@${k}`);
  const body =
    `${marker(plan.namespace, issue.key)}\n\n## Objetivo\n\n${issue.objective}` +
    section(
      "Escopo e rastreabilidade",
      issue.refs.map((r) => `- ${r}`),
    ) +
    section("Planejamento", [
      [`Tipo: ${issue.type}`, ...(issue.priority ? [`Prioridade: ${issue.priority}`] : []), ...(issue.size ? [`Tamanho: ${issue.size}`] : [])].join(" | "),
      `Sprint: ${issue.sprint ?? "Sem sprint"}${sprint ? ` (${sprint.start} a ${addDays(sprint.start, sprint.days - 1)})` : ""}${issue.area ? ` | Funcionalidade: ${issue.area}` : ""}`,
    ]) +
    section(
      "Tarefas",
      issue.tasks.map((t) => `- [ ] ${t}`),
    ) +
    section(
      "Critérios de aceitação",
      issue.acceptance.map((t) => `- [ ] ${t}`),
    ) +
    section(
      "Dependências",
      deps.map((d) => `- Bloqueada por ${d}`),
    );
  assert(
    Buffer.byteLength(body, "utf8") <= 60000,
    "Corpo da issue excede limite seguro de 60 KB.",
  );
  assert(title.length <= 256, "Título final excede 256 caracteres.");
  return { title, body };
}
export function summary(plan) {
  return {
    digest: plan.digest,
    profile: plan.profile,
    typeMode: plan.typeMode,
    issues: plan.issues.length,
    dependencies: plan.issues.reduce((n, i) => n + i.dependsOn.length, 0),
    milestones: plan.milestones.length,
    sprints: plan.calendar.length,
    fields: plan.fields.map((f) => f.name),
    views: plan.views.map((v) => v.name),
    warnings: plan.warnings,
    limitations: plan.limitations,
  };
}
