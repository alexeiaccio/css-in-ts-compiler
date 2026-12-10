// What user code sees of createTokens, themes and the contrast check: `tsgo -p tsconfig.json` checks this file (`bun run typecheck`).
import { border, color, padding } from "@cssints/css-grammar/api-typed";
import type { Token } from "@cssints/css-grammar/token";
import * as css from "cssints" with { type: "cssints" };

import tokensJson from "../fixtures/tokens.json" with { type: "json" };

const t = css.createTokens({
  color: {
    $type: "color",
    bg: { $value: "#ffffff" },
    accent: { $value: { colorSpace: "oklch", components: [0.62, 0.19, 259] } },
    link: { $value: "{color.accent}" },
    hover: { $value: "{color.link}" },
  },
  space: { $type: "dimension", md: { $value: "16px" }, sm: { $value: { value: 8, unit: "px" } } },
  motion: { fast: { $type: "duration", $value: { value: 150, unit: "ms" } } },
  weight: { $type: "fontWeight", bold: { $value: "bold" } },
  ratio: { $type: "number", golden: { $value: 1.618 } },
  own: {
    $type: "dimension",
    tone: { $type: "color", $value: "red", $description: "a leaf's own type wins" },
  },
});

// A leaf is a named token of the type its $type maps to, alias or not; $type comes from the group.
const bg: Token<"color", true> = t.color.bg;
const link: Token<"color", true> = t.color.link;
const hover: Token<"color", true> = t.color.hover;
const md: Token<"length", true> = t.space.md;
const fast: Token<"time", true> = t.motion.fast;
const bold: Token<"number", true> = t.weight.bold;
const own: Token<"color", true> = t.own.tone;
export const all = [bg, link, hover, md, fast, bold, own, t.ratio.golden, t.space.sm];

// They are Typed OM values of their type.
color(t.color.bg);
border("1px solid", t.color.accent);
padding(t.space.md, t.space.sm);
// @ts-expect-error a length is not a colour
color(t.space.md);
// @ts-expect-error a colour is not a length
padding(t.color.bg);
// @ts-expect-error there is no such token
void t.color.nope;
// @ts-expect-error $type is not a token
void t.color.$type;

// Named tokens can be set.
export const themed: Record<string, string> = css.style(css.token.set(t.color.bg, "red"));
// @ts-expect-error not a length
css.token.set(t.space.md, "red");

// A mapper names the variables.
css.createTokens({ size: { $type: "dimension", s: { $value: "1px" } } }, (path) => path.join("_"));
css.createTokens({ size: { $type: "dimension", s: { $value: "1px" } } }, (path) => ({
  var: path.join("-"),
  inherit: false,
}));

// A value is a CSS string of the type's grammar, or a DTCG value.
// @ts-expect-error not a colour
css.createTokens({ c: { $type: "color", x: { $value: "blu" } } });
// @ts-expect-error a hex colour is one word
css.createTokens({ c: { $type: "color", x: { $value: "#fff red" } } });
css.createTokens({ c: { $type: "color", x: { $value: "#fff8" }, y: { $value: "#ffffff80" } } });
// @ts-expect-error a dimension needs its unit
css.createTokens({ c: { $type: "dimension", x: { $value: "12" } } });
// @ts-expect-error DTCG dimensions have px and rem
css.createTokens({ c: { $type: "dimension", x: { $value: { value: 1, unit: "em" } } } });
css.createTokens({
  // @ts-expect-error a colour object has 3 components
  c: { $type: "color", x: { $value: { colorSpace: "srgb", components: [1, 0] } } },
});
// @ts-expect-error a duration is not a number
css.createTokens({ c: { $type: "duration", x: { $value: 3 } } });
// @ts-expect-error a keyword that is not a font weight
css.createTokens({ c: { $type: "fontWeight", x: { $value: "heavier" } } });

// A leaf may be its value when a `$type` is in scope, as a theme's overrides take it: the same tokens, less punctuation.
const bare = css.createTokens({
  $type: "dimension",
  own: "4px",
  color: {
    $type: "color",
    bg: "#ffffff",
    link: "{color.bg}",
    accent: "oklch(62% 0.19 259)",
  },
  space: { md: "16px" },
  hue: { $type: "number", accent: 345 },
});
const bareBg: Token<"color", true, "#ffffff"> = bare.color.bg;
const bareLink: Token<"color", true> = bare.color.link;
const bareMd: Token<"length", true> = bare.space.md;
const bareOwn: Token<"length", true> = bare.own; // the root's $type reaches its leaves too
const bareHue: Token<"number", true> = bare.hue.accent;
export const bareAll = [bareBg, bareLink, bareMd, bareOwn, bareHue];
css.padding(bare.space.md);
// @ts-expect-error a value needs a $type in its group
css.createTokens({ color: { bg: "#ffffff" } });
// @ts-expect-error not a colour
css.createTokens({ color: { $type: "color", bg: "blu" } });
// @ts-expect-error a DTCG dimension carries its unit
css.createTokens({ space: { $type: "dimension", md: 12 } });
// A JSON import widens $type to string: a bare value beside it is a token of any type, checked at build time.
const merged = css.createTokens({ gap: { ...tokensJson.gap, lg: "24px" } });
export const mergedGap = [merged.gap.lg];

// A type is needed, and only types with a token type are supported.
// @ts-expect-error no $type
css.createTokens({ c: { x: { $value: "red" } } });
// @ts-expect-error strokeStyle and typography have no CSS value to be one
css.createTokens({ c: { $type: "typography", x: { $value: {} } } });

// The composites: a family list, a gradient, a border and a transition, typed and used where they go.
const composite = css.createTokens({
  cp: {
    font: {
      $type: "fontFamily",
      body: { $value: ["Inter", "sans-serif"] },
      mono: { $value: "monospace" },
    },
    gradient: {
      $type: "gradient",
      fade: {
        $value: [
          { color: "#ffffff", position: 0 },
          { color: { colorSpace: "oklch", components: [0.5, 0.2, 260] }, position: 1 },
        ],
      },
    },
    border: { $type: "border", card: { $value: "1px solid black" } },
    line: { $type: "border", hair: { $value: { width: "1px", style: "dashed", color: "#111" } } },
    fade: {
      $type: "transition",
      out: { $value: { duration: "200ms", delay: "0ms", timingFunction: "ease" } },
    },
  },
});
css.fontFamily(composite.cp.font.body);
css.backgroundImage(composite.cp.gradient.fade);
css.border(composite.cp.border.card);
css.transition(composite.cp.fade.out);
// @ts-expect-error a border needs its colour
css.createTokens({ b: { $type: "border", x: { $value: { width: "1px", style: "solid" } } } });
// @ts-expect-error a gradient is an array of stops
css.createTokens({ g: { $type: "gradient", x: { $value: "#fff" } } });
// @ts-expect-error a transition needs its timing function
css.createTokens({ t: { $type: "transition", x: { $value: { duration: "1s", delay: "0s" } } } });

// Easing functions and shadows: DTCG values or CSS strings of their grammar, where those go.
const m = css.createTokens({
  ease: { $type: "cubicBezier", out: { $value: [0, 0, 0.3, 1] }, in: { $value: "ease-in" } },
  shadow: {
    $type: "shadow",
    sm: { $value: "0 1px 2px #0003, inset 0 0 0 1px red" },
    md: {
      $value: {
        color: "#0003",
        offsetX: "0",
        offsetY: { value: 4, unit: "px" },
        blur: "8px",
        spread: "0",
      },
    },
  },
});
css.transitionTimingFunction(m.ease.out);
css.boxShadow(m.shadow.md);
css.createGlobalTheme(m, ".dark", {
  ease: { out: [0.2, 0, 0, 1] },
  shadow: { sm: "0 0 1px #000" },
});
// @ts-expect-error a cubicBezier has four numbers
css.createTokens({ e: { $type: "cubicBezier", x: { $value: [0, 1] } } });
// @ts-expect-error not an easing function
css.createTokens({ e: { $type: "cubicBezier", x: { $value: "fast" } } });
// @ts-expect-error a shadow has two lengths at least
css.createTokens({ s: { $type: "shadow", x: { $value: "1px red" } } });
// @ts-expect-error an easing function is no length
css.width(m.ease.out);
// @ts-expect-error a box shadow is not a text shadow
css.textShadow(m.shadow.sm);

// An alias names a token.
css.createTokens({
  // @ts-expect-error there is no color.nope
  color: { $type: "color", a: { $value: "red" }, b: { $value: "{color.nope}" } },
});

// Themes: a media or container condition, or a selector; the overrides have the shape of the tokens.
const dark = css.media("(prefers-color-scheme: dark)");
css.createGlobalTheme(t, dark, { color: { bg: "#0b0b0f", accent: "oklch(70% 0.15 259)" } });
css.createGlobalTheme(t, css.container("card (width < 30rem)"), { space: { md: "8px" } });
css.createGlobalTheme(t, ".light", {
  color: { bg: { colorSpace: "srgb", components: [1, 1, 1] } },
  space: { sm: { value: 1, unit: "rem" } },
  motion: { fast: "0.2s" },
  ratio: { golden: 2 },
});
css.createGlobalTheme(t.color, "[data-theme=hc]", { bg: "black" });
css.createGlobalTheme(t, ".weight", { weight: { bold: "extra-bold" } });
css.createGlobalTheme(t, ".alias", { color: { link: "red" } });

css.createGlobalTheme(t, ".x", {
  color: {
    // @ts-expect-error not a colour
    bg: "blu",
  },
});
css.createGlobalTheme(t, ".x", {
  space: {
    // @ts-expect-error a length needs its unit
    md: "8",
  },
});
css.createGlobalTheme(t, ".x", {
  color: {
    // @ts-expect-error a colour is not a length
    bg: { value: 1, unit: "px" },
  },
});
css.createGlobalTheme(t, ".x", {
  // @ts-expect-error there is no color.nope
  color: { nope: "red" },
});
css.createGlobalTheme(t, ".x", {
  // @ts-expect-error there is no such group
  nope: { bg: "red" },
});
// @ts-expect-error a pseudo-class wrapper is not a theme condition
css.createGlobalTheme(t, css.hover, { color: { bg: "red" } });
// @ts-expect-error nor is supports()
css.createGlobalTheme(t, css.supports("(display: grid)"), { color: { bg: "red" } });
// @ts-expect-error a condition or a selector, not a number
css.createGlobalTheme(t, 3, { color: { bg: "red" } });
// @ts-expect-error a group is not a value
css.createGlobalTheme(t, ".x", { color: "red" });

// A theme may name a layer (`layers()` declares it) and a scope: a selector, checked by the build and balanced in the types.
css.layers("app", "author", "viewer");
css.createGlobalTheme(t, ".look", { color: { bg: "#000" } }, { layer: "viewer" });
css.createGlobalTheme(
  t,
  ".look",
  { color: { bg: "#000" } },
  { layer: "app", scope: "article.post" },
);
css.createGlobalTheme(t, ".look", { color: { bg: "#000" } }, { scope: "main > .a:not(.b)" });
css.createGlobalTheme(
  t,
  ".look",
  { color: { bg: "#000" } },
  // @ts-expect-error a layer is a name
  { layer: 1 },
);
css.createGlobalTheme(
  t,
  ".look",
  { color: { bg: "#000" } },
  // @ts-expect-error unbalanced brackets in the scope
  { scope: "a[href" },
);
css.createGlobalTheme(
  t,
  ".look",
  {
    color: {
      // @ts-expect-error the options do not change the check of the values
      bg: "blu",
    },
  },
  { layer: "app" },
);
// @ts-expect-error a layer declaration has at least one name
css.layers();
// @ts-expect-error names are strings
css.layers("app", 1);
// before the engine's layers, below every class
css.layers("reset", { before: true });
// @ts-expect-error the options come after the names
css.layers({ before: true }, "reset");
// @ts-expect-error a name first
css.layers({ before: true });

// An override may refer to tokens: the whole value, or inside a CSS value checked with each reference as its target's type.
css.createGlobalTheme(t, ".ref", { space: { md: "{space.sm}" }, color: { bg: "{color.accent}" } });
css.createGlobalTheme(t, ".ref", {
  color: { bg: "color-mix(in oklab, {color.accent}, black 15%)" },
  space: { md: "calc({space.sm} * 2)" },
  motion: { fast: "calc({motion.fast} * {ratio.golden})" },
});
css.createGlobalTheme(t, ".x", {
  // @ts-expect-error a reference to no token
  color: { bg: "{color.nope}" },
});
css.createGlobalTheme(t, ".x", {
  // @ts-expect-error a reference to a token of another type
  color: { bg: "{space.md}" },
});
css.createGlobalTheme(t, ".x", {
  // @ts-expect-error a reference inside a value to no token
  color: { bg: "color-mix(in oklab, {color.nope}, black 15%)" },
});
css.createGlobalTheme(t, ".x", {
  // @ts-expect-error a value that is no colour once the reference is in place
  color: { bg: "color-mix(in oklab, {color.accent}, nope)" },
});
css.createGlobalTheme(t, ".x", {
  // @ts-expect-error a length where a colour goes
  color: { bg: "calc({space.md} * 2)" },
});

// Contrast: two colour tokens and a minimum ratio.
css.check.contrast(t.color.accent, t.color.bg, { min: 4.5 });
css.check.contrast(t.color.link, css.token.color("#fff"), { min: 3 });
// @ts-expect-error a length is not a colour
css.check.contrast(t.space.md, t.color.bg, { min: 4.5 });
// @ts-expect-error the minimum ratio is needed
css.check.contrast(t.color.accent, t.color.bg, {});
// @ts-expect-error a token, not a colour string
css.check.contrast("#000", t.color.bg, { min: 4.5 });

// Derived tokens: a reference inside a CSS value is checked as a value of its target's type.
const d = css.createTokens({
  color: {
    $type: "color",
    accent: { $value: "#2563eb" },
    hover: { $value: "color-mix(in oklab, {color.accent}, black 15%)" },
  },
  space: { $type: "dimension", md: { $value: "16px" }, lg: { $value: "calc({space.md} * 2)" } },
});
css.bg(d.color.hover);
css.padding(d.space.lg);
css.createTokens({
  color: {
    $type: "color",
    a: { $value: "#fff" },
    // @ts-expect-error a derived colour that is no colour
    b: { $value: "color-mix(in oklab, {color.a}, nope)" },
  },
});
css.createTokens({
  color: {
    $type: "color",
    // @ts-expect-error a reference to no token
    b: { $value: "color-mix(in oklab, {color.zzz}, black 15%)" },
  },
});

// JSON: the tree is typed, the values are checked at build time.
declare const json: {
  color: {
    $type: string;
    bg: { $value: string };
    accent: { $value: { colorSpace: string; components: number[] } };
  };
};
const j = css.createTokens(json);
css.bg(j.color.bg);
// @ts-expect-error no token at this path
css.bg(j.color.nope);
// a JSON token has every type to the editor, so the contrast check takes it (the build says if it is no colour)
css.check.contrast(j.color.bg, j.color.accent, { min: 3 });
css.check.contrast(j.color.bg, css.token.color("#fff"), { min: 3 });
// @ts-expect-error a typed length is still not a colour
css.check.contrast(j.color.bg, css.token.length("1px"), { min: 3 });
// The JSON of another mode (Figma's Export modes) is a theme: { $value } leaves, $type and $extensions skipped, a
// key that starts with a digit is the set's _<key>.
declare const mode: {
  color: {
    $type: string;
    bg: { $type: string; $value: string; $extensions: { "com.figma.scopes": string[] } };
    "500": { $value: string };
  };
  $extensions: { "com.figma.modeName": string };
};
const jd = css.createTokens({
  color: { $type: "color", bg: { $value: "#fff" }, "500": { $value: "#888" } },
});
css.createGlobalTheme(jd, ".dark", mode);
// @ts-expect-error no token at this path
css.createGlobalTheme(jd, ".dark", { color: { fg: { $value: "#000" } } });

// The token carries the value of its definition as text (a covariant phantom: any of them is a Token<K, S>).
const vt = css.createTokens({
  vc: { $type: "color", base: { $value: "#545434" }, link: { $value: "{vc.base}" } },
  vm: { $type: "duration", fast: { $value: { value: 150, unit: "ms" } } },
});
export const vLit: Token<"color", true, "#545434"> = vt.vc.base;
export const vAlias: Token<"color", true, "{vc.base}"> = vt.vc.link;
export const vUnit: Token<"time", true, "150ms"> = vt.vm.fast;
export const vWide: Token<"color", true> = vt.vc.base;
// @ts-expect-error the literal is the definition's, not another colour
export const vOther: Token<"color", true, "#000"> = vt.vc.base;

// A key that starts with a digit is read as _<key>; overrides follow the set.
const dg = css.createTokens({ dg: { $type: "dimension", "2xs": { $value: "2px" } } });
export const dg2: Token<"length", true, "2px"> = dg.dg._2xs;
css.createGlobalTheme(dg, ".dg", { dg: { _2xs: "3px" } });
// @ts-expect-error read as _2xs
export const dg3 = dg.dg["2xs"];
// A DTCG group of digit keys only is an override as it is (cssints-twtp).
const ansi = {
  ansi: { $type: "color", "0": { $value: "#000" }, "1": { $value: "#c00" } },
} as const;
const an = css.createTokens(ansi);
export const an0: Token<"color", true, "#000"> = an.ansi._0;
css.createGlobalTheme(an, ".an", ansi);
css.createGlobalTheme(an, ".an", { ansi: { "1": { $value: "#f00" } } });
css.createGlobalTheme(an, ".an", { ansi: { "1": "#f00" } });
// @ts-expect-error no token at this path
css.createGlobalTheme(an, ".an", { ansi: { "2": { $value: "#f00" } } });
// @ts-expect-error not a colour
css.createGlobalTheme(an, ".an", { ansi: { "1": "12px" } });
