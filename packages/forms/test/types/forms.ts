import { cn } from "cssints";
import type { Style } from "cssints/plugin";

import { forms } from "../../src/index.ts";

const f = forms({ accent: "#0055ff", surface: "#ffffff", line: "#c4c4c4", ink: "#ffffff" });
const sized = forms({
  accent: "#0055ff",
  surface: "#ffffff",
  line: "#c4c4c4",
  ink: "#ffffff",
  radius: "4px",
  size: "1.25rem",
});

export const box: Style = f.checkbox();
export const row = cn(f.radio(), f.switch(), f.flip(), sized.checkbox(), f.range(), f.progress());

// @ts-expect-error the ink is required: the tick and the radio's dot are drawn in it
export const missing = forms({ accent: "#0055ff", surface: "#ffffff", line: "#c4c4c4" });
export const numeric = forms({
  accent: "#0055ff",
  surface: "#ffffff",
  line: "#c4c4c4",
  ink: "#ffffff",
  // @ts-expect-error a size is a CSS length, a string
  size: 2,
});
// @ts-expect-error a control takes nothing: the colours are the factory's
export const arg = f.checkbox("red");
