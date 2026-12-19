import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { assert } from "../src/core.js";

// Somente leitura de conta/limites; nunca retorna identidade ou credenciais.
export async function requireIncludedUsage() {
  const child = spawn("codex", ["app-server", "--stdio"], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  child.stderr.resume();
  const pending = new Map();
  let id = 0;
  const lines = createInterface({ input: child.stdout });
  const fail = () => {
    for (const p of pending.values())
      p.reject(
        new Error("Não foi possível confirmar a franquia de custo zero."),
      );
    pending.clear();
  };
  child.on("error", fail);
  child.on("close", fail);
  lines.on("line", (line) => {
    try {
      const m = JSON.parse(line),
        p = pending.get(m.id);
      if (p) {
        pending.delete(m.id);
        m.error
          ? p.reject(new Error("Consulta de limites rejeitada."))
          : p.resolve(m.result);
      }
    } catch {}
  });
  const call = (method, params) =>
    new Promise((resolve, reject) => {
      const requestId = ++id;
      pending.set(requestId, { resolve, reject });
      child.stdin.write(
        JSON.stringify({ id: requestId, method, params }) + "\n",
      );
    });
  const timeout = setTimeout(() => {
    fail();
    child.kill();
  }, 20000);
  child.stdin.on("error", fail);
  try {
    await call("initialize", {
      clientInfo: { name: "ghpo-benchmark-cost-check", version: "0.1.0" },
    });
    child.stdin.write('{"method":"initialized"}\n');
    const a = await call("account/read", { refreshToken: false });
    const r = await call("account/rateLimits/read", {
      excludeResetCreditDetails: true,
      supportsLunaReserve: false,
    });
    assert(
      a.account?.type === "chatgpt" &&
        ["plus", "pro", "prolite", "promax"].includes(a.account?.planType),
      "Benchmark requer franquia pessoal verificada; não usar API ou cobrança por uso.",
    );
    assert(
      r.ordinaryUsageAllowed === true &&
        r.rateLimits?.credits?.hasCredits === false &&
        r.rateLimits?.credits?.unlimited === false,
      "Não foi possível garantir uso apenas da franquia, sem créditos extras.",
    );
    for (const window of [r.rateLimits.primary, r.rateLimits.secondary])
      assert(
        !window || window.usedPercent < 85,
        "Franquia insuficiente para iniciar outra amostra.",
      );
    return {
      plan: a.account.planType,
      includedUsage: true,
      hasAdditionalCredits: false,
    };
  } finally {
    clearTimeout(timeout);
    lines.close();
    child.kill();
  }
}
