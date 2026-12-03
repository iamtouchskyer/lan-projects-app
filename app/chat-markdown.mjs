import DOMPurify from "../node_modules/dompurify/dist/purify.es.mjs";
import { marked } from "../node_modules/marked/lib/marked.esm.js";

const tags = [
  "a", "blockquote", "br", "code", "del", "em", "h1", "h2", "h3", "h4", "h5", "h6", "hr",
  "li", "ol", "p", "pre", "strong", "table", "tbody", "td", "th", "thead", "tr", "ul",
];

export function renderReply(node, text) {
  const cleaned = DOMPurify.sanitize(marked.parse(text, { async: false }), {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: tags,
    ALLOWED_ATTR: ["href", "start"],
    ALLOW_DATA_ATTR: false,
  });
  for (const link of cleaned.querySelectorAll("a[href]")) {
    try {
      const url = new URL(link.getAttribute("href"));
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) link.removeAttribute("href");
    } catch {
      link.removeAttribute("href");
    }
  }
  node.replaceChildren(cleaned);
}
