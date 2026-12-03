const $ = id => document.getElementById(id);
const toolState = { pending: "等待", in_progress: "运行中", completed: "完成", failed: "失败" };

class Chat {
  constructor(api, notice) {
    Object.assign(this, { api, notice });
    this.conversations = new Map();
    this.selected = "";
    this.available = false;
    this.queued = false;
    this.wire();
  }

  thread(id) {
    if (!this.conversations.has(id)) this.conversations.set(id, { messages: [], working: false, draft: "" });
    return this.conversations.get(id);
  }

  paint() {
    this.queued = false;
    const chat = this.thread(this.selected);
    const scroll = $("chat-scroll");
    const pinned = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop < 50;
    $("chat-empty").hidden = chat.messages.length !== 0;
    const nodes = chat.messages.map(message => {
      const row = document.createElement("li");
      row.className = "message " + message.kind;
      row.textContent = message.text;
      return row;
    });
    $("chat-messages").replaceChildren(...nodes);
    if (pinned) scroll.scrollTop = scroll.scrollHeight;
    $("prompt").disabled = !this.available || chat.working;
    $("send").disabled = !this.available || chat.working || !$("prompt").value.trim();
    $("stop").hidden = !chat.working;
    $("chat-new").disabled = chat.working || !chat.messages.length;
    this.paintDisclosure();
    $("chat-status").textContent = chat.working ? "DeepSeek 正在处理…" :
      this.available ? "本机 DSH · 当前 LAN 项目" : "在连接设置指定本机 DSH";
  }

  later() {
    if (!this.queued) {
      this.queued = true;
      requestAnimationFrame(() => this.paint());
    }
  }

  switchTo(id, found) {
    if (this.selected !== id) {
      this.thread(this.selected).draft = $("prompt").value;
      this.selected = id;
      $("prompt").value = this.thread(id).draft;
      $("chat-scroll").scrollTop = 0;
    }
    this.available = found;
    this.paint();
  }

  update(event) {
    const chat = this.thread(event.id);
    if (event.type === "text") {
      let message = chat.messages.at(-1);
      if (message?.kind !== "assistant") {
        message = { kind: "assistant", text: "" };
        chat.messages.push(message);
      }
      message.text += event.text;
    } else if (event.type === "tool") {
      let message = chat.messages.find(item => item.key === event.key);
      if (!message) {
        message = { key: event.key, kind: "tool", text: "" };
        chat.messages.push(message);
      }
      message.text = [event.title, toolState[event.status]].filter(Boolean).join(" · ");
    }
    if (event.id === this.selected) this.later();
  }

  async send(event) {
    event.preventDefault();
    const id = this.selected;
    const chat = this.thread(id);
    const text = $("prompt").value.trim();
    if (!this.available || !text || chat.working) return;
    chat.messages.push({ kind: "user", text });
    chat.working = true;
    chat.draft = $("prompt").value = "";
    this.paint();
    try {
      const result = await this.api.prompt(id, text);
      if (result.stopReason === "cancelled") {
        chat.messages.push({ kind: "tool", text: "任务已停止" });
      }
    } catch (error) {
      chat.messages.push({ kind: "error", text: error.message });
    } finally {
      chat.working = false;
      if (id === this.selected) {
        this.paint();
        $("prompt").focus({ preventScroll: true });
      }
    }
  }

  async newChat() {
    const id = this.selected;
    try {
      await this.api.newChat(id);
      this.conversations.delete(id);
      if (id === this.selected) {
        $("prompt").value = "";
        this.paint();
      }
    } catch (error) {
      this.notice(error.message);
    }
  }

  clear() {
    this.conversations.clear();
    $("prompt").value = "";
  }

  paintDisclosure() {
    const open = !$("chat-panel").hidden;
    const working = this.thread(this.selected).working;
    const label = open ? "返回项目管理" : "DeepSeek 对话";
    $("chat-toggle-label").textContent = label;
    $("chat-running").hidden = !working;
    $("chat-toggle").setAttribute("aria-expanded", String(open));
    $("chat-toggle").setAttribute("aria-label", working ? label + "（任务进行中）" : label);
  }

  toggle(open) {
    $("chat-panel").hidden = !open;
    this.paintDisclosure();
    if (open) {
      const scroll = $("chat-scroll");
      scroll.scrollTop = scroll.scrollHeight;
      $("chat-title").focus();
    } else {
      $("chat-toggle").focus();
    }
  }

  wire() {
    this.api.onHarness(event => this.update(event));
    $("chat-toggle").addEventListener("click", () => this.toggle($("chat-panel").hidden));
    $("chat-panel").addEventListener("keydown", event => {
      if (event.key === "Escape") this.toggle(false);
    });
    $("compose").addEventListener("submit", event => this.send(event));
    $("prompt").addEventListener("input", () => {
      $("send").disabled = !this.available || !$("prompt").value.trim();
    });
    $("prompt").addEventListener("keydown", event => {
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        $("compose").requestSubmit();
      }
    });
    $("chat-empty").addEventListener("click", event => {
      const text = event.target.closest("[data-suggestion]")?.dataset.suggestion;
      if (!text || !this.available) return;
      $("prompt").value = text;
      $("send").disabled = false;
      $("prompt").focus();
    });
    $("stop").addEventListener("click", () => this.api.stop(this.selected).catch(error => this.notice(error.message)));
    $("chat-new").addEventListener("click", () => this.newChat());
  }
}

export function createChat(api, notice) {
  return new Chat(api, notice);
}
