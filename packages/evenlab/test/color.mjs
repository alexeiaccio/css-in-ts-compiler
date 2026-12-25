// @cssints/evenlab/color: the JS half of Evenlab 0.1 (the formulas and fitted constants of evenlab.js) as build-time
// maths: parse and toHex/toCss/textOn, shades, gradient and scale, chartColors, deltaE and gamutMap. Golden values are
// the original library's; the port matched it on 1303 differential checks (1e-9 on coordinates, exact hex codes).
// Run: node test/color.mjs
import assert from "node:assert/strict";

import {
  alphaOf,
  chartColors,
  contrast,
  deltaE,
  deltaEEuclid,
  gamutMap,
  gradient,
  labToLch,
  labToUniform,
  lchToLab,
  maxChroma,
  mix,
  parse,
  randomColor,
  scale,
  seededRandom,
  shadeIndex,
  shades,
  SHADE_LEVELS,
  simulateColorBlindness,
  textOn,
  toCss,
  toHex,
  uniformToLab,
} from "../src/color.ts";

const list = (name, actual, expected, eps = 1e-6) => {
  assert.equal(actual.length, expected.length, name);
  actual.forEach((v, i) =>
    assert.ok(Math.abs(v - expected[i]) <= eps, `${name}[${i}]: ${v} vs ${expected[i]}`),
  );
};

// colour text: hex, names, functions and the alpha that parse drops
assert.equal(toHex("#d92b4b"), "#d92b4b");
assert.equal(toHex("tomato"), "#ff6347");
assert.equal(toHex("hsl(0 100% 50%)"), "#ff0000");
assert.equal(toHex("color(srgb 0.5 0.2 0.9)"), "#8033e6");
assert.equal(alphaOf("rgb(255 0 0 / 50%)"), 0.5);
assert.equal(alphaOf("transparent"), 0);
assert.deepEqual(parse("transparent"), parse("#000"));
list("parse oklch(0.62 0.19 259)", parse("oklch(0.62 0.19 259)"), [0.552969, -0.034415, -0.371093]);
assert.throws(() => toHex("rgb(255 0 0 / 50%)"), /see-through/);
assert.throws(() => parse("notacolour"), /not a color/);
assert.deepEqual(toHex(shades("#d92b4b")), [
  "#fef4f4",
  "#fde9e9",
  "#fbd0d0",
  "#f8aeaf",
  "#f6858a",
  "#f35264",
  "#d92b4b",
  "#b1213d",
  "#8a1830",
  "#6a1024",
  "#470716",
]);
assert.equal(toCss("#d92b4b"), "color(srgb 0.85098 0.16863 0.29412)");
assert.equal(toCss("oklch(0.7 0.4 150)"), "color(srgb 0 0.77422 0.25815)");
assert.equal(toCss("oklch(0.7 0.4 150)", "p3"), "color(display-p3 0 0.78711 0.19185)");
assert.equal(toCss("oklch(0.7 0.4 150)", "rec2020"), "color(xyz-d65 0.10319 0.40516 0.01646)");

// shades: 11 levels, the colour itself at its place, and the readable-text promises of the levels
const brand = toHex(shades("#d92b4b"));
assert.equal(shades("#d92b4b").length, 11);
assert.equal(shadeIndex("#d92b4b"), 6);
assert.equal(brand[6], "#d92b4b");
for (const i of [6, 7, 8, 9, 10]) assert.ok(contrast("#ffffff", brand[i]) >= 4.5, `white on ${i}`);
for (const i of [0, 1, 2, 3, 4, 5])
  assert.ok(contrast("#000000", brand[i]) >= 4.5, `black on ${i}`);
assert.ok(contrast(brand[1], brand[7]) >= 4.5, "700 on 100");
assert.equal(SHADE_LEVELS.length, 11);
assert.deepEqual(toHex(shades("#d92b4b", { levels: [0.9, 0.5, 0.2] })), [
  "#fcdbdb",
  "#de324f",
  "#620e21",
]);

// deltaE: 0.85 apart, 0 for one colour, symmetric; plain distance too
assert.ok(Math.abs(deltaE("#d92b4b", "#dc2d4c") - 0.852644) < 1e-5);
assert.equal(deltaE("#d92b4b", "#d92b4b"), 0);
assert.ok(Math.abs(deltaE("#0b1030", "#fff1c9") - deltaE("#fff1c9", "#0b1030")) < 1e-12);
assert.ok(
  Math.abs(
    deltaEEuclid("#d92b4b", "#f35264") -
      100 * Math.hypot(...[0, 1, 2].map((i) => parse("#d92b4b")[i] - parse("#f35264")[i])),
  ) < 1e-9,
);

// gamutMap keeps the lightness (so the contrast) and fits the chroma; in-gamut colours are unchanged
const mapped = gamutMap("oklch(0.7 0.4 150)");
list("gamutMap oklch(0.7 0.4 150)", mapped, [0.698357, -0.291122, 0.227208]);
assert.ok(Math.abs(mapped[0] - parse("oklch(0.7 0.4 150)")[0]) < 1e-12, "lightness is kept");
assert.equal(toHex(mapped), "#00c542");
assert.deepEqual(gamutMap("#d92b4b"), parse("#d92b4b"));
{
  const vivid = "oklch(0.5 0.5 258)";
  const chroma = (lab) => Math.hypot(lab[1], lab[2]);
  assert.ok(
    chroma(gamutMap(vivid, "p3")) > chroma(gamutMap(vivid, "srgb")),
    "P3 shows more chroma",
  );
}

// gradient: equal-looking steps in deltaE, same ends
const ramp = gradient("#0b1030", "#fff1c9", 5);
assert.deepEqual(toHex(ramp), ["#0b1030", "#464657", "#7b787b", "#b4ada0", "#fff1c9"]);
const steps = ramp.slice(1).map((c, i) => deltaE(ramp[i], c));
assert.ok(Math.min(...steps) / Math.max(...steps) > 0.85, `steps: ${steps.join(", ")}`);
assert.equal(toHex(mix("red", "blue", 0.3)), "#ae516c");
assert.deepEqual(
  mix("red", "blue", 0.3).map((v) => +v.toFixed(6)),
  [0.469562, 0.251628, 0.029061],
);
assert.equal(toHex(scale(["#0b1030", "#d9487d", "#fff1c9"])(0.5)), "#d94b7e");
assert.throws(() => scale(["#d92b4b"]), RangeError);

// chartColors: deterministic, readable on the background, kept apart, colour-blind aware
const chart = chartColors(6, { on: "white" });
assert.deepEqual(toHex(chart), ["#0e44a4", "#d86605", "#3c4300", "#4da18c", "#61043f", "#c472e0"]);
assert.deepEqual(chartColors(6, { on: "white" }), chart);
for (const c of toHex(chart)) assert.ok(contrast(c, "#ffffff") >= 3, `${c} on white`);
assert.deepEqual(toHex(chartColors(6, { on: "white", colorBlind: false })), [
  "#40117d",
  "#ac8d00",
  "#7f0000",
  "#003c18",
  "#0095e1",
  "#e861be",
]);
assert.deepEqual(toHex(chartColors(8, { on: "#0b1030" })), [
  "#faf75e",
  "#6252bf",
  "#409700",
  "#b3fff6",
  "#a3405e",
  "#d6a6ff",
  "#f1a792",
  "#37909d",
]);
for (const c of chartColors(4, { on: "white", avoid: ["#d92b4b"] }))
  assert.ok(deltaE(c, "#d92b4b") > 2, "keeps away from the colours in use");
const pairDistance = (colors) => {
  let least = Infinity;
  for (let i = 0; i < colors.length; i++)
    for (let k = i + 1; k < colors.length; k++)
      least = Math.min(least, deltaE(colors[i], colors[k]));
  return least;
};
assert.ok(pairDistance(chart) > 10, `closest pair: ${pairDistance(chart)}`);

// randomColor with a seeded source is repeatable; impossible limits throw
const random = randomColor({ L: [0.4, 0.6], C: [0.1, 0.2], h: [20, 120], random: seededRandom(3) });
assert.deepEqual(
  random,
  randomColor({ L: [0.4, 0.6], C: [0.1, 0.2], h: [20, 120], random: seededRandom(3) }),
);
assert.throws(() => randomColor({ L: 0, C: 0.1 }), RangeError);

// contrast and textOn: WCAG 2 contrast from lightness alone; black or white text >= 4.5 below and above .4937
assert.equal(contrast("#d92b4b", "#ffffff").toFixed(4), "4.7749");
assert.equal(contrast(0.5, 1), contrast(1, 0.5));
assert.equal(textOn("#d92b4b"), "#ffffff");
assert.equal(textOn("#fefefe"), "#000000");
for (const c of ["#d92b4b", "#0b1030", "#767676", "#ffff00", "#00c542", "#fefefe"])
  assert.ok(contrast(c, textOn(c)) >= 4.5, `${c} with ${textOn(c)}`);

// hue, uniform, colour blindness and maxChroma
const lch = labToLch("#d92b4b");
list("labToLch #d92b4b", lch, [0.482475, 0.35985, 19.775788]);
list("lchToLab round trip", lchToLab(lch), parse("#d92b4b"));
list(
  "simulateColorBlindness #d92b4b",
  simulateColorBlindness("#d92b4b"),
  [0.532332, -0.019281, 0.205682],
);
list("labToUniform #d92b4b", labToUniform("#d92b4b"), [55.941474, 49.570688, 18.850431]);
list("uniformToLab round trip", uniformToLab(labToUniform("#d92b4b")), parse("#d92b4b"));
assert.ok(maxChroma(0.5, 258) > 0.1 && maxChroma(0.5, 258) < 0.5);

console.log("evenlab/color: ok");
