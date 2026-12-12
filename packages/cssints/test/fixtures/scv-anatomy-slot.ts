import { p, scv } from "cssints" with { type: "cssints" };

// the anatomy's parts are the slots: this config styles a part the anatomy does not have
const anatomy = { keys: () => ["trigger", "content"] as const };

export const bad = scv(anatomy)({ slots: { title: p(1) } });
