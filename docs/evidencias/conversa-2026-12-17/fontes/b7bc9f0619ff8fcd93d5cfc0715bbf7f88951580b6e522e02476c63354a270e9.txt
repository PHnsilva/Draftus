import {
  readFile,
  writeFile,
  mkdir,
  rename,
  open,
  unlink,
} from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { assert } from "./core.js";
export async function readJson(path) {
  const data = await readFile(path, "utf8");
  assert(Buffer.byteLength(data) <= 5_000_000, "JSON acima de 5 MB.");
  return JSON.parse(data.replace(/^\uFEFF/, ""));
}
export async function writeJson(path, value, { exclusive = false } = {}) {
  path = resolve(path);
  await mkdir(dirname(path), { recursive: true });
  if (exclusive) {
    await writeFile(path, JSON.stringify(value, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
    return;
  }
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(value, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
    await rename(temp, path);
  } finally {
    await unlink(temp).catch(() => {});
  }
}
export async function withLock(path, fn) {
  const lock = resolve(path) + ".lock";
  await mkdir(dirname(lock), { recursive: true });
  let handle;
  try {
    handle = await open(lock, "wx", 0o600);
  } catch {
    throw new Error(
      "Outra execução usa este journal ou deixou um lock. Confira o processo antes de removê-lo.",
    );
  }
  try {
    return await fn();
  } finally {
    await handle.close();
    await unlink(lock);
  }
}
