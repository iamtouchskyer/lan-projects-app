import { lstat, mkdir, readdir, realpath, stat } from "node:fs/promises";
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

function protectedInboxes(inboxes) {
  const configured = Object.values(inboxes ?? {}).map(item => item.path).filter(value => typeof value === "string" && isAbsolute(value));
  return Promise.all([inboxDirectory, ...configured].map(canonical));
}

export async function validateWorkspaceDirectory(value, inboxes, createDefault = false) {
  const input = typeof value === "string" && value.trim() ? value : "";
  const path = input.replace(/^~(?=\/|$)/, () => homedir()) || workspacesDirectory;
  if (!isAbsolute(path) || /[\0\r\n]/.test(path)) throw new Error("请填写本机目录的绝对路径，或点击选择文件夹。");
  const folder = resolve(path);
  const actual = await canonical(folder);
  if ((await protectedInboxes(inboxes)).some(inbox => contains(inbox, actual))) {
    throw new Error("工作副本目录位于资料收件箱内。请选择其他本机文件夹。");
  }
  if (folder === workspacesDirectory && !createDefault) return folder;
  if (folder === workspacesDirectory) await mkdir(folder, { recursive: true });
  const entry = await stat(folder).catch(() => null);
  if (!entry?.isDirectory()) throw new Error("工作副本目录不可用。请在连接设置中选择可访问的文件夹。");
  return folder;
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
  const protectedPaths = await protectedInboxes(inboxes);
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
