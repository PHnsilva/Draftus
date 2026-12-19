import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  compile,
  verifyPlan,
  renderIssue,
  date,
  addDays,
} from "../src/core.js";
const source = JSON.parse(
  await readFile(new URL("../examples/sprints.json", import.meta.url), "utf8"),
);
const fixture = () => structuredClone(source);
test("padrão de referência: quatro views, tipos, prioridade, tamanho, sprints e relações", () => {
  const p = compile(fixture());
  assert.equal(p.views.length, 4);
  assert.equal(p.issues[1].type, "Feature");
  assert.equal(p.issues[1].priority, "High");
  assert.equal(p.issues[1].size, "M");
  assert.equal(p.calendar[1].start, "2026-12-21");
  assert.equal(p.issues[3].sprint, null);
  assert.deepEqual(verifyPlan(p), p);
});
test("Roadmap prepara campos de data sem inventar prazo para issue", () => {
  const p = compile(fixture());
  assert.ok(p.fields.some((field) => field.name === "Início planejado"));
  assert.ok(p.fields.some((field) => field.name === "Entrega planejada"));
  assert.deepEqual(p.issues[0].planning, {});
});
test("modo labels usa type:* e troca Type por Labels nas views", () => {
  const c = fixture();
  c.typeMode = "labels";
  const p = compile(c);
  assert.equal(p.typeMode, "labels");
  assert.ok(p.issues.every((issue) => issue.labels.includes(issue.typeLabel)));
  assert.ok(
    p.views.every(
      (view) => view.visible.includes("Labels") && !view.visible.includes("Type"),
    ),
  );
  assert.deepEqual(verifyPlan(p), p);
});
test("milestones são declarados por chave e restritos aos repositórios escolhidos", () => {
  const c = fixture();
  c.milestones = [
    {
      key: "release",
      title: "Primeira entrega",
      description: "Marco do produto",
      dueOn: "2027-01-15",
    },
  ];
  c.issues[0].milestone = "release";
  const p = compile(c);
  assert.equal(p.milestones[0].dueOn, "2027-01-15");
  assert.equal(p.issues[0].milestone, "release");
  assert.deepEqual(verifyPlan(p), p);
  c.issues[0].milestone = "ausente";
  assert.throws(() => compile(c), /não declarado/);
});
test("renderiza conteúdo uma vez e resolve referências com URLs reais", () => {
  const p = compile(fixture()),
    i = p.issues[1];
  const out = renderIssue(p, i, {
    contrato: { html_url: "https://github.com/octocat/agenda/issues/42" },
  });
  assert.match(out.title, /^\[S1\]\[M\]/);
  assert.match(out.body, /- \[ \] Título vazio/);
  assert.match(out.body, /https:\/\/github.com\/octocat\/agenda\/issues\/42/);
  assert.match(out.body, /2026-12-07 a 2026-12-20/);
});
test("rejeita campos desconhecidos para não ignorar configuração", () => {
  const c = fixture();
  c.dependecies = true;
  assert.throws(() => compile(c), /campo desconhecido/);
});
test("detecta ciclo, dependência inexistente e chave duplicada", () => {
  const c = fixture();
  c.issues[0].dependsOn = ["busca"];
  assert.throws(() => compile(c), /Ciclo/);
  c.issues[0].dependsOn = ["ausente"];
  assert.throws(() => compile(c), /inexistente/);
  c.issues[0].dependsOn = [];
  c.issues[1].key = c.issues[0].key;
  assert.throws(() => compile(c), /duplicadas/);
});
test("desativar dependências exige remover relações declaradas", () => {
  const c = fixture();
  c.dependencies = false;
  assert.throws(() => compile(c), /desativadas/);
  for (const i of c.issues) delete i.dependsOn;
  assert.equal(compile(c).dependencies, false);
});
test("calendário aceita semanas variadas e rejeita sobreposição/data inválida", () => {
  const c = fixture();
  c.sprints = {
    calendar: [
      { name: "S1", start: "2026-12-07", days: 14 },
      { name: "S2", start: "2026-12-21", days: 7 },
    ],
  };
  assert.equal(compile(c).calendar[1].days, 7);
  c.sprints.calendar[1].start = "2026-12-20";
  assert.throws(() => compile(c), /sobrepostas/);
  assert.throws(() => date("2026-02-30"), /inválida/);
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
});
test("não inventa critérios e sinaliza planejamento inconsistente", () => {
  const c = fixture();
  delete c.issues[0].acceptance;
  c.issues[0].sprint = "S3";
  const p = compile(c);
  assert.ok(p.warnings.some((v) => v.includes("sem critérios")));
  assert.ok(p.warnings.some((v) => v.includes("posterior")));
  assert.doesNotMatch(
    renderIssue(p, p.issues[0]).body,
    /Critérios de aceitação/,
  );
});
test("perfil simples não exige sprint nem views excessivas", () => {
  const c = fixture();
  c.profile = "simple";
  delete c.sprints;
  c.dependencies = false;
  for (const i of c.issues) {
    delete i.sprint;
    delete i.dependsOn;
  }
  const p = compile(c);
  assert.deepEqual(
    p.views.map((v) => v.name),
    ["Backlog"],
  );
  assert.equal(p.calendar.length, 0);
});
test("overrides e regras configuráveis são preservados", () => {
  const c = fixture();
  c.rules = { sizeByEffort: { small: "P" } };
  c.issues[1].priority = "Urgent";
  const p = compile(c);
  assert.equal(p.issues[0].size, "P");
  assert.equal(p.issues[1].priority, "Urgent");
  assert.deepEqual(verifyPlan(p), p);
});
test("rejeita plano adulterado, repo fora do alvo e view incompatível", () => {
  const p = compile(fixture());
  p.target.owner = "outro";
  assert.throws(() => verifyPlan(p), /alterado/);
  const c = fixture();
  c.issues[0].repo = "other/agenda";
  assert.throws(() => compile(c), /fora do alvo/);
  c.issues[0].repo = "octocat/agenda";
  c.profile = "simple";
  delete c.sprints;
  for (const i of c.issues) delete i.sprint;
  c.views = ["Sprints"];
  assert.throws(() => compile(c), /ausente/);
});
