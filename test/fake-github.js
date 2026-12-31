import { FIELD_FRAGMENT } from "../src/github.js";
export class FakeGitHub {
  constructor(plan) {
    this.n = 0;
    this.projectNumber = 0;
    this.writes = [];
    this.fieldFragment = FIELD_FRAGMENT;
    this.state = {
      viewer: "octocat",
      owner: { node_id: "U_1" },
      project: null,
      fields: [],
      views: [],
      linkedRepositories: [],
      types: ["Task", "Feature", "Bug"].map((name) => ({
        name,
        is_enabled: true,
      })),
      repos: Object.fromEntries(
        plan.target.repositories.map((r) => [
          r,
            { meta: { node_id: `R_${r}` }, issues: [], labels: [], milestones: [] },
        ]),
      ),
    };
    this.itemList = [];
    this.deps = new Map();
    this.transport = {
      calls: 0,
      request: async (method, path, body) => this.request(method, path, body),
      pages: async (path) => {
        this.transport.calls++;
        return this.deps.get(path) ?? [];
      },
    };
  }
  id() {
    return String(++this.n);
  }
  async validateStatusSyncTemplate() {
    // O adaptador em memória simula um template privado confirmado.
    return { id: "PVT_test", statusOptions: [] };
  }
  snapshot() {
    return structuredClone(this.state);
  }
  async createProject() {
    this.writes.push("project");
    this.projectNumber++;
    this.state.project = {
      id: `PVT_${this.projectNumber}`,
      number: this.projectNumber,
      url: `https://github.com/users/octocat/projects/${this.projectNumber}`,
    };
    this.state.fields.push(
      { id: this.id(), databaseId: this.n, name: "Title", dataType: "TITLE" },
      {
        id: this.id(),
        databaseId: this.n,
        name: "Type",
        dataType: "ISSUE_TYPE",
      },
      { id: this.id(), databaseId: this.n, name: "Labels", dataType: "LABELS" },
    );
    return structuredClone(this.state.project);
  }
  async linkRepository(projectId, repositoryId) {
    this.writes.push("repository:link");
    this.state.linkedRepositories.push({ id: repositoryId });
  }
  connection(id, field) {
    return structuredClone(this.state[field]);
  }
  async createField(projectId, f) {
    this.writes.push("field");
    const result = {
      id: this.id(),
      databaseId: this.n,
      name: f.name,
      dataType: f.dataType,
      isIssueField: false,
      options: f.options?.map((name) => ({
        id: this.id(),
        name,
        color: "GRAY",
        description: "",
      })),
      configuration: {
        duration: 14,
        startDate: f.calendar?.[0].start,
        iterations:
          f.calendar?.map((s) => ({
            id: this.id(),
            title: s.name,
            startDate: s.start,
            duration: s.days,
          })) ?? [],
        completedIterations: [],
      },
    };
    this.state.fields.push(result);
    return structuredClone(result);
  }
  async updateField(f, spec) {
    this.writes.push("field:update");
    const old = this.state.fields.find((v) => v.id === f.id);
    if (spec.options)
      for (const name of spec.options)
        if (
          !old.options.some((o) =>
            old.name === "Status"
              ? o.name.toLowerCase() === name.toLowerCase()
              : o.name === name,
          )
        )
          old.options.push({ id: this.id(), name });
    return structuredClone(old);
  }
  async createView(plan, p, v, fields = this.state.fields) {
    this.writes.push("view");
    this.state.views.push({
      id: this.id(),
      name: v.name,
      layout: v.layout,
      filter: v.filter ?? "",
      groupByFields: {
        nodes: fields
          .filter((f) => f.name === v.group)
          .map((f) => ({ id: f.id, name: f.name })),
      },
      verticalGroupByFields: {
        nodes: fields
          .filter((f) => f.name === v.columns)
          .map((f) => ({ id: f.id, name: f.name })),
      },
      visibleFields: v.visible
        .map((name) => fields.find((f) => f.name === name))
        .filter(Boolean)
        .map((f) => ({ id: f.id, name: f.name })),
    });
  }
  async createMilestone(repo, spec) {
    this.writes.push("milestone");
    const milestone = {
      number: this.state.repos[repo].milestones.length + 1,
      title: spec.title,
      description: spec.description ?? "",
      due_on: spec.dueOn ? spec.dueOn + "T00:00:00Z" : null,
      state: "open",
    };
    this.state.repos[repo].milestones.push(milestone);
    return structuredClone(milestone);
  }
  items() {
    return structuredClone(this.itemList);
  }
  async addItem(projectId, contentId) {
    this.writes.push("item");
    const item = {
      id: this.id(),
      content: { id: contentId },
      fieldValues: { nodes: [], pageInfo: { hasNextPage: false } },
    };
    this.itemList.push(item);
    return structuredClone(item);
  }
  async setValue(projectId, itemId, fieldId, value) {
    this.writes.push("value");
    const item = this.itemList.find((v) => v.id === itemId),
      f = this.state.fields.find((v) => v.id === fieldId);
    const old = item.fieldValues.nodes.find((v) => v.field.name === f.name);
    const next = {
      field: { name: f.name },
      ...(f.dataType === "NUMBER"
        ? { number: value.number }
        : f.dataType === "DATE"
          ? { date: value.date }
          : value.iterationId
            ? { iterationId: value.iterationId }
            : { optionId: value.singleSelectOptionId }),
    };
    if (old) Object.assign(old, next);
    else item.fieldValues.nodes.push(next);
  }
  async clearValue(projectId, itemId, fieldId) {
    this.writes.push("value:clear");
    const item = this.itemList.find((v) => v.id === itemId),
      f = this.state.fields.find((v) => v.id === fieldId);
    item.fieldValues.nodes = item.fieldValues.nodes.filter(
      (v) => v.field.name !== f.name,
    );
  }
  async request(method, path, body) {
    this.transport.calls++;
    if (method !== "GET") this.writes.push(`${method} ${path}`);
    const match = path.match(/^\/repos\/([^/]+\/[^/]+)\/(.*)$/);
    if (!match) throw new Error(`Fake desconhecido ${path}`);
    const repo = this.state.repos[match[1]],
      tail = match[2];
    if (tail === "labels") {
      repo.labels.push({ name: body.name });
      return body;
    }
    if (tail === "issues") {
      const issue = {
        ...body,
        ...(body.type ? { type: { name: body.type } } : {}),
        ...(body.milestone !== undefined
          ? { milestone: { number: body.milestone } }
          : {}),
        labels: body.labels.map((name) => ({ name })),
        id: Number(this.id()),
        node_id: `I_${this.n}`,
        number: this.n,
        html_url: `https://github.com/${match[1]}/issues/${this.n}`,
      };
      repo.issues.push(issue);
      return structuredClone(issue);
    }
    if (tail.includes("/dependencies/")) {
      const dependency = Object.values(this.state.repos)
        .flatMap((r) => r.issues)
        .find((i) => i.id === body.issue_id);
      this.deps.set(path, [...(this.deps.get(path) ?? []), dependency]);
      return dependency;
    }
    const number = Number(tail.split("/")[1]),
      issue = repo.issues.find((i) => i.number === number);
    if (method === "GET") return structuredClone(issue);
    if (tail.includes("/issue-field-values")) {
      issue.issue_field_values ??= [];
      const field = this.state.fields.find(
        (f) =>
          f.nativeId === body?.issue_field_values?.[0]?.field_id ||
          (method === "DELETE" &&
            String(f.nativeId) === tail.split("/").at(-1)),
      );
      issue.issue_field_values = issue.issue_field_values.filter(
        (v) => v.issue_field_id !== field.nativeId,
      );
      if (method !== "DELETE")
        issue.issue_field_values.push({
          issue_field_id: field.nativeId,
          single_select_option: { name: body.issue_field_values[0].value },
        });
      return issue.issue_field_values;
    }
    Object.assign(issue, body, {
      ...(body.type ? { type: { name: body.type } } : {}),
      ...(body.milestone !== undefined
        ? {
            milestone:
              body.milestone === null
                ? null
                : { number: body.milestone },
          }
        : {}),
      labels: body.labels.map((name) => ({ name })),
    });
    return structuredClone(issue);
  }
}
