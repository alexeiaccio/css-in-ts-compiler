import { createTokens } from "cssints" with { type: "cssints" };
import { shades, textOn, toHex } from "@cssints/evenlab/color";

const brand = toHex(shades("#d92b4b"));
const steps = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"];

export const t = createTokens({
  color: {
    brand: {
      $type: "color",
      ...Object.fromEntries(brand.map((value, i) => [steps[i]!, { $value: value }])),
    },
    text: { $type: "color", $value: textOn(brand[3]!) },
  },
});
