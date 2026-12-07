import { customFn, width } from "cssints" with { type: "cssints" };

const double = customFn({ params: { "--x": "<length>" }, returns: "<length>", result: "calc(var(--x) * 2)" });
export const a = width(double("red"));
