import * as css from "cssints" with { type: "cssints" };

// a style feature is a custom property: a plain declaration is not one yet (no browser reads it)
export const bad = css.container("style(display: grid)");
