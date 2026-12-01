import { createTokens } from "cssints" with { type: "cssints" };
import { forms } from "@cssints/forms" with { type: "cssints" };

const t = createTokens({
  color: {
    $type: "color",
    accent: { $value: "#0055ff" },
    surface: { $value: "#ffffff" },
    line: { $value: "#c4c4c4" },
    ink: { $value: "#ffffff" },
  },
});

export const f = forms({
  accent: "oklch(55% 0 0)",
  surface: "#ffffff",
  line: "#c4c4c4",
  ink: "white",
});

export const themed = forms({
  accent: t.color.accent,
  surface: t.color.surface,
  line: t.color.line,
  ink: t.color.ink,
});

export const sized = forms({
  accent: "#0055ff",
  surface: "#ffffff",
  line: "#c4c4c4",
  ink: "#ffffff",
  radius: "4px",
  size: "1.25rem",
});
