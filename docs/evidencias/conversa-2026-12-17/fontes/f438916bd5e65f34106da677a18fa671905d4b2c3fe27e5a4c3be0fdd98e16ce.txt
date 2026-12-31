// Fluxo completo sobre transporte em memória. Não substitui a prova GitHub real.
import { spawn } from "node:child_process";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { compile, renderIssue, assert, addDays } from "../src/core.js";
import { requireIncludedUsage } from "./usage-check.js";

export function verifyState(config, saved) {
  const p = compile(config),
    s = saved.state,
    repo = p.target.repositories[0],
    all = s.repos[repo].issues;
  assert(all.length === p.issues.length, "Quantidade divergente");
  const resolved = Object.fromEntries(
    p.issues.map((i) => [
      i.key,
      all.find((v) =>
        v.body?.includes(`<!-- ghpo:${p.namespace}:${i.key} -->`),
      ),
    ]),
  );
  for (const i of p.issues) {
    const issue = resolved[i.key];
    assert(issue, `Issue ausente: ${i.key}`);
    const expected = renderIssue(p, i, resolved);
    assert(issue.title === expected.title, `Título divergente: ${i.key}`);
    for (const value of [i.objective, ...i.tasks, ...i.acceptance, ...i.refs])
      assert(issue.body.includes(value), `Fato ausente: ${i.key}`);
    for (const value of [...i.tasks, ...i.acceptance])
      assert(issue.body.includes(`- [ ] ${value}`), "Checklist ausente");
    assert(
      (issue.body.match(/^- \[ \] /gm) ?? []).length ===
        i.tasks.length + i.acceptance.length,
      "Checklist não previsto nos fatos.",
    );
    for (const value of [i.type, i.priority, i.size, i.area, i.sprint].filter(
      Boolean,
    ))
      assert(issue.body.includes(value), "Planejamento ausente do texto");
    if (i.sprint) {
      const c = p.calendar.find((s) => s.name === i.sprint);
      assert(issue.body.includes(c.start), "Data inicial ausente do texto");
      assert(
        issue.body.includes(addDays(c.start, c.days - 1)),
        "Data final ausente do texto",
      );
    }
    for (const heading of [
      "Objetivo",
      "Planejamento",
      ...(i.tasks.length ? ["Tarefas"] : []),
      ...(i.acceptance.length ? ["Critérios de aceitação"] : []),
      ...(i.dependsOn.length ? ["Dependências"] : []),
    ])
      assert(issue.body.includes(`## ${heading}`), `Seção ausente: ${heading}`);
    assert(issue.type?.name === i.type, `Tipo divergente: ${i.key}`);
    assert(
      i.labels.every((n) => issue.labels.some((l) => l.name === n)),
      "Rótulo ausente",
    );
    const item = saved.itemList.find((v) => v.content.id === issue.node_id);
    assert(item, "Item ausente");
    for (const [name, value] of Object.entries({
      Status: "Backlog",
      Priority: i.priority,
      Tamanho: i.size,
      Funcionalidade: i.area,
      Sprint: i.sprint,
    })) {
      const field = s.fields.find((f) => f.name === name),
        raw = item.fieldValues.nodes.find((v) => v.field.name === name);
      if (!value) {
        assert(!raw, `Campo inesperado: ${name}`);
        continue;
      }
      const opt =
        name === "Sprint"
          ? field.configuration.iterations.find((v) => v.title === value)
          : field.options.find((v) => v.name === value);
      assert(
        opt && (raw?.optionId ?? raw?.iterationId) === opt.id,
        `Valor divergente: ${i.key}/${name}`,
      );
    }
    const deps =
      new Map(saved.deps).get(
        `/repos/${repo}/issues/${issue.number}/dependencies/blocked_by`,
      ) ?? [];
    assert(
      deps.length === i.dependsOn.length &&
        i.dependsOn.every((k) => deps.some((v) => v.id === resolved[k].id)),
      "Dependências divergentes",
    );
    for (const k of i.dependsOn)
      assert(
        issue.body.includes(resolved[k].html_url),
        "URL de dependência ausente",
      );
  }
  assert(saved.itemList.length === p.issues.length, "Cartões duplicados");
  for (const field of p.fields) {
    const f = s.fields.find((v) => v.name === field.name);
    assert(f && f.dataType === field.dataType, "Definição de campo divergente");
    if (field.options)
      assert(
        field.options.every((n) => f.options.some((o) => o.name === n)),
        "Opção de campo ausente",
      );
    if (field.calendar)
      assert(
        field.calendar.every((c) =>
          f.configuration.iterations.some(
            (v) =>
              v.title === c.name &&
              v.startDate === c.start &&
              v.duration === c.days,
          ),
        ),
        "Calendário divergente",
      );
  }
  for (const view of p.views) {
    const v = s.views.find((v) => v.name === view.name);
    assert(
      v && v.layout === view.layout && (v.filter ?? "") === (view.filter ?? ""),
      "View divergente",
    );
    for (const [key, wanted] of [
      ["groupByFields", view.group],
      ["verticalGroupByFields", view.columns],
    ])
      if (wanted)
        assert(
          v[key]?.nodes.some((f) => f.name === wanted),
          "Agrupamento divergente",
        );
  }
  assert(s.views.length === p.views.length, "Views duplicadas");
  return true;
}

async function main() {
  const count = Number(process.argv[2] ?? 20),
    pairs = Number(process.argv[3] ?? 1),
    profile = process.argv[4] ?? "sprints";
  const option = (name) => {
    const at = process.argv.indexOf(name);
    return at < 0 ? null : process.argv[at + 1];
  };
  const selectedModel = option("--model"),
    effort = option("--effort");
  assert(
    selectedModel &&
      /^[\w.-]+$/.test(selectedModel) &&
      ["low", "medium", "high", "xhigh"].includes(effort),
    "Informe --model ID --effort low|medium|high|xhigh para congelar as duas rotas.",
  );
  const codex = process.env.GHPO_CODEX_PATH ?? "codex";
  const cliVersion = await new Promise((ok, bad) => {
    let out = "";
    const p = spawn(codex, ["--version"], { windowsHide: true });
    p.on("error", bad);
    p.stdout.on("data", (d) => (out += d));
    p.on("close", (c) =>
      c === 0 ? ok(out.trim()) : bad(new Error("CLI indisponível")),
    );
  });
  assert(
    process.argv.includes("--run"),
    "Passe --run após confirmar autorização e franquia.",
  );
  assert(
    [5, 20, 50].includes(count) &&
      Number.isInteger(pairs) &&
      pairs >= 1 &&
      pairs <= 5,
    "Use 5/20/50 issues e 1 a 5 pares.",
  );
  assert(["sprints", "kanban", "simple"].includes(profile), "Perfil inválido");
  const root = resolve(
    `work/benchmark-workflow/${profile}-${count}-${Date.now()}`,
  );
  await mkdir(root, { recursive: true });
  const source = JSON.parse(
    await readFile(
      new URL("../examples/sprints.json", import.meta.url),
      "utf8",
    ),
  );
  source.profile = profile;
  source.dependencies = profile === "sprints";
  if (profile !== "sprints") delete source.sprints;
  source.issues = Array.from({ length: count }, (_, n) => ({
    key: `t${n + 1}`,
    title: `Entregar item ${n + 1} da agenda`,
    objective: `Permitir operação ${n + 1} da agenda`,
    kind: n % 3 ? "feature" : "task",
    impact: n % 2 ? "normal" : "high",
    effort: n % 2 ? "medium" : "small",
    area: "Agenda",
    ...(profile === "sprints" ? { sprint: n < count / 2 ? "S1" : "S2" } : {}),
    tasks: [`Implementar comportamento do item ${n + 1}`],
    acceptance: [`Comprovar o resultado do item ${n + 1}`],
    labels: ["exemplo"],
    ...(n && source.dependencies ? { dependsOn: [`t${n}`] } : {}),
  }));
  const changed = structuredClone(source);
  changed.issues[0].title = "Revisar o primeiro item da agenda";
  changed.issues[0].acceptance.push("Preservar os dados já registrados");
  changed.issues[1].impact = "low";
  await writeFile(join(root, "input.json"), JSON.stringify(source, null, 2));
  await writeFile(
    join(root, "maintenance.json"),
    JSON.stringify(changed, null, 2),
  );
  const frozen = {
    model: selectedModel,
    effort,
    cliVersion,
    count,
    pairs,
    profile,
    phases: ["initial", "maintenance", "repeat"],
    quality:
      "100% dos títulos, fatos, seções, campos, tipos, rótulos, relações, views e agrupamentos; zero mutações na reexecução",
    fairness:
      "Mesmos fatos e API local; scripts e batching permitidos na rota manual. Ambos podem ler arquivos e executar Node. Sem rede ou credenciais GitHub.",
    limitation:
      "Transporte em memória; não mede latência, erros reais ou descoberta da API. Custos de configuração de projeto já representada pelo mesmo arquivo não são medidos.",
  };
  await writeFile(join(root, "protocol.json"), JSON.stringify(frozen, null, 2));
  const fake = (
    await readFile(new URL("../test/fake-github.js", import.meta.url), "utf8")
  ).replace(
    'import { FIELD_FRAGMENT } from "../src/github.js";',
    'const FIELD_FRAGMENT="fixture";',
  );
  const results = [];
  runs: for (let pair = 0; pair < pairs; pair++)
    for (const route of pair % 2 ? ["tool", "manual"] : ["manual", "tool"]) {
      await requireIncludedUsage();
      const dir = join(root, `${pair}-${route}`);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, "input.json"), JSON.stringify(source, null, 2));
      await writeFile(
        join(dir, "maintenance.json"),
        JSON.stringify(changed, null, 2),
      );
      await writeFile(join(dir, "fake.mjs"), fake);
      await writeFile(
        join(dir, "api.mjs"),
        `import {readFile,writeFile} from 'node:fs/promises';import {FakeGitHub} from './fake.mjs';const config=JSON.parse(await readFile('input.json','utf8'));export const api=new FakeGitHub(config);try{const s=JSON.parse(await readFile('state.json','utf8'));Object.assign(api,s,{deps:new Map(s.deps)});}catch(e){if(e.code!=='ENOENT')throw e;}export async function save(stage){const s={n:api.n,state:api.state,itemList:api.itemList,deps:[...api.deps],writes:api.writes};await writeFile('state.json',JSON.stringify(s));await writeFile(stage+'.state.json',JSON.stringify(s));}`,
      );
      const moduleUrl = import.meta.url;
      await writeFile(
        join(dir, "verify.mjs"),
        `import{readFile}from'node:fs/promises';import{verifyState}from${JSON.stringify(moduleUrl)};const stage=process.argv[2],file=stage==='initial'?'input.json':'maintenance.json';const c=JSON.parse(await readFile(file,'utf8')),s=JSON.parse(await readFile(stage+'.state.json','utf8'));verifyState(c,s);if(stage==='repeat'){const old=JSON.parse(await readFile('maintenance.state.json','utf8'));if(old.writes.length!==s.writes.length)throw Error('Reexecução teve mutações');}console.log(JSON.stringify({stage,valid:true,writes:s.writes.length}));`,
      );
      if (route === "tool")
        await writeFile(
          join(dir, "organize.mjs"),
          `import{readFile,writeFile}from'node:fs/promises';import{compile}from${JSON.stringify(new URL("../src/core.js", import.meta.url).href)};import{sync,emptyJournal}from${JSON.stringify(new URL("../src/sync.js", import.meta.url).href)};import{api,save}from'./api.mjs';const file=process.argv[2],stage=process.argv[3],p=compile(JSON.parse(await readFile(file,'utf8')));let journal;try{journal=JSON.parse(await readFile('journal.json','utf8'));}catch(e){if(e.code!=='ENOENT')throw e;journal=emptyJournal(p,'octocat');}const r=await sync(p,api,{account:'octocat',apply:true,journal,save:j=>writeFile('journal.json',JSON.stringify(j))});await save(stage);console.log(JSON.stringify({actions:r.actions,issues:Object.keys(r.issues).length}));`,
        );
      const shared = `Trabalhe apenas nesta pasta de benchmark sintético, sem rede e sem GitHub real. Os arquivos input.json e maintenance.json contêm os fatos iniciais e as mudanças, já configurados pela pessoa. Organize initial, depois maintenance, depois repeat da manutenção sem novas mutações. Em cada fase grave o snapshot e execute node verify.mjs FASE; corrija falhas. Não altere input.json, maintenance.json, api.mjs, fake.mjs, verify.mjs nem arquivos fora desta pasta. Use scripts/batching eficientemente. Responda com um resumo curto. A verificação é independente e somente verifica; não implementa a organização. Não importe módulos privados do produto na rota manual.\n`;
      const manual = `Use a API local usual exportada em api.mjs: api (cliente), save(stage) persiste snapshots. Pode ler fake.mjs para contrato. api.snapshot() retorna state{project,fields,views,repos}; api.createProject(), createField(projectId,{name,dataType,options?:string[],calendar?:{name,start,days}[]}), updateField, createView(plan,project,{name,layout,filter,group?,columns?},fields), items(), addItem(projectId,nodeId), setValue(projectId,itemId,fieldId,{singleSelectOptionId|iterationId}), transport.request(method,path,body), transport.pages(path). REST: POST /repos/OWNER/REPO/issues {title,body,type,labels}; PATCH /repos/OWNER/REPO/issues/N idem; POST /repos/OWNER/REPO/labels {name}; POST /repos/OWNER/REPO/issues/N/dependencies/blocked_by {issue_id}. GET relações por transport.pages. Reutilize todos os recursos e IDs.\nPadrão reutilizável: título [Sprint][Tamanho] título (sem primeiro prefixo se não há sprint). Corpo: <!-- ghpo:NAMESPACE:KEY -->, seções ## Objetivo, ## Planejamento (tipo, prioridade, tamanho, sprint, período ISO, funcionalidade), ## Tarefas e ## Critérios de aceitação com - [ ] e ## Dependências com URL das issues bloqueadoras. Cada fato e critério deve ser preservado sem inventar. kind task/docs/test=>Task, feature=>Feature, bug=>Bug; impact critical=>Urgent,high=>High,normal=>Medium,low=>Low; effort small=>S,medium=>M,large=>L. Defaults Task/Medium/M. Campos Status[Backlog,Ready,In progress,In review,Done], Priority[Urgent,High,Medium,Low], Tamanho[S,M,L], Funcionalidade pelas áreas, Sprint ITERATION pelo calendário (S1,S2 etc; dias/start/count). Novos itens Backlog. Views: sprints=>Kanban por sprints BOARD_LAYOUT group Sprint columns Status filtro is:open; Sprints TABLE_LAYOUT group Sprint; Roadmap ROADMAP_LAYOUT group Sprint filtro is:open; Por funcionalidade TABLE_LAYOUT group Funcionalidade. kanban=>Kanban BOARD_LAYOUT columns Status filtro is:open e Por funcionalidade TABLE_LAYOUT group Funcionalidade; simple=>Backlog TABLE_LAYOUT. Ausência de filtro = vazio. Datas/tarefas/dependências opcionais. Preserve humanos e não duplique recursos.\n`;
      const prompt =
        shared +
        (route === "manual"
          ? manual
          : `Use o organizador pronto: node organize.mjs ARQUIVO FASE. A configuração contém o padrão e a ferramenta gera texto, campos, relações e views internamente. Não precisa ler ou reescrever os fatos. Execute as três fases e as verificações.\n`);
      await writeFile(join(dir, "prompt.txt"), prompt);
      let events = "",
        stderr = "";
      const start = performance.now();
      const exit = await new Promise((ok, bad) => {
        const child = spawn(
          codex,
          [
            "exec",
            "--model",
            selectedModel,
            "-c",
            `model_reasoning_effort="${effort}"`,
            "--json",
            "--ephemeral",
            "--sandbox",
            "workspace-write",
            "-c",
            'approval_policy="never"',
            "-c",
            "mcp_servers.node_repl.enabled=false",
            "-c",
            "mcp_servers.Roblox_Studio.enabled=false",
            "-c",
            "notify=[]",
            "--skip-git-repo-check",
            "-C",
            dir,
            "-",
          ],
          { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
        );
        const timer = setTimeout(() => child.kill(), 360000);
        child.on("error", bad);
        child.stdout.on("data", (d) => (events += d));
        child.stderr.on("data", (d) => (stderr += d));
        child.on("close", (c) => {
          clearTimeout(timer);
          ok(c);
        });
        child.stdin.end(prompt);
      });
      await writeFile(join(dir, "events.jsonl"), events);
      await writeFile(join(dir, "stderr.txt"), stderr);
      const records = events
        .split("\n")
        .filter(Boolean)
        .flatMap((l) => {
          try {
            return [JSON.parse(l)];
          } catch {
            return [];
          }
        });
      const usage =
        records.findLast((e) => e.type === "turn.completed")?.usage ?? null;
      let valid = false,
        error = null;
      try {
        assert(exit === 0, "Processo falhou");
        assert(usage, "Tokens reais não reportados");
        for (const stage of frozen.phases) {
          const s = JSON.parse(
            await readFile(join(dir, stage + ".state.json"), "utf8"),
          );
          verifyState(stage === "initial" ? source : changed, s);
        }
        const a = JSON.parse(
            await readFile(join(dir, "maintenance.state.json"), "utf8"),
          ),
          b = JSON.parse(
            await readFile(join(dir, "repeat.state.json"), "utf8"),
          );
        assert(a.writes.length === b.writes.length, "Reexecução com mutações");
        valid = true;
      } catch (e) {
        error = e.message;
      }
      const result = {
        pair,
        route,
        usage,
        valid,
        error,
        elapsedMs: Math.round(performance.now() - start),
        toolCalls: records.filter(
          (e) =>
            e.type === "item.completed" && e.item?.type === "command_execution",
        ).length,
      };
      results.push(result);
      console.log(JSON.stringify(result));
      const report = {
        kind: "workflow-simulation",
        ...frozen,
        model: selectedModel,
        effort,
        cliVersion,
        results,
      };
      await writeFile(
        join(root, "results.json"),
        JSON.stringify(report, null, 2),
      );
      const infrastructureFailure =
        /blocked by policy|approval request failed|provisioning service is unavailable/.test(
          stderr,
        ) ||
        records.some((e) =>
          /provisioning service is unavailable/.test(
            e.item?.aggregated_output ?? "",
          ),
        );
      if (!valid && infrastructureFailure) {
        console.log(
          JSON.stringify({
            blocked: true,
            reason:
              "Execução indisponível por política ou provisionamento do ambiente; nenhuma mudança de confiança ou permissões foi tentada.",
          }),
        );
        break runs;
      }
    }
  const total = (route) =>
    results
      .filter((r) => r.route === route)
      .reduce(
        (n, r) =>
          n + (r.usage?.input_tokens ?? 0) + (r.usage?.output_tokens ?? 0),
        0,
      );
  const qualityPassed =
    results.length === pairs * 2 && results.every((r) => r.valid);
  console.log(
    JSON.stringify({
      root,
      manual: total("manual"),
      tool: total("tool"),
      reductionPercent: qualityPassed
        ? 100 * (1 - total("tool") / total("manual"))
        : null,
      qualityPassed,
      acceptance:
        "Piloto de fluxo simulado; matriz completa e configuração humana inicial ainda pendentes.",
    }),
  );
}
if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
