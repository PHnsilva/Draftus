import test from "node:test";
import assert from "node:assert/strict";
import { summarizeFlow } from "../src/metrics.js";

test("relatório compacto calcula throughput, tempo de ciclo e envelhecimento de WIP", () => {
  const data = {
    project: {
      id: "P_1",
      number: 3,
      title: "Planejamento",
      url: "https://github.com/users/octocat/projects/3",
    },
    statusField: {
      name: "Status",
      options: [
        { id: "todo", name: "Backlog" },
        { id: "doing", name: "In progress" },
        { id: "done", name: "Done" },
      ],
    },
    items: [
      {
        content: {
          __typename: "Issue",
          id: "I_1",
          createdAt: "2027-01-01T00:00:00Z",
        },
        fieldValues: {
          nodes: [{ field: { name: "Status" }, optionId: "done" }],
        },
      },
      {
        content: {
          __typename: "Issue",
          id: "I_2",
          createdAt: "2027-01-01T00:00:00Z",
        },
        fieldValues: {
          nodes: [{ field: { name: "Status" }, optionId: "doing" }],
        },
      },
      { content: { __typename: "DraftIssue" } },
    ],
    histories: [
      {
        id: "I_1",
        createdAt: "2027-01-01T00:00:00Z",
        events: [
          {
            previousStatus: "Backlog",
            status: "In progress",
            createdAt: "2027-01-02T00:00:00Z",
            project: { id: "P_1" },
          },
          {
            previousStatus: "In progress",
            status: "Done",
            createdAt: "2027-01-05T00:00:00Z",
            project: { id: "P_1" },
          },
        ],
        truncated: false,
      },
      {
        id: "I_2",
        createdAt: "2027-01-01T00:00:00Z",
        events: [
          {
            previousStatus: "Backlog",
            status: "In progress",
            createdAt: "2027-01-07T00:00:00Z",
            project: { id: "P_1" },
          },
        ],
        truncated: false,
      },
    ],
    apiCalls: 5,
  };
  const report = summarizeFlow(
    data,
    { activeStatuses: ["In progress"], doneStatuses: ["Done"] },
    "2027-01-10T00:00:00Z",
  );
  assert.equal(report.metrics.items, 2);
  assert.equal(report.metrics.workInProgress, 1);
  assert.equal(report.metrics.completionTransitions, 1);
  assert.deepEqual(report.metrics.completionsByMonth, { "2027-01": 1 });
  assert.equal(report.metrics.medianCycleTimeDays, 3);
  assert.equal(report.metrics.medianLeadTimeDays, 4);
  assert.equal(report.metrics.medianWipAgeDays, 3);
  assert.equal(report.metrics.oldestWipAgeDays, 3);
  assert.equal(report.coverage.nonIssueItemsIgnored, 1);
  assert.equal(report.coverage.complete, true);
  assert.equal(JSON.stringify(report).includes("I_1"), false);
});

test("marca cobertura incompleta se a timeline excede 100 eventos ou falta Status", () => {
  const data = {
    project: { id: "P", number: 1, title: "Teste", url: "https://example.test" },
    statusField: { name: "Status", options: [] },
    items: [
      {
        content: { __typename: "Issue", id: "I" },
        fieldValues: { nodes: [] },
      },
    ],
    histories: [{ id: "I", createdAt: null, events: [], truncated: true }],
  };
  const report = summarizeFlow(
    data,
    { activeStatuses: ["In progress"], doneStatuses: ["Done"] },
    "2027-01-10T00:00:00Z",
  );
  assert.equal(report.coverage.historiesOver100Events, 1);
  assert.equal(report.coverage.issuesWithoutStatus, 1);
  assert.equal(report.coverage.complete, false);
});

test("marca cobertura incompleta se um item concluído não tem evento final correspondente", () => {
  const data = {
    project: { id: "P", number: 1, title: "Teste", url: "https://example.test" },
    statusField: {
      name: "Status",
      options: [{ id: "done", name: "Done" }],
    },
    items: [
      {
        content: { __typename: "Issue", id: "I" },
        fieldValues: {
          nodes: [{ field: { name: "Status" }, optionId: "done" }],
        },
      },
    ],
    histories: [{ id: "I", createdAt: "2027-01-01T00:00:00Z", events: [], truncated: false }],
  };
  const report = summarizeFlow(
    data,
    { activeStatuses: ["In progress"], doneStatuses: ["Done"] },
    "2027-01-10T00:00:00Z",
  );
  assert.equal(report.coverage.doneIssuesWithoutHistory, 1);
  assert.equal(report.coverage.complete, false);
});
