import { customFn, width } from "cssints" with { type: "cssints" };

const broken = customFn({ params: { "x": "<length>" }, result: "1rem" });
export const a = width(broken("1rem"));
