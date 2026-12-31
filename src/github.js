import { spawn } from "node:child_process";
import { assert } from "./core.js";
import { resolveViewFields } from "./view-fields.js";

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}
export class Transport {
  constructor({
    token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN,
    fetchImpl = fetch,
    gh = process.env.GHPO_GH_PATH ?? "gh",
  } = {}) {
    this.token = token;
    this.fetchImpl = fetchImpl;
    this.gh = gh;
    this.calls = 0;
  }
  async request(method, path, body) {
    assert(/^\/(?!\/)[\w/?=&.%,-]+$/.test(path), "Caminho de API inválido.");
    this.calls++;
    if (this.token) {
      let response;
      try {
        response = await this.fetchImpl(`https://api.github.com${path}`, {
          method,
          redirect: "error",
          signal: AbortSignal.timeout(30000),
          headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${this.token}`,
            "X-GitHub-Api-Version": "2026-03-10",
            "Content-Type": "application/json",
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
      } catch {
        throw new ApiError(
          "Falha de rede. Reexecute para reconciliar antes de repetir mutações.",
        );
      }
      if (!response.ok)
        throw new ApiError(
          `GitHub HTTP ${response.status}. Confira conta, permissões e limites de API.`,
          response.status,
        );
      return response.status === 204 ? null : response.json();
    }
    return new Promise((resolve, reject) => {
      const args = [
        "api",
        "--hostname",
        "github.com",
        "--method",
        method,
        path.slice(1),
        "-H",
        "Accept: application/vnd.github+json",
        "-H",
        "X-GitHub-Api-Version: 2026-03-10",
        ...(body ? ["--input", "-"] : []),
      ];
      const child = spawn(this.gh, args, {
        shell: false,
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      });
      let output = "",
        size = 0;
      const timer = setTimeout(() => child.kill(), 30000);
      child.on("error", () => {
        clearTimeout(timer);
        reject(
          new ApiError(
            "GitHub CLI não encontrado. Instale gh e execute gh auth login, ou forneça GH_TOKEN.",
          ),
        );
      });
      child.stdout.on("data", (chunk) => {
        size += chunk.length;
        if (size > 20_000_000) child.kill();
        else output += chunk;
      });
      child.stderr.resume(); // Não propagar mensagens que possam conter conteúdo/credenciais.
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code !== 0) {
          let parsed;
          try {
            parsed = JSON.parse(output);
          } catch {}
          if (Array.isArray(parsed?.errors)) return resolve(parsed);
          reject(
            new ApiError(
              "GitHub CLI falhou. Confira autenticação, permissões e limites; nenhuma credencial foi registrada.",
              Number(parsed?.status) || undefined,
            ),
          );
        } else {
          try {
            resolve(output.trim() ? JSON.parse(output) : null);
          } catch {
            reject(new ApiError("Resposta GitHub inválida."));
          }
        }
      });
      child.stdin.on("error", () => {});
      child.stdin.end(body ? JSON.stringify(body) : undefined);
    });
  }
  async graphql(query, variables = {}) {
    const result = await this.request("POST", "/graphql", { query, variables });
    if (result.errors?.length)
      throw new ApiError(
        `GitHub GraphQL: ${result.errors.map((e) => e.type ?? "erro de contrato ou permissão").join(", ")}.`,
      );
    return result.data;
  }
  async pages(path) {
    const out = [];
    for (let page = 1; page <= 1000; page++) {
      const rows = await this.request(
        "GET",
        `${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`,
      );
      assert(Array.isArray(rows), "Resposta paginada inválida.");
      out.push(...rows);
      if (rows.length < 100) return out;
    }
    throw new ApiError("Limite local de paginação atingido; reduza o alvo.");
  }
}

export const FIELD_FRAGMENT = `... on ProjectV2FieldCommon { id databaseId name dataType isIssueField }
 ... on ProjectV2SingleSelectField { options { id name color description } }
 ... on ProjectV2IterationField { configuration { duration iterations { id title startDate duration } completedIterations { id title startDate duration } } }`;
const VIEW_FRAGMENT = `id name layout filter fields(first:100){nodes{... on ProjectV2FieldCommon{id name}} pageInfo{hasNextPage}} groupByFields(first:10){nodes{... on ProjectV2FieldCommon{id name}}} verticalGroupByFields(first:10){nodes{... on ProjectV2FieldCommon{id name}}}`;
export class GitHub {
  constructor(transport = new Transport()) {
    this.transport = transport;
  }
  async mutate(name, input, type, selection) {
    const data = await this.transport.graphql(
      `mutation($input:${type}!){${name}(input:$input){${selection}}}`,
      { input },
    );
    return data[name];
  }
  async connection(id, field, selection) {
    let after = null,
      out = [];
    do {
      const data = await this.transport.graphql(
        `query($id:ID!,$after:String){node(id:$id){... on ProjectV2{${field}(first:100,after:$after){nodes{${selection}} pageInfo{hasNextPage endCursor}}}}}`,
        { id, after },
      );
      const c = data.node?.[field];
      assert(c, "Project não encontrado ou sem acesso.");
      out.push(...c.nodes);
      after = c.pageInfo.hasNextPage ? c.pageInfo.endCursor : null;
    } while (after);
    return out;
  }
  async snapshot(plan, account) {
    const t = plan.target;
    const viewer = await this.transport.request("GET", "/user");
    assert(
      viewer.login.toLowerCase() === account.toLowerCase(),
      `Conta ativa ${viewer.login} difere da conta explícita ${account}.`,
    );
    const owner = await this.transport.request("GET", `/users/${t.owner}`);
    assert(
      owner.type.toLowerCase() === t.ownerType,
      "Tipo de owner não corresponde ao alvo.",
    );
    const repos = {};
    for (const repo of t.repositories) {
      const meta = await this.transport.request("GET", `/repos/${repo}`);
      assert(
        !meta.archived && !meta.disabled,
        `${repo}: repositório arquivado/desabilitado.`,
      );
      assert(
        meta.full_name.toLowerCase() === repo.toLowerCase(),
        "Repositório redirecionado: confirme o alvo.",
      );
      assert(meta.permissions?.push, `${repo}: permissão de escrita ausente.`);
      repos[repo] = {
        meta,
        issues: (
          await this.transport.pages(`/repos/${repo}/issues?state=all`)
        ).filter((i) => !i.pull_request),
        labels: await this.transport.pages(`/repos/${repo}/labels`),
        milestones: plan.milestones.some((m) => m.repositories.includes(repo))
          ? await this.transport.pages(`/repos/${repo}/milestones?state=all`)
          : [],
      };
      // A lista pode ainda não refletir uma criação/fechamento recente.
      for (const issue of plan.issues.filter((i) => i.repo === repo && i.number)) {
        const current = await this.transport.request("GET", `/repos/${repo}/issues/${issue.number}`);
        assert(!current.pull_request, "Número selecionado corresponde a um pull request.");
        repos[repo].issues = repos[repo].issues.filter((i) => i.number !== issue.number);
        repos[repo].issues.push(current);
      }
      if (plan.typeMode === "native") {
        const [ownerName, repoName] = repo.split("/");
        const data = await this.transport.graphql(
          "query($owner:String!,$name:String!){repository(owner:$owner,name:$name){issueTypes(first:100){nodes{id name isEnabled}pageInfo{hasNextPage}}}}",
          { owner: ownerName, name: repoName },
        );
        const catalog = data.repository?.issueTypes;
        assert(
          catalog && !catalog.pageInfo.hasNextPage,
          `Catálogo de tipos incompleto em ${repo}.`,
        );
        repos[repo].types = catalog.nodes;
        for (const issue of plan.issues.filter((i) => i.repo === repo))
          assert(
            catalog.nodes.some((v) => v.name === issue.type && v.isEnabled),
            `Tipo ${issue.type} indisponível em ${repo}. Configure um tipo existente.`,
          );
      } else repos[repo].types = [];
    }
    const types = Object.values(repos).flatMap((r) => r.types ?? []);
    const ownerField = t.ownerType === "organization" ? "organization" : "user";
    let project = null;
    if (t.projectNumber) {
      const data = await this.transport.graphql(
        `query($login:String!,$number:Int!){${ownerField}(login:$login){projectV2(number:$number){id number title public url}}}`,
        { login: t.owner, number: t.projectNumber },
      );
      project = data[ownerField]?.projectV2;
      assert(project, "Project alvo não encontrado.");
    }
    // Sem número, localizar pelo marcador no README, nunca somente por título.
    else {
      let after = null;
      do {
        const data = await this.transport.graphql(
          `query($login:String!,$after:String){${ownerField}(login:$login){projectsV2(first:100,after:$after){nodes{id number title public url readme}pageInfo{hasNextPage endCursor}}}}`,
          { login: t.owner, after },
        );
        const c = data[ownerField]?.projectsV2;
        assert(c, "Conta de Projects não acessível.");
        for (const p of c.nodes)
          if (p.readme?.includes(`<!-- ghpo-project:${plan.namespace} -->`)) {
            assert(!project, "Mais de um Project com o namespace.");
            project = p;
          }
        after = c.pageInfo.hasNextPage ? c.pageInfo.endCursor : null;
      } while (after);
    }
    const fields = project
      ? await this.connection(project.id, "fields", FIELD_FRAGMENT)
      : [];
    const linkedRepositories = project
      ? await this.connection(project.id, "repositories", "id nameWithOwner")
      : [];
    if (fields.some((f) => f.isIssueField)) {
      const native = await this.transport.request(
        "GET",
        t.ownerType === "organization"
          ? `/orgs/${t.owner}/issue-fields`
          : "/user/issue-fields",
      );
      for (const f of fields.filter((f) => f.isIssueField)) {
        const def = native.find((v) => v.name === f.name);
        assert(def, `Definição global do campo ${f.name} inacessível.`);
        f.nativeId = def.id;
        f.options = def.options ?? [];
      }
      for (const r of Object.values(repos))
        for (const issue of r.issues)
          if (!issue.issue_field_values)
            issue.issue_field_values = await this.transport.request(
              "GET",
              `/repos/${r.meta.full_name}/issues/${issue.number}/issue-field-values`,
            );
    }
    const views = project
      ? await this.connection(project.id, "views", VIEW_FRAGMENT)
      : [];
    for (const view of views)
      assert(
        !view.fields.pageInfo.hasNextPage,
        "View com mais de 100 campos: consulta incompleta.",
      );
    return {
      viewer: viewer.login,
      owner,
      repos,
      types,
      project,
      fields,
      linkedRepositories,
      views,
    };
  }
  async createProject(plan, ownerId) {
    let project;
    if (plan.target.templateId)
      project = (
        await this.mutate(
          "copyProjectV2",
          {
            ownerId,
            projectId: plan.target.templateId,
            title: plan.target.projectTitle,
            includeDraftIssues: false,
          },
          "CopyProjectV2Input",
          "projectV2{id number title public url readme}",
        )
      ).projectV2;
    else
      project = (
        await this.mutate(
          "createProjectV2",
          { ownerId, title: plan.target.projectTitle },
          "CreateProjectV2Input",
          "projectV2{id number title public url readme}",
        )
      ).projectV2;
    const readme = [
      project.readme ?? "",
      `<!-- ghpo-project:${plan.namespace} -->`,
    ]
      .filter(Boolean)
      .join("\n");
    await this.mutate(
      "updateProjectV2",
      { projectId: project.id, public: false, readme },
      "UpdateProjectV2Input",
      "projectV2{id}",
    );
    return project;
  }
  async validateStatusSyncTemplate(plan, ownerId) {
    const t = plan.target;
    assert(t.templateId && t.templateStatusSyncConfirmed === true,
      "Novo Project pessoal exige templateId privado com Sync with issue status confirmado na interface e templateStatusSyncConfirmed: true.");
    const data = await this.transport.graphql(
      `query($id:ID!){node(id:$id){... on ProjectV2{id public closed owner{... on User{id}}}}}`,
      { id: t.templateId },
    );
    const source = data.node;
    assert(source && source.id === t.templateId && !source.public && !source.closed && source.owner?.id === ownerId,
      "Template deve ser um Project pessoal privado, aberto e do mesmo proprietário.");
    const fields = await this.connection(source.id, "fields", FIELD_FRAGMENT);
    const status = fields.find(f => f.name === plan.fieldNames.Status && f.dataType === "SINGLE_SELECT");
    const required = plan.fields.find(f => f.name === plan.fieldNames.Status)?.options ?? [];
    const normalize = s => s.toLowerCase().replace(/\s+/g, " ").trim();
    const nativeStatuses = new Set(["draft", "backlog", "todo", "in progress", "in review", "done", "not planned", "duplicate"]);
    assert(required.every(n => nativeStatuses.has(normalize(n))),
      "Status do plano sem correspondência nativa. Use nomes de status do GitHub para sincronizar.");
    assert(status?.options && required.every(n => status.options.some(o => normalize(o.name) === normalize(n))),
      "Template sem opções de Status exigidas pelo plano; revise o template antes de criar.");
    return { id: source.id, statusOptions: status.options.map(o => o.name) };
  }
  async linkRepository(projectId, repositoryId) {
    return this.mutate("linkProjectV2ToRepository", { projectId, repositoryId },
      "LinkProjectV2ToRepositoryInput", "repository{id}");
  }
  async createMilestone(repo, spec) {
    return this.transport.request("POST", `/repos/${repo}/milestones`, {
      title: spec.title,
      state: "open",
      ...(spec.description !== undefined
        ? { description: spec.description }
        : {}),
      // GitHub normalizes due_on from a timestamp into a date. Midnight UTC
      // is interpreted as the previous calendar day; noon preserves date-only
      // values across the API's timezone conversion.
      ...(spec.dueOn ? { due_on: `${spec.dueOn}T12:00:00Z` } : {}),
    });
  }
  async createField(projectId, f) {
    const input = { projectId, name: f.name, dataType: f.dataType };
    if (f.options)
      input.singleSelectOptions = f.options.map((name, i) => ({
        name,
        description: "",
        color: ["GRAY", "BLUE", "YELLOW", "ORANGE", "GREEN"][i % 5],
      }));
    if (f.calendar)
      input.iterationConfiguration = {
        duration: f.calendar[0].days,
        startDate: f.calendar[0].start,
        iterations: f.calendar.map((s) => ({
          title: s.name,
          startDate: s.start,
          duration: s.days,
        })),
      };
    return (
      await this.mutate(
        "createProjectV2Field",
        input,
        "CreateProjectV2FieldInput",
        `projectV2Field{${FIELD_FRAGMENT}}`,
      )
    ).projectV2Field;
  }
  async updateField(field, spec) {
    const input = { fieldId: field.id };
    if (spec.options) {
      const hasOption = (name) =>
        field.options.some((option) =>
          field.name === "Status"
            ? option.name.toLowerCase() === name.toLowerCase()
            : option.name === name,
        );
      input.singleSelectOptions = [
        ...field.options.map((o) => ({
          id: o.id,
          name: o.name,
          color: o.color ?? "GRAY",
          description: o.description ?? "",
        })),
        ...spec.options
          .filter((name) => !hasOption(name))
          .map((name) => ({ name, color: "GRAY", description: "" })),
      ];
    }
    if (spec.calendar) {
      const old = [
        ...field.configuration.completedIterations,
        ...field.configuration.iterations,
      ];
      input.iterationConfiguration = {
        duration: field.configuration.duration,
        startDate:
          [...old].sort((a, b) => a.startDate.localeCompare(b.startDate))[0]
            ?.startDate ?? spec.calendar[0].start,
        iterations: [
          ...old.map((s) => ({
            id: s.id,
            title: s.title,
            startDate: s.startDate,
            duration: s.duration,
          })),
          ...spec.calendar
            .filter((s) => !old.some((o) => o.title === s.name))
            .map((s) => ({
              title: s.name,
              startDate: s.start,
              duration: s.days,
            })),
        ],
      };
    }
    await this.mutate(
      "updateProjectV2Field",
      input,
      "UpdateProjectV2FieldInput",
      `projectV2Field{${FIELD_FRAGMENT}}`,
    );
    return (
      await this.connection(field.projectId, "fields", FIELD_FRAGMENT)
    ).find((f) => f.id === field.id);
  }
  async createView(plan, project, view, fields) {
    const byName = new Map(fields.map((f) => [f.name, f]));
    const visible = resolveViewFields(view, fields).view.visible;
    {
      const id = (n) => {
        const v = byName.get(n)?.databaseId;
        assert(Number.isSafeInteger(v), `ID REST do campo ${n} indisponível.`);
        return v;
      };
      const body = {
        name: view.name,
        layout: view.layout.replace("_LAYOUT", "").toLowerCase(),
        filter: view.filter ?? "",
        ...(view.layout === "ROADMAP_LAYOUT"
          ? {}
          : { visible_fields: visible.map(id) }),
        ...(view.group ? { group_by: [id(view.group)] } : {}),
        ...(view.columns ? { vertical_group_by: [id(view.columns)] } : {}),
      };
      return this.transport.request(
        "POST",
        `/${plan.target.ownerType === "organization" ? "orgs" : "users"}/${plan.target.owner}/projectsV2/${project.number}/views`,
        body,
      );
    }
  }
  async items(projectId) {
    return this.connection(
      projectId,
      "items",
      `id type content{... on Issue{id} ... on DraftIssue{id title}} fieldValues(first:100){nodes{... on ProjectV2ItemFieldSingleSelectValue{field{... on ProjectV2FieldCommon{name}} optionId} ... on ProjectV2ItemFieldIterationValue{field{... on ProjectV2FieldCommon{name}} iterationId} ... on ProjectV2ItemFieldNumberValue{field{... on ProjectV2FieldCommon{name}} number} ... on ProjectV2ItemFieldDateValue{field{... on ProjectV2FieldCommon{name}} date}}pageInfo{hasNextPage}}`,
    );
  }
  async flowData(plan, account) {
    const t = plan.target;
    const viewer = await this.transport.request("GET", "/user");
    assert(
      viewer.login.toLowerCase() === account.toLowerCase(),
      `Conta ativa ${viewer.login} difere da conta explícita ${account}.`,
    );
    const owner = await this.transport.request("GET", `/users/${t.owner}`);
    assert(
      owner.type.toLowerCase() === t.ownerType,
      "Tipo de owner não corresponde ao alvo.",
    );
    const ownerField = t.ownerType === "organization" ? "organization" : "user";
    let project;
    if (t.projectNumber) {
      const data = await this.transport.graphql(
        `query($login:String!,$number:Int!){${ownerField}(login:$login){projectV2(number:$number){id number title public url}}}`,
        { login: t.owner, number: t.projectNumber },
      );
      project = data[ownerField]?.projectV2;
      assert(project, "Project alvo não encontrado.");
    } else {
      let after = null;
      do {
        const data = await this.transport.graphql(
          `query($login:String!,$after:String){${ownerField}(login:$login){projectsV2(first:100,after:$after){nodes{id number title public url readme}pageInfo{hasNextPage endCursor}}}}`,
          { login: t.owner, after },
        );
        const connection = data[ownerField]?.projectsV2;
        assert(connection, "Conta de Projects não acessível.");
        project = connection.nodes.find((p) =>
          p.readme?.includes(`<!-- ghpo-project:${plan.namespace} -->`),
        );
        after = project || !connection.pageInfo.hasNextPage
          ? null
          : connection.pageInfo.endCursor;
      } while (after);
      assert(project, "Project gerenciado não encontrado.");
    }
    const fields = await this.connection(project.id, "fields", FIELD_FRAGMENT);
    const items = await this.connection(
      project.id,
      "items",
      `id fieldValues(first:100){nodes{... on ProjectV2ItemFieldSingleSelectValue{field{... on ProjectV2FieldCommon{name}}optionId}}pageInfo{hasNextPage}} content{__typename ... on Issue{id}}`,
    );
    for (const item of items)
      assert(
        !item.fieldValues?.pageInfo?.hasNextPage,
        "Item com mais de 100 campos: leitura de métricas incompleta.",
      );
    const statusField = fields.find((f) => f.name === plan.fieldNames.Status);
    assert(statusField, `Campo ${plan.fieldNames.Status} não encontrado no Project.`);
    const issueIds = items
      .filter((item) => item.content?.__typename === "Issue")
      .map((item) => item.content.id);
    const histories = [];
    for (let offset = 0; offset < issueIds.length; offset += 25) {
      const ids = issueIds.slice(offset, offset + 25);
      const data = await this.transport.graphql(
        `query($ids:[ID!]!){nodes(ids:$ids){... on Issue{id createdAt timelineItems(first:100,itemTypes:[PROJECT_V2_ITEM_STATUS_CHANGED_EVENT]){nodes{... on ProjectV2ItemStatusChangedEvent{createdAt previousStatus status wasAutomated project{id}}}pageInfo{hasNextPage}}}}}`,
        { ids },
      );
      for (const issue of data.nodes.filter(Boolean))
        histories.push({
          id: issue.id,
          createdAt: issue.createdAt,
          events: issue.timelineItems.nodes,
          truncated: issue.timelineItems.pageInfo.hasNextPage,
        });
    }
    return {
      project,
      fields,
      statusField,
      items,
      histories,
      apiCalls: this.transport.calls ?? null,
    };
  }
  async addItem(projectId, contentId) {
    return (
      await this.mutate(
        "addProjectV2ItemById",
        { projectId, contentId },
        "AddProjectV2ItemByIdInput",
        "item{id}",
      )
    ).item;
  }
  async setValue(projectId, itemId, fieldId, value) {
    return this.mutate(
      "updateProjectV2ItemFieldValue",
      { projectId, itemId, fieldId, value },
      "UpdateProjectV2ItemFieldValueInput",
      "projectV2Item{id}",
    );
  }
  async clearValue(projectId, itemId, fieldId) {
    return this.mutate(
      "clearProjectV2ItemFieldValue",
      { projectId, itemId, fieldId },
      "ClearProjectV2ItemFieldValueInput",
      "projectV2Item{id}",
    );
  }
}
