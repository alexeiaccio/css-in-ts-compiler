import * as css from "cssints" with { type: "cssints" };

export const typed = css.createTokens({ color: { $type: "color", accent: { $value: "red" } } });
export const bare = css.createTokens(
  { color: { $type: "color", accent: { $value: "blue" } } },
  { atProperty: false },
);
