import { bg, cn, color, hover, p, var as v } from "cssints";
import type { Style } from "cssints/plugin";

import { evenlch } from "../../src/index.ts";

export const plain: Style = evenlch();
export const button: Style = cn(evenlch().l(0.44).c(0.2).h(258), p(2));
export const translucent: Style = evenlch().h(120).alpha(0.5);
export const darker: Style = hover(evenlch().l(0.36));
export const panel: Style = cn(
  evenlch().l(0.5).h(200),
  bg(v("--evenlab-color")),
  color(v("--evenlab-text")),
);

// @ts-expect-error lightness is 0 to 1
export const e1 = evenlch().l(2);
// @ts-expect-error hue is a number, not a colour
export const e2 = evenlch().h("red");
// @ts-expect-error alpha is 0 to 1
export const e3 = evenlch().alpha(3);
// @ts-expect-error a method is used once
void evenlch().l(0.5).l;
// @ts-expect-error evenlch chains its own methods only
void evenlch().preset;
