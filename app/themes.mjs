export const themes = {
  light: { label: "light", scheme: "light", canvas: "#f6f7fa" },
  dark: { label: "dark", scheme: "dark", canvas: "#17191d" },
  "botanical-garden": { label: "botanicalGarden", scheme: "light", canvas: "#f5f3ed" },
  "golden-hour": { label: "goldenHour", scheme: "light", canvas: "#fff5e6" },
  "ocean-depths": { label: "oceanDepths", scheme: "dark", canvas: "#1a2332" },
  "midnight-galaxy": { label: "midnightGalaxy", scheme: "dark", canvas: "#221832" },
};

export function normalizeAppearance(value) {
  return {
    theme: typeof value?.theme === "string" && Object.hasOwn(themes, value.theme) ? value.theme : "light",
    language: value?.language === "en" ? "en" : "zh-CN",
  };
}
