import { customFn } from "cssints" with { type: "cssints" };

export const broken = customFn({ params: { "--x": "<nope>" }, result: "1rem" });
