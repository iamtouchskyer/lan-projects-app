import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { access, constants } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { homedir } from "node:os";

const exec = promisify(execFile);

export const environment = {
  ...process.env,
  PATH: [
    join(homedir(), "bin"), join(homedir(), ".local", "bin"),
    "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin",
    process.env.PATH,
  ].filter(Boolean).join(delimiter),
};

export function quote(value) {
  return "'" + String(value).replaceAll("'", "'\\''") + "'";
}

export async function executable(paths) {
  for (const path of paths.filter(Boolean)) {
    try {
      await access(path, constants.X_OK);
      return path;
    } catch {}
  }
  return null;
}

export async function run(file, args, options = {}) {
  const { stdout } = await exec(file, args, {
    env: environment, timeout: 12_000, maxBuffer: 1024 * 1024, ...options,
  });
  return stdout;
}
