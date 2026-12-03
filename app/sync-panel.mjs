import { readProjectLinks } from "./project-links.mjs";

const $ = id => document.getElementById(id);
const set = (id, value) => { $(id).textContent = value; };
const importIntro = "Studio 会为这个文件夹创建私有 Git 仓库和远程工作区。";

function actionFeedback(message) {
  $("sync-feedback").hidden = !message;
  set("sync-feedback", message ?? "");
}

export class SyncPanel {
  constructor(api, refresh, selected, notify) {
    Object.assign(this, { api, refresh, selected, notify });
    this.serial = 0;
    this.busy = new Set();
    this.wire();
  }

  show(data, loading = false) {
    $("copy-actions").hidden = !data?.available || !!data.copy;
    $("sync-actions").hidden = !data?.copy;
    $("sync-path").hidden = !data?.path;
    set("sync-path", data?.path ?? "");
    set("sync-state", loading ? "加载中" : !data ? "不可用" : !data.copy ? "仅 Studio" :
      data.same ? "已同步" : "提交不同");
    set("sync-info", data?.copy
      ? `本机 ${data.local} · Studio ${data.remote || "—"}${data.dirty ? " · 有本机修改" : ""}`
      : "按需克隆代码。共享课件保存在 Studio。");
  }

  async load(id, reset = false) {
    const version = ++this.serial;
    if (reset) {
      this.show(null, true);
      actionFeedback("");
    }
    try {
      const result = await this.api.syncStatus(id);
      if (this.selected() === id && version === this.serial) this.show(result);
    } catch (error) {
      if (this.selected() === id && version === this.serial) {
        this.show(null);
        actionFeedback(error.message);
      }
    }
  }

  async run(button, operation, complete) {
    const id = this.selected();
    if (!id || this.busy.has(id)) return;
    this.busy.add(id);
    button.disabled = true;
    actionFeedback("");
    try {
      const result = await operation(id);
      if (result !== "" && this.selected() === id) {
        actionFeedback(complete);
        await this.load(id);
      }
      return result !== "";
    } catch (error) {
      const message = error.message.replace(/^Error invoking remote method 'lan:[^']+': Error: /, "");
      if (this.selected() === id) actionFeedback(message);
      else this.notify(message);
      return false;
    } finally {
      button.disabled = false;
      this.busy.delete(id);
    }
  }

  async machine() {
    try {
      const info = await this.api.machine();
      set("machine-name", info.name);
      set("machine-free", Number.isFinite(info.freeGiB) ? `${info.freeGiB} GiB` : "—");
      set("machine-load", info.load || "—");
      $("machine-status").title = info.system;
      $("machine-status").hidden = false;
    } catch {
      $("machine-status").hidden = true;
    }
  }

  async choose() {
    $("share-message").hidden = true;
    $("share-submit").disabled = true;
    $("share-source").hidden = true;
    set("share-mode", importIntro);
    try {
      const chosen = await this.api.shareChoose();
      this.source = chosen;
      if (!chosen) return;
      const version = chosen.commit
        ? `${chosen.branch} · ${chosen.commit.slice(0, 7)}${chosen.dirty ? " · 有未提交修改" : ""}`
        : `${chosen.branch} · 新建首次提交`;
      set("share-source", `${chosen.path}\n${version}`);
      $("share-source").hidden = false;
      set("share-mode", chosen.commit
        ? "Studio 会接收当前分支的提交历史。未提交修改留在本机，原目录可继续同步。"
        : "Studio 会保存文件快照。导入遵循 Git 忽略规则，默认排除依赖缓存和 .env 设置。本机原件保留。");
      const name = chosen.path.split("/").at(-1).slice(0, 80);
      $("share-title").value = name;
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-|-$/g, "");
      $("share-id").value = slug || "project-" + crypto.randomUUID().slice(0, 8);
      $("share-submit").disabled = false;
    } catch (error) {
      this.shareError(error.message);
    }
  }

  shareError(message) {
    set("share-message", message);
    $("share-message").hidden = false;
  }

  async publish(event) {
    event.preventDefault();
    if (!this.source) return;
    for (const id of ["share-submit", "share-choose", "share-close"]) $(id).disabled = true;
    this.sharing = true;
    this.shareError(this.source.commit ? "正在上传当前分支的提交…" : "正在创建快照并导入 Studio…");
    try {
      const result = await this.api.sharePublish(
        $("share-id").value.trim(), $("share-title").value.trim(), readProjectLinks("share"),
      );
      this.notify(`项目已导入 · ${result.commit.slice(0, 7)}`);
      $("share").close();
      await this.refresh(result.id);
    } catch (error) {
      this.shareError(error.message);
    } finally {
      this.sharing = false;
      for (const id of ["share-submit", "share-choose", "share-close"]) $(id).disabled = false;
    }
  }

  wire() {
    for (const [button, call, complete] of [
      ["sync-copy", this.api.syncCopy, "Git 工作副本已连接。"],
      ["sync-pull", this.api.syncPull, "拉取完成。"],
      ["sync-push", this.api.syncPush, "已推送提交。其他机器可以拉取。"],
      ["sync-open", this.api.syncOpen, "工作副本已打开。"],
    ]) $(button).addEventListener("click", event => this.run(event.currentTarget, call, complete));
    $("share-open").addEventListener("click", () => {
      this.source = null;
      $("share-form").reset();
      $("share-links").open = false;
      $("share-source").hidden = true;
      set("share-mode", importIntro);
      $("share-submit").disabled = true;
      $("share-message").hidden = true;
      $("share").showModal();
    });
    $("sync-studio").addEventListener("click", async event => {
      const button = event.currentTarget;
      const id = this.selected();
      if (!id || this.busy.has(id)) return;
      if (await this.run(button, this.api.syncStudio, "Studio 工作区已更新。")) {
        this.notify("Studio 工作区已更新。");
        await this.refresh(id);
      }
    });
    $("share-close").addEventListener("click", () => $("share").close());
    $("share").addEventListener("cancel", event => { if (this.sharing) event.preventDefault(); });
    $("share-choose").addEventListener("click", () => this.choose());
    $("share-form").addEventListener("submit", event => this.publish(event));
  }
}
