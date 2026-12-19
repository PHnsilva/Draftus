import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const cli = fileURLToPath(new URL("../bin/ghpo.js", import.meta.url));
const run = (...args) =>
  spawnSync(process.execPath, [cli, ...args], {
    encoding: "utf8",
    windowsHide: true,
  });
test("pessoa/agente configura e adiciona fatos sem escrever scripts ou Markdown", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ghpo-"));
  try {
    const config = join(dir, "config.json"),
      plan = join(dir, "plan.json");
    assert.equal(
      run(
        "init",
        config,
        "--repo",
        "octocat/agenda",
        "--owner-type",
        "user",
        "--profile",
        "sprints",
        "--type-mode",
        "labels",
        "--start",
        "2026-12-07",
      ).status,
      0,
    );
    const saved = JSON.parse(await readFile(config, "utf8"));
    saved.milestones = [
      { key: "mvp", title: "Primeira entrega", dueOn: "2027-01-30" },
    ];
    await writeFile(config, JSON.stringify(saved));
    assert.equal(
      run(
        "add",
        config,
        "--key",
        "evento",
        "--title",
        "Cadastrar evento",
        "--kind",
        "feature",
        "--effort",
        "small",
        "--accept",
        "Persistir o evento",
        "--task",
        "Exibir formulário",
        "--sprint",
        "S1",
        "--milestone",
        "mvp",
      ).status,
      0,
    );
    const output = run("plan", config, "--out", plan);
    assert.equal(output.status, 0, output.stderr);
    assert.equal(JSON.parse(output.stdout).issues, 1);
    const full = JSON.parse(await readFile(plan, "utf8"));
    assert.equal(full.issues[0].type, "Feature");
    assert.equal(full.typeMode, "labels");
    assert.ok(full.issues[0].labels.includes("type:feature"));
    assert.equal(full.issues[0].milestone, "mvp");
    assert.equal(full.issues[0].size, "S");
    assert.equal(run("apply", plan, "--account", "octocat").status, 1);
    assert.match(run("apply", plan, "--account", "octocat").stderr, /--yes/);
    assert.equal(
      run(
        "init",
        config,
        "--repo",
        "octocat/agenda",
        "--owner-type",
        "user",
        "--profile",
        "simple",
      ).status,
      1,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("CLI rejeita flags inválidas sem alterar arquivos", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ghpo-"));
  try {
    const path = join(dir, "input.json");
    await writeFile(path, '{"version":1}');
    const before = await readFile(path, "utf8");
    assert.equal(run("configure", path, "--unknown", "x").status, 1);
    assert.equal(await readFile(path, "utf8"), before);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
