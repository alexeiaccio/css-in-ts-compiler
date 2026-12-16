import { middleTruncate } from "@cssints/middle-truncate" with { type: "cssints" };

export const bad = middleTruncate().end("8ch").end("10ch");
