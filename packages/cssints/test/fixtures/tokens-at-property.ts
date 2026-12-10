import * as css from "cssints" with { type: "cssints" };

export const t = css.createTokens(
  {
    color: { $type: "color", accent: { $value: "rebeccapurple" }, bg: { $value: "white" } },
    space: { $type: "dimension", gap: { $value: "1rem" } },
  },
  { atProperty: false },
);
export const a = css.color(t.color.accent);
export const b = css.padding(t.space.gap);
export const c = css.background(t.color.bg);
