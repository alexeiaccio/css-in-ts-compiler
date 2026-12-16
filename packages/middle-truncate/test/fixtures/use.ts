import { cn, media, p } from "cssints" with { type: "cssints" };
import { middleTruncate } from "@cssints/middle-truncate" with { type: "cssints" };

export const plain = middleTruncate();
export const ended = middleTruncate().end("12ic");
export const roomy = middleTruncate().roomy();
export const narrow = media("(width <= 40rem)")(middleTruncate().end("8ch"));
export const withBox = cn(middleTruncate(), p(2));
