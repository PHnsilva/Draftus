#!/usr/bin/env node
import { resolve, dirname, basename, relative, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { realpath } from "node:fs/promises";
import { compile, summary, profiles, assert, verifyPlan } from "../src/core.js";
import { readJson, writeJson, withLock } from "../src/files.js";
import { GitHub } from "../src/github.js";
import { sync, emptyJournal } from "../src/sync.js";
import { summarizeFlow } from "../src/metrics.js";
import { reconcile } from "../src/reconcile.js";
import {handoffPreview} from "../src/handoff.js";
import {nativeWorkPlan} from "../src/work-artifacts.js";
import {prepareWorkResult, saveWorkResult} from "../src/work-result.js";
import {stat} from "node:fs/promises";
import {organizationPreview,organizationMarkdown} from "../src/organization.js";
import {writeFile} from "node:fs/promises";

const HELP = `Draftus (ghpo) - organização local de GitHub Issues e Projects

init CONFIG --repo OWNER/REPO --owner-type user|organization --profile sprints|kanban|simple
  [--start YYYY-MM-DD --days 14 --count 6 --dependencies true|false --areas A,B]
  [--type-mode native|labels --active-statuses A,B --done-statuses C]
  Sem --repo, abre configuração guiada. Não escreve no GitHub.
configure CONFIG           Ajusta finalidade e preferências por menu.
add CONFIG --key KEY --title TÍTULO [--kind task|feature|bug|docs|test]
  [--impact critical|high|normal|low --effort small|medium|large]
  [--sprint S1 --area ÁREA --depends KEY,KEY --milestone KEY --repo OWNER/REPO]
  [--objective TEXTO --task TEXTO --accept TEXTO --ref TEXTO --label NOME]
  --task, --accept, --ref e --label podem se repetir. Sem --title, abre menu.
plan CONFIG --out PLAN     Compila tudo localmente; retorna resumo compacto.
organize CONFIG --account LOGIN [--yes] [--journal JOURNAL] [--full]
  [--work-result FILE --stage-result FILE --project-root ROOT]
  Compila e consulta/aplica em uma chamada, sem reescrever os fatos no chat.
  Com --yes, salva o resultado aplicado e, opcionalmente, o descritor MyTools.
reconcile CONFIG --account LOGIN [--yes]
  Vincula issues existentes e aplica apenas campos, dependências e views declarados.
show PLAN [--full]         Mostra resumo ou plano completo.
preview PLAN --account LOGIN [--journal JOURNAL]    Consulta diferenças remotas.
apply PLAN --account LOGIN --yes [--journal JOURNAL] [--ack-uncertain] [--adopt-existing]
  Aplica o plano autorizado. --ack-uncertain só após conferir mutação incerta.
  --adopt-existing exige number e preserveContent; também vale em organize/preview.
metrics CONFIG --account LOGIN
  Consulta métricas de fluxo sob demanda; não cria arquivos nem roda em organize.
options                   Perfis e convenções disponíveis.
organization-preview INPUT --snapshot SNAPSHOT --out PREVIEW [--md MARKDOWN --journal JOURNAL]
  Compara dados locais estruturados; sem autenticação, IA ou escrita no GitHub.
handoff-preview PASSAGEM --out CONFIG --repo OWNER/REPO --owner-type user|organization
  [--profile kanban|simple --planning JSON --project-number NUMERO]
  [--review-out REVIEW --namespace NOME --result RESULT --project-root ROOT] Prévia local e revisão separada; sem GitHub.

Requer Node >=24. Gravação GitHub: gh autenticado ou GH_TOKEN da própria pessoa.
Sem API de IA, servidor, telemetria ou dependências npm. Veja docs/uso.md.
`;
export function parse(args) {
  const [command, ...rest] = args,
    flags = {},
    positionals = [];
  const boolean = ["yes", "full", "ack-uncertain", "adopt-existing", "help"];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      assert(k, "Flag vazia.");
      const value = boolean.includes(k) ? true : rest[++i];
      assert(
        value !== undefined && !String(value).startsWith("--"),
        `Falta valor para --${k}.`,
      );
      if (["task", "accept", "ref", "label"].includes(k))
        flags[k] = [...(flags[k] ?? []), value];
      else {
        assert(!(k in flags), `Flag --${k} duplicada.`);
        flags[k] = value;
      }
    } else positionals.push(a);
  }
  return { command, flags, positionals };
}
const number = (v, fallback) => (v === undefined ? fallback : Number(v));
const csv = (v) =>
  v
    ? v
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
async function wizardConfig(config) {
  assert(
    stdin.isTTY,
    "Entrada não interativa: informe --repo, --owner-type e --profile.",
  );
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    const ask = async (q, old) => {
      const value = await rl.question(
        `${q}${old !== undefined ? ` [${old}]` : ""}: `,
      );
      return value.trim() || old;
    };
    const repo = await ask(
      "Repositório owner/repo",
      config?.target.repositories[0],
    );
    const ownerType = await ask(
      "Owner: user ou organization",
      config?.target.ownerType ?? "user",
    );
    const profile = await ask(
      "Finalidade: sprints, kanban ou simple",
      config?.profile ?? "sprints",
    );
    const dependencies = await ask(
      "Dependências: true ou false",
      String(config?.dependencies ?? profiles[profile]?.dependencies ?? false),
    );
    const areas = await ask(
      "Funcionalidades separadas por vírgula",
      config?.areas?.join(",") ?? "",
    );
    const typeMode = await ask(
      "Tipo de issue: native ou labels",
      config?.typeMode ?? "native",
    );
    const activeStatuses = await ask(
      "Status ativos, separados por vírgula",
      config?.flow?.activeStatuses?.join(",") ?? "In progress",
    );
    const doneStatuses = await ask(
      "Status concluídos, separados por vírgula",
      config?.flow?.doneStatuses?.join(",") ?? "Done",
    );
    const sprints =
      profile === "sprints"
        ? {
            start: await ask(
              "Início da primeira sprint YYYY-MM-DD",
              config?.sprints?.start,
            ),
            days: Number(
              await ask("Duração em dias", config?.sprints?.days ?? 14),
            ),
            count: Number(
              await ask("Quantidade de sprints", config?.sprints?.count ?? 6),
            ),
          }
        : undefined;
    assert(
      ["true", "false"].includes(dependencies),
      "Dependências: use true ou false.",
    );
    return {
      ...config,
      version: 1,
      namespace: config?.namespace ?? "projeto",
      target: {
        ...config?.target,
        owner: repo.split("/")[0],
        ownerType,
        repositories: [repo],
        projectTitle: config?.target?.projectTitle ?? "Projeto",
      },
      profile,
      typeMode,
      flow: {
        activeStatuses: csv(activeStatuses),
        doneStatuses: csv(doneStatuses),
      },
      dependencies: dependencies === "true",
      areas: csv(areas),
      sprints,
      issues: config?.issues ?? [],
    };
  } finally {
    rl.close();
  }
}
export async function main(args = process.argv.slice(2), {createGitHub = () => new GitHub()} = {}) {
  const { command, flags: f, positionals: p } = parse(args);
  const allowed = {
    "organization-preview":["snapshot","out","md","journal"],
    "handoff-preview":["out","repo","owner-type","review-out","namespace","result","project-root","profile","planning","project-number"],
    init: [
      "repo",
      "owner-type",
      "profile",
      "start",
      "days",
      "count",
      "dependencies",
      "type-mode",
      "active-statuses",
      "done-statuses",
      "areas",
      "namespace",
      "project-title",
      "project-number",
    ],
    configure: [],
    add: [
      "key",
      "title",
      "kind",
      "impact",
      "effort",
      "sprint",
      "area",
      "depends",
      "repo",
      "objective",
      "task",
      "accept",
      "ref",
      "label",
      "milestone",
      "type",
      "priority",
      "size",
    ],
    plan: ["out"],
    organize: [
      "account",
      "journal",
      "work-result",
      "stage-result",
      "project-root",
      "yes",
      "full",
      "ack-uncertain",
      "adopt-existing",
    ],
    show: ["full"],
    preview: ["account", "journal", "full", "adopt-existing"],
    apply: [
      "account",
      "journal",
      "yes",
      "ack-uncertain",
      "full",
      "adopt-existing",
    ],
    options: [],
    metrics: ["account"],
    reconcile: ["account", "yes"],
    help: [],
  };
  if (
    !command ||
    command === "help" ||
    command === "--help" ||
    command === "-h" ||
    f.help
  ) {
    stdout.write(HELP);
    return;
  }
  assert(allowed[command], `Comando desconhecido: ${command}.`);
  for (const k of Object.keys(f))
    assert(
      allowed[command].includes(k),
      `Flag --${k} inválida para ${command}.`,
    );
  if (command === "options")
    return {
      profiles,
      defaults: { type: "Task", priority: "Medium", size: "M" },
      rules: {
        kind: "Tipo existente",
        impact: "Prioridade",
        effort: "Tamanho",
      },
      typeModes: {
        native: "Usa tipos de issue existentes no GitHub.",
        labels: "Usa rótulos type:* sem depender de tipos globais.",
      },
      flowDefaults: { activeStatuses: ["In progress"], doneStatuses: ["Done"] },
    };
  assert(p.length === 1, "Informe exatamente um arquivo.");
  const path = resolve(p[0]);
  if(command==="organization-preview"){
    assert(f.snapshot&&f.out,"Informe --snapshot e --out.");
    const targets=[resolve(f.out),...(f.md?[resolve(f.md)]:[])];
    assert(new Set(targets).size===targets.length&&!targets.some(t=>[path,resolve(f.snapshot),...(f.journal?[resolve(f.journal)]:[])].includes(t)),"Preserve entradas e use saídas distintas.");
    for(const target of targets)await stat(target).then(()=>{throw Error("Saída já existe.");},e=>{if(e.code!=="ENOENT")throw e;});
    const preview=organizationPreview(await readJson(path),await readJson(f.snapshot),{journal:f.journal?await readJson(f.journal):undefined});
    await writeJson(targets[0],preview,{exclusive:true});
    if(f.md)await writeFile(targets[1],organizationMarkdown(preview),{flag:"wx",mode:0o600});
    return {preview:targets[0],digest:preview.digest,actions:preview.operations.length,pending:preview.pending.length,githubWrites:0};
  }
  if(command==="handoff-preview"){
    assert(f.out&&f.repo&&f["owner-type"],"Informe --out, --repo e --owner-type; nenhuma autenticação é necessária.");
    const out=resolve(f.out),review=resolve(f["review-out"]??f.out+".review.json");
    assert(out!==path&&review!==path&&out!==review,"Preserve a passagem e use saídas separadas.");
    const resultPath=f.result?resolve(f.result):null,workPlanPath=resultPath?out+".work-plan.json":null,projectRoot=resolve(f["project-root"]??process.cwd());
    const outputRelative=destination=>{const r=relative(projectRoot,destination);assert(r&&!isAbsolute(r)&&!r.split(/[\\/]/).includes(".."),"Saída do resultado deve estar dentro da pasta do projeto.");return r.replaceAll("\\","/");};
    if(resultPath){
      assert(new Set([path,out,review,workPlanPath,resultPath]).size===5,"Resultado deve usar arquivo separado.");[out,review,workPlanPath,resultPath].forEach(outputRelative);
      const actualRoot=await realpath(projectRoot);
      const futureRealpath=async destination=>{let parent=destination;const suffix=[];for(;;){try{return join(await realpath(parent),...suffix);}catch(e){if(e.code!=="ENOENT")throw e;const next=dirname(parent);assert(next!==parent,"Não foi possível resolver saída.");suffix.unshift(basename(parent));parent=next;}}};
      const resolved=[];
      for(const destination of [out,review,workPlanPath,resultPath]){const actual=await futureRealpath(destination),r=relative(actualRoot,actual);assert(r&&!isAbsolute(r)&&!r.split(/[\\/]/).includes(".."),"Saída resolve para fora da pasta real do projeto (link/junction).");resolved.push(process.platform==="win32"?actual.toLowerCase():actual);}
      assert(new Set(resolved).size===resolved.length,"Saídas colidem após resolução de links/junctions.");
    }
    for(const destination of [out,review,...(resultPath?[workPlanPath,resultPath]:[])]){try{await stat(destination);throw new Error("Saída já existe: escolha outro caminho.");}catch(e){if(e.code!=="ENOENT")throw e;}}
    const input=await readJson(path);
    const result=handoffPreview(input,{target:{owner:f.repo.split("/")[0],ownerType:f["owner-type"],repositories:[f.repo],...(f["project-number"]?{projectNumber:Number(f["project-number"])}:{})},namespace:f.namespace,reference:basename(path),profile:f.profile??"kanban",planning:f.planning?await readJson(f.planning):{}});
    await writeJson(out,result.config,{exclusive:true});await writeJson(review,result.review,{exclusive:true});
    if(resultPath){
      await writeJson(workPlanPath,nativeWorkPlan(input,result),{exclusive:true});
      await writeJson(resultPath,{stage:"planning",outputs:[{kind:"work-plan",path:outputRelative(workPlanPath)},{kind:"review",path:outputRelative(review)}],validation:`Passagem MyTools v1 ${result.review.revision} validada estruturalmente; ${result.config.issues.length} itens compilados localmente. Fontes externas não verificadas semanticamente; achados na revisão. Zero escrita GitHub; aplicação exige autorização.`},{exclusive:true});
    }
    return {config:out,review,...(resultPath?{result:resultPath,workPlan:workPlanPath}:{}),issues:result.config.issues.length,findings:result.review.findings.length,githubWrites:0,requiresApproval:true};
  }
  if (command === "reconcile") return withLock(path + ".reconcile", async () =>
    reconcile(await readJson(path), new GitHub(), { account: f.account, apply: !!f.yes }));
  if (command === "init") {
    let config;
    if (!f.repo) config = await wizardConfig();
    else {
      assert(f["owner-type"] && f.profile, "Informe --owner-type e --profile.");
      if (f.dependencies !== undefined)
        assert(
          ["true", "false"].includes(f.dependencies),
          "--dependencies aceita true ou false.",
        );
      config = {
        version: 1,
        namespace: f.namespace ?? "projeto",
        target: {
          owner: f.repo.split("/")[0],
          ownerType: f["owner-type"],
          repositories: [f.repo],
          projectTitle: f["project-title"] ?? "Projeto",
          ...(f["project-number"]
            ? { projectNumber: number(f["project-number"]) }
            : {}),
        },
        profile: f.profile,
        typeMode: f["type-mode"] ?? "native",
        dependencies:
          f.dependencies === undefined
            ? profiles[f.profile]?.dependencies
            : f.dependencies === "true",
        areas: csv(f.areas),
        ...(f["active-statuses"] || f["done-statuses"]
          ? {
              flow: {
                activeStatuses: csv(f["active-statuses"] ?? "In progress"),
                doneStatuses: csv(f["done-statuses"] ?? "Done"),
              },
            }
          : {}),
        ...(f.profile === "sprints"
          ? {
              sprints: {
                start: f.start,
                days: number(f.days, 14),
                count: number(f.count, 6),
              },
            }
          : {}),
        issues: [],
      };
    }
    // Validar configuração mesmo antes de existir conteúdo de trabalho.
    compile({
      ...config,
      issues: [{ key: "validacao", title: "Validação da configuração" }],
    });
    await writeJson(path, config, { exclusive: true });
    return { config: path, next: "add" };
  }
  const data = await readJson(path);
  if (command === "metrics") {
    assert(f.account, "Informe --account para verificar a conta ativa.");
    const input = {
      ...data,
      issues:
        Array.isArray(data.issues) && data.issues.length
          ? data.issues
          : [{ key: "metricas", title: "Leitura de métricas" }],
    };
    const plan = compile(input);
    const api = new GitHub();
    return summarizeFlow(await api.flowData(plan, f.account), plan.flow);
  }
  if (command === "configure") {
    const config = await wizardConfig(data);
    compile({
      ...config,
      issues: config.issues.length
        ? config.issues
        : [{ key: "validacao", title: "Validação" }],
    });
    await writeJson(path, config);
    return { config: path };
  }
  if (command === "add") {
    let title = f.title,
      key = f.key,
      acceptance = f.accept ?? [];
    if (!title) {
      assert(stdin.isTTY, "Informe --title para uso por agente.");
      const rl = createInterface({ input: stdin, output: stdout });
      try {
        key = key ?? (await rl.question("Chave estável: "));
        title = await rl.question("Entrega desejada: ");
        const a = await rl.question("Critério de aceite: ");
        if (a.trim()) acceptance.push(a.trim());
      } finally {
        rl.close();
      }
    }
    const issue = {
      key,
      title,
      acceptance,
      ...Object.fromEntries(
        [
          "kind",
          "impact",
          "effort",
          "sprint",
          "area",
          "repo",
          "objective",
          "type",
          "priority",
          "size",
          "milestone",
        ]
          .filter((k) => f[k] !== undefined)
          .map((k) => [k, f[k]]),
      ),
      ...(f.depends ? { dependsOn: csv(f.depends) } : {}),
      ...(f.task ? { tasks: f.task } : {}),
      ...(f.ref ? { refs: f.ref } : {}),
      ...(f.label ? { labels: f.label } : {}),
    };
    const config = { ...data, issues: [...data.issues, issue] };
    compile(config);
    await writeJson(path, config);
    return { added: key, issues: config.issues.length };
  }
  if (command === "plan") {
    assert(
      f.out,
      "Informe --out para não enviar o plano inteiro ao contexto do agente.",
    );
    assert(
      resolve(f.out) !== path,
      "Não sobrescrever a configuração com o plano.",
    );
    const plan = compile(data);
    await writeJson(f.out, plan);
    return { plan: resolve(f.out), ...summary(plan) };
  }
  const plan = command === "organize" ? compile(data) : verifyPlan(data);
  if (command === "show") return f.full ? plan : summary(plan);
  assert(f.account, "Informe --account para verificar a conta ativa.");
  assert(
    command !== "apply" || f.yes,
    "Use preview e depois apply --yes para aplicar as operações autorizadas.",
  );
  const journalPath = resolve(
    f.journal ?? resolve(dirname(path), `${basename(path)}.journal.json`),
  );
  assert(
    journalPath !== path,
    "Journal deve ser um arquivo separado do plano.",
  );
  const wantsResult = Boolean(f["work-result"] || f["stage-result"] || f["project-root"]);
  if (wantsResult) assert(command === "organize" && f.yes && f["work-result"],
    "Para salvar resultados, use organize --yes --work-result FILE.");
  const resultPaths = wantsResult ? await prepareWorkResult({ root: f["project-root"] ?? process.cwd(),
    planPath: path, journalPath, resultPath: f["work-result"], stagePath: f["stage-result"] }) : null;
  return withLock(journalPath, async () => {
    let journal;
    try {
      journal = await readJson(journalPath);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      journal = emptyJournal(plan, f.account);
    }
    const result = await sync(plan, createGitHub(), {
      account: f.account,
      apply: command === "apply" || (command === "organize" && !!f.yes),
      journal,
      save: (j) => writeJson(journalPath, j),
      ackUncertain: !!f["ack-uncertain"],
      adoptExisting: !!f["adopt-existing"],
    });
    if (resultPaths) {
      try { await saveWorkResult(resultPaths, data, plan, result, journal); }
      catch (error) { throw new Error(`Aplicação concluída. Falha ao salvar resultado local: ${error.message}. Confira o journal ${journalPath} antes de repetir.`); }
    }
    return {
      ...result,
      ...(resultPaths ? { workResult: resultPaths.resultPath, stageResult: resultPaths.stagePath } : {}),
      operations: f.full ? result.operations : undefined,
      issues: f.full ? result.issues : Object.keys(result.issues).length,
      journal: journalPath,
    };
  });
}
if (
  process.argv[1] &&
  (await realpath(resolve(process.argv[1])).catch(() => null)) ===
    fileURLToPath(import.meta.url)
)
  main()
    .then((value) => {
      if (value !== undefined) stdout.write(JSON.stringify(value) + "\n");
    })
    .catch((error) => {
      process.stderr.write(JSON.stringify({ error: error.message }) + "\n");
      process.exitCode = 1;
    });
