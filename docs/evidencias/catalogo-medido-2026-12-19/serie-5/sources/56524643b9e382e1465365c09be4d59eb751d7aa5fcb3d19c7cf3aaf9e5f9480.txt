import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { assert, compile } from "./core.js";
import { readJson, writeJson, withLock } from "./files.js";

const editable = new Set([
  "profile", "dependencies", "sprints", "areas", "typeMode", "defaults",
  "rules", "flow", "milestones", "views", "fieldNames",
]);
const sharedFields = new Set([
  "kind", "impact", "effort", "type", "priority", "size", "area", "sprint", "labels", "refs",
  "objective", "tasks", "acceptance",
]);
function object(value, name) {
  assert(value && typeof value === "object" && !Array.isArray(value), `${name}: objeto esperado.`);
}
function sharedValues(value = {}) {
  object(value, "common");
  for (const key of Object.keys(value))
    assert(sharedFields.has(key), `common.${key}: campo não permitido.`);
  for (const key of ["tasks", "acceptance"])
    assert(value[key] === undefined || Array.isArray(value[key]), `common.${key}: lista esperada.`);
  return value;
}
function mergeIssue(defaults, issue) {
  const result = { ...structuredClone(defaults), ...structuredClone(issue) };
  for (const key of ["tasks", "acceptance"]) {
    if (defaults[key] === undefined || issue[key] === undefined) continue;
    assert(Array.isArray(issue[key]), `${key}: lista esperada.`);
    result[key] = [...new Set([...defaults[key], ...issue[key]])];
  }
  return result;
}
function expandTemplate(issue, templates = {}) {
  object(issue, "issue");
  object(templates, "templates");
  const { template, values, ...overrides } = issue;
  if (template === undefined) {
    assert(values === undefined, "values exige template.");
    return overrides;
  }
  assert(typeof template === "string" && Object.hasOwn(templates, template), "Template inexistente.");
  const spec = templates[template];
  object(spec, "template");
  const allowed = ["title", "objective", "tasks", "acceptance"];
  for (const key of Object.keys(spec)) assert(allowed.includes(key), `template.${key}: campo não permitido.`);
  object(values, "values");
  const used = new Set();
  const render = (text) => {
    assert(typeof text === "string", "Template exige texto.");
    const result = text.replace(/\{\{([a-zA-Z][\w-]*)\}\}/g, (_, key) => {
      assert(Object.hasOwn(values, key) && typeof values[key] === "string", `Valor ausente ou inválido: ${key}.`);
      used.add(key);
      return values[key];
    });
    return result;
  };
  const rendered = {};
  for (const [key, value] of Object.entries(spec)) {
    if (key === "tasks" || key === "acceptance") {
      assert(Array.isArray(value), `template.${key}: lista esperada.`);
      rendered[key] = value.map(render);
    } else rendered[key] = render(value);
  }
  assert(Object.keys(values).every((key) => used.has(key)), "Valor não utilizado no template.");
  return { ...rendered, ...overrides };
}
export function expandCompactPlan(plan) {
  object(plan, "plan");
  const { common, chains, templates, ...config } = structuredClone(plan);
  const defaults = sharedValues(common);
  assert(Array.isArray(config.issues), "issues: lista esperada.");
  const issues = config.issues.map((issue) => {
      object(issue, "issue");
      return mergeIssue(defaults, expandTemplate(issue, templates));
    });
  if (chains !== undefined) {
    assert(Array.isArray(chains), "chains: lista esperada.");
    const byKey = new Map(issues.map((issue) => [issue.key, issue]));
    for (const chain of chains) {
      assert(Array.isArray(chain) && chain.length >= 2 && new Set(chain).size === chain.length,
        "Cada cadeia exige ao menos duas chaves distintas.");
      assert(chain.every((key) => typeof key === "string" && byKey.has(key)), "Cadeia contém chave inexistente.");
      for (let n = 1; n < chain.length; n++) {
        const issue = byKey.get(chain[n]);
        assert(issue.dependsOn === undefined || Array.isArray(issue.dependsOn), "dependsOn: lista esperada.");
        issue.dependsOn = [...new Set([...(issue.dependsOn ?? []), chain[n - 1]])];
      }
    }
  }
  return { version: 1, ...config, issues };
}
export function changePlan(config, changes) {
  object(changes, "changes");
  for (const key of Object.keys(changes))
    assert(key === "issues" || key === "common" || key === "templates" || editable.has(key), `changes.${key}: campo não editável.`);
  const next = structuredClone(config);
  const defaults = sharedValues(changes.common);
  for (const key of editable)
    if (Object.hasOwn(changes, key)) next[key] = structuredClone(changes[key]);
  if (Object.hasOwn(changes, "issues")) {
    assert(Array.isArray(changes.issues), "changes.issues: lista esperada.");
    const seen = new Set();
    for (const patch of changes.issues) {
      object(patch, "issue");
      assert(typeof patch.key === "string" && !seen.has(patch.key), "Chave ausente ou duplicada em changes.");
      seen.add(patch.key);
      const index = next.issues.findIndex((issue) => issue.key === patch.key);
      const expanded = expandTemplate(patch, changes.templates);
      if (index < 0) next.issues.push(mergeIssue(defaults, expanded));
      else next.issues[index] = { ...next.issues[index], ...expanded };
    }
  }
  compile(next);
  return next;
}

// O arquivo interno permite referenciar o mesmo plano nas próximas chamadas.
// O chamador valida a fronteira de caminhos antes de entrar aqui.
export async function withCompactPlan({ path, plan, changes }, run) {
  return withLock(path, async () => {
    let stored;
    try {
      stored = await readJson(path);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (plan !== undefined) {
      const initial = expandCompactPlan(plan);
      compile(initial);
      assert(!stored || isDeepStrictEqual(stored, initial),
        "Plano já existe. Use planId e changes para alterá-lo.");
      if (!stored) {
        stored = initial;
        await writeJson(path, stored, { exclusive: true });
      }
    } else {
      assert(stored, "Plano local não encontrado. Envie plan na primeira chamada.");
    }
    if (changes !== undefined) {
      const next = changePlan(stored, changes);
      if (!isDeepStrictEqual(next, stored)) await writeJson(path, next);
    }
    return run(path);
  });
}

export function compactPlanLocation(root, id) {
  assert(typeof id === "string" && /^[a-zA-Z][\w-]{0,63}$/.test(id) &&
    !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(id), "planId inválido.");
  return join(root, ".draftus", "plans", `${id}.json`);
}
