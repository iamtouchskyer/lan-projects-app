import { lstat, mkdir, readdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const workspacesDirectory = join(homedir(), "LAN-Workspaces");
const inboxDirectory = join(homedir(), "LAN-Inbox");

async function canonical(path) {
  try {
    return await realpath(path);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const parent = dirname(path);
    if (parent === path) throw error;
    return join(await canonical(parent), basename(path));
  }
}

function contains(folder, path) {
  const suffix = relative(folder.toLowerCase(), path.toLowerCase());
  return suffix !== ".." && !suffix.startsWith(".." + sep) && !isAbsolute(suffix);
}

async function sameOrigin(path, url, git) {
  try {
    return await git(path, ["rev-parse", "--show-toplevel"]) === path &&
      await git(path, ["remote", "get-url", "origin"]) === url &&
      Boolean(await git(path, ["rev-parse", "--verify", "HEAD"]));
  } catch (error) {
    if (typeof error.code === "number") return false;
    throw error;
  }
}

export async function copyWorkspace(folder, project, inboxes, url, git) {
  const parent = await canonical(resolve(folder));
  const path = join(parent, project.id);
  const configured = Object.values(inboxes ?? {}).map(item => item.path).filter(value => typeof value === "string" && isAbsolute(value));
  const protectedPaths = await Promise.all([inboxDirectory, ...configured].map(canonical));
  if (protectedPaths.some(inbox => contains(inbox, path) || contains(path, inbox))) {
    throw new Error("这个位置和资料收件箱重叠。请选择 LAN-Workspaces 或其他工作目录。");
  }
  const entry = await lstat(path).catch(error => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!entry || (entry.isDirectory() && !(await readdir(path)).length)) {
    await mkdir(parent, { recursive: true });
    try {
      await git(null, ["clone", "--branch", project.defaultBranch, "--", url, path], true);
      return path;
    } catch (error) {
      if (!error.stderr?.includes("already exists and is not an empty directory")) throw error;
    }
  } else if (entry.isDirectory() && await sameOrigin(path, url, git)) {
    return path;
  }
  throw new Error(`工作副本位置已被占用（${path}）。请选择另一个父文件夹。`);
}
