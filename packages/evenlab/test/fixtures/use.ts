import { bg, cn, color, hover, p, var as v } from "cssints" with { type: "cssints" };
import { evenlch } from "@cssints/evenlab" with { type: "cssints" };

export const plain = evenlch();
export const button = cn(evenlch().l(0.44).c(0.2).h(258), p(2));
export const darker = hover(evenlch().l(0.36).h(25));
export const translucent = evenlch().h(120).alpha(0.5);
export const panel = cn(
  evenlch().l(0.5).h(200),
  bg(v("--evenlab-color")),
  color(v("--evenlab-text")),
);
