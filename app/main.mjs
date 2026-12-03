import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from "electron";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Projects } from "./projects.mjs";
import { Harness } from "./harness.mjs";
import { Sync, inspectFolder, machineStatus } from "./sync.mjs";
import { validateWorkspaceDirectory } from "./workspace-copy.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const vendor = join(here, "../vendor");
let window;
let harness;
let registryWork = Promise.resolve();

function updateRegistry(operation) {
  registryWork = registryWork.catch(() => {}).then(operation);
  return registryWork;
}

async function openFolder(path) {
  const error = await shell.openPath(path);
  if (error) throw new Error(error);
}

async function chooseWorkspace(title, defaultPath, message) {
  const result = await dialog.showOpenDialog(window, {
    title, defaultPath, message, properties: ["openDirectory", "createDirectory"],
  });
  return result.canceled ? "" : result.filePaths[0];
}

function makeHarness(projects, data) {
  return new Harness({
    projects,
    root: join(data, "harness"),
    patch: join(vendor, "harness.patch.yml"),
    emit: event => {
      if (window && !window.isDestroyed()) window.webContents.send("lan:harness", event);
    },
    approve: async ({ project, title, input }) => {
      if (!window || window.isDestroyed()) return false;
      const answer = await dialog.showMessageBox(window, {
        type: "question", buttons: ["拒绝", "允许一次"],
        defaultId: 0, cancelId: 0, noLink: true,
        title: "DeepSeek 工具权限",
        message: `${project} · ${title}`,
        detail: input || "DeepSeek Harness 请求执行此工具。",
      });
      return answer.response === 1;
    },
  });
}

function registerActions(projects, sync) {
  const actions = {
    settings: async () => {
      const { server, dsh, workspaceDirectory } = await projects.config();
      return { server, dsh, workspaceDirectory };
    },
    "settings:choose-workspace": async () => {
      const { workspaceDirectory } = await projects.config();
      return chooseWorkspace("选择默认工作副本目录", workspaceDirectory);
    },
    list: () => updateRegistry(() => projects.load()),
    connect: settings => updateRegistry(async () => {
      if (harness.running.size || sync.busy.size) throw new Error("请等当前任务或同步操作完成。");
      const result = await projects.connect(settings);
      harness.close();
      return result;
    }),
    status: id => projects.status(id),
    "copy-context": async id => clipboard.writeText(await projects.context(id)),
    preview: (id, kind, copy) => {
      const links = projects.get(id).links;
      const url = kind === "deploy" ? links.deploy_url : links.dev_url;
      if (!url) throw new Error("这个项目尚未登记该访问地址。");
      if (copy === true) clipboard.writeText(url);
      else return shell.openExternal(url);
    },
    "project-links:save": (id, fields, expected) => sync.saveProjectLinks(id, fields, expected),
    inbox: async id => openFolder(await projects.openInbox(id)),
    enroll: (id, reclaim) => projects.enroll(id, reclaim === true),
    import: id => projects.importNow(id),
    prompt: (id, text) => harness.prompt(id, text),
    stop: id => harness.cancel(id),
    "chat:new": id => harness.newChat(id),
  };
  registerIPC({ ...actions, ...syncActions(projects, sync) });
}

function registerIPC(actions) {
  for (const [action, call] of Object.entries(actions)) {
    ipcMain.handle("lan:" + action, async (event, ...args) => {
      if (event.sender !== window?.webContents || event.senderFrame !== window.webContents.mainFrame) {
        throw new Error("Unrecognized desktop client.");
      }
      return call(...args);
    });
  }
}

function syncActions(projects, sync) {
  let selectedShare;
  return {
    machine: async () => machineStatus((await projects.config()).server),
    "sync:status": id => sync.describe(id),
    "sync:copy": async id => {
      const { workspaceDirectory, profile } = await projects.config();
      const defaultPath = await validateWorkspaceDirectory(workspaceDirectory, profile.inboxes, true);
      const parent = await chooseWorkspace("选择存放工作副本的目录", defaultPath, "App 会在所选文件夹下创建项目工作副本。");
      return parent ? sync.copy(id, parent) : "";
    },
    "sync:pull": id => sync.change(id, "pull"),
    "sync:push": id => sync.change(id, "push"),
    "sync:studio": id => sync.updateStudio(id),
    "sync:open": async id => {
      const { server } = await projects.config();
      const path = await sync.local(server, projects.get(id));
      if (!path) throw new Error("本机工作副本已移走。请刷新后重新同步。");
      return openFolder(path);
    },
    "share:select": async () => {
      selectedShare = null;
      const selection = await dialog.showOpenDialog(window, {
        title: "选择要导入的本机文件夹",
        properties: ["openDirectory"],
      });
      if (selection.canceled) return null;
      selectedShare = await inspectFolder(selection.filePaths[0]);
      return selectedShare;
    },
    "share:publish": (id, title, links) => {
      if (!selectedShare) throw new Error("请先选择本机文件夹。");
      return sync.share(selectedShare.path, id, title, selectedShare.commit, links);
    },
  };
}

function createWindow() {
  window = new BrowserWindow({
    title: "LAN Projects",
    width: 1220, height: 820, minWidth: 760, minHeight: 600,
    backgroundColor: "#f6f7fa",
    titleBarStyle: "hiddenInset",
    show: false,
    webPreferences: {
      preload: join(here, "preload.cjs"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", event => event.preventDefault());
  window.once("ready-to-show", () => {
    if (!app.commandLine.hasSwitch("verify-window")) window.show();
  });
  window.on("closed", () => { window = null; });
  window.loadFile(join(here, "index.html"));
}

app.whenReady().then(() => {
  const data = app.getPath("userData");
  const projects = new Projects(join(data, "connection.json"), join(vendor, "lan-project/scripts"));
  harness = makeHarness(projects, data);
  registerActions(projects, new Sync(projects, join(data, "workspace-links.json")));
  createWindow();
  app.on("activate", () => { if (!window) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("before-quit", () => harness?.close());
