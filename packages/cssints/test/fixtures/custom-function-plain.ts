import { customFn } from "cssints" with { type: "cssints" };

export const unused = customFn({
  params: { "--x": "<length>" },
  returns: "<length>",
  result: "calc(var(--x) * 3)",
});
