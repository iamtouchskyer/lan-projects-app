import { t } from "./locale.mjs";

const bindings = new WeakMap();
const attributes = {
  "data-i18n-label": "aria-label",
  "data-i18n-title": "title",
  "data-i18n-placeholder": "placeholder",
};
const element = target => typeof target === "string" ? document.getElementById(target) : target;

export function setText(target, text) {
  const node = element(target);
  node.removeAttribute("data-i18n");
  bindings.delete(node);
  node.textContent = text;
}

export function setMessage(target, key, values) {
  const node = element(target);
  node.dataset.i18n = key;
  bindings.set(node, values);
  node.textContent = t(key, values);
}

export function translateDocument() {
  for (const node of document.querySelectorAll("[data-i18n]")) {
    node.textContent = t(node.dataset.i18n, bindings.get(node));
  }
  for (const [source, attribute] of Object.entries(attributes)) {
    for (const node of document.querySelectorAll(`[${source}]`)) {
      node.setAttribute(attribute, t(node.getAttribute(source)));
    }
  }
}
