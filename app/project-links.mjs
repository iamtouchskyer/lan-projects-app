const $ = id => document.getElementById(id);
const fields = ["dev_url", "deploy_url", "deploy_label", "dev_entry"];

export function readProjectLinks(prefix) {
  return Object.fromEntries(fields.map(key => [key, $(prefix + "-" + key).value.trim()]));
}

function accessLink(kind, label, title, url) {
  const row = document.createElement("div");
  row.className = "access-item";
  const body = document.createElement("div");
  const caption = document.createElement("p");
  caption.textContent = title;
  const link = document.createElement("a");
  link.href = url;
  link.dataset.open = kind;
  link.className = "mono";
  link.setAttribute("aria-label", "打开" + label);
  link.textContent = url;
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "quiet";
  copy.dataset.copy = kind;
  copy.setAttribute("aria-label", "复制" + label + "地址");
  copy.textContent = "复制";
  body.append(caption, link);
  row.append(body, copy);
  return row;
}

function wireEditor(api, selected, refresh, notify) {
  let editing;
  const dialog = $("links-dialog");
  const save = $("links-save");
  const message = $("links-message");

  $("links-edit").addEventListener("click", () => {
    editing = selected();
    if (!editing) return;
    for (const key of fields) $("edit-" + key).value = editing.links[key];
    message.hidden = true;
    dialog.showModal();
  });
  $("links-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (save.disabled) event.preventDefault(); });
  $("links-form").addEventListener("submit", async event => {
    event.preventDefault();
    save.disabled = $("links-close").disabled = true;
    message.hidden = true;
    try {
      await api.saveProjectLinks(editing.id, readProjectLinks("edit"), editing.links);
      dialog.close();
      await refresh(editing.id);
      notify("项目链接已保存到 Studio。");
    } catch (error) {
      message.textContent = error.message;
      message.hidden = false;
    } finally {
      save.disabled = $("links-close").disabled = false;
    }
  });
}

function wireAccessLinks(api, selected, notify) {
  $("access-links").addEventListener("click", async event => {
    const control = event.target.closest("[data-open], [data-copy]");
    if (!control || !selected()) return;
    event.preventDefault();
    try {
      await api.preview(selected().id, control.dataset.open || control.dataset.copy, Boolean(control.dataset.copy));
      if (control.dataset.copy) notify("访问地址已复制。");
    } catch (error) {
      notify(error.message);
    }
  });
}

export function projectLinksPanel(api, selected, refresh, notify) {
  let rendered;
  wireEditor(api, selected, refresh, notify);
  wireAccessLinks(api, selected, notify);
  return {
    paint(links) {
      const signature = JSON.stringify(links);
      if (signature === rendered) return;
      rendered = signature;
      const { dev_url, deploy_url, deploy_label, dev_entry } = links;
      const rows = [];
      if (dev_url) rows.push(accessLink("dev", "开发预览", "开发预览", dev_url));
      if (deploy_url) rows.push(accessLink("deploy", deploy_label || "部署", deploy_label || "部署地址", deploy_url));
      $("access-links").replaceChildren(...rows);
      $("access-empty").hidden = Boolean(rows.length);
      $("development-entry").hidden = !dev_entry;
      $("dev-entry").textContent = dev_entry;
    },
  };
}
