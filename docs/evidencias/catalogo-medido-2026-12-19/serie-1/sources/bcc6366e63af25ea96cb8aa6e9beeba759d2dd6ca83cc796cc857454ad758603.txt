import { assert } from "./core.js";

// Formato explícito para fontes já escritas. Não interpreta prosa como requisito.
export function parseBacklogMarkdown(markdown) {
  assert(typeof markdown === "string" && Buffer.byteLength(markdown) <= 5_000_000, "Backlog Markdown acima de 5 MB.");
  const issues = [];
  let issue, section, objective = [];
  const scalar = new Set(["kind", "impact", "effort", "type", "priority", "size", "area", "sprint", "repo", "milestone"]);
  const lists = new Set(["dependsOn", "labels", "refs"]);
  const finish = () => {
    if (issue && objective.length) issue.objective = objective.join("\n");
    objective = [];
  };
  for (const [index, original] of markdown.replace(/^\uFEFF/, "").split(/\r?\n/).entries()) {
    const line = original.trim(), at = `Linha ${index + 1}`;
    if (!line) continue;
    if (!issue && /^# [^#]/.test(line)) continue;
    const heading = /^## ([a-zA-Z][\w-]*) \| (.+)$/.exec(line);
    if (heading) {
      finish();
      issue = { key: heading[1], title: heading[2] };
      issues.push(issue); section = null;
      continue;
    }
    assert(issue, `${at}: esperado título ## chave | título.`);
    const sub = /^### (Objetivo|Tarefas|Aceite|Planejamento)$/.exec(line);
    if (sub) { section = sub[1]; continue; }
    assert(section, `${at}: seção esperada.`);
    if (section === "Objetivo") {
      assert(!line.startsWith("#"), `${at}: título desconhecido.`);
      objective.push(line);
    } else if (section === "Tarefas" || section === "Aceite") {
      const bullet = /^- (?:\[ \] )?(.+)$/.exec(line);
      assert(bullet && !/^\[[xX]\]/.test(bullet[1]), `${at}: item de lista aberto esperado.`);
      const key = section === "Tarefas" ? "tasks" : "acceptance";
      (issue[key] ??= []).push(bullet[1]);
    } else {
      const field = /^- ([a-zA-Z]+):\s*(.+)$/.exec(line);
      assert(field && (scalar.has(field[1]) || lists.has(field[1]) || ["number", "preserveContent"].includes(field[1])), `${at}: campo de planejamento desconhecido.`);
      const [, key, value] = field;
      assert(!Object.hasOwn(issue, key), `${at}: campo repetido.`);
      if (key === "number") {
        assert(/^[1-9]\d*$/.test(value), `${at}: número de issue inválido.`);
        issue[key] = Number(value);
      } else if (key === "preserveContent") {
        assert(["true", "false"].includes(value), `${at}: preserveContent deve ser true ou false.`);
        issue[key] = value === "true";
      } else issue[key] = lists.has(key) ? value.split(",").map((v) => v.trim()).filter(Boolean) : value;
    }
  }
  finish();
  assert(issues.length > 0, "Nenhuma issue encontrada no Markdown.");
  return issues;
}
