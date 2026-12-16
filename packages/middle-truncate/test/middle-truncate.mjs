// @cssints/middle-truncate through the engine: the kernel (the grid cell, the two hidden copies, the size container, the
// portrait rule, the right-to-left mirror and the end-only case), the classes of its methods (end, roomy) and of a
// condition, the grammar and the build errors, and a build (LightningCSS keeps the container query and attr() / "").
// Run: node test/middle-truncate.mjs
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
assert.equal(warnings.length, 0, warnings.join("\n"));

// the kernel: one class, the whole mechanism in layer _.k, the custom property namespaced
assert.match(transformed, /export const plain = "_middle-truncate-core";/);
for (const rule of [
  "._middle-truncate-core{display:grid;min-width:0;height:1lh;overflow:clip;white-space:pre-wrap;line-break:anywhere}",
  "._middle-truncate-core::before,._middle-truncate-core::after,._middle-truncate-core>*{grid-area:1/1}",
  '._middle-truncate-core::before,._middle-truncate-core::after{content:attr(data-name) / "";visibility:hidden}',
  "._middle-truncate-core::before{height:0}",
  "._middle-truncate-core::after{writing-mode:vertical-lr;text-orientation:sideways;white-space:pre;margin-bottom:-.02px}",
  "._middle-truncate-core>*{container:mt/size}",
  "._middle-truncate-core>*>*{container-type:size;height:calc(var(--middle-truncate-end,12ch) + 2.5em)}",
  "@container mt (orientation:portrait){._middle-truncate-core>*>*{display:block;direction:rtl;text-align:end;" +
    "line-height:calc(1lh + 2em);margin-top:calc(-1lh - 1em);" +
    "text-indent:calc(100cqi - 100cqb + max(1px,min(var(--middle-truncate-end,12ch),100cqi - 2.5em)))}" +
    '._middle-truncate-core>*>*::before{content:"\\2068" attr(data-name) "\\2069\\2026\\2068" / ""}}',
  "@container mt (orientation:portrait){._middle-truncate-core>*>:dir(rtl){direction:ltr}}",
  '@container (orientation:portrait){._middle-truncate-core>*>*::before{content:"\\2068" attr(data-name) "\\2069\\2026\\A" / ""}}',
])
  assert.ok(css.includes(rule), `missing ${rule}\n${css}`);

// the methods: one class per declaration, the custom property for end, three declarations for roomy
const classes = (name) => transformed.match(new RegExp(`const ${name} = "([^"]*)"`))[1].split(" ");
const rule = (cls) => css.match(new RegExp(`\\.${cls}\\{([^}]*)\\}`))?.[1];
assert.deepEqual(classes("plain"), ["_middle-truncate-core"]);
const [, end] = classes("ended");
assert.equal(rule(end), "--middle-truncate-end:12ic");
const [, boxSizing, padding, margin] = classes("roomy");
assert.deepEqual(
  [rule(boxSizing), rule(padding), rule(margin)],
  ["box-sizing:content-box", "padding-block:0.25em", "margin-block:-0.25em"],
);
const [, narrow] = classes("narrow");
assert.match(
  css,
  new RegExp(`@media \\(width <= 40rem\\) \\{ \\.${narrow}\\{--middle-truncate-end:8ch\\}`),
);
const box = classes("withBox");
assert.equal(box[0], "_middle-truncate-core");
assert.equal(rule(box[1]), "padding:0.5rem");

// the grammar of the methods, a method used once, and the bare member under a condition
let e = await failure("bad-end.ts");
assert.match(e.message, /^middleTruncate\.end: unexpected "red" in "red", expected <length>/);
assert.deepEqual({ line: e.loc?.line, column: e.loc?.column }, { line: 3, column: 19 });
e = await failure("twice.ts");
assert.equal(e.message, "cssints: middleTruncate().end() is used twice");
e = await failure("bare-condition.ts");
assert.match(
  e.message,
  /wraps _middle-truncate-core, the marker of kernel middle-truncate\.core, with no declaration of its own/,
);
await server.close();

// a build: LightningCSS keeps the container query, the units and content: attr() / ""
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
assert.match(built, /@container mt \(orientation:portrait\)/, built);
assert.match(built, /content:attr\(data-name\) \/ ""/, built);
assert.match(built, /var\(--middle-truncate-end,12ch\)/, built);
assert.match(built, /container:mt\/size/, built);

console.log("middle-truncate: ok");
process.exit(0);
