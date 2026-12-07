// customFn(): the `@function` rule as a kernel of the modules that call it, the call as a value of any property, identical
// specs dedupe, and build errors at the call site (fixtures/custom-function-*.ts). Run: node custom-function.mjs
import assert from "node:assert/strict";
import { stripVTControlCharacters } from "node:util";

process.env.BROWSERSLIST = "chrome 100, safari 15.2";
const { createLogger, createServer } = await import("vite");
const { default: cssints } = await import("../src/plugin.ts");

const warnings = [];
const plugins = cssints();
const server = await createServer({
  root: import.meta.dirname,
  configFile: false,
  customLogger: { ...createLogger("warn"), warn: (m) => warnings.push(m) },
  server: { middlewareMode: true, watch: null },
  plugins,
});
const client = server.environments.client;
const code = async (f) => (await client.transformRequest(`/fixtures/${f}`)).code;
const sheet = (f) => plugins[0].api.sheet([`${import.meta.dirname}/fixtures/${f}`]);

const out = await code("custom-function-use.ts");
const str = (n) => new RegExp(`export const ${n} = "([^"]+)"`).exec(out)?.[1];
assert.match(str("a"), /^_\w+$/, "a: one class");
assert.ok(
  !out.includes("customFn") && !out.includes("oklch"),
  "build-time imports and the body are gone",
);

const css = sheet("custom-function-use.ts");
const rule = (text) => assert.ok(css.includes(text), `${text}\n${css}`);
const transparent =
  /@function (--fn-\w+)\(--color <color>, --alpha <number>\) returns <color>\{result:oklch/.exec(
    css,
  )?.[1];
assert.ok(transparent, css);
rule(`background:${transparent}(#faa6ff, 0.5)`);
rule(`background:${transparent}(red, 1)`);
const name =
  /@function (--fn-\w+)\(--x <length>\) returns <length>\{result:calc\(var\(--x\) \* 2\)\}/.exec(
    css,
  )?.[1];
assert.ok(name, css);
rule(`width:${name}(1rem)`);
rule(`margin:${name}(2px)`);
const anything = /@function (--fn-\w+)\(\)\{result:red\}/.exec(css)?.[1];
assert.ok(anything, "no params and no returns: the prelude is empty");
rule(`color:${anything}()`);
assert.equal(
  css.match(/@function/g).length,
  3,
  "transparent and again are one rule; unused is not in the sheet",
);
assert.ok(
  css.indexOf("@function") > css.indexOf("@layer _.k {") &&
    css.indexOf("@function") < css.indexOf("@layer _.a {"),
  "in _.k",
);
assert.ok(
  !sheet("custom-function-plain.ts").includes("@function"),
  "a module that never calls it has no rule",
);

// Support: a target without @function gets one warning, naming the kernel.
const lines = warnings.map((w) =>
  stripVTControlCharacters(w.split("\n")[0]).replace(/^.*warning: /, ""),
);
assert.ok(
  lines.some((l) =>
    l.startsWith(
      `kernel @function ${name} needs css.at-rules.function, not supported by chrome 100`,
    ),
  ),
  lines.join("\n"),
);

for (const [f, text, line] of [
  [
    "custom-function-bad-param",
    /^cssints: customFn\(\): "x" is not a parameter name \(a dashed ident\)$/,
    3,
  ],
  [
    "custom-function-bad-syntax",
    /^cssints: customFn\(\) --x: "<nope>" is not a CSS type syntax: /,
    3,
  ],
  ["custom-function-bad-result", /^cssints: customFn\(\) result: "1rem" is not <color>: /, 3],
  ["custom-function-bad-arity", /^cssints: --fn-\w+\(\) takes 1 argument, got 0$/, 4],
  ["custom-function-bad-arg", /^cssints: --fn-\w+\(\) --x: "red" is not <length>: /, 4],
]) {
  await assert.rejects(code(`${f}.ts`), (e) => {
    assert.match(e.message.split("\n")[0], text);
    assert.equal(e.loc?.line, line, `${f}: the call site`);
    return true;
  });
}

await server.close();
console.log("custom function: ok");
