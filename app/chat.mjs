import { ipcMessage, t } from "./locale.mjs";
import { setMessage } from "./view-text.mjs";
import { ChatTranscript } from "./chat-transcript.mjs";

const $ = id => document.getElementById(id);

class Chat {
  constructor(api, notice) {
    Object.assign(this, { api, notice });
    this.conversations = new Map();
    this.selected = "";
    this.available = false;
    this.queued = false;
    this.transcript = new ChatTranscript($("chat-messages"));
    this.wire();
  }

  thread(id) {
    if (!this.conversations.has(id)) {
      this.conversations.set(id, { messages: [], active: null, draft: "", following: true, scrollTop: 0 });
    }
    return this.conversations.get(id);
  }

  paint() {
    this.queued = false;
    const chat = this.thread(this.selected);
    const scroll = $("chat-scroll");
    const switched = this.transcript.paint(chat.messages);
    $("chat-empty").hidden = chat.messages.length !== 0;
    const working = Boolean(chat.active);
    $("prompt").disabled = !this.available || working;
    $("send").disabled = !this.available || working || !$("prompt").value.trim();
    $("send").hidden = working;
    $("stop").hidden = !working;
    $("chat-new").disabled = working || !chat.messages.length;
    this.paintDisclosure();
    setMessage("chat-status", this.available ? "harnessReady" : "harnessMissing");
    if (!$("chat-panel").hidden) {
      if (chat.following) scroll.scrollTop = scroll.scrollHeight;
      else if (switched) scroll.scrollTop = chat.scrollTop;
    }
    this.paintLatest(chat);
  }

  paintLatest(chat) {
    $("chat-latest").hidden = chat.following || !chat.messages.length;
  }

  updateScroll() {
    if ($("chat-panel").hidden) return;
    const chat = this.thread(this.selected);
    const scroll = $("chat-scroll");
    chat.scrollTop = scroll.scrollTop;
    chat.following = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 24;
    this.paintLatest(chat);
  }

  followLatest() {
    const chat = this.thread(this.selected);
    const scroll = $("chat-scroll");
    chat.following = true;
    scroll.scrollTop = scroll.scrollHeight;
    this.paintLatest(chat);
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
    }
    this.available = found;
    this.paint();
  }

  update(event) {
    const turn = this.thread(event.id).active;
    if (!turn) return;
    if (event.type === "text") turn.text += event.text;
    else if (event.type === "tool") turn.tools.set(event.key, { title: event.title, status: event.status });
    else return;
    turn.version++;
    if (event.id === this.selected) this.later();
  }

  async send(event) {
    event.preventDefault();
    const id = this.selected;
    const chat = this.thread(id);
    const text = $("prompt").value.trim();
    if (!this.available || !text || chat.active) return;
    const started = performance.now();
    const turn = { kind: "assistant", text: "", tools: new Map(), state: "running", version: 0 };
    chat.messages.push({ kind: "user", text }, turn);
    chat.active = turn;
    chat.following = true;
    chat.draft = $("prompt").value = "";
    this.paint();
    try {
      const result = await this.api.prompt(id, text);
      turn.state = result.stopReason === "cancelled" ? "stopped" : turn.text.trim() ? "complete" : "empty";
    } catch (error) {
      turn.state = "failed";
      turn.error = ipcMessage(error);
    } finally {
      turn.version++;
      turn.duration = performance.now() - started;
      chat.active = null;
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
      this.notice(ipcMessage(error));
    }
  }

  clear() {
    this.conversations.clear();
    $("prompt").value = "";
  }

  paintDisclosure() {
    const open = !$("chat-panel").hidden;
    const working = Boolean(this.thread(this.selected).active);
    const key = open ? "backToProjects" : "deepseekChat";
    setMessage("chat-toggle-label", key);
    $("chat-running").hidden = !working;
    $("chat-toggle").setAttribute("aria-expanded", String(open));
    $("chat-toggle").setAttribute("aria-label", working ? t("taskRunningLabel", { label: t(key) }) : t(key));
  }

  toggle(open) {
    $("chat-panel").hidden = !open;
    this.paintDisclosure();
    if (open) {
      const chat = this.thread(this.selected);
      const scroll = $("chat-scroll");
      if (chat.following) this.followLatest();
      else scroll.scrollTop = chat.scrollTop;
      $("chat-title").focus();
    } else {
      $("chat-toggle").focus();
    }
  }

  wire() {
    this.api.onHarness(event => this.update(event));
    $("chat-scroll").addEventListener("scroll", () => this.updateScroll());
    $("chat-latest").addEventListener("click", () => {
      $("chat-scroll").focus({ preventScroll: true });
      this.followLatest();
    });
    $("chat-messages").addEventListener("click", event => {
      const link = event.target.closest(".turn-answer a[href]");
      if (!link) return;
      event.preventDefault();
      this.api.openChatLink(link.href).catch(error => this.notice(ipcMessage(error)));
    });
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
      $("prompt").value = t(text);
      $("send").disabled = false;
      $("prompt").focus();
    });
    $("stop").addEventListener("click", () => this.api.stop(this.selected).catch(error => this.notice(ipcMessage(error))));
    $("chat-new").addEventListener("click", () => this.newChat());
  }
}

export function createChat(api, notice) {
  return new Chat(api, notice);
}
