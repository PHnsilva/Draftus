import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, stat, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main } from '../bin/ghpo.js';
import { compile, hash } from '../src/core.js';
import { handoffPreview } from '../src/handoff.js';
import { FakeGitHub } from './fake-github.js';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'draftus-work-result-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const handoff = JSON.parse(await readFile(new URL('./fixtures/mytools-v1.json', import.meta.url)));
  const config = handoffPreview(handoff, { target: { owner: 'octocat', ownerType: 'user', repositories: ['octocat/agenda'] } }).config;
  const plan = join(root, 'plan.json');
  await writeFile(plan, JSON.stringify(config));
  const api = new FakeGitHub(compile(config));
  const args = ['organize', plan, '--account', 'octocat', '--project-root', root,
    '--work-result', join(root, 'work-result.json'), '--stage-result', join(root, 'stage.json')];
  const run = (argv = [...args, '--yes']) => main(argv, { createGitHub: () => api });
  return { root, config, plan, api, args, run };
}
const json = async path => JSON.parse(await readFile(path, 'utf8'));

test('aplicação simulada salva links e descritor MyTools com caminhos relativos', async t => {
  const { root, config, api, run } = await fixture(t);
  const preview = await main(['organize', join(root, 'plan.json'), '--account', 'octocat'], { createGitHub: () => api });
  assert.equal(preview.mode, 'preview');
  assert.equal(api.writes.length, 0);
  const applied = await run(['organize', join(root, 'plan.json'), '--account', 'octocat', '--yes', '--full']);
  assert.equal(applied.workResult, undefined);
  const written = await run();
  const result = await json(join(root, 'work-result.json'));
  const stage = await json(join(root, 'stage.json'));
  assert.equal(result.kind, 'draftus-work-result');
  assert.equal(result.mode, 'applied');
  assert.equal(result.plan.path, 'plan.json');
  assert.equal(result.plan.sha256, hash(config));
  assert.equal(result.project, applied.project);
  assert.deepEqual(result.issues, applied.issues);
  assert.equal(written.actions, 0);
  assert.equal(Object.keys(result.issues).length, config.issues.length);
  for (const [key, url] of Object.entries(result.issues)) {
    assert.match(url, /^https:\/\/github\.com\/octocat\/agenda\/issues\/\d+$/);
    assert.equal((await json(join(root, 'plan.json.journal.json'))).bindings[key].number, Number(url.split('/').at(-1)));
    assert.equal(result.bindings[key].url, url);
    assert.ok(result.bindings[key].nodeId);
  }
  assert.deepEqual(stage.outputs, [{ kind: 'work-plan', path: 'plan.json' }, { kind: 'work-result', path: 'work-result.json' }]);
  assert.equal(stage.stage, 'planning');
  assert.ok(stage.validation);
});

test('saídas exigem aplicação explícita e não sobrescrevem arquivos', async t => {
  const { root, api, args, run } = await fixture(t);
  await assert.rejects(run(args), /organize --yes/);
  assert.equal(api.writes.length, 0);
  await writeFile(join(root, 'stage.json'), 'preservar');
  await assert.rejects(run(), /já existe/);
  assert.equal(api.writes.length, 0);
  assert.equal(await readFile(join(root, 'stage.json'), 'utf8'), 'preservar');
});

test('retorno aplicado referencia o plano nativo quando disponível', async t => {
  const {root,config,run}=await fixture(t);
  const handoff=JSON.parse(await readFile(new URL('./fixtures/mytools-v1.json',import.meta.url)));
  const {nativeWorkPlan}=await import('../src/work-artifacts.js');
  await writeFile(join(root,'plan.json.work-plan.json'),JSON.stringify(nativeWorkPlan(handoff,handoffPreview(handoff,{target:config.target}))));
  await run();
  assert.equal((await json(join(root,'stage.json'))).outputs[0].path,'plan.json.work-plan.json');
});

test('reexecução com novos arquivos usa journal e não duplica issues', async t => {
  const { root, api, args, run } = await fixture(t);
  await run();
  const writes = api.writes.length;
  const next = args.map(p => p === join(root, 'work-result.json') ? join(root, 'work-result-2.json') : p === join(root, 'stage.json') ? join(root, 'stage-2.json') : p);
  const result = await run([...next, '--yes']);
  assert.equal(result.actions, 0);
  assert.equal(api.writes.length, writes);
  assert.deepEqual((await json(join(root, 'work-result-2.json'))).issues, (await json(join(root, 'work-result.json'))).issues);
});

test('falha parcial mantém journal e não declara etapa concluída', async t => {
  const { root, api, run } = await fixture(t);
  const request = api.transport.request;
  api.transport.request = async (method, path, body) => {
    if (method === 'POST' && path.endsWith('/issues')) throw Error('Falha simulada');
    return request(method, path, body);
  };
  await assert.rejects(run(), /Falha simulada/);
  assert.ok((await json(join(root, 'plan.json.journal.json'))).pending);
  for (const name of ['work-result.json', 'stage.json']) await assert.rejects(stat(join(root, name)), { code: 'ENOENT' });
});

test('resposta sem link confirmado preserva journal e não registra conclusão', async t => {
  const { root, api, run } = await fixture(t);
  const request = api.transport.request;
  api.transport.request = async (method, path, body) => {
    const value = await request(method, path, body);
    if (method === 'POST' && path.endsWith('/issues')) delete value.html_url;
    return value;
  };
  await assert.rejects(run(), /Aplicação concluída.*Link ou identidade/);
  assert.ok((await json(join(root, 'plan.json.journal.json'))).bindings);
  await assert.rejects(stat(join(root, 'stage.json')), { code: 'ENOENT' });
});

test('pré-validação impede colisões e saída fora da raiz antes de acessar GitHub', async t => {
  const { root, plan, args, run, api } = await fixture(t);
  const replace = (from, to) => args.map(p => p === from ? to : p);
  await assert.rejects(run([...replace(join(root, 'work-result.json'), plan), '--yes']), /distintos/);
  await assert.rejects(run([...replace(join(root, 'work-result.json'), join(root, '..', 'fora.json')), '--yes']), /fora da raiz/);
  const link = join(root, 'alias');
  try { await symlink(root, link, process.platform === 'win32' ? 'junction' : 'dir'); }
  catch (e) { if (['EPERM', 'EACCES', 'ENOTSUP'].includes(e.code)) { t.diagnostic('Links indisponíveis'); return; } throw e; }
  await assert.rejects(run([...replace(join(root, 'work-result.json'), join(link, 'stage.json')), '--yes']), /distintos/);
  assert.equal(api.writes.length, 0);
});
