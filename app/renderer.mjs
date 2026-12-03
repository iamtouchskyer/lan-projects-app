import { createChat } from "./chat.mjs";
import { SyncPanel } from "./sync-panel.mjs";
import { projectLinksPanel } from "./project-links.mjs";

const api = window.lan;
const $ = id => document.getElementById(id);
const set = (id, value) => { $(id).textContent = value; };
const state = { projects: [], selected: null, connected: false, harness: false, serial: 0 };
let toastTimer;
const chat = createChat(api, notice);
const syncPanel = new SyncPanel(api, id => refresh(false, id), () => state.selected?.id, notice);
const linksPanel = projectLinksPanel(api, () => state.selected, id => refresh(false, id), notice);
let loading = false;
let pendingFocus;

function notice(message) {
  clearTimeout(toastTimer);
  set("toast", message);
  $("toast").hidden = false;
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 5000);
}

function connection(status, address) {
  $("connection-dot").dataset.state = status;
  set("connection-label", { online: "局域网已连接", offline: "连接中断", loading: "正在连接", unconfigured: "尚未配置" }[status]);
  if (address) set("server-address", address);
}

function projectNav() {
  const nodes = state.projects.map(project => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "project-button";
    button.dataset.id = project.id;
    if (project.id === state.selected?.id) button.setAttribute("aria-current", "true");
    const icon = document.createElement("span");
    icon.className = "project-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = project.name.slice(0, 1).toUpperCase();
    const name = document.createElement("span");
    name.textContent = project.name;
    button.append(icon, name);
    return button;
  });
  $("projects").replaceChildren(...nodes);
}

function paintWorktrees(worktrees = []) {
  const rows = worktrees.map(tree => {
    const row = document.createElement("li");
    const branch = document.createElement("strong");
    const path = document.createElement("span");
    branch.textContent = [tree.branch || "Detached HEAD", tree.commit, tree.prunable && "目录缺失"]
      .filter(Boolean).join(" · ");
    path.className = "mono";
    path.textContent = tree.path;
    row.append(branch, path);
    return row;
  });
  $("worktrees").replaceChildren(...rows);
  $("worktrees-panel").hidden = !rows.length;
}

function paintStatus(info) {
  set("git-state", info ? (info.changes ? `${info.changes} 处修改` : "干净") : "加载中");
  $("git-state").dataset.dirty = String(!!info?.changes);
  set("branch", info?.branch ?? "—");
  set("commit", info?.commit ?? "—");
  set("commit-date", info?.commitDate || "—");
  set("commit-subject", info?.commitSubject || "");
  $("commit-details").hidden = !info?.commitSubject;
  set("media-count", info ? `${info.media} 个文件` : "—");
  set("inbox-count", Number.isInteger(info?.pending) ? `${info.pending} 待导入` : "—");
  set("inbox-path", info?.inbox || "");
  set("inbox-policy", !info ? "" : info.inbox ?
    (info.reclaim ? "上传校验后清理收件箱原件。" : "上传校验后保留收件箱原件。") : "为这个项目登记本机收件箱。");
  $("inbox-active").hidden = !info?.inbox;
  $("inbox-location").hidden = !info?.inbox;
  $("inbox-inactive").hidden = !info || !!info.inbox;
  paintWorktrees(info?.worktrees);
}

async function refreshDetails(id) {
  const version = ++state.serial;
  try {
    const info = await api.status(id);
    if (state.selected?.id === id && version === state.serial) paintStatus(info);
    return info;
  } catch (error) {
    if (state.selected?.id === id && version === state.serial) {
      set("git-state", "读取失败");
      notice(error.message);
    }
  }
}

function paintProject(project) {
  set("project-title", project.name);
  set("project-host", project.id);
  $("preview").hidden = !project.links.dev_url && !project.links.deploy_url;
  set("preview-label", project.links.dev_url ? "打开开发页面" : "打开部署页面");
  linksPanel.paint(project.links);
  set("workspace-path", project.workspace);
  set("git-origin", project.origin || "—");
  set("media-path", project.media);
  $("sync-studio").hidden = !project.origin;
}

function select(project) {
  state.selected = project;
  $("project").hidden = !project;
  $("no-project").hidden = !!project;
  projectNav();
  if (!project) {
    set("empty-message", "登记表中还没有项目。");
    return;
  }
  paintProject(project);
  $("inbox-message").hidden = true;
  paintStatus(null);
  chat.switchTo(project.id, state.harness);
  refreshDetails(project.id);
  syncPanel.load(project.id, true);
}

function connected(result, quiet = false, focus = null) {
  state.connected = Boolean(result.server);
  state.harness = result.harness;
  connection(state.connected ? "online" : "unconfigured", result.server?.ssh || "—");
  $("share-open").disabled = !state.connected;
  const previous = state.projects.map(item => [item.id, item.name]);
  state.projects = result.projects;
  const matches = id => result.projects.find(item => item.id === id);
  const target = matches(focus) ?? matches(state.selected?.id) ?? result.projects[0];
  if (quiet && target && target.id === state.selected?.id) {
    state.selected = target;
    paintProject(target);
    chat.switchTo(target.id, state.harness);
    if (JSON.stringify(previous) !== JSON.stringify(result.projects.map(item => [item.id, item.name]))) projectNav();
    refreshDetails(target.id);
    syncPanel.load(target.id);
  } else {
    select(target);
  }
  if (state.connected) syncPanel.machine();
  else {
    $("machine-status").hidden = true;
    set("empty-message", "请在连接设置中填写 SSH 地址和远端项目登记表。");
  }
}

async function refresh(quiet = false, focus = null) {
  if (loading) {
    if (focus) pendingFocus = focus;
    return;
  }
  loading = true;
  if (!quiet) {
    $("refresh").disabled = true;
    connection("loading");
  }
  try {
    connected(await api.list(), quiet, focus);
  } catch (error) {
    state.connected = false;
    $("share-open").disabled = true;
    $("machine-status").hidden = true;
    connection("offline");
    if (quiet && state.selected) return;
    state.selected = null;
    state.projects = [];
    projectNav();
    $("project").hidden = true;
    $("no-project").hidden = false;
    set("empty-message", error.message);
  } finally {
    loading = false;
    $("refresh").disabled = false;
    if (pendingFocus) {
      const next = pendingFocus;
      pendingFocus = null;
      await refresh(false, next);
    }
  }
}

function settingsError(error) {
  set("settings-message", error.message.replace(/^Error invoking remote method 'lan:[^']+': Error: /, ""));
  $("settings-message").hidden = false;
}

async function openSettings() {
  $("settings-message").hidden = true;
  try {
    const { server, dsh, workspaceDirectory } = await api.settings();
    $("ssh").value = server?.ssh || "";
    $("registry").value = server?.registry || "";
    $("dsh").value = dsh;
    $("workspace-directory").value = workspaceDirectory;
  } catch (error) {
    settingsError(error);
  }
  $("settings").showModal();
}

async function inboxAction(button, action) {
  const id = state.selected?.id;
  if (!id) return;
  button.disabled = true;
  $("inbox-message").hidden = true;
  try {
    const result = await action(id);
    const info = await refreshDetails(id);
    if (state.selected?.id !== id) return;
    set("inbox-message", result || (info?.pending ? "本机仍有文件待校验，后台会继续检查。" : "收件箱已检查。"));
    $("inbox-message").hidden = false;
  } catch (error) {
    if (state.selected?.id === id) {
      set("inbox-message", error.message);
      $("inbox-message").hidden = false;
      await refreshDetails(id);
    } else notice(error.message);
  } finally {
    button.disabled = false;
  }
}

$("projects").addEventListener("click", event => {
  const id = event.target.closest("button[data-id]")?.dataset.id;
  const project = state.projects.find(candidate => candidate.id === id);
  if (state.connected && project && project.id !== state.selected?.id) select(project);
});
$("refresh").addEventListener("click", () => refresh());
$("settings-open").addEventListener("click", openSettings);
$("empty-settings").addEventListener("click", openSettings);
$("settings-close").addEventListener("click", () => $("settings").close());
$("workspace-choose").addEventListener("click", async () => {
  $("settings-message").hidden = true;
  try {
    const folder = await api.chooseWorkspace();
    if (folder) $("workspace-directory").value = folder;
  } catch (error) {
    settingsError(error);
  }
});
$("preview").addEventListener("click", () => {
  const project = state.selected;
  api.preview(project.id, project.links.dev_url ? "dev" : "deploy").catch(error => notice(error.message));
});
$("copy-context").addEventListener("click", async () => {
  try {
    await api.copyContext(state.selected.id);
    notice("已复制项目上下文，可以粘贴到其他 Agent。");
  } catch (error) {
    notice(error.message);
  }
});
$("inbox-open").addEventListener("click", () => api.inbox(state.selected.id).catch(error => notice(error.message)));
$("inbox-import").addEventListener("click", event => inboxAction(event.currentTarget, id => api.importNow(id)));
$("inbox-enroll").addEventListener("click", event => inboxAction(event.currentTarget, async id => {
  await api.enroll(id, $("reclaim").checked);
  return "本机收件箱已启用。";
}));
$("settings-form").addEventListener("submit", async event => {
  event.preventDefault();
  $("connect").disabled = true;
  $("settings-message").hidden = true;
  try {
    const result = await api.connect({
      ssh: $("ssh").value.trim(), registry: $("registry").value.trim(), dsh: $("dsh").value.trim(),
      workspaceDirectory: $("workspace-directory").value,
    });
    chat.clear();
    connected(result);
    $("settings").close();
  } catch (error) {
    settingsError(error);
  } finally {
    $("connect").disabled = false;
  }
});
refresh();
setInterval(() => refresh(true), 20_000);
