import { bg, p, scv } from "cssints" with { type: "cssints" };

// an anatomy names the parts: keys() is the slot list, and a part with no style is still a slot
const anatomy = { keys: () => ["trigger", "content", "title"] as const };

export const dialog = scv(anatomy)({
  slots: { trigger: p(2), content: bg("white") },
  variants: { size: { sm: { trigger: p(1) }, lg: { content: p(4) } } },
  defaultVariants: { size: "sm" },
});
export const parts = dialog({ size: "lg" });
