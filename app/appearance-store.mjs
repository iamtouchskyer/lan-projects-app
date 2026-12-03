import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { normalizeAppearance } from "./themes.mjs";

async function readAppearance(path) {
  try {
    return normalizeAppearance(JSON.parse(await readFile(path, "utf8")));
  } catch (error) {
    if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
    return normalizeAppearance();
  }
}

async function saveAppearance(path, value) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = path + "." + randomUUID();
  try {
    await writeFile(temporary, JSON.stringify(value) + "\n", { mode: 0o600 });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function appearanceStore(path, apply) {
  let current = await readAppearance(path);
  let queue = Promise.resolve();
  apply(current);
  return {
    get: () => current,
    save(next) {
      queue = queue.catch(() => {}).then(async () => {
        const value = normalizeAppearance(next);
        await saveAppearance(path, value);
        current = value;
        apply(current);
        return current;
      });
      return queue;
    },
  };
}
