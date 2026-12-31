import test from "node:test";
import assert from "node:assert/strict";
import { Transport, GitHub } from "../src/github.js";
test("transporte limita host, rejeita redirects e nunca expõe token em erro", async () => {
  const requests = [];
  const t = new Transport({
    token: "secret-fixture",
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return { ok: false, status: 403 };
    },
  });
  await assert.rejects(
    t.request("GET", "/user"),
    (e) => e.status === 403 && !e.message.includes("secret-fixture"),
  );
  assert.equal(requests[0].url, "https://api.github.com/user");
  assert.equal(requests[0].options.redirect, "error");
  await assert.rejects(t.request("GET", "//evil.example"), /inválido/);
});
test("paginação REST não perde segunda página", async () => {
  const t = new Transport();
  let n = 0;
  t.request = async () =>
    ++n === 1
      ? Array.from({ length: 100 }, (_, id) => ({ id }))
      : [{ id: 100 }];
  assert.equal((await t.pages("/repos/o/r/issues")).length, 101);
});
test("GraphQL com resposta HTTP 200 e errors não é sucesso", async () => {
  const t = new Transport();
  t.request = async () => ({
    errors: [{ type: "FORBIDDEN", message: "secret-content" }],
  });
  await assert.rejects(t.graphql("query{viewer{login}}"), /FORBIDDEN/);
});
test("cria milestone no repositório com descrição e data UTC", async () => {
  const sent = [];
  const api = new GitHub({
    request: async (...args) => {
      sent.push(args);
      return { number: 7 };
    },
  });
  const result = await api.createMilestone("org/app", {
    title: "MVP",
    description: "Entrega inicial",
    dueOn: "2027-01-30",
  });
  assert.deepEqual(result, { number: 7 });
  assert.equal(sent[0][0], "POST");
  assert.equal(sent[0][1], "/repos/org/app/milestones");
  assert.deepEqual(sent[0][2], {
    title: "MVP",
    state: "open",
    description: "Entrega inicial",
    due_on: "2027-01-30T12:00:00Z",
  });
});
test("consulta itens e eventos de status do Project em chamadas de leitura", async () => {
  const queries = [];
  const api = new GitHub({
    request: async (method, path) =>
      path === "/user"
        ? { login: "octocat" }
        : { type: "User" },
    graphql: async (query, variables) => {
      queries.push({ query, variables });
      if (query.includes("projectV2(number")) {
        return {
          user: {
            projectV2: {
              id: "P_1",
              number: 3,
              title: "Planejamento",
              url: "https://github.com/users/octocat/projects/3",
            },
          },
        };
      }
      return {
        nodes: [
          {
            id: "I_1",
            createdAt: "2027-01-01T00:00:00Z",
            timelineItems: {
              nodes: [
                {
                  previousStatus: "Backlog",
                  status: "In progress",
                  createdAt: "2027-01-02T00:00:00Z",
                  wasAutomated: false,
                  project: { id: "P_1" },
                },
              ],
              pageInfo: { hasNextPage: false },
            },
          },
        ],
      };
    },
  });
  api.connection = async (_id, field) =>
    field === "fields"
      ? [{ name: "Status", options: [{ id: "doing", name: "In progress" }] }]
      : [
          {
            id: "item-1",
            fieldValues: {
              nodes: [{ field: { name: "Status" }, optionId: "doing" }],
              pageInfo: { hasNextPage: false },
            },
            content: {
              __typename: "Issue",
              id: "I_1",
              createdAt: "2027-01-01T00:00:00Z",
              number: 1,
              url: "https://github.com/octocat/app/issues/1",
            },
          },
        ];
  const data = await api.flowData(
    {
      namespace: "demo",
      target: {
        owner: "octocat",
        ownerType: "user",
        projectNumber: 3,
      },
      fieldNames: { Status: "Status" },
    },
    "octocat",
  );
  assert.equal(data.project.id, "P_1");
  assert.equal(data.histories.length, 1);
  assert.equal(data.histories[0].events[0].status, "In progress");
  assert.equal(queries.length, 2);
  assert.match(queries[1].query, /PROJECT_V2_ITEM_STATUS_CHANGED_EVENT/);
  assert.deepEqual(queries[1].variables, { ids: ["I_1"] });
});
test("campos: preserva IDs, opções e iterações existentes ao ampliar", async () => {
  const api = new GitHub();
  const captured = [];
  api.mutate = async (name, input) => {
    captured.push({ name, input });
    return {};
  };
  api.connection = async () => [{ id: "f" }];
  await api.updateField(
    {
      id: "f",
      projectId: "p",
      options: [
        { id: "opt", name: "Custom", color: "BLUE", description: "Human" },
      ],
    },
    { options: ["Custom", "High"] },
  );
  assert.equal(captured[0].input.singleSelectOptions[0].id, "opt");
  assert.equal(captured[0].input.singleSelectOptions.length, 2);
  await api.updateField(
    {
      id: "s",
      projectId: "p",
      configuration: {
        duration: 7,
        completedIterations: [
          { id: "old", title: "S0", startDate: "2026-12-01", duration: 7 },
        ],
        iterations: [],
      },
    },
    { calendar: [{ name: "S1", start: "2026-12-08", days: 14 }] },
  );
  assert.equal(
    captured[1].input.iterationConfiguration.iterations[0].id,
    "old",
  );
  assert.equal(
    captured[1].input.iterationConfiguration.iterations[1].duration,
    14,
  );
});
test("view de organização usa REST com agrupamento e campos numéricos", async () => {
  const sent = [];
  const api = new GitHub({ request: async (...args) => sent.push(args) });
  await api.createView(
    { target: { owner: "org", ownerType: "organization" } },
    { number: 4 },
    {
      name: "Kanban por sprints",
      layout: "BOARD_LAYOUT",
      filter: "is:open",
      visible: ["Title", "Status"],
      group: "Sprint",
      columns: "Status",
    },
    [
      { name: "Title", id: "a", databaseId: 1 },
      { name: "Status", id: "b", databaseId: 2 },
      { name: "Sprint", id: "c", databaseId: 3 },
    ],
  );
  assert.equal(sent[0][1], "/orgs/org/projectsV2/4/views");
  assert.deepEqual(sent[0][2].group_by, [3]);
  assert.deepEqual(sent[0][2].vertical_group_by, [2]);
});

test("Project pessoal cria view agrupada pela API REST", async () => {
  let sent;
  const api = new GitHub({
    request: async (...args) => {
      sent = args;
      return { id: 1 };
    },
  });
  await api.createView(
    { target: { owner: "octocat", ownerType: "user" } },
    { number: 13 },
    {
      name: "Sprints",
      layout: "TABLE_LAYOUT",
      visible: ["Title"],
      group: "Sprint",
    },
    [
      { name: "Title", databaseId: 1 },
      { name: "Sprint", databaseId: 2 },
    ],
  );
  assert.equal(sent[1], "/users/octocat/projectsV2/13/views");
  assert.deepEqual(sent[2].group_by, [2]);
});
test("view pessoal envia somente IDs disponíveis, sem exigir Type", async () => {
  let sent;
  const api = new GitHub({ request: async (...args) => { sent = args; return {}; } });
  await api.createView({ target: { owner: "octocat", ownerType: "user" } }, { number: 1 },
    { name: "Backlog", layout: "TABLE_LAYOUT", visible: ["Title", "Type", "Labels", "Status"] },
    [{ name: "Title", databaseId: 1 }, { name: "Labels", databaseId: 2 }, { name: "Status", databaseId: 3 }]);
  assert.deepEqual(sent[2].visible_fields, [1, 2, 3]);
});
test("vínculo de repositório usa a mutação própria do Project", async () => {
  let request;
  const api = new GitHub({ graphql: async (...args) => { request = args; return { linkProjectV2ToRepository: { repository: { id: "R" } } }; } });
  await api.linkRepository("P", "R");
  assert.match(request[0], /linkProjectV2ToRepository/);
  assert.deepEqual(request[1].input, { projectId: "P", repositoryId: "R" });
});
test("template de status exige confirmação, propriedade, privacidade e opções compatíveis", async () => {
  const api = new GitHub({ graphql: async () => ({ node: { id: "PVT_source", public: false, closed: false, owner: { id: "U_1" } } }) });
  api.connection = async () => [{ name: "Status", dataType: "SINGLE_SELECT", options: [{ name: "Backlog" }, { name: "Done" }] }];
  const plan = { target: { templateId: "PVT_source", templateStatusSyncConfirmed: true }, fieldNames: { Status: "Status" }, fields: [{ name: "Status", options: ["Backlog", "Done"] }] };
  assert.equal((await api.validateStatusSyncTemplate(plan, "U_1")).id, "PVT_source");
  await assert.rejects(api.validateStatusSyncTemplate(plan, "U_2"), /mesmo proprietário/);
  await assert.rejects(api.validateStatusSyncTemplate({ ...plan, target: { templateId: "PVT_source" } }, "U_1"), /exige templateId/);
  plan.fields[0].options.push("Todo");
  await assert.rejects(api.validateStatusSyncTemplate(plan, "U_1"), /opções de Status/);
  plan.fields[0].options.push("Ready");
  api.connection = async () => [{ name: "Status", dataType: "SINGLE_SELECT", options: [{ name: "Backlog" }, { name: "Done" }, { name: "Ready" }] }];
  await assert.rejects(api.validateStatusSyncTemplate(plan, "U_1"), /sem correspondência nativa/);
  api.transport.graphql = async () => ({ node: { id: "PVT_source", public: true, closed: false, owner: { id: "U_1" } } });
  await assert.rejects(api.validateStatusSyncTemplate(plan, "U_1"), /privado/);
});
