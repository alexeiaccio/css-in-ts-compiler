import { background, color, customFn, margin, width } from "cssints" with { type: "cssints" };

const transparent = customFn({
  params: { "--color": "<color>", "--alpha": "<number>" },
  returns: "<color>",
  result: "oklch(from var(--color) l c h / var(--alpha))",
});
const again = customFn({
  params: { "--color": "<color>", "--alpha": "<number>" },
  returns: "<color>",
  result: "oklch(from var(--color) l c h / var(--alpha))",
});
const double = customFn({
  params: { "--x": "<length>" },
  returns: "<length>",
  result: "calc(var(--x) * 2)",
});
const anything = customFn({ result: "red" });
const unused = customFn({ result: "blue" });

export const a = background(transparent("#faa6ff", 0.5));
export const b = width(double("1rem"));
export const c = color(anything());
export const d = margin(double("2px"));
export const e = background(again("red", 1));
