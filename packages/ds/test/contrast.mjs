// The pairs of src/tokens.ts in every mode, not only the light one the build checks: `theme.ts` can only hand
// `check.contrast` the default theme's handles, so the dark tokens were never measured. The maths is the engine's own
// (src/color.ts: culori's parser, WCAG 2.x luminance), as apps/docs/test/contrast.mjs does it for the site's palettes.
import assert from "node:assert/strict";

import { luminance, ratio } from "../../cssints/src/color.ts";
import { contrastPairs, darkTokens, lightTokens } from "../src/tokens.ts";

const lum = (colour) => {
  const measured = luminance(colour);
  assert.ok("lum" in measured, `${colour}: ${measured.why}`);
  return measured.lum;
};

const modes = [
  ["light", lightTokens],
  ["dark", darkTokens],
];

for (const [mode, tokens] of modes) {
  for (const { fg, bg, min } of contrastPairs) {
    const foreground = tokens.color[fg]?.$value;
    const background = tokens.color[bg]?.$value;
    assert.ok(foreground !== undefined, `${mode}: ${fg} is a token`);
    assert.ok(background !== undefined, `${mode}: ${bg} is a token`);
    const measured = ratio(lum(foreground), lum(background));
    assert.ok(
      measured >= min,
      `${mode}: ${fg} on ${bg} is ${measured.toFixed(2)}:1, under ${min}:1`,
    );
  }
}

console.log(`${contrastPairs.length} pairs hold in ${modes.length} modes`);
