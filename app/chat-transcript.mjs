import { renderReply } from "./chat-markdown.mjs";
import { language, t } from "./locale.mjs";

const toolStatus = { pending: "waiting", in_progress: "running", completed: "complete", failed: "failed" };
const pending = tool => !tool.status || tool.status === "pending" || tool.status === "in_progress";

function element(tag, className) {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function turnView(row) {
  const progress = element("p", "turn-progress");
  progress.setAttribute("role", "status");
  const reply = element("div", "turn-answer");
  const notice = element("p", "turn-notice");
  notice.setAttribute("role", "status");
  const activity = element("details", "turn-tools");
  const summary = element("summary", "turn-tool-summary");
  const tools = element("ul", "turn-tool-list");
  activity.append(summary, tools);
  row.append(progress, reply, notice, activity);
  return { row, progress, reply, notice, activity, summary, tools, toolRows: new Map() };
}

function phase(turn) {
  if (turn.state !== "running") return "";
  if ([...turn.tools.values()].some(pending)) return t("turnUsingTools");
  if (turn.text.trim()) return t("turnReceiving");
  return t(turn.tools.size ? "turnToolsFinished" : "turnWaiting");
}

function updateTools(view, turn) {
  view.activity.hidden = turn.tools.size === 0;
  if (!turn.tools.size) return;
  const failed = [...turn.tools.values()].filter(tool => tool.status === "failed").length;
  const summary = [t("turnToolCount", { count: turn.tools.size })];
  if (failed) summary.push(t("turnToolsFailed", { count: failed }));
  if (turn.duration !== undefined) {
    const seconds = new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(turn.duration / 1000);
    summary.push(t("turnSeconds", { seconds }));
  }
  view.summary.textContent = summary.join(" · ");
  for (const [key, tool] of turn.tools) {
    let row = view.toolRows.get(key);
    if (!row) {
      row = document.createElement("li");
      row.append(document.createElement("span"), document.createElement("span"));
      view.tools.append(row);
      view.toolRows.set(key, row);
    }
    const [title, status] = row.children;
    title.textContent = tool.title || t("toolCall");
    const statusKey = pending(tool) && turn.state !== "running" ? "toolUnconfirmed" : toolStatus[tool.status] || "waiting";
    status.textContent = t(statusKey);
    status.dataset.state = tool.status || "";
  }
}

function updateTurn(view, turn) {
  if (view.version === turn.version && view.language === language) return;
  view.version = turn.version;
  view.language = language;
  const streaming = turn.state === "running";
  const progress = phase(turn);
  view.progress.hidden = !progress;
  if (view.progress.textContent !== progress) view.progress.textContent = progress;
  view.reply.hidden = !turn.text.trim();
  if (view.text !== turn.text || view.streaming !== streaming) {
    if (streaming) view.reply.textContent = turn.text;
    else if (turn.text) renderReply(view.reply, turn.text);
    view.text = turn.text;
    view.streaming = streaming;
  }
  view.reply.dataset.streaming = String(streaming);
  const message = turn.error || (turn.state === "stopped" ? t("taskStopped") : turn.state === "empty" ? t("turnEmpty") : "");
  view.notice.hidden = !message;
  view.notice.dataset.state = turn.state;
  if (view.notice.textContent !== message) view.notice.textContent = message;
  updateTools(view, turn);
}

export class ChatTranscript {
  constructor(list) {
    this.list = list;
    this.views = new WeakMap();
  }

  row(message) {
    let view = this.views.get(message);
    if (!view) {
      const node = element("li", "message " + message.kind);
      view = message.kind === "assistant" ? turnView(node) : { row: node };
      if (message.kind === "user") node.textContent = message.text;
      this.views.set(message, view);
    }
    if (message.kind === "assistant") updateTurn(view, message);
    return view.row;
  }

  paint(messages) {
    const switched = this.messages !== messages;
    if (switched) {
      this.list.replaceChildren(...messages.map(message => this.row(message)));
      this.messages = messages;
    } else {
      for (const message of messages.slice(this.list.children.length)) this.list.append(this.row(message));
      for (const message of messages) {
        if (message.kind === "assistant") this.row(message);
      }
    }
    return switched;
  }
}
