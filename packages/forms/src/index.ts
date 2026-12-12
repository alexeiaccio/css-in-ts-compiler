import { scope } from "cssints/plugin";
import type { Decl, Part } from "cssints/plugin";

/** A value the engine prints: a CSS string, or a token (`t.color.highlight`), whose text is its `var()`. */
export type Value = Exclude<Part, number>;

/** The colours and the two measurements a control is drawn from: every colour comes from here. */
export interface Options {
  /** The on colour: the box of a checked checkbox, the dot of a radio, the rail of a fallback switch. */
  accent: Value;
  /** The box before it is checked, the thumb of a switch, the gap between a radio's dot and its ring. */
  surface: Value;
  /** The unchecked border, the track of a fallback switch, the thumb of a flip. */
  line: Value;
  /** The ink on the accent: the tick of a checkbox and its dash, the dot of a radio. */
  ink: Value;
  /** The corner of a checkbox, `0.25em` by default. */
  radius?: Value;
  /** The square of every control, `1.1em` by default. */
  size?: Value;
}

const text = (v: Value) =>
  // oxlint-disable-next-line typescript/no-base-to-string -- every CSSStyleValue subclass, a token included, overrides toString
  typeof v === "string" ? v : String(v);

const SIZE = "1.1em";
const RADIUS = "0.25em";
const TICK =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16'%3E%3Cpath d='M3 8.6 6.4 12 13 4.6' fill='none' stroke='%23fff' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")";

const STATES = "&:disabled{cursor:not-allowed;opacity:.55}";
const FORCED =
  "@media (forced-colors: active){&{appearance:auto;background-image:none;accent-color:auto}}";

const BOX =
  `&{appearance:none;box-sizing:border-box;margin:0;inline-size:var(--_size);block-size:var(--_size);` +
  `border:1px solid var(--_line);border-radius:var(--_radius);background-color:var(--_surface);` +
  `background-position:center;background-repeat:no-repeat;background-size:62%;vertical-align:-.15em;cursor:pointer;` +
  `transition:background-color 120ms,border-color 120ms,box-shadow 120ms;--_tick:${TICK}}` +
  `&:checked{background-color:var(--_accent);border-color:var(--_accent);background-image:var(--_tick)}` +
  `&:indeterminate{background-color:var(--_accent);border-color:var(--_accent);` +
  `background-image:linear-gradient(var(--_ink),var(--_ink));background-size:60% 2px}` +
  STATES +
  FORCED;

const DOT =
  `&{appearance:none;box-sizing:border-box;margin:0;inline-size:var(--_size);block-size:var(--_size);` +
  `border:1px solid var(--_line);border-radius:50%;background-color:var(--_surface);vertical-align:-.15em;cursor:pointer;` +
  `transition:background-color 120ms,border-color 120ms,box-shadow 120ms}` +
  `&:checked{border-color:var(--_accent);box-shadow:inset 0 0 0 calc(var(--_size) * .3) var(--_surface);` +
  `background-color:var(--_accent)}` +
  STATES +
  FORCED;

const RAIL =
  `&{appearance:none;box-sizing:border-box;margin:0;padding:0;border:0;inline-size:calc(var(--_size) * 2);` +
  `block-size:var(--_size);border-radius:var(--_size);background-color:var(--_surface);` +
  `box-shadow:inset calc(var(--_size) * -1) 0 0 0 var(--_line);cursor:pointer;` +
  `transition:box-shadow 120ms,background-color 120ms}` +
  `&:checked{box-shadow:inset var(--_size) 0 0 0 var(--_accent)}` +
  `&:dir(rtl){box-shadow:inset var(--_size) 0 0 0 var(--_line)}` +
  `&:dir(rtl):checked{box-shadow:inset calc(var(--_size) * -1) 0 0 0 var(--_accent)}` +
  `&[data-forms-side]{transition:none}` +
  `&[data-forms-side="off"]{box-shadow:inset var(--forms-at,0px) 0 0 0 var(--_line)}` +
  `&[data-forms-side="on"]{box-shadow:inset var(--forms-at,0px) 0 0 0 var(--_accent)}` +
  `&:dir(rtl)[data-forms-side="off"]{box-shadow:inset calc(var(--forms-at,0px) * -1) 0 0 0 var(--_line)}` +
  `&:dir(rtl)[data-forms-side="on"]{box-shadow:inset calc(var(--forms-at,0px) * -1) 0 0 0 var(--_accent)}` +
  STATES +
  FORCED;

const LEVER =
  `&{appearance:none;box-sizing:border-box;margin:0;padding:calc(var(--_size) * .1);` +
  `inline-size:calc(var(--_size) * 1.8);block-size:var(--_size);border:1px solid var(--_line);` +
  `border-radius:var(--_size);background-color:var(--_surface);display:inline-flex;align-items:center;` +
  `justify-content:flex-start;vertical-align:-.15em;cursor:pointer;` +
  `transition:background-color 120ms,border-color 120ms}` +
  `&::before{content:"";display:block;aspect-ratio:1;block-size:100%;border-radius:calc(var(--_size) * .5);` +
  `background-color:var(--_line);transition:background-color 120ms}` +
  `&:checked{background-color:var(--_accent);border-color:var(--_accent);justify-content:flex-end}` +
  `&:checked::before{background-color:var(--_ink)}` +
  STATES +
  FORCED;

const ACCENT = "&{accent-color:var(--_accent)}";

const colours = (o: Options) =>
  [
    ["--_accent", text(o.accent)],
    ["--_surface", text(o.surface)],
    ["--_line", text(o.line)],
  ] satisfies Decl[];

const boxed = (o: Options) =>
  [
    ...colours(o),
    ["--_ink", text(o.ink)],
    ["--_size", o.size === undefined ? SIZE : text(o.size)],
  ] satisfies Decl[];

const define = (o: Options) =>
  scope("forms", {
    "#box": { css: BOX },
    "#dot": { css: DOT },
    "#rail": { css: RAIL },
    "#lever": { css: LEVER },
    "#slider": { css: ACCENT },
    "#bar": { css: ACCENT },
    checkbox: { args: [] },
    radio: { args: [] },
    switch: { args: [] },
    flip: { args: [] },
    range: { args: [] },
    progress: { args: [] },
  })
    .build({
      checkbox: () => ({
        uses: ["box"],
        decls: [...boxed(o), ["--_radius", o.radius === undefined ? RADIUS : text(o.radius)]],
      }),
      radio: () => ({ uses: ["dot"], decls: boxed(o) }),
      switch: () => ({ uses: ["rail"], decls: boxed(o) }),
      flip: () => ({ uses: ["lever"], decls: boxed(o) }),
      range: () => ({ uses: ["slider"], decls: [["--_accent", text(o.accent)]] }),
      progress: () => ({ uses: ["bar"], decls: [["--_accent", text(o.accent)]] }),
    })
    .export();

/** What `forms()` gives: call a member where its control is used. */
export type Forms = ReturnType<typeof define>;

/**
 * The class of each native form control, drawn from the theme: `checkbox()` is an `<input type="checkbox">`,
 * `radio()` an `<input type="radio">`, `switch()` an `<input type="checkbox" switch>` where the engine does not
 * draw one, `flip()` a switch drawn on a plain `<input type="checkbox" role="switch">` with a `::before` thumb,
 * and `range()` and `progress()` set `accent-color` on an `<input type="range">` and a `<progress>`.
 * Every control keeps its native element: the form value, the label, the keyboard and the focus ring are the platform's.
 * Each class goes on its own control (`css.cn(f.checkbox())`), with `hasNativeSwitch()` deciding `switch()`. `flip()`
 * needs no decision: it draws in every engine, so the server and the browser agree. Call the factory in a module of its
 * own, imported with the attribute, and its members where the style is used (a definition site, as `@cssints/fonts`'
 * `font()`).
 *
 * @param {Options} options the accent, the surface, the line and the ink, and optionally the corner and the square
 * @returns {Forms} the members `checkbox()`, `radio()`, `switch()`, `flip()`, `range()` and `progress()`
 */
export const forms = (options: Options) => define(options);
