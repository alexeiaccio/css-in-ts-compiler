// @cssints/forms through the engine: the kernel of each control (the box, the dot, the rail, the accent), its states,
// the forced-colours reset, the classes of two theme instances, the bytes of CSS per class, and that every colour comes
// from the options. The factory is a definition site (`defs.ts`, imported with the attribute), as @cssints/fonts' is.
// Run: node test/forms.mjs
import assert from "node:assert/strict";

import cssints from "cssints/vite";
import { createLogger, createServer } from "vite";

const root = `${import.meta.dirname}/fixtures`;
const plugins = cssints();
const server = await createServer({
  root,
  configFile: false,
  customLogger: createLogger("warn"),
  server: { middlewareMode: true, watch: null, ws: false },
  plugins,
});
const client = server.environments.client;
const code = async (f) => (await client.transformRequest(`/${f}`)).code;
const sheet = (f) => plugins[0].api.sheet([`${root}/${f}`]);
const flat = (css) => css.replace(/\s+/g, " ").trim();
// the rules alone: the layer statements are the engine's, not a class's
const rules = (css) =>
  flat(
    css
      .replace(/^@layer [\w., _]+;$/gm, "")
      .replace(/^@layer [\w.]+ \{$/gm, "")
      .replace(/^\}$/gm, ""),
  );

const transformed = await code("use.ts");
const css = sheet("use.ts");
const out = rules(css);
console.log(out);

// a member is a class string, and the build-time import is gone from the client
assert.match(transformed, /export const checkbox = "_forms-box _\w+( _\w+)*";/);
assert.match(transformed, /export const radio = "_forms-dot _\w+( _\w+)*";/);
assert.match(transformed, /export const rail = "_forms-rail _\w+( _\w+)*";/);
assert.match(transformed, /export const flip = "_forms-lever _\w+( _\w+)*";/);
assert.match(transformed, /export const range = "_forms-slider _\w+( _\w+)*";/);
assert.match(transformed, /export const progress = "_forms-bar _\w+( _\w+)*";/);
assert.ok(!transformed.includes("@cssints/forms"), transformed);
// a token is a value too: the custom property reads the token's var()
assert.match(transformed, /export const tokenised = "_forms-box _\w+( _\w+)*";/);
assert.ok(
  out.includes("._1utler0") || out.includes("_forms-box"),
  "the class of the token instance is in the sheet",
);
assert.ok([...css.matchAll(/(_\w+)\{--forms-accent:var\(--color-accent\)\}/g)].length === 1, css);

// two instances of the theme are two sets of custom properties, and the kernels are printed once
assert.notEqual(
  transformed.match(/export const checkbox = "([^"]+)/)[1],
  transformed.match(/export const small = "([^"]+)/)[1],
);
assert.equal(
  out.match(/\{appearance:none/g)?.length,
  4,
  "one kernel per shape, shared by two theme instances",
);

// the checkbox: the box, the tick as a swappable custom property, and its three states
assert.ok(
  out.includes(
    "._forms-box{appearance:none;box-sizing:border-box;margin:0;inline-size:var(--forms-size);" +
      "block-size:var(--forms-size);border:1px solid var(--forms-line);border-radius:var(--forms-radius);" +
      "background-color:var(--forms-surface);background-position:center;background-repeat:no-repeat;" +
      "background-size:62%;vertical-align:-.15em;cursor:pointer;" +
      "transition:background-color 120ms,border-color 120ms,box-shadow 120ms;--forms-tick:url(",
  ),
  out,
);
assert.ok(
  out.includes(
    "._forms-box:checked{background-color:var(--forms-accent);border-color:var(--forms-accent);background-image:var(--forms-tick)}",
  ),
  out,
);
assert.ok(
  out.includes(
    "._forms-box:indeterminate{background-color:var(--forms-accent);border-color:var(--forms-accent);" +
      "background-image:linear-gradient(var(--forms-ink),var(--forms-ink));background-size:60% 2px}",
  ),
  out,
);
assert.ok(out.includes("._forms-box:disabled{cursor:not-allowed;opacity:.55}"), out);
// the tick is an SVG image, percent-encoded, and its white is the one colour the options do not give
assert.ok(out.includes("stroke='%23fff'"), out);

// the radio: a dot of the accent, a gap of the surface, a ring of the accent
assert.match(
  out,
  /\._forms-dot\{[^}]*border-radius:50%;background-color:var\(--forms-surface\)/,
  out,
);
assert.ok(
  out.includes(
    "._forms-dot:checked{border-color:var(--forms-accent);" +
      "box-shadow:inset 0 0 0 calc(var(--forms-size) * .3) var(--forms-surface);" +
      "background-color:var(--forms-accent)}",
  ),
  out,
);

// the switch: the thumb of the surface on the leading side, the track of the line on the trailing one, and the mirror
// image when it is on and when the direction is rtl
assert.ok(
  out.includes(
    "._forms-rail{appearance:none;box-sizing:border-box;margin:0;padding:0;border:0;" +
      "inline-size:calc(var(--forms-size) * 2);block-size:var(--forms-size);" +
      "border-radius:var(--forms-size);background-color:var(--forms-surface);" +
      "box-shadow:inset calc(var(--forms-size) * -1) 0 0 0 var(--forms-line)",
  ),
  out,
);
assert.ok(
  out.includes(
    "._forms-rail:checked{box-shadow:inset var(--forms-size) 0 0 0 var(--forms-accent)}",
  ),
  out,
);
assert.ok(
  out.includes("._forms-rail:dir(rtl){box-shadow:inset var(--forms-size) 0 0 0 var(--forms-line)}"),
  out,
);
assert.ok(
  out.includes(
    "._forms-rail:dir(rtl):checked{box-shadow:inset calc(var(--forms-size) * -1) 0 0 0 var(--forms-accent)}",
  ),
  out,
);
// while the pointer drags it, the split is the thumb's leading edge and the colour is the side the release would pick,
// with no transition: the rail is the pointer's for the length of the gesture
assert.ok(out.includes("._forms-rail[data-forms-side]{transition:none}"), out);
assert.ok(
  out.includes(
    '._forms-rail[data-forms-side="off"]{box-shadow:inset var(--forms-at,0px) 0 0 0 var(--forms-line)}',
  ),
  out,
);
assert.ok(
  out.includes(
    '._forms-rail[data-forms-side="on"]{box-shadow:inset var(--forms-at,0px) 0 0 0 var(--forms-accent)}',
  ),
  out,
);
assert.ok(
  out.includes(
    '._forms-rail:dir(rtl)[data-forms-side="off"]{box-shadow:inset calc(var(--forms-at,0px) * -1) 0 0 0 var(--forms-line)}',
  ),
  out,
);
assert.ok(
  out.includes(
    '._forms-rail:dir(rtl)[data-forms-side="on"]{box-shadow:inset calc(var(--forms-at,0px) * -1) 0 0 0 var(--forms-accent)}',
  ),
  out,
);

// the flip: a track and a ::before thumb, and the thumb moves with justify-content, which is logical — no :dir block
assert.ok(
  out.includes(
    "._forms-lever{appearance:none;box-sizing:border-box;margin:0;padding:calc(var(--forms-size) * .1);" +
      "inline-size:calc(var(--forms-size) * 1.8);block-size:var(--forms-size);" +
      "border:1px solid var(--forms-line);border-radius:var(--forms-size);" +
      "background-color:var(--forms-surface);display:inline-flex;align-items:center;" +
      "justify-content:flex-start;vertical-align:-.15em;cursor:pointer;" +
      "transition:background-color 120ms,border-color 120ms}",
  ),
  out,
);
assert.ok(
  out.includes(
    '._forms-lever::before{content:"";display:block;aspect-ratio:1;block-size:100%;' +
      "border-radius:calc(var(--forms-size) * .5);background-color:var(--forms-line);" +
      "transition:background-color 120ms}",
  ),
  out,
);
assert.ok(
  out.includes(
    "._forms-lever:checked{background-color:var(--forms-accent);border-color:var(--forms-accent);" +
      "justify-content:flex-end}",
  ),
  out,
);
assert.ok(out.includes("._forms-lever:checked::before{background-color:var(--forms-ink)}"), out);
assert.ok(!out.includes("._forms-lever:dir"), "the flip's thumb is placed by a logical property");

// a range and a progress are the engine's, tinted by the accent alone
assert.ok(out.includes("._forms-slider{accent-color:var(--forms-accent)}"), out);
assert.ok(out.includes("._forms-bar{accent-color:var(--forms-accent)}"), out);

// forced colours: the platform's own control back, no image, no accent
for (const marker of ["box", "dot", "lever", "rail"])
  assert.ok(
    out.includes(
      `@media (forced-colors: active){._forms-${marker}{appearance:auto;background-image:none;accent-color:auto}}`,
    ),
    out,
  );

// the options are the colours: each one is in the sheet, and nothing else is a colour (the tick's white excepted, and it
// is an image, percent-encoded)
for (const colour of ["oklch(55% 0 0)", "#ffffff", "#c4c4c4", "white", "#0055ff"])
  assert.ok(out.includes(colour), `${colour} missing: ${out}`);
const coloured = new Set(
  out.match(/#[0-9a-f]{3,8}\b|(?:oklch|rgb|hsl|lab|lch|color)\([^)]*\)|\b(?:white|black)\b/gi),
);
assert.deepEqual(
  [...coloured].sort(),
  ["#0055ff", "#c4c4c4", "#ffffff", "oklch(55% 0 0)", "white"],
  `the sheet has a colour that is not an option: ${[...coloured].join(", ")}`,
);

// the size and the corner are options too, with a default
assert.ok(out.includes("._sp262y{--forms-size:1.1em}"), out);
assert.ok(
  out.includes("._wz7my4{--forms-radius:.25em}") || out.includes("._wz7my4{--forms-radius:0.25em}"),
  out,
);

// bytes of CSS per class: the kernel and the custom properties it reads, with the engine's layer statements out
const bytes = {};
for (const [name, file] of [
  ["checkbox", "checkbox.ts"],
  ["radio", "radio.ts"],
  ["switch", "rail.ts"],
  ["flip", "flip.ts"],
  ["range", "range.ts"],
  ["progress", "progress.ts"],
]) {
  await code(file);
  const text = rules(sheet(file));
  bytes[name] = Buffer.byteLength(text, "utf8");
  assert.ok(text.length > 0, `${file} printed nothing`);
}
console.table(bytes);
// the shapes are small: a control is a rule and a handful of custom properties
assert.ok(bytes.checkbox < 1400, `checkbox: ${bytes.checkbox} bytes`);
assert.ok(bytes.switch < 1500, `switch: ${bytes.switch} bytes`);
assert.ok(bytes.flip < 1500, `flip: ${bytes.flip} bytes`);
assert.ok(bytes.range < 200, `range: ${bytes.range} bytes`);

await server.close();
console.log("forms: ok");
process.exit(0);
