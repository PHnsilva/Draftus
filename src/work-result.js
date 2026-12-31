import { realpath, lstat, readFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { assert, hash } from './core.js';
import { writeJson } from './files.js';

// Os caminhos do descritor são relativos à raiz do fluxo MyTools.
export async function prepareWorkResult({ root, planPath, journalPath, resultPath, stagePath }) {
  const base = resolve(root), actualRoot = await realpath(base);
  const paths = [planPath, journalPath, resultPath, ...(stagePath ? [stagePath] : [])].map(p => resolve(p));
  async function physical(path) {
    let parent = path;
    const tail = [];
    for (;;) {
      try { return join(await realpath(parent), ...tail); }
      catch (e) {
        if (e.code !== 'ENOENT') throw e;
        const next = dirname(parent);
        assert(next !== parent, 'Não foi possível resolver o caminho local.');
        tail.unshift(basename(parent)); parent = next;
      }
    }
  }
  const actual = await Promise.all([...paths, journalPath + '.lock'].map(physical));
  const normalized = actual.map(p => process.platform === 'win32' ? p.toLowerCase() : p);
  assert(new Set(normalized).size === normalized.length, 'Plano, journal e saídas devem usar caminhos distintos.');
  const within = path => {
    const r = relative(base, path);
    assert(r && !isAbsolute(r) && !r.split(/[\\/]/).includes('..'), 'Artefato fora da raiz do projeto.');
    return r.replaceAll('\\', '/');
  };
  for (const i of [0, 2, ...(stagePath ? [3] : [])]) {
    within(paths[i]);
    const r = relative(actualRoot, actual[i]);
    assert(r && !isAbsolute(r) && !r.split(/[\\/]/).includes('..'), 'Artefato resolve para fora da raiz do projeto.');
  }
  for (const path of paths.slice(2)) {
    try { await lstat(path); throw Error('Saída já existe. Escolha outro caminho.'); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  let stagePlan=within(paths[0]);
  if(stagePath){
    const nativePath=paths[0]+'.work-plan.json';
    let native;
    try{native=JSON.parse(await readFile(nativePath,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
    if(native){
      assert(native.kind==='draftus-work-plan'&&native.version===1&&native.project?.id&&native.revision,
        'Plano nativo inválido.');
      const config=JSON.parse(await readFile(paths[0],'utf8'));
      assert(hash(native.config)===hash(config),'Plano nativo diverge da configuração.');
      const actualNative=await physical(nativePath),r=relative(actualRoot,actualNative);
      assert(r&&!isAbsolute(r)&&!r.split(/[\\/]/).includes('..'),'Plano nativo fora da raiz real.');
      assert(!normalized.includes(process.platform==='win32'?actualNative.toLowerCase():actualNative),'Plano nativo colide com saída.');
      stagePlan=within(nativePath);
    }
  }
  return { plan: within(paths[0]), stagePlan, result: within(paths[2]), stage: stagePath ? within(paths[3]) : null,
    resultPath: paths[2], stagePath: stagePath ? paths[3] : null };
}

export async function saveWorkResult(paths, config, plan, result, journal) {
  assert(result.mode === 'applied', 'Somente aplicação concluída gera work-result.');
  const validUrl = value => {
    try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'github.com' && !url.username && !url.password ? url : null; }
    catch { return null; }
  };
  assert(validUrl(result.project), 'URL do Project ausente ou inválida.');
  const bindings = {};
  for (const issue of plan.issues) {
    const url = validUrl(result.issues[issue.key]), binding = journal.bindings?.[issue.key];
    assert(url && binding && binding.repo === issue.repo &&
      url.pathname.toLowerCase() === `/${issue.repo}/issues/${binding.number}`.toLowerCase(),
      `Link ou identidade não confirmados para ${issue.key}.`);
    bindings[issue.key] = { ...binding, url: url.href };
  }
  const output = { version: 1, kind: 'draftus-work-result', mode: result.mode,
    namespace: config.namespace, plan: { path: paths.plan, sha256: hash(config) },
    project: result.project, issues: result.issues, actions: result.actions,
    bindings, pending: result.pending ?? [], requiresReview: Boolean(result.pending?.length) };
  await writeJson(paths.resultPath, output, { exclusive: true });
  if (paths.stagePath) await writeJson(paths.stagePath, {
    stage: 'planning', outputs: [{ kind: 'work-plan', path: paths.stagePlan??paths.plan }, { kind: 'work-result', path: paths.result }],
    validation: `Draftus aplicou o plano ${config.namespace}. ${Object.keys(result.issues).length} links de issues retornados; ${output.pending.length} pendências registradas. Conferir pendências antes de aprovar a etapa.`,
  }, { exclusive: true });
  return output;
}
