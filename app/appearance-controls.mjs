import { language, setLanguage } from "./locale.mjs";
import { normalizeAppearance, themes } from "./themes.mjs";
import { setMessage, translateDocument } from "./view-text.mjs";

function themeOption(id, label) {
  const tile = document.createElement("label");
  tile.className = "theme-option";
  const input = document.createElement("input");
  input.type = "radio";
  input.name = "theme";
  input.value = id;
  const swatch = document.createElement("span");
  swatch.className = "theme-swatch";
  swatch.dataset.theme = id;
  swatch.setAttribute("aria-hidden", "true");
  const name = document.createElement("span");
  setMessage(name, label);
  tile.append(input, swatch, name);
  return tile;
}

export async function appearanceControls(api, onLanguageChange) {
  const dialog = document.getElementById("appearance");
  const select = document.getElementById("app-language");
  const themeGrid = document.getElementById("theme-grid");
  const feedback = document.getElementById("appearance-message");
  themeGrid.append(...Object.entries(themes).map(([id, theme]) => themeOption(id, theme.label)));
  const radios = [...themeGrid.querySelectorAll("input")];
  let saved = await api.appearance().catch(() => normalizeAppearance());
  let revision = 0;

  function paint(value) {
    const changed = language !== value.language;
    document.documentElement.dataset.theme = value.theme;
    document.documentElement.lang = value.language;
    select.value = value.language;
    radios.forEach(radio => { radio.checked = radio.value === value.theme; });
    setLanguage(value.language);
    translateDocument();
    if (changed) onLanguageChange();
  }

  document.getElementById("appearance-open").addEventListener("click", () => {
    feedback.hidden = true;
    dialog.showModal();
  });
  document.getElementById("appearance-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("change", async () => {
    const next = { language: select.value, theme: radios.find(radio => radio.checked)?.value };
    const request = ++revision;
    paint(next);
    feedback.hidden = true;
    try {
      saved = await api.saveAppearance(next);
    } catch {
      if (request !== revision) return;
      paint(saved);
      setMessage(feedback, "saveAppearanceFailed");
      feedback.hidden = false;
    }
  });
  paint(saved);
}
