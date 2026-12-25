/**
 * `@cssints/evenlab/color`: the JavaScript half of Evenlab 0.1 as build-time colour maths. Ported from `evenlab.js`
 * (SPDX-License-Identifier: MIT, Copyright (c) 2026 The Evenlab authors) with the same formulas and constants: colours
 * go in as CSS colour text or as `[L, a, b]` and come back as Evenlab triples; `toHex()`, `toCss()` and `textOn()` turn
 * them into CSS. The pixel-buffer SIMD kernels, random palettes, CSS gradients and per-ratio hex search of the
 * original are not ported.
 */

/** One colour in Evenlab: `[L, a, b]`. L is 0 for black and 1 for white; grays have a = b = 0. */
export type Lab = readonly [l: number, a: number, b: number];
/** A CSS colour text (`#d92b4b`, `rgb(…)`, `oklch(…)`, `tomato`) or an Evenlab colour. */
export type Color = string | Lab;
/** A display gamut. */
export type Gamut = "srgb" | "p3" | "rec2020";

type Vec3 = [number, number, number];
type Mat3 = readonly [Vec3, Vec3, Vec3];
type MutableLab = [number, number, number];

const clamp = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v));

// ─────────────────────────────────────────────────────────────── constants

const WHITE: Vec3 = [0.3127 / 0.329, 1, (1 - 0.3127 - 0.329) / 0.329];
const ROW_L: Vec3 = [1, 0.3651, -0.1559];
const ROW_S: Vec3 = [0.01537, 0.3778, 1];
const A = [
  [3.935, -0.6056],
  [0.2014, 1.881],
] as const;
const [[A00, A01], [A10, A11]] = A;
const detA = A00 * A11 - A01 * A10;
const B00 = A11 / detA;
const B01 = -A01 / detA;
const B10 = -A10 / detA;
const B11 = A00 / detA;
const GAIN = 1.3;
const SQUEEZE = 1.5;
const DE = {
  Lk: 0.535,
  a: 1.07,
  C: 1.57,
  Ck: 36.1,
  Cs: 0.0673,
  H: 1.51,
  Hk: 13.9,
  Hs: 0.12,
  Hd: 0.134,
  near: 0.0094,
  far: 0.115,
  fk: 0.501,
  power: 0.7,
} as const;
const UNIFORM = {
  L: 135,
  s: 1.46,
  a: 1.06,
  C: 304,
  k: 211,
  p: 0.688,
  h1: 0.0852,
  h2: 0.0641,
} as const;

const dot = (row: Vec3, v: Vec3): number => row[0] * v[0] + row[1] * v[1] + row[2] * v[2];
const times = (m: Mat3, v: Vec3): Vec3 => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
const transpose = (m: Mat3): Mat3 => [
  [m[0][0], m[1][0], m[2][0]],
  [m[0][1], m[1][1], m[2][1]],
  [m[0][2], m[1][2], m[2][2]],
];
const product = (p: Mat3, q: Mat3): Mat3 => {
  const t = transpose(q);
  return [times(t, p[0]), times(t, p[1]), times(t, p[2])];
};
function inverse([[a, b, c], [d, e, f], [g, h, i]]: Mat3): Mat3 {
  const p = e * i - f * h;
  const q = f * g - d * i;
  const r = d * h - e * g;
  const det = a * p + b * q + c * r;
  return [
    [p / det, (c * h - b * i) / det, (b * f - c * e) / det],
    [q / det, (a * i - c * g) / det, (c * d - a * f) / det],
    [r / det, (b * g - a * h) / det, (a * e - b * d) / det],
  ];
}

interface GamutData {
  readonly to: Mat3;
  readonly from: Mat3;
  readonly maxL: number;
  readonly maxS: number;
  readonly perY: readonly [number, number];
}

const PRIMARIES: Record<Gamut, readonly (readonly [number, number])[]> = {
  srgb: [
    [0.64, 0.33],
    [0.3, 0.6],
    [0.15, 0.06],
  ],
  p3: [
    [0.68, 0.32],
    [0.265, 0.69],
    [0.15, 0.06],
  ],
  rec2020: [
    [0.708, 0.292],
    [0.17, 0.797],
    [0.131, 0.046],
  ],
};

const rgbToXyz = (primaries: readonly (readonly [number, number])[]): Mat3 => {
  const rows = primaries.map(([x, y]): Vec3 => [x / y, 1, (1 - x - y) / y]);
  const colors = transpose([rows[0]!, rows[1]!, rows[2]!]);
  const amounts = times(inverse(colors), WHITE);
  const scale = (row: Vec3): Vec3 => [
    row[0] * amounts[0],
    row[1] * amounts[1],
    row[2] * amounts[2],
  ];
  return [scale(colors[0]), scale(colors[1]), scale(colors[2])];
};

/** XYZ to [l, y, s]: every row maps white to 1. */
const M_LYS: Mat3 = [
  ROW_L.map((v) => v / dot(ROW_L, WHITE)) as Vec3,
  [0, 1, 0],
  ROW_S.map((v) => v / dot(ROW_S, WHITE)) as Vec3,
];
const M_LYS_INV = inverse(M_LYS);

const largest = (row: Vec3): number =>
  Math.max(row[0], 0) + Math.max(row[1], 0) + Math.max(row[2], 0);
const largestPerY = (row: Vec3, y: Vec3): number =>
  Math.max(Math.max(row[0], 0) / y[0], Math.max(row[1], 0) / y[1], Math.max(row[2], 0) / y[2]);
const gamutData = (gamut: Gamut): GamutData => {
  const to = product(M_LYS, rgbToXyz(PRIMARIES[gamut]));
  return {
    to,
    from: inverse(to),
    maxL: largest(to[0]),
    maxS: largest(to[2]),
    perY: [largestPerY(to[0], to[1]), largestPerY(to[2], to[1])],
  };
};
const GAMUTS: Record<Gamut, GamutData> = {
  srgb: gamutData("srgb"),
  p3: gamutData("p3"),
  rec2020: gamutData("rec2020"),
};
const gamutOf = (name: Gamut): GamutData => {
  const gamut = GAMUTS[name];
  if (!gamut)
    throw new RangeError(
      `Evenlab: unknown gamut '${String(name)}' (use 'srgb', 'p3' or 'rec2020')`,
    );
  return gamut;
};

// ─────────────────────────────────────────────────────────────── curves

const TOE = 6 / 29;

/** The CIELAB curve: cbrt(t) from (6/29)^3, a straight line below it. */
const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : t * (841 / 108) + 4 / 29);
const fInverse = (u: number): number => (u > TOE ? u * u * u : (u - 4 / 29) * (108 / 841));

/** CIE L* / 100 of a relative luminance. */
export const lstar = (y: number): number => 1.16 * f(y) - 0.16;
/** Relative luminance Y of a lightness L. */
export const luminance = (L: number): number => fInverse((L + 0.16) / 1.16);

/** Linear light to the sRGB curve, for one channel. Negative values mirror positive ones. */
export function srgbEncode(v: number): number {
  const size = Math.abs(v);
  if (size <= 0.0031308) return 12.92 * v;
  const root = Math.cbrt(size);
  const code = 1.055 * root * Math.sqrt(Math.sqrt(root)) - 0.055;
  return v < 0 ? -code : code;
}
/** The sRGB curve back to linear light. */
export function srgbDecode(v: number): number {
  const size = Math.abs(v);
  if (size <= 0.04045) return v / 12.92;
  const base = (size + 0.055) / 1.055;
  const light = base < 1 ? base ** 2.4 : Math.pow(base, 2.4);
  return v < 0 ? -light : light;
}

// ─────────────────────────────────────────────────────────────── conversions

const squeezed = (c: number): number => (GAIN * c) / (1 + SQUEEZE * c);
const opening = (C: number): number => 1 / Math.max(GAIN - SQUEEZE * C, 0.1);
const opened = (C: number): number => C * opening(C);

const encode = (m: Mat3, red: number, green: number, blue: number): MutableLab => {
  const m0 = m[0];
  const m1 = m[1];
  const m2 = m[2];
  const y = f(m1[0] * red + m1[1] * green + m1[2] * blue);
  const ly = f(m0[0] * red + m0[1] * green + m0[2] * blue) - y;
  const ys = y - f(m2[0] * red + m2[1] * green + m2[2] * blue);
  const a = A00 * ly + A01 * ys;
  const b = A10 * ly + A11 * ys;
  const k = GAIN / (1 + SQUEEZE * Math.sqrt(a * a + b * b));
  return [1.16 * y - 0.16, a * k, b * k];
};
const decode = (m: Mat3, L: number, a0: number, b0: number): Vec3 => {
  const m0 = m[0];
  const m1 = m[1];
  const m2 = m[2];
  const fy = L * (1 / 1.16) + 4 / 29;
  const k = opening(Math.sqrt(a0 * a0 + b0 * b0));
  const a = a0 * k;
  const b = b0 * k;
  const y = fInverse(fy);
  const l = fInverse(fy + B00 * a + B01 * b);
  const s = fInverse(fy - B10 * a - B11 * b);
  return [
    m0[0] * l + m0[1] * y + m0[2] * s,
    m1[0] * l + m1[1] * y + m1[2] * s,
    m2[0] * l + m2[1] * y + m2[2] * s,
  ];
};

const SRGB_TO = GAMUTS.srgb.to;
const SRGB_FROM = GAMUTS.srgb.from;

/** Linear-light sRGB -> Evenlab. Values outside 0..1 are fine. */
export function linearSrgbToEvenlab(rgb: Vec3): Lab {
  return encode(SRGB_TO, rgb[0], rgb[1], rgb[2]);
}
/** Evenlab -> linear-light sRGB, not clipped. */
export function evenlabToLinearSrgb(color: Color): Vec3 {
  const lab = asLab(color);
  return decode(SRGB_FROM, lab[0], lab[1], lab[2]);
}
/** Linear-light RGB of a gamut -> Evenlab. */
export function linearRgbToEvenlab(rgb: Vec3, gamut: Gamut = "srgb"): Lab {
  const to = gamutOf(gamut).to;
  return encode(to, rgb[0], rgb[1], rgb[2]);
}
/** Evenlab -> linear-light RGB of a gamut, not clipped. */
export function evenlabToLinearRgb(color: Color, gamut: Gamut = "srgb"): Vec3 {
  const lab = asLab(color);
  return decode(gamutOf(gamut).from, lab[0], lab[1], lab[2]);
}
/** XYZ (D65, white Y = 1) -> Evenlab. */
export function xyzToEvenlab(xyz: Vec3): Lab {
  return encode(M_LYS, xyz[0], xyz[1], xyz[2]);
}
/** Evenlab -> XYZ (D65, white Y = 1). */
export function evenlabToXyz(color: Color): Vec3 {
  const lab = asLab(color);
  return decode(M_LYS_INV, lab[0], lab[1], lab[2]);
}
/** Ordinary (gamma-encoded) sRGB in 0..1 -> Evenlab. */
export function srgbToEvenlab(rgb: Vec3): Lab {
  return encode(SRGB_TO, srgbDecode(rgb[0]), srgbDecode(rgb[1]), srgbDecode(rgb[2]));
}
/** Evenlab -> ordinary sRGB. Not clipped: call gamutMap() first if the colour may lie outside sRGB. */
export function evenlabToSrgb(color: Color): Vec3 {
  const rgb = evenlabToLinearSrgb(color);
  return [srgbEncode(rgb[0]), srgbEncode(rgb[1]), srgbEncode(rgb[2])];
}

// ─────────────────────────────────────────────────────────────── colour text

const D50: Vec3 = [0.3457 / 0.3585, 1, (1 - 0.3457 - 0.3585) / 0.3585];
const D50_TO_D65: Mat3 = [
  [0.9554734527042182, -0.023098536874261423, 0.0632593086610217],
  [-0.028369706963208136, 1.0099954580058226, 0.021041398966943008],
  [0.012314001688319899, -0.020507696433477912, 1.3303659366080753],
];
const OKLAB_TO_LMS: Mat3 = [
  [1, 0.3963377773761749, 0.2158037573099136],
  [1, -0.1055613458156586, -0.0638541728258133],
  [1, -0.0894841775298119, -1.2914855480194092],
];
const LMS_TO_XYZ: Mat3 = [
  [1.2268798758459243, -0.5578149944602171, 0.2813910456659647],
  [-0.0405757452148008, 1.112286803280317, -0.0717110580655164],
  [-0.0763729366746601, -0.4214933324022432, 1.5869240198367816],
];

const cieLabToEvenlab = ([L, a, b]: Vec3): Lab => {
  const y = (L + 16) / 116;
  const xyz: Vec3 = [
    fInverse(y + a / 500) * D50[0],
    fInverse(y) * D50[1],
    fInverse(y - b / 200) * D50[2],
  ];
  return xyzToEvenlab(times(D50_TO_D65, xyz));
};
const oklabToEvenlab = (lab: Vec3): Lab => {
  const lms = times(OKLAB_TO_LMS, lab);
  return xyzToEvenlab(times(LMS_TO_XYZ, [lms[0] ** 3, lms[1] ** 3, lms[2] ** 3]));
};
const fromPolar = (L: number, C: number, h: number): Vec3 => [
  L,
  C * Math.cos(h * RAD),
  C * Math.sin(h * RAD),
];
const rec2020Decode = (v: number): number => {
  const size = Math.abs(v);
  return (
    Math.sign(v) *
    (size < 0.08124285829863151
      ? size / 4.5
      : ((size + 0.09929682680944) / 1.09929682680944) ** (1 / 0.45))
  );
};
const pureHue = (h: number): Vec3 => {
  const channel = (shift: number): number => {
    const k = (((shift + h / 30) % 12) + 12) % 12;
    return 0.5 - 0.5 * clamp(Math.min(k - 3, 9 - k), -1, 1);
  };
  return [channel(0), channel(8), channel(4)];
};

/** A CSS number. A percentage is a share of `full`, an angle may carry a unit, `none` is 0. */
function cssNumber(text: string, full = 1): number {
  if (text === "none") return 0;
  const match = /^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(%|deg|grad|rad|turn)?$/.exec(text);
  if (!match) return NaN;
  const value = Number(match[1]);
  const unit = match[2];
  if (unit === undefined) return value;
  const factor =
    unit === "%"
      ? full / 100
      : unit === "deg"
        ? 1
        : unit === "grad"
          ? 0.9
          : unit === "rad"
            ? 1 / RAD
            : 360;
  return value * factor;
}
const cssShare = (text: string): number => clamp(cssNumber(text.replace("%", "")) / 100, 0, 1);
const cssChroma = (text: string, full: number): number => Math.max(0, cssNumber(text, full));

type Reader = (x: string, y: string, z: string) => Lab;

const READ: Record<string, Reader | undefined> = {
  rgb: (x, y, z) =>
    srgbToEvenlab([
      clamp(cssNumber(x, 255) / 255, 0, 1),
      clamp(cssNumber(y, 255) / 255, 0, 1),
      clamp(cssNumber(z, 255) / 255, 0, 1),
    ]),
  hsl: (x, y, z) => {
    const saturation = cssShare(y);
    const lightness = cssShare(z);
    const reach = 2 * saturation * Math.min(lightness, 1 - lightness);
    const hues = pureHue(cssNumber(x));
    return srgbToEvenlab([
      lightness + reach * (hues[0] - 0.5),
      lightness + reach * (hues[1] - 0.5),
      lightness + reach * (hues[2] - 0.5),
    ]);
  },
  hwb: (x, y, z) => {
    const white = cssShare(y);
    const black = cssShare(z);
    const sum = white + black;
    const hues = pureHue(cssNumber(x));
    const channel = (v: number): number => (sum >= 1 ? white / sum : v * (1 - sum) + white);
    return srgbToEvenlab([channel(hues[0]), channel(hues[1]), channel(hues[2])]);
  },
  lab: (x, y, z) =>
    cieLabToEvenlab([clamp(cssNumber(x, 100), 0, 100), cssNumber(y, 125), cssNumber(z, 125)]),
  lch: (x, y, z) =>
    cieLabToEvenlab(fromPolar(clamp(cssNumber(x, 100), 0, 100), cssChroma(y, 150), cssNumber(z))),
  oklab: (x, y, z) =>
    oklabToEvenlab([clamp(cssNumber(x), 0, 1), cssNumber(y, 0.4), cssNumber(z, 0.4)]),
  oklch: (x, y, z) =>
    oklabToEvenlab(fromPolar(clamp(cssNumber(x), 0, 1), cssChroma(y, 0.4), cssNumber(z))),
  evenlab: (x, y, z) => [cssNumber(x), cssNumber(y, 0.4), cssNumber(z, 0.4)],
  evenlch: (x, y, z) => lchToLab([cssNumber(x), cssNumber(y, 0.4), cssNumber(z)]),
};

const READ_SPACE: Record<string, ((v: Vec3) => Lab) | undefined> = {
  srgb: (v) => srgbToEvenlab(v),
  "srgb-linear": (v) => linearSrgbToEvenlab(v),
  "display-p3": (v) =>
    linearRgbToEvenlab([srgbDecode(v[0]), srgbDecode(v[1]), srgbDecode(v[2])], "p3"),
  rec2020: (v) =>
    linearRgbToEvenlab([rec2020Decode(v[0]), rec2020Decode(v[1]), rec2020Decode(v[2])], "rec2020"),
  xyz: (v) => xyzToEvenlab(v),
  "xyz-d65": (v) => xyzToEvenlab(v),
  "xyz-d50": (v) => xyzToEvenlab(times(D50_TO_D65, v)),
};

const NAMES =
  "aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 black:000000 blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0 chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c cyan:00ffff darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9 darkkhaki:bdb76b darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 darksalmon:e9967a darkseagreen:8fbc8f darkslateblue:483d8b darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1 darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff dimgray:696969 dimgrey:696969 dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f grey:808080 honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff lightgoldenrodyellow:fafad2 lightgray:d3d3d3 lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa lightslategray:778899 lightslategrey:778899 lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 magenta:ff00ff maroon:800000 mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db mediumseagreen:3cb371 mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead navy:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:800080 rebeccapurple:663399 red:ff0000 rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee wheat:f5deb3 white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32";
let hexOfName: Map<string, string> | undefined;

/** The number 0xrrggbb of a hex colour text, or -1 when it is not one. Alpha digits are checked and dropped. */
function hexNumber(text: string): number {
  const start = text.charCodeAt(0) === 35 ? 1 : 0;
  const length = text.length - start;
  const short = length === 3 || length === 4;
  if (!short && length !== 6 && length !== 8) return -1;
  for (let i = 0; i < length; i++) {
    const char = text.charCodeAt(start + i);
    const digit =
      char >= 48 && char <= 57
        ? char - 48
        : char >= 97 && char <= 102
          ? char - 87
          : char >= 65 && char <= 70
            ? char - 55
            : -1;
    if (digit < 0) return -1;
  }
  const digits = text.slice(start);
  const full = short
    ? digits
        .slice(0, 3)
        .split("")
        .map((d) => d + d)
        .join("")
    : digits.slice(0, 6);
  return Number.parseInt(full, 16);
}

function fromHex(hex: string): MutableLab {
  const n = hexNumber(hex);
  if (n < 0) throw new TypeError(`Evenlab: '${hex}' is not a hex color`);
  return encode(
    SRGB_TO,
    srgbDecode((n >> 16) / 255),
    srgbDecode(((n >> 8) & 255) / 255),
    srgbDecode((n & 255) / 255),
  );
}

function readFunction(text: string): Lab | null {
  const match = /^([a-z]+)\(([^()]*)\)$/.exec(text);
  if (!match) return null;
  const name = match[1]!.replace(/^(rgb|hsl)a$/, "$1");
  const values = match[2]!
    .split("/")[0]!
    .trim()
    .split(/[\s,]+/);
  const space = name === "color" ? (values.shift() ?? "") : "";
  if (values.length < 3) return null;
  const [x, y, z] = [values[0]!, values[1]!, values[2]!];
  const reader = READ[name];
  if (reader) return reader(x, y, z);
  const spaceReader = READ_SPACE[space];
  if (space === "" || !spaceReader) return null;
  return spaceReader([cssNumber(x), cssNumber(y), cssNumber(z)]);
}

/** The alpha of a colour: 0 (invisible) to 1 (solid). Anything but colour text is solid. */
export function alphaOf(color: Color): number {
  if (typeof color !== "string") return 1;
  const clean = color.trim().toLowerCase();
  if (clean === "transparent") return 0;
  if (hexNumber(clean) >= 0) {
    const digits = clean.replace("#", "");
    if (digits.length === 4) return Number.parseInt(digits[3]!, 16) / 15;
    if (digits.length === 8) return Number.parseInt(digits.slice(6), 16) / 255;
    return 1;
  }
  const inside = /\(([^()]*)\)$/.exec(clean);
  if (!inside) return 1;
  const parts = inside[1]!.split("/");
  const afterSlash = parts[1];
  const text = afterSlash ?? parts[0]!.trim().split(/[\s,]+/)[clean.startsWith("color(") ? 4 : 3];
  const alpha = text === undefined ? 1 : cssNumber(text.trim());
  if (Number.isNaN(alpha)) throw new TypeError(`Evenlab: cannot read the alpha of '${color}'`);
  return clamp(alpha, 0, 1);
}

/**
 * Any CSS colour text -> Evenlab: hex, names, `rgb()`, `hsl()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`,
 * `color()`, and `evenlab()` / `evenlch()` written the same way. Alpha is dropped (`alphaOf()` reads it);
 * `transparent` is black. Throws `TypeError` on anything else.
 */
export function parse(text: string): Lab {
  const clean = text.trim().toLowerCase();
  if (hexNumber(clean) >= 0) return fromHex(clean);
  if (clean === "transparent") return fromHex("000");
  hexOfName ??= new Map(NAMES.split(" ").map((entry) => entry.split(":") as [string, string]));
  const named = hexOfName.get(clean);
  if (named !== undefined) return fromHex(named);
  const lab = readFunction(clean);
  if (!lab || !Number.isFinite(lab[0] + lab[1] + lab[2]))
    throw new TypeError(`Evenlab: '${text}' is not a color this library can read`);
  return lab;
}

const asLab = (color: Color): MutableLab => {
  if (typeof color === "string") {
    const lab = parse(color);
    if (alphaOf(color) < 1)
      throw new TypeError(
        `Evenlab: '${color}' is see-through, and the result cannot be. Give a solid color, or parse() it first to drop the alpha`,
      );
    return [lab[0], lab[1], lab[2]];
  }
  const [L, a, b] = color;
  if (Number.isFinite(L + a + b)) return [L, a, b];
  throw new TypeError(
    `Evenlab: expected CSS color text or [L, a, b], got ${JSON.stringify(color)}`,
  );
};

const HEX2 = Array.from({ length: 256 }, (_, code) => code.toString(16).padStart(2, "0"));
// The linear value where each next 8-bit code starts, a hair below the exact midpoint so a colour halfway between
// two codes gets the upper one, as in browsers.
const NEXT_CODE_AT = Float64Array.from(
  { length: 255 },
  (_, code) => srgbDecode((code + 0.5) / 255) * (1 - 1e-8),
);
const byteOf = (v: number): number => {
  if (!(v > 0)) return 0;
  if (v >= 1) return 255;
  let code = 0;
  while (code < 255 && v >= NEXT_CODE_AT[code]!) code++;
  return code;
};

/**
 * A colour -> `'#rrggbb'` (the colour gamut-mapped into sRGB), or a list of colours -> a list of those.
 */
export function toHex(color: Color): string;
export function toHex(colors: readonly Color[]): string[];
export function toHex(color: Color | readonly Color[]): string | string[] {
  if (Array.isArray(color) && color.length > 0 && typeof color[0] !== "number")
    return (color as readonly Color[]).map((c) => toHex(c));
  const [r, g, b] = evenlabToLinearSrgb(gamutMap(color as Color));
  return `#${HEX2[byteOf(r)]}${HEX2[byteOf(g)]}${HEX2[byteOf(b)]}`;
}

/**
 * CSS text of a colour: `color(srgb r g b)`, `color(display-p3 r g b)` or, for `"rec2020"`, `color(xyz-d65 x y z)`
 * (browsers disagree on the rec2020 transfer curve). Colours outside the gamut are mapped into it.
 */
export function toCss(color: Color, gamut: Gamut = "srgb"): string {
  const lab = gamutMap(color, gamut);
  const text = (values: Vec3): string => values.map((v) => +v.toFixed(5)).join(" ");
  if (gamut === "rec2020") return `color(xyz-d65 ${text(evenlabToXyz(lab))})`;
  const rgb = evenlabToLinearRgb(lab, gamut);
  return `color(${gamut === "p3" ? "display-p3" : "srgb"} ${text([srgbEncode(clamp(rgb[0], 0, 1)), srgbEncode(clamp(rgb[1], 0, 1)), srgbEncode(clamp(rgb[2], 0, 1))])})`;
}

// ─────────────────────────────────────────────────────────────── hue

const RAD = Math.PI / 180;
const HF = [-0.0292, -0.1398, -0.0754] as const;
const HG = [0.0557, -0.0988, -0.2376] as const;
const HB = [-0.5594, 0.1603] as const;

function hueTerms(hue: number): { q: number; w: number } {
  const cos = Math.cos(hue);
  const sin = Math.sin(hue);
  const bump = Math.exp(-4 * (1 + sin));
  return {
    q: HF[0] + HF[1] * cos + HF[2] * sin + HB[0] * bump,
    w: HG[0] + HG[1] * cos + HG[2] * sin + HB[1] * bump,
  };
}
function planeAngle(L: number, c: number, hue: number): number {
  const { q, w } = hueTerms(hue);
  return hue - (c / (1 + c)) * q - (L - 0.5) * w;
}
function hueOfAngle(L: number, c: number, angle: number): number {
  const q = c / (1 + c);
  const w = L - 0.5;
  const k0 = q * HF[0] + w * HG[0];
  const k1 = q * HF[1] + w * HG[1];
  const k2 = q * HF[2] + w * HG[2];
  const k3 = q * HB[0] + w * HB[1];
  let hue = angle;
  for (let i = 0; i < 7; i++) {
    const cos = Math.cos(hue);
    const sin = Math.sin(hue);
    const bump = k3 * Math.exp(-4 * (1 + sin));
    const error = hue - k0 - k1 * cos - k2 * sin - bump - angle;
    const step = error / (1 + k1 * sin - k2 * cos + 4 * cos * bump);
    hue -= step;
    if (Math.abs(step) < 1e-6) break;
  }
  return hue;
}

/** `[L, C, h]` -> `[L, a, b]`. h is in degrees: one h looks like one hue, light or dark, dull or vivid. */
export function lchToLab(lch: readonly [l: number, c: number, h: number]): Lab {
  const [L, C, h] = lch;
  const angle = planeAngle(L, opened(C), h * RAD);
  return [L, C * Math.cos(angle), C * Math.sin(angle)];
}
/** A colour -> `[L, C, h]`, h in 0..360. Grays get h = 0. */
export function labToLch(color: Color): readonly [l: number, c: number, h: number] {
  const lab = asLab(color);
  const [L, a, b] = lab;
  const C = Math.sqrt(a * a + b * b);
  const degrees = C > 1e-9 ? hueOfAngle(L, opened(C), Math.atan2(b, a)) / RAD : 0;
  return [L, C, ((degrees % 360) + 360) % 360];
}

// ─────────────────────────────────────────────────────────────── gamut

function inGamut(color: Color, gamut: Gamut = "srgb", tolerance = 1e-6): boolean {
  const lab = asLab(color);
  const rgb = decode(gamutOf(gamut).from, lab[0], lab[1], lab[2]);
  const low = -tolerance;
  const high = 1 + tolerance;
  return (
    rgb[0] >= low &&
    rgb[0] <= high &&
    rgb[1] >= low &&
    rgb[1] <= high &&
    rgb[2] >= low &&
    rgb[2] <= high
  );
}

interface Slice {
  readonly shows: boolean;
  readonly fy: number;
  readonly y: number;
  readonly from: Mat3;
  readonly bendL: number;
  readonly bendS: number;
}

const above0 = (v: number): number => (v > 0 ? v : 0);

function gamutSlice(L: number, { from, maxL, maxS, perY }: GamutData): Slice {
  const fy = (L + 0.16) / 1.16;
  const y = fInverse(fy);
  const bend = (limit: number): number => (limit > TOE ** 3 ? 3 * Math.cbrt(limit) : 0);
  return {
    shows: L > 0 && L < 1,
    fy,
    y,
    from,
    bendL: bend(Math.min(maxL, perY[0] * y)),
    bendS: bend(Math.min(maxS, perY[1] * y)),
  };
}
function firstZero(room: number, slope: number, bend: number): number {
  const root = Math.sqrt(slope * slope + 4 * bend * room);
  return slope > 0 ? (slope + root) / (2 * bend) : (2 * room) / (root - slope);
}
function stepToLimit(step: number, value: number, slope: number, down: number, up: number): number {
  let limited = step;
  if (value + limited * (slope - limited * down) < 0) limited = firstZero(value, slope, down);
  if (1 - value - limited * (slope + limited * up) < 0) limited = firstZero(1 - value, -slope, up);
  return limited;
}
function firstExit({ shows, fy, y, from, bendL, bendS }: Slice, cos: number, sin: number): number {
  if (!shows) return 0;
  const [[rl, ry, rs], [gl, gy, gs], [bl, by, bs]] = from;
  const dirL = B00 * cos + B01 * sin;
  const dirS = -B10 * cos - B11 * sin;
  const curveL = dirL * dirL * bendL;
  const curveS = dirS * dirS * bendS;
  const downR = above0(-rl) * curveL + above0(-rs) * curveS;
  const upR = downR + rl * curveL + rs * curveS;
  const downG = above0(-gl) * curveL + above0(-gs) * curveS;
  const upG = downG + gl * curveL + gs * curveS;
  const downB = above0(-bl) * curveL + above0(-bs) * curveS;
  const upB = downB + bl * curveL + bs * curveS;
  const grayR = ry * y;
  const grayG = gy * y;
  const grayB = by * y;
  let c = 0;
  for (let i = 0; i < 4096; i++) {
    const fl = fy + c * dirL;
    const fs = fy + c * dirS;
    const l = fInverse(fl);
    const slopeL = dirL * (fl > TOE ? 3 * fl * fl : 108 / 841);
    const s = fInverse(fs);
    const slopeS = dirS * (fs > TOE ? 3 * fs * fs : 108 / 841);
    const r = rl * l + grayR + rs * s;
    const g = gl * l + grayG + gs * s;
    const b = bl * l + grayB + bs * s;
    if (r <= 0 || r >= 1 || g <= 0 || g >= 1 || b <= 0 || b >= 1) return c;
    let step = stepToLimit(4, r, rl * slopeL + rs * slopeS, downR, upR);
    step = stepToLimit(step, g, gl * slopeL + gs * slopeS, downG, upG);
    step = stepToLimit(step, b, bl * slopeL + bs * slopeS, downB, upB);
    c += step;
    if (!(step > 1e-5)) break;
  }
  return c;
}
function mostOpen(L: number, h: number, gamut: Gamut): number {
  const slice = gamutSlice(L, gamutOf(gamut));
  const hue = h * RAD;
  const { q: hueQ, w: hueW } = hueTerms(hue);
  const still = hue - (L - 0.5) * hueW;
  const miss = (c: number): number => {
    const angle = still - (c / (1 + c)) * hueQ;
    return firstExit(slice, Math.cos(angle), Math.sin(angle)) - c;
  };
  let last = 0.2 + miss(0.2);
  let lastMiss = miss(last);
  let c = last + lastMiss;
  for (let i = 0; i < 20 && Math.abs(lastMiss) > 1e-7; i++) {
    const nowMiss = miss(c);
    const change = lastMiss - nowMiss;
    if (!(Math.abs(change) > 1e-15)) break;
    const next = Math.max(0, c + (nowMiss * (c - last)) / change);
    last = c;
    lastMiss = nowMiss;
    c = next;
  }
  return c;
}

/** Largest chroma the gamut can show at lightness L and hue h (degrees). */
export function maxChroma(L: number, h: number, gamut: Gamut = "srgb"): number {
  return squeezed(mostOpen(L, h, gamut));
}

const HALF_DEGREE = RAD / 2;

/**
 * The nearest colour the gamut can show with the same lightness, so the contrast does not change. Mostly this takes
 * chroma away; the hue moves up to half what the closest match by `deltaE()` would ask for. L is clamped to 0..1;
 * colours inside the gamut come back unchanged.
 */
export function gamutMap(color: Color, gamut: Gamut = "srgb"): Lab {
  const input = asLab(color);
  const L = clamp(input[0], 0, 1);
  const a = input[1];
  const b = input[2];
  if (inGamut([L, a, b], gamut)) return [L, a, b];
  const C = Math.sqrt(a * a + b * b);
  const open = opened(C);
  const cosWanted = a / C;
  const sinWanted = b / C;
  const slice = gamutSlice(L, gamutOf(gamut));
  const wanted: Vec3 = [L, a, b];
  const turnTo = (by: number): MutableLab => {
    const c = Math.cos(by);
    const s = Math.sin(by);
    const cos = cosWanted * c - sinWanted * s;
    const sin = sinWanted * c + cosWanted * s;
    const most = squeezed(Math.min(open, firstExit(slice, cos, sin)));
    return [L, most * cos, most * sin];
  };
  const distance = (turn: number): number => rankedDifference(wanted, turnTo(turn * HALF_DEGREE));
  let turn = 0;
  let here = distance(0);
  let step = 16;
  let left = distance(-step);
  let right = distance(step);
  for (let i = 0; i < 200; i++) {
    if (right < here && right <= left) {
      turn += step;
      left = here;
      here = right;
      right = distance(turn + step);
    } else if (left < here) {
      turn -= step;
      right = here;
      here = left;
      left = distance(turn - step);
    } else {
      const bend = right + left - 2 * here;
      const tip = bend > 1e-12 ? (step * (left - right)) / (2 * bend) : 0;
      if (step === 1) {
        turn += tip;
        break;
      }
      const jump = Math.round(tip);
      step = step > 4 ? 4 : 1;
      if (jump) here = distance((turn += jump));
      left = distance(turn - step);
      right = distance(turn + step);
    }
  }
  return turnTo((turn / 2) * HALF_DEGREE);
}

// ─────────────────────────────────────────────────────────────── differences

function rankedDifference(p: Lab, q: Lab): number {
  const kp = opening(Math.sqrt(p[1] * p[1] + p[2] * p[2]));
  const kq = opening(Math.sqrt(q[1] * q[1] + q[2] * q[2]));
  const p1 = p[1] * kp;
  const p2 = p[2] * kp;
  const q1 = q[1] * kq;
  const q2 = q[2] * kq;
  const dL = p[0] - q[0];
  const da = p1 - q1;
  const db = p2 - q2;
  const ab2 = da * da + db * db;

  const pa = p1 * DE.a;
  const pb = p2 / DE.a;
  const qa = q1 * DE.a;
  const qb = q2 / DE.a;
  const Cp = Math.sqrt(pa * pa + pb * pb);
  const Cq = Math.sqrt(qa * qa + qb * qb);
  const C = 0.5 * (Cp + Cq);
  const dC = Cp - Cq;
  const dH2 = Math.max(0, (pa - qa) * (pa - qa) + (pb - qb) * (pb - qb) - dC * dC);

  const x = pa + qa;
  const y = pb + qb;
  const length = Math.sqrt(x * x + y * y) + 1e-9;
  const sin = y / length;
  const sin2 = (2 * x * y) / (length * length);
  const colorful = C / (C + 0.05);

  const fromMiddle = p[0] + q[0] - 1;
  const fade = Math.cbrt(1 + DE.Ck * C);
  const weightL = 1 / (1 + DE.Lk * fromMiddle * fromMiddle);
  const weightC = (DE.C * (1 + colorful * DE.Cs * sin2)) / (fade * Math.sqrt(Math.sqrt(fade)));
  const weightH = (DE.H * (1 + colorful * (DE.Hs * sin + DE.Hd * sin2))) / Math.cbrt(1 + DE.Hk * C);
  const near = Math.sqrt(
    weightL * weightL * dL * dL + weightC * weightC * dC * dC + weightH * weightH * dH2,
  );

  const growth = 1 + DE.fk * C;
  const far = DE.far * Math.sqrt(dL * dL + growth * growth * ab2);
  const closeness = 1 / (1 + Math.sqrt(dL * dL + ab2) / DE.near);
  return closeness * near + (1 - closeness) * far;
}

/**
 * How different two colours look. 1 is a barely visible step: one unit of L* at middle gray, close to one unit of
 * CIEDE2000. White against black is 25. Close colours are judged by local sensitivity, far ones by open distance.
 */
export function deltaE(p: Color, q: Color): number {
  const size = rankedDifference(asLab(p), asLab(q));
  const { near, far } = DE;
  const u = size - near;
  const root = Math.sqrt(u * u + 4 * far * near * size);
  const step = u > 0 ? (u + root) / (2 * far) : (2 * near * size) / (root - u);
  return Math.pow(100 * step, DE.power);
}

/** Plain Euclidean distance × 100. */
export function deltaEEuclid(p: Color, q: Color): number {
  const a = asLab(p);
  const b = asLab(q);
  const dL = a[0] - b[0];
  const da = a[1] - b[1];
  const db = a[2] - b[2];
  return 100 * Math.sqrt(dL * dL + da * da + db * db);
}

const hueWeight = (x: number, y: number, C: number): number =>
  1 + (UNIFORM.h1 * y + (2 * UNIFORM.h2 * x * y) / C) / C;

/** A colour -> three numbers in which plain straight-line distance says how different two colours look. */
export function labToUniform(color: Color): Vec3 {
  const { L, s, a, C: weight, k, p } = UNIFORM;
  const lab = asLab(color);
  const open = opening(Math.sqrt(lab[1] * lab[1] + lab[2] * lab[2]));
  const x = lab[1] * open * a;
  const y = (lab[2] * open) / a;
  const C = Math.sqrt(x * x + y * y);
  const length = (weight / (k * p)) * (Math.pow(1 + k * C, p) - 1);
  const grow = C > 0 ? (length * hueWeight(x, y, C)) / C : 0;
  const lightness = (L / s) * (Math.atan(s * (lab[0] - 0.5)) + Math.atan(s / 2));
  return [lightness, x * grow, y * grow];
}
/** Back from `labToUniform()` to `[L, a, b]`. */
export function uniformToLab(uniform: Vec3): Lab {
  const { L, s, a, C: weight, k, p } = UNIFORM;
  const x = uniform[1];
  const y = uniform[2];
  const length = Math.sqrt(x * x + y * y);
  const C =
    length > 0
      ? (Math.pow(1 + (length * k * p) / (weight * hueWeight(x, y, length)), 1 / p) - 1) / k
      : 0;
  const shrink = length > 0 ? C / length : 0;
  const lightness = 0.5 + Math.tan((uniform[0] * s) / L - Math.atan(s / 2)) / s;
  const openA = (x * shrink) / a;
  const openB = y * shrink * a;
  const close = GAIN / (1 + SQUEEZE * Math.sqrt(openA * openA + openB * openB));
  return [lightness, openA * close, openB * close];
}

// ─────────────────────────────────────────────────────────────── random colours

/** Repeatable stand-in for Math.random (mulberry32). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

type Limit = number | readonly [number, number];
const range = (limit: Limit): readonly [number, number] =>
  typeof limit === "number" ? [limit, limit] : limit;
const lightnessRange = (limit: Limit): readonly [number, number] => {
  const [from, to] = range(limit);
  return [clamp(from, 0, 1), clamp(to, 0, 1)];
};

const PICK_K = 2.5;
const evenRadius = (c: number): number => Math.log1p(PICK_K * c);
const bandOf = (L: number): number => clamp(Math.floor(L * 100), 0, 99);

interface Bands {
  readonly bands: Float64Array;
  readonly reach: Float64Array;
  readonly reachVivid: Float64Array;
}
const BAND_CHROMA = new Map<Gamut, Bands>();
function bandChroma(gamut: Gamut): Bands {
  const cached = BAND_CHROMA.get(gamut);
  if (cached) return cached;
  const { to } = gamutOf(gamut);
  const most = new Float64Array(100);
  for (let axis = 0; axis < 3; axis++)
    for (let corner = 0; corner < 4; corner++)
      for (let i = 0; i <= 1000; i++) {
        const rgb: Vec3 = [0, 0, 0];
        rgb[axis] = (i / 1000) ** 3;
        rgb[(axis + 1) % 3] = corner & 1;
        rgb[(axis + 2) % 3] = corner >> 1;
        const lab = encode(to, rgb[0], rgb[1], rgb[2]);
        const band = bandOf(lab[0]);
        const c = 1.01 * opened(Math.sqrt(lab[1] * lab[1] + lab[2] * lab[2]));
        for (let k = Math.max(0, band - 1); k <= Math.min(99, band + 1); k++)
          most[k] = Math.max(most[k]!, c);
      }
  const bands: Bands = {
    bands: most,
    reach: most.map((C) => evenRadius(C) ** 2),
    reachVivid: most.map((C) => C * C),
  };
  BAND_CHROMA.set(gamut, bands);
  return bands;
}

/** The limits of randomColor() and chartColors(). */
export interface RandomOptions {
  /** Lightness limit, 0..1: one number or `[from, to]`. */
  readonly L?: Limit;
  /** Chroma limit (closed): one number or `[from, to]`. */
  readonly C?: Limit;
  /** Hue limit in degrees: one number or `[from, to]` (a `to` below `from` runs through 360). */
  readonly h?: Limit;
  readonly gamut?: Gamut;
  /** Spread picks evenly before strong chroma is squeezed; gives more saturated colours. */
  readonly vivid?: boolean;
  /** Source of random numbers, e.g. `seededRandom(1)`. */
  readonly random?: () => number;
}

/** A random colour, every perceptibly different colour of the gamut being about equally likely. */
export function randomColor(options: RandomOptions = {}): Lab {
  return colorPicker(options)();
}
function colorPicker({
  L = [0, 1],
  C = [0, Infinity],
  h = [0, 360],
  gamut = "srgb",
  vivid = false,
  random = Math.random,
}: RandomOptions = {}): () => Lab {
  const [L0, L1] = lightnessRange(L);
  const [closedC0, closedC1] = range(C);
  const C0 = opened(closedC0);
  const C1 = opened(closedC1);
  const [h0, h1] = range(h);
  const arc = h1 < h0 ? ((h1 - h0) % 360) + 360 : Math.min(360, h1 - h0);
  if (L0 === L1 && (L0 === 0 || L0 === 1) && C0 <= 0) return () => [L0, 0, 0];
  const radius = (c: number): number => (vivid ? c : evenRadius(c));
  const chromaOf = (r: number): number => (vivid ? r : Math.expm1(r) / PICK_K);
  const { bands, reach, reachVivid } = bandChroma(gamut);
  const reachOf = vivid ? reachVivid : reach;
  let most = 0;
  for (let k = bandOf(L0); k <= bandOf(L1); k++) most = Math.max(most, bands[k]!);
  most = Math.min(most, C1);
  const inner = radius(C0) ** 2;
  const outer = radius(most) ** 2;
  const tries = C0 <= most && L0 <= L1 ? 100000 : 0;
  return () => {
    for (let i = 0; i < tries; i++) {
      const share = inner + random() * (outer - inner);
      const hue = (h0 + random() * arc) * RAD;
      const lightness = L0 + random() * (L1 - L0);
      if (share > reachOf[bandOf(lightness)]!) continue;
      const c = chromaOf(Math.sqrt(share));
      const angle = arc < 360 ? planeAngle(lightness, c, hue) : hue;
      const C = squeezed(c);
      const color: MutableLab = [lightness, C * Math.cos(angle), C * Math.sin(angle)];
      if (inGamut(color, gamut, 0)) return color;
    }
    throw new RangeError("Evenlab: no color of the gamut meets these limits");
  };
}

// ─────────────────────────────────────────────────────────────── chart colours

const COLOR_BLINDNESS: Record<string, Mat3> = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};
type ColorBlindness = "protan" | "deutan" | "tritan";

/** The colour as it looks with full red (`protan`), green (`deutan`, the default) or blue (`tritan`) colour blindness. */
export function simulateColorBlindness(color: Color, type: ColorBlindness = "deutan"): Lab {
  const matrix = COLOR_BLINDNESS[type];
  if (!matrix)
    throw new RangeError(
      `Evenlab: unknown type '${String(type)}' (use 'protan', 'deutan' or 'tritan')`,
    );
  const linear = times(matrix, evenlabToLinearSrgb(color));
  return linearSrgbToEvenlab([
    clamp(linear[0], 0, 1),
    clamp(linear[1], 0, 1),
    clamp(linear[2], 0, 1),
  ]);
}

const views = (color: Lab, colorBlind: boolean): Lab[] =>
  colorBlind
    ? [color, simulateColorBlindness(color, "protan"), simulateColorBlindness(color, "deutan")]
    : [color];

/** labToUniform() of the colours as each kind of vision sees them, nine numbers per colour. */
function seenPoints(colors: readonly Lab[], colorBlind: boolean): Float64Array {
  const points = new Float64Array(9 * colors.length);
  colors.forEach((color, i) => {
    const seen = views(color, colorBlind);
    for (let v = 0; v < 3; v++) {
      const point = labToUniform(seen[v] ?? color);
      points[9 * i + 3 * v] = point[0];
      points[9 * i + 3 * v + 1] = point[1];
      points[9 * i + 3 * v + 2] = point[2];
    }
  });
  return points;
}

/** Distances from colour i of p to the first colours of q, in the view where each is smallest. */
function distancesFrom<G extends Float32Array | Float64Array>(
  p: Float64Array,
  i: number,
  q: Float64Array,
  gap: G,
  fullVision: number,
): G {
  const at = 9 * i;
  const [a, b, c, d, e, f, g, h, k] = [
    p[at]!,
    p[at + 1]!,
    p[at + 2]!,
    p[at + 3]!,
    p[at + 4]!,
    p[at + 5]!,
    p[at + 6]!,
    p[at + 7]!,
    p[at + 8]!,
  ];
  for (let j = 0, m = 0; j < gap.length; j++, m += 9) {
    const x0 = a - q[m]!;
    const y0 = b - q[m + 1]!;
    const z0 = c - q[m + 2]!;
    const x1 = d - q[m + 3]!;
    const y1 = e - q[m + 4]!;
    const z1 = f - q[m + 5]!;
    const x2 = g - q[m + 6]!;
    const y2 = h - q[m + 7]!;
    const z2 = k - q[m + 8]!;
    const d1 = x1 * x1 + y1 * y1 + z1 * z1;
    const d2 = x2 * x2 + y2 * y2 + z2 * z2;
    gap[j] = Math.min(
      Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0) / fullVision,
      Math.sqrt(Math.min(d1, d2)),
    );
  }
  return gap;
}

function takeRoom(room: Float32Array, gap: Float32Array): number {
  let top = 0;
  let most = -1;
  for (let i = 0; i < room.length; i++) {
    const distance = gap[i]!;
    const own = room[i]! < distance ? room[i]! : distance;
    room[i] = own;
    if (own > most) {
      most = own;
      top = i;
    }
  }
  return top;
}
function keepFarther(list: Int32Array, count: number, gap: Float32Array, limit: number): number {
  let kept = 0;
  for (let k = 0; k < count; k++) {
    const i = list[k]!;
    list[kept] = i;
    kept += +(gap[i]! > limit);
  }
  return kept;
}
function roomiest(
  gaps: readonly Float32Array[],
  free: Float32Array,
  least: number,
  list: Int32Array,
): number {
  let top = -1;
  let limit = least + 1e-4;
  let count = free.length;
  for (let i = 0; i < count; i++) list[i] = i;
  count = keepFarther(list, count, free, limit);
  for (let j = 0; j < gaps.length && count; j++) count = keepFarther(list, count, gaps[j]!, limit);
  for (let k = 0; k < count; k++) {
    const i = list[k]!;
    let own = free[i]!;
    for (let j = 0; j < gaps.length; j++) {
      const gap = gaps[j]![i]!;
      if (gap < own) own = gap;
    }
    if (own > limit) {
      top = i;
      limit = own + 1e-4;
    }
  }
  return top;
}
function roomOf(
  i: number,
  picks: readonly number[],
  k: number,
  gapsOf: (i: number) => Float32Array,
  free: Float32Array,
): number {
  const gap = gapsOf(i);
  let own = free[i]!;
  for (let j = 0; j < picks.length; j++)
    if (j !== k) {
      const g = gap[picks[j]!]!;
      if (g < own) own = g;
    }
  return own;
}
function mostDistinct(
  n: number,
  gapsOf: (i: number) => Float32Array,
  free: Float32Array,
): number[] {
  const count = free.length;
  const room = new Float32Array(count);
  const list = new Int32Array(count);
  let best: number[] = [];
  let bestRoom = -1;
  for (let start = 0; start < 60; start++) {
    const picks = [Math.floor((start * count) / 60)];
    room.set(free);
    while (picks.length < n) picks.push(takeRoom(room, gapsOf(picks[picks.length - 1]!)));
    let rooms = picks.map((i, k) => roomOf(i, picks, k, gapsOf, free));
    let tightest = Math.min(...rooms);
    for (let round = 0; round < 60; round++) {
      let move = -1;
      let to = -1;
      let gain = tightest;
      for (let k = 0; k < n; k++)
        if (rooms[k]! <= tightest + 1e-6) {
          const place = roomiest(picks.filter((_, j) => j !== k).map(gapsOf), free, gain, list);
          if (place >= 0) {
            gain = roomOf(place, picks, k, gapsOf, free);
            to = place;
            move = k;
          }
        }
      if (move < 0) break;
      picks[move] = to;
      rooms = picks.map((i, k) => roomOf(i, picks, k, gapsOf, free));
      tightest = Math.min(...rooms);
    }
    if (tightest > bestRoom) {
      bestRoom = tightest;
      best = picks;
    }
  }
  return best;
}
function mostDistinctFirst(
  picks: readonly number[],
  gapsOf: (i: number) => Float32Array,
  free: readonly number[],
): number[] {
  if (picks.length < 2) return [...picks];
  let pair: number[] = [];
  let widest = -1;
  for (const i of picks)
    for (const j of picks) {
      if (i === j) break;
      const gap = gapsOf(i)[j]!;
      if (gap > widest) {
        widest = gap;
        pair = [i, j];
      }
    }
  const order = pair;
  const left = picks.filter((i) => !pair.includes(i));
  const room = (i: number): number => order.reduce((r, j) => Math.min(r, gapsOf(i)[j]!), free[i]!);
  while (left.length) {
    const next = left.reduce((top, i) => (room(i) > room(top) ? i : top));
    order.push(next);
    left.splice(left.indexOf(next), 1);
  }
  return order;
}

const PULL_ROUNDS = 160;
const PULL_TRIES = 40;

/** Moves the colours of a chart, one of the tightest at a time, until the closest ones are as far apart as they get. */
function pullApart(
  colors: readonly Lab[],
  [L0, L1]: readonly [number, number],
  [C0, C1]: readonly [number, number],
  allowed: (color: Lab) => boolean,
  pointsOf: (colors: readonly Lab[]) => Float64Array,
  roomAt: (p: Float64Array, i: number, q: Float64Array, skip: number) => number,
): MutableLab[] {
  const random = seededRandom(8);
  const n = colors.length;
  const tries = Array.from({ length: PULL_TRIES }, (): MutableLab => [0, 0, 0]);
  const current: MutableLab[] = colors.map((c) => [c[0], c[1], c[2]]);
  const points = pointsOf(current);
  for (let round = 0; round < PULL_ROUNDS; round++) {
    const rooms = current.map((_, i) => roomAt(points, i, points, i));
    const i = current.map((_, k) => k).sort((p, q) => rooms[p]! - rooms[q]!)[
      round % Math.min(4, n)
    ]!;
    const reach = 0.12 * Math.pow(0.97, round);
    for (const lab of tries) {
      for (let k = 0; k < 3; k++) lab[k] = current[i]![k]! + reach * (2 * random() - 1);
      const C = Math.sqrt(lab[1] * lab[1] + lab[2] * lab[2]);
      const fit = clamp(C, C0, C1) / Math.max(C, 1e-9);
      lab[0] = clamp(lab[0], L0, L1);
      lab[1] *= fit;
      lab[2] *= fit;
    }
    const places = pointsOf(tries);
    let best = -1;
    let most = rooms[i]! + 1e-4;
    for (let k = 0; k < PULL_TRIES; k++) {
      const room = roomAt(places, k, points, i);
      if (room > most && allowed(tries[k]!)) {
        most = room;
        best = k;
      }
    }
    if (best < 0) continue;
    const chosen = tries[best]!;
    current[i] = [chosen[0], chosen[1], chosen[2]];
    for (let v = 0; v < 9; v++) points[9 * i + v] = places[9 * best + v]!;
  }
  return current;
}

function hueCheck(limit: Limit): (color: Lab) => boolean {
  const [h0, h1] = range(limit);
  const arc = h1 < h0 ? ((h1 - h0) % 360) + 360 : h1 - h0;
  if (arc >= 360) return () => true;
  return (color) => (labToLch(color)[2] - h0 + 360) % 360 <= arc + 1e-9;
}

/** The options of chartColors(): the limits of randomColor() and what to colour around. */
export interface ChartOptions extends RandomOptions {
  /** The background; every colour then has a contrast of at least `contrast` (3) with it. */
  readonly on?: Color;
  /** The least WCAG contrast with `on`; default 3. */
  readonly contrast?: number;
  /** Colours already in use: the picks keep away from them too. */
  readonly avoid?: readonly Color[];
  /** Keep the colours apart for red and green colour blindness too; default true. */
  readonly colorBlind?: boolean;
}

/**
 * `n` colours for a chart that are as different from each other as they can be — also for red-green colour
 * blindness, the first few most of all — and always the same for the same input. Without `on` the lightness default
 * is 0.3 to 0.86, with `on` 0.2 to 0.95; chroma default is 0.17 to 0.34 (closed). Throws a `RangeError` when the
 * limits leave too few colours.
 */
export function chartColors(n: number, options: ChartOptions = {}): Lab[] {
  if (!(n > 0)) return [];
  const {
    on,
    contrast: least = 3,
    avoid = [],
    colorBlind = true,
    C = [squeezed(0.16), squeezed(0.44)],
    ...limits
  } = options;
  const background = on === undefined ? null : asLab(on);
  const random = seededRandom(7);
  const readable = (c: Lab): boolean =>
    !background || contrast(c[0], background[0]) >= 1.02 * least;
  const L = lightnessRange(limits.L ?? (background ? [0.2, 0.95] : [0.3, 0.86]));
  const chroma = range(C);
  const pick = colorPicker({ ...limits, L, C: chroma, random });
  const candidates: Lab[] = [];
  for (let i = 0; i < 20000 && candidates.length < 800; i++) {
    const color = pick();
    if (readable(color)) candidates.push(color);
  }
  if (candidates.length < n) throw new RangeError("Evenlab: too few colors meet these limits");

  const points = seenPoints(candidates, colorBlind);
  const fixed: Lab[] = [...avoid.map((c) => asLab(c)), ...(background ? [background] : [])];
  const fixedPoints = seenPoints(fixed, colorBlind);
  const fullVision = colorBlind ? 1.6 : 1;
  const rows: (Float32Array | undefined)[] = [];
  const gapsOf = (i: number): Float32Array =>
    (rows[i] ??= distancesFrom(points, i, points, new Float32Array(candidates.length), fullVision));
  const free = Float32Array.from(candidates, (_, i) =>
    Math.min(...distancesFrom(points, i, fixedPoints, new Float32Array(fixed.length), fullVision)),
  );
  const picks = mostDistinct(n, gapsOf, free).map((i) => candidates[i]!);

  const { h = [0, 360], gamut = "srgb" } = limits;
  const inHues = hueCheck(h);
  const allowed = (c: Lab): boolean => inGamut(c, gamut, 0) && readable(c) && inHues(c);
  const pointsOf = (list: readonly Lab[]): Float64Array => seenPoints(list, colorBlind);
  const one = new Float64Array(1);
  const roomTo = (
    p: Float64Array,
    i: number,
    q: Float64Array,
    count: number,
    skip: number,
  ): number => {
    let room = Infinity;
    for (let j = 0; j < count; j++)
      if (j !== skip)
        room = Math.min(room, distancesFrom(p, i, q.subarray(9 * j), one, fullVision)[0]!);
    return room;
  };
  const roomAt = (p: Float64Array, i: number, q: Float64Array, skip: number): number =>
    Math.min(roomTo(p, i, q, n, skip), roomTo(p, i, fixedPoints, fixed.length, -1));
  const colors = pullApart(picks, L, chroma, allowed, pointsOf, roomAt);
  const points2 = pointsOf(colors);
  const gaps2 = colors.map((_, i) =>
    distancesFrom(points2, i, points2, new Float32Array(n), fullVision),
  );
  const free2 = colors.map((_, i) => roomTo(points2, i, fixedPoints, fixed.length, -1));
  return mostDistinctFirst(
    colors.map((_, i) => i),
    (i) => gaps2[i]!,
    free2,
  ).map((i) => colors[i]!);
}

// ─────────────────────────────────────────────────────────────── shades

/** The usual lightness levels of shades(): any two levels at least 0.51 apart have a WCAG contrast of 4.5 or more. */
export const SHADE_LEVELS: readonly number[] = [
  0.97, 0.94, 0.87, 0.78, 0.68, 0.58, 0.48, 0.39, 0.3, 0.22, 0.13,
];
const LEVEL_REACH = 4;

/** The usual levels, moved so that `own` is one of them. Returns the levels and the index of `own`. */
function levelsWith(own: number): readonly [readonly number[], number] {
  const readable = (levels: readonly number[]): boolean => {
    const pairs: readonly (readonly [number, number])[] = [
      [1, levels[6]!],
      [levels[5]!, 0],
      ...[1, 2, 3, 4].map((i): readonly [number, number] => [levels[i]!, levels[i + 6]!]),
    ];
    return pairs.every(([light, dark]) => contrast(light, dark) >= 4.55);
  };
  const closest = SHADE_LEVELS.map((_, k) => k).sort(
    (i, j) => Math.abs(own - SHADE_LEVELS[i]!) - Math.abs(own - SHADE_LEVELS[j]!),
  );
  for (const k of closest) {
    const levels = SHADE_LEVELS.map((L, i) =>
      i === k ? own : L + (own - SHADE_LEVELS[k]!) * Math.max(0, 1 - Math.abs(i - k) / LEVEL_REACH),
    );
    if (readable(levels)) return [levels, k];
  }
  throw new RangeError("Evenlab: no levels for this lightness");
}

/** The options of shades(). */
export interface ShadeOptions {
  /** Your own lightness levels, used as they are (default `SHADE_LEVELS`, moved so the colour is one of them). */
  readonly levels?: readonly number[];
  readonly gamut?: Gamut;
}

/**
 * Eleven shades of a colour, light to dark (50, 100, 200 … 900, 950), keeping its hue and, where the gamut allows, its
 * chroma. The colour itself is one of them, exactly; the levels near it move a little to make room. White is
 * readable (4.5 : 1) on 600 and darker, black on 500 and lighter, and 700 on 100. `shadeIndex()` tells which one is
 * the colour itself.
 */
export function shades(color: Color, options: ShadeOptions = {}): Lab[] {
  const { levels, gamut = "srgb" } = options;
  const own = gamutMap(color, gamut);
  const [ownL, ownC, h] = labToLch(own);
  const c = opened(ownC);
  const share = ownC < 1e-6 ? 0 : Math.min(1, c / mostOpen(ownL, h, gamut));
  const [wanted, ownIndex] =
    levels === undefined
      ? levelsWith(ownL)
      : ([levels, -1] as readonly [readonly number[], number]);
  return wanted.map((L, i) => {
    if (i === ownIndex) return [own[0], own[1], own[2]];
    if (share === 0) return [L, 0, 0];
    return gamutMap(lchToLab([L, squeezed(Math.min(c, share * mostOpen(L, h, gamut))), h]), gamut);
  });
}

/** Where the colour itself is among its `shades()`: 0 for 50, 6 for 600, 10 for 950. */
export function shadeIndex(color: Color): number {
  return levelsWith(gamutMap(color)[0])[1];
}

// ─────────────────────────────────────────────────────────────── blending

/** Blend; t = 0 gives p and t = 1 gives q. A straight line in `[L, a, b]`. */
export function mix(p: Color, q: Color, t: number): Lab {
  const from = asLab(p);
  const to = asLab(q);
  const u = 1 - t;
  return [u * from[0] + t * to[0], u * from[1] + t * to[1], u * from[2] + t * to[2]];
}

/** The way from p to q through the hues between them, at full chroma. A gray end takes the hue of the other. */
function arcBetween(p: Lab, q: Lab): (t: number) => Lab {
  const [L0, C0, hueP] = labToLch(p);
  const [L1, C1, hueQ] = labToLch(q);
  const grayP = C0 < 1e-6;
  const grayQ = C1 < 1e-6;
  const start = grayP ? hueQ : hueP;
  const turn = grayP || grayQ ? 0 : ((hueQ - hueP + 540) % 360) - 180;
  return (t) => lchToLab([L0 + (L1 - L0) * t, C0 + (C1 - C0) * t, start + turn * t]);
}

/** The way from p to q as a function of t. vivid: 0 is straight, 1 goes around, a number between is a bend between the two. */
function pathBetween(p: Lab, q: Lab, vivid: number): (t: number) => Lab {
  if (!vivid) return (t) => mix(p, q, t);
  const arc = arcBetween(p, q);
  return vivid >= 1 ? arc : (t) => mix(mix(p, q, t), arc(t), vivid);
}

const PATH_STEPS = 64;

/** Evens out a way of several parts, so that equal steps in t are equally large by `difference`. */
function evenly(
  parts: number,
  colorAt: (k: number, t: number) => Lab,
  difference: (p: Lab, q: Lab) => number,
  pin: boolean,
): (t: number) => Lab {
  const way = [0];
  for (let k = 0; k < parts; k++) {
    const start = way[way.length - 1]!;
    const walked: number[] = [];
    let length = 0;
    let previous = colorAt(k, 0);
    for (let i = 1; i <= PATH_STEPS; i++) {
      const next = colorAt(k, i / PATH_STEPS);
      length += difference(previous, next);
      walked.push(length);
      previous = next;
    }
    const still = !(length > 1e-6);
    const fraction = (i: number): number => (still ? (i + 1) / PATH_STEPS : walked[i]! / length);
    const share = pin ? 1 : still ? 1e-6 : length;
    for (let i = 0; i < PATH_STEPS; i++) way.push(start + fraction(i) * share);
  }
  return (t) => {
    if (Number.isNaN(+t))
      throw new TypeError(`Evenlab: expected a number from 0 to 1, got ${String(t)}`);
    const wanted = clamp(t, 0, 1) * way[way.length - 1]!;
    let low = 0;
    let high = way.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (way[middle]! <= wanted) low = middle;
      else high = middle;
    }
    const step = way[high]! - way[low]!;
    const position = (low + (step > 0 ? (wanted - way[low]!) / step : 1)) / PATH_STEPS;
    const k = Math.min(parts - 1, Math.floor(position));
    return colorAt(k, position - k);
  };
}

/** The options of scale() and gradient(). */
export interface BlendOptions {
  /** Keep the given colours at equal distances in t, as the middle of a two-sided scale needs. */
  readonly pin?: boolean;
  /** 0 blends straight (opposite hues meet in gray); 1 goes through the hues between them and stays colourful. */
  readonly vivid?: number;
  readonly gamut?: Gamut;
}

/**
 * A smooth scale through two or more colours, as a function of t in 0..1, for charts, maps and animation:
 * `scale(["#123", "#fea"])(0.3)`. Equal steps in t look equally large, whatever the colours; the result is Evenlab.
 */
export function scale(colors: readonly Color[], options: BlendOptions = {}): (t: number) => Lab {
  const { pin = false, vivid = 0, gamut = "srgb" } = options;
  if (colors.length < 2) throw new RangeError("Evenlab: a scale needs at least two colors");
  const labs = colors.map((c) => asLab(c));
  const parts = labs.length - 1;
  const paths = labs.slice(1).map((next, k) => pathBetween(labs[k]!, next, vivid));
  const colorAt = (k: number, t: number): Lab => gamutMap(paths[k]!(t), gamut);
  const along = evenly(parts, colorAt, deltaE, pin);
  return (t) => along(t);
}

/** `n` colours from p to q in steps that look equally large, as Evenlab triples. vivid: see `scale()`. */
export function gradient(p: Color, q: Color, n: number, options: BlendOptions = {}): Lab[] {
  const { vivid = 0, gamut = "srgb" } = options;
  const colorAt = scale([p, q], { vivid, gamut });
  return Array.from({ length: n }, (_, i) => colorAt(n > 1 ? i / (n - 1) : 0));
}

// ─────────────────────────────────────────────────────────────── contrast

const ratioOf = (y1: number, y2: number): number =>
  (Math.max(y1, y2) + 0.05) / (Math.min(y1, y2) + 0.05);

/**
 * WCAG 2 contrast ratio between two colours, or two lightness values. Depends on L only, because L fixes luminance.
 */
export function contrast(p: Color | number, q: Color | number): number {
  const light = (v: Color | number): number => luminance(typeof v === "number" ? v : asLab(v)[0]);
  return ratioOf(light(p), light(q));
}

/** Luminance of a hex colour as WCAG defines it, with its own rounded weights. */
function wcagLuminance(hex: string): number {
  const n = hexNumber(hex);
  const channel = (shift: number): number => srgbDecode(((n >> shift) & 255) / 255);
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
}

/** `'#ffffff'` or `'#000000'`, whichever reads better on the colour. The WCAG contrast is always 4.5 or more. */
export function textOn(color: Color): "#ffffff" | "#000000" {
  const y = wcagLuminance(toHex(color));
  return ratioOf(1, y) >= ratioOf(y, 0) ? "#ffffff" : "#000000";
}
