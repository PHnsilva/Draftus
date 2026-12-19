const DAY = 24 * 60 * 60 * 1000;

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const value =
    sorted.length % 2
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2;
  return Math.round(value * 10) / 10;
}

function daysBetween(start, end) {
  const left = Date.parse(start),
    right = Date.parse(end);
  return Number.isFinite(left) && Number.isFinite(right) && right >= left
    ? Math.round(((right - left) / DAY) * 10) / 10
    : null;
}

export function summarizeFlow(data, flow, now = new Date().toISOString()) {
  const { project, statusField, items, histories, apiCalls } = data;
  const active = new Set(flow.activeStatuses);
  const done = new Set(flow.doneStatuses);
  const optionNames = new Map(
    (statusField.options ?? []).map((option) => [option.id, option.name]),
  );
  const historyById = new Map(histories.map((history) => [history.id, history]));
  const statusCounts = {};
  const transitionCounts = {};
  const cycleTimes = [];
  const leadTimes = [];
  const aging = [];
  let completions = 0,
    issuesWithHistory = 0,
    truncated = 0,
    activeWithoutAge = 0,
    doneWithoutHistory = 0,
    doneStatusMismatch = 0,
    itemsWithoutStatus = 0,
    historiesMissing = 0;

  const issueItems = items.filter((item) => item.content?.__typename === "Issue");
  for (const item of items) {
    if (item.content?.__typename !== "Issue") continue;
    const raw = item.fieldValues?.nodes?.find(
      (value) => value.field?.name === statusField.name,
    );
    const current = optionNames.get(raw?.optionId) ?? null;
    if (current) statusCounts[current] = (statusCounts[current] ?? 0) + 1;
    else itemsWithoutStatus++;

    const history = historyById.get(item.content.id);
    if (!history) {
      historiesMissing++;
      continue;
    }
    const events = history.events
      .filter((event) => event.project?.id === project.id)
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    if (events.length) issuesWithHistory++;
    if (history.truncated) truncated++;

    let cycleStart = null,
      activeStartedAt = null;
    for (const event of events) {
      const at = Date.parse(event.createdAt);
      const wasActive = active.has(event.previousStatus);
      const isActive = active.has(event.status);
      if (!wasActive && isActive) {
        cycleStart ??= at;
        activeStartedAt = at;
      } else if (!isActive) activeStartedAt = null;

      const key = `${event.previousStatus} → ${event.status}`;
      transitionCounts[key] = (transitionCounts[key] ?? 0) + 1;
      if (done.has(event.status)) {
        completions++;
        if (cycleStart !== null && at >= cycleStart) {
          cycleTimes.push((at - cycleStart) / DAY);
          cycleStart = null;
        }
        const lead = daysBetween(history.createdAt, event.createdAt);
        if (lead !== null) leadTimes.push(lead);
        activeStartedAt = null;
      }
    }
    if (current && active.has(current)) {
      const last = events.at(-1);
      if (activeStartedAt !== null && last?.status === current) {
        const age = daysBetween(new Date(activeStartedAt).toISOString(), now);
        if (age !== null) aging.push(age);
      } else activeWithoutAge++;
    }
    if (current && done.has(current)) {
      const last = events.at(-1);
      if (!last) doneWithoutHistory++;
      else if (last.status !== current) doneStatusMismatch++;
    }
  }

  const throughputByMonth = {};
  for (const history of histories) {
    for (const event of history.events) {
      if (event.project?.id !== project.id || !done.has(event.status)) continue;
      const month = event.createdAt.slice(0, 7);
      throughputByMonth[month] = (throughputByMonth[month] ?? 0) + 1;
    }
  }

  return {
    project: {
      number: project.number,
      title: project.title,
      url: project.url,
    },
    generatedAt: now,
    assumptions: {
      activeStatuses: [...active],
      doneStatuses: [...done],
    },
    metrics: {
      items: issueItems.length,
      workInProgress: issueItems.filter((item) => {
        const raw = item.fieldValues?.nodes?.find(
          (value) => value.field?.name === statusField.name,
        );
        return active.has(optionNames.get(raw?.optionId));
      }).length,
      completionTransitions: completions,
      completionsByMonth: Object.fromEntries(
        Object.entries(throughputByMonth).sort(([a], [b]) => a.localeCompare(b)),
      ),
      medianCycleTimeDays: median(cycleTimes),
      medianLeadTimeDays: median(leadTimes),
      medianWipAgeDays: median(aging),
      oldestWipAgeDays: aging.length ? Math.max(...aging) : null,
      currentItemsByStatus: Object.fromEntries(
        Object.entries(statusCounts).sort(([a], [b]) => a.localeCompare(b)),
      ),
      transitions: Object.fromEntries(
        Object.entries(transitionCounts).sort(([a], [b]) => a.localeCompare(b)),
      ),
    },
    coverage: {
      issuesWithStatusHistory: issuesWithHistory,
      issuesWithoutHistory: historiesMissing,
      issuesWithoutStatus: itemsWithoutStatus,
      activeIssuesWithoutAgeStart: activeWithoutAge,
      doneIssuesWithoutHistory: doneWithoutHistory,
      doneIssuesWithStatusMismatch: doneStatusMismatch,
      historiesOver100Events: truncated,
      nonIssueItemsIgnored: items.length - issueItems.length,
      complete:
        truncated === 0 &&
        historiesMissing === 0 &&
        itemsWithoutStatus === 0 &&
        activeWithoutAge === 0 &&
        doneWithoutHistory === 0 &&
        doneStatusMismatch === 0,
    },
    apiCalls,
  };
}
