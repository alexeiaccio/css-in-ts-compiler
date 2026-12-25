import {
  type Color,
  type Gamut,
  type Lab,
  alphaOf,
  chartColors,
  contrast,
  deltaE,
  gamutMap,
  gradient,
  labToLch,
  lchToLab,
  maxChroma,
  mix,
  parse,
  randomColor,
  scale,
  seededRandom,
  shadeIndex,
  shades,
  simulateColorBlindness,
  textOn,
  toCss,
  toHex,
} from "../../src/color.ts";

export const lab: Lab = parse("#d92b4b");
export const color: Color = lab;
export const gamut: Gamut = "p3";
export const hex: string = toHex("#d92b4b");
export const hexes: string[] = toHex(shades("#d92b4b"));
export const css: string = toCss("oklch(0.7 0.4 150)", "p3");
export const on: "#ffffff" | "#000000" = textOn("#d92b4b");
export const ratio: number = contrast("#d92b4b", "#ffffff");
export const ratioOfLightness: number = contrast(0.5, 1);
export const dE: number = deltaE("#d92b4b", "#dc2d4c");
export const map: Lab = gamutMap("oklch(0.7 0.5 150)");
export const ramp: Lab[] = gradient("#0b1030", "#fff1c9", 5, { vivid: 1 });
export const curve = scale(["#0b1030", "#d9487d", "#fff1c9"], { pin: true });
export const mid: Lab = curve(0.5);
export const mixed: Lab = mix("red", "blue", 0.3);
export const chart: Lab[] = chartColors(6, {
  on: "white",
  colorBlind: false,
  contrast: 4.5,
  avoid: ["#d92b4b"],
});
export const random: Lab = randomColor({
  L: [0.4, 0.6],
  C: 0.2,
  h: [20, 120],
  gamut: "p3",
  random: seededRandom(1),
});
export const index: number = shadeIndex("#d92b4b");
export const same: readonly [number, number, number] = labToLch("#d92b4b");
export const back: Lab = lchToLab([0.5, 0.2, 30]);
export const seen: Lab = simulateColorBlindness("#d92b4b", "protan");
export const chroma: number = maxChroma(0.5, 258, "srgb");
export const alpha: number = alphaOf("rgb(255 0 0 / 50%)");
export const withLevels: Lab[] = shades("#d92b4b", { levels: [0.9, 0.5, 0.2], gamut: "srgb" });

// @ts-expect-error a gamut is srgb, p3 or rec2020
gamutMap("#fff", "adobergb");
// @ts-expect-error a colour is text or an [L, a, b] triple
shades(12);
// @ts-expect-error chartColors takes a colour to colour against
chartColors(4, { on: 12 });
// @ts-expect-error parse takes CSS colour text
parse(lab);
// @ts-expect-error steps is a number
gradient("#fff", "#000", "5");
// @ts-expect-error textOn is white or black, not any string
export const onlyWhite: "#ffffff" = textOn("#000000");
// @ts-expect-error a variant type is protan, deutan or tritan
simulateColorBlindness("#d92b4b", "achromat");
