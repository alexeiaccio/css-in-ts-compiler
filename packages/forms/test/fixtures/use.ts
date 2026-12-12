import { f, sized, themed } from "./defs.ts" with { type: "cssints" };

export const checkbox = f.checkbox();
export const radio = f.radio();
export const rail = f.switch();
export const flip = f.flip();
export const range = f.range();
export const progress = f.progress();
export const small = sized.checkbox();
export const tokenised = themed.checkbox();
