import { cn, media, p } from "cssints";
import type { Style } from "cssints/plugin";

import { middleTruncate } from "../../src/index.ts";

export const plain: Style = middleTruncate();
export const ended: Style = cn(middleTruncate().end("12ic"), p(2));
export const roomy: Style = middleTruncate().roomy();
export const narrow: Style = media("(width <= 40rem)")(middleTruncate().end("8ch"));

// @ts-expect-error end takes a length, not a colour
export const e1 = middleTruncate().end("red");
// @ts-expect-error a bare number is not a length here (no spacing)
export const e2 = middleTruncate().end(12);
// @ts-expect-error a method is used once
void middleTruncate().end("8ch").end;
// @ts-expect-error roomy takes no value
export const e3 = middleTruncate().roomy("1");
// @ts-expect-error middleTruncate chains its own methods only
void middleTruncate().gap;
