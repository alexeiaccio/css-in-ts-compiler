// @cssints/evenlab through the engine: the kernel (the @property numbers, the calc steps, `--evenlab-color` and
// `--evenlab-text`, the Display P3 branch), the method classes (l, c, h, alpha, a condition on a method), the support
// warnings of the features it needs, the grammar, range and once-only errors, and a build (LightningCSS keeps the color
// function, the calc and the media query). Run: node test/evenlab.mjs
import assert from "node:assert/strict";
import { join } from "node:path";

import { build, createLogger, createServer } from "vite";
import cssints from "cssints/vite";

const root = `${import.meta.dirname}/fixtures`;
const warnings = [];
const plugins = cssints();
const server = await createServer({
  root,
  configFile: false,
  customLogger: { ...createLogger("warn"), warn: (m) => warnings.push(m) },
  server: { middlewareMode: true, watch: null, ws: false },
  plugins,
});
const client = server.environments.client;
const code = async (f) => (await client.transformRequest(`/${f}`)).code;
const sheet = (f) => plugins[0].api.sheet([`${root}/${f}`]);
const failure = async (f) => {
  try {
    await code(f);
  } catch (e) {
    return e;
  }
  throw new Error(`${f} passed`);
};

const transformed = await code("use.ts");
const css = sheet("use.ts").replace(/\s+/g, " ");
const classes = (name) => transformed.match(new RegExp(`const ${name} = "([^"]*)"`))[1].split(" ");
const rule = (cls) => css.match(new RegExp(`\\.${cls}(?::hover)?\\{([^}]*)\\}`))?.[1];

// the member: the kernel's marker class, and one class per method value
assert.match(transformed, /export const plain = "_evenlab-core";/);
const [, l, c, h, pad] = classes("button");
assert.deepEqual(
  [rule(l), rule(c), rule(h), rule(pad)].sort(),
  ["--evenlab-c:0.2", "--evenlab-h:258", "--evenlab-l:0.44", "padding:0.5rem"].sort(),
);
const darker = classes("darker").slice(1);
assert.deepEqual(darker.map(rule).sort(), ["--evenlab-h:25", "--evenlab-l:0.36"].sort(), css);
for (const cls of darker) assert.match(css, new RegExp(`\\.${cls}:hover\\{--evenlab-(l|h):`));
const [, hue, alpha] = classes("translucent");
assert.deepEqual(
  [rule(hue), rule(alpha)].sort(),
  ["--evenlab-alpha:0.5", "--evenlab-h:120"].sort(),
);

// the colour and the readable text are read as the custom properties `css.var` gives back
const panel = classes("panel");
assert.ok(panel.includes("_evenlab-core"));
assert.ok(css.includes("background-color:var(--evenlab-color)"), css);
assert.ok(css.includes("color:var(--evenlab-text)"), css);

// the kernel: @property numbers, then the steps, the fit, the colour (srgb-linear, or P3's limits) and the text
assert.ok(
  css.includes('@property --evenlab-l { syntax: "<number>"; inherits: true; initial-value: .5 }'),
  css,
);
assert.ok(
  css.includes(
    '@property --evenlab-alpha { syntax: "<number>"; inherits: true; initial-value: 1 }',
  ),
  css,
);
assert.ok(
  css.includes(
    '@property --evenlab-ev-fit { syntax: "<number>"; inherits: false; initial-value: 1 }',
  ),
  css,
);
// 4 public + 19 steps
assert.equal(css.match(/@property --evenlab-/g)?.length, 23);
const scope =
  "._evenlab-core, ._evenlab-core::before, ._evenlab-core::after, ._evenlab-core::backdrop, " +
  "._evenlab-core *, ._evenlab-core *::before, ._evenlab-core *::after {";
assert.ok(css.includes(scope), css);
for (const decl of [
  "--evenlab-ev-open: calc(var(--evenlab-c) / max(1.3 - 1.5 * var(--evenlab-c), .1));",
  "--evenlab-ev-sin: sin(var(--evenlab-h) * 1deg);",
  "--evenlab-ev-y: clamp(0, pow(max(var(--evenlab-ev-fy), .2068966), 3) + min(var(--evenlab-ev-fy) - .2068966, 0) * .1284185, 1);",
])
  assert.ok(css.includes(decl), `${decl}\n${css}`);
const colour =
  "--evenlab-color: color(srgb-linear calc(var(--evenlab-ev-y) + var(--evenlab-ev-fit) * (var(--evenlab-ev-red) - var(--evenlab-ev-y))) " +
  "calc(var(--evenlab-ev-y) + var(--evenlab-ev-fit) * (var(--evenlab-ev-green) - var(--evenlab-ev-y))) " +
  "calc(var(--evenlab-ev-y) + var(--evenlab-ev-fit) * (var(--evenlab-ev-blue) - var(--evenlab-ev-y))) / var(--evenlab-alpha));";
assert.ok(css.includes(colour), css);
assert.ok(
  css.includes(
    "--evenlab-text: hsl(0 0% calc(clamp(0, (.4937 - var(--evenlab-l)) * 99999, 1) * 100%));",
  ),
  css,
);
assert.ok(
  css.includes(
    "@media (color-gamut: p3) { " +
      scope +
      " --evenlab-ev-high: max(.8224620 * var(--evenlab-ev-red) + .1775380 * var(--evenlab-ev-green), " +
      ".0331942 * var(--evenlab-ev-red) + .9668058 * var(--evenlab-ev-green), " +
      ".0170826 * var(--evenlab-ev-red) + .0723974 * var(--evenlab-ev-green) + .9105199 * var(--evenlab-ev-blue));",
  ),
  css,
);

// the support warnings: the kernel needs all six features, and the default targets (Chrome 109) lack five
const needs = warnings.filter((w) => w.includes("kernel evenlab.core needs"));
assert.equal(needs.length, 5, needs.join("\n"));
for (const key of [
  "css.types.color.color",
  "css.types.sin",
  "css.types.cos",
  "css.types.pow",
  "css.types.exp",
])
  assert.ok(
    needs.some((w) => w.includes(`kernel evenlab.core needs ${key}, not supported by chrome 109`)),
    needs.join("\n"),
  );

// the colour maths on /color feed createTokens at build time: the shades and the readable text become tokens
await code("tokens.ts");
const tokensSheet = plugins[0].api.sheet([`${root}/tokens.ts`]);
for (const [name, value] of [
  ["brand-50", "#fef4f4"],
  ["brand-600", "#d92b4b"],
  ["text", "#000000"],
])
  assert.ok(
    tokensSheet.includes(`--color-${name}{syntax:"<color>";inherits:true;initial-value:${value}}`),
    tokensSheet,
  );

// the grammar and range of the methods, once each, and the bare member cannot be conditional
let e = await failure("bad-l.ts");
assert.match(e.message, /^evenlch\.l: unexpected "2" in "2", expected <number \[0,1\]>/);
assert.deepEqual({ line: e.loc?.line, column: e.loc?.column }, { line: 3, column: 19 });
e = await failure("bad-h.ts");
assert.match(e.message, /^evenlch\.h: unexpected "red" in "red", expected <number>/);
e = await failure("twice.ts");
assert.equal(e.message, "cssints: evenlch().l() is used twice");
e = await failure("bare-condition.ts");
assert.match(
  e.message,
  /:hover wraps _evenlab-core, the marker of kernel evenlab\.core, with no declaration of its own/,
);
await server.close();

// a build: LightningCSS keeps the color function, the calc and the P3 query
process.env.NODE_ENV = "development";
const out = await build({
  root,
  configFile: false,
  logLevel: "silent",
  plugins: cssints(),
  build: { write: false, minify: false, rollupOptions: { input: join(root, "main.js") } },
});
const built = String(
  [out]
    .flat()
    .flatMap((o) => o.output)
    .find((f) => f.fileName.endsWith(".css")).source,
);
assert.match(
  built,
  /@property --evenlab-l \{ syntax: "<number>"; inherits: true; initial-value: \.5 \}/,
  built,
);
assert.match(built, /--evenlab-color: color\(srgb-linear calc\(/, built);
assert.match(built, /@media \(color-gamut: p3\)/, built);
assert.match(
  built,
  /--evenlab-text: hsl\(0 0% calc\(clamp\(0, \(\.4937 - var\(--evenlab-l\)\) \* 99999, 1\) \* 100%\)\)/,
  built,
);

console.log("evenlab: ok");
process.exit(0);
