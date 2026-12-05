import { check, createGlobalTheme, createTokens, media } from "cssints" with { type: "cssints" };

import { contrastPairs, darkTokens, lightTokens } from "./tokens.ts";

const t = createTokens(lightTokens);

createGlobalTheme(t, media("(prefers-color-scheme: dark)"), darkTokens);

for (const { fg, bg, min } of contrastPairs) check.contrast(t.color[fg], t.color[bg], { min });

/**
 * The theme every component in this package is written against: the token data compiled by `cssints`, the dark mode as the
 * system preference, and the contrast pairs a reader meets on every page checked at build time — 7:1 for body text, 4.5:1
 * for the rest, 3:1 for the focus ring.
 */
export { t };
