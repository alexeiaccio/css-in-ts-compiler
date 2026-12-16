import { media } from "cssints" with { type: "cssints" };
import { middleTruncate } from "@cssints/middle-truncate" with { type: "cssints" };

export const bad = media("(width >= 40rem)")(middleTruncate());
