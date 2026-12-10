// Token sets, themes and the contrast check: DTCG input, aliases, theme rules in the sheet, errors located at their call.
// Run: node themes.mjs
import assert from "node:assert/strict";

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";

// The targets are read when the grammar package loads: set them first, so the imports come after. Modern ones: the
// warnings of this test are the contrast ones, token-support.mjs has the support warnings of token values.
process.env.BROWSERSLIST = "chrome 130, firefox 130, safari 18";
const { build, createLogger, createServer } = await import("vite");
const { default: cssints } = await import("../src/plugin.ts");

const root = import.meta.dirname;
const plugins = cssints();
const warnings = [];
const customLogger = { ...createLogger("warn"), warn: (m) => warnings.push(m) };
const server = await createServer({
  root,
  configFile: false,
  logLevel: "warn",
  customLogger,
  server: { middlewareMode: true, watch: null },
  plugins,
});
const client = server.environments.client;
const failure = async (f) => {
  try {
    await client.transformRequest(`/${f}`);
  } catch (e) {
    return e;
  }
  throw new Error(`${f} passed`);
};
const at = (e) => ({ line: e.loc.line, column: e.loc.column });
const sheet = (...files) => plugins[0].api.sheet(files.map((f) => `${root}/fixtures/${f}`));

// createTokens: the tokens by path, as var() strings on the client; $type inherited through groups.
const code = (await client.transformRequest("/fixtures/themes-tokens.ts")).code;
assert.match(code, /"bg": "var\(--color-bg\)"/);
assert.match(code, /"linkHover": "var\(--color-link-hover\)"/);
assert.match(code, /"strong": "var\(--font-strong\)"/);
assert.ok(!/\bcss\.|createTokens/.test(code), "a module of tokens ships strings only");

// Aliases: @property gets the flattened literal, :root keeps them live (in layer _.k, after @property).
let css = sheet("themes-tokens.ts");
assert.ok(
  css.includes(
    '@property --color-link{syntax:"<color>";inherits:true;initial-value:oklch(0.62 0.19 259)}',
  ),
  css,
);
assert.ok(
  css.includes(
    '@property --color-link-hover{syntax:"<color>";inherits:true;initial-value:oklch(0.62 0.19 259)}',
  ),
  css,
);
assert.ok(
  css.includes(
    "@layer _.k {\n  :root{--color-link:var(--color-accent);--color-link-hover:var(--color-link)}\n}\n@layer _.a {",
  ),
  css,
);
// DTCG values: an oklch object, dimension and duration objects, a font-weight keyword
assert.ok(
  css.includes('--color-accent{syntax:"<color>";inherits:true;initial-value:oklch(0.62 0.19 259)}'),
  css,
);
assert.ok(css.includes('--space-sm{syntax:"<length>";inherits:true;initial-value:8px}'), css);
assert.ok(css.includes('--motion-fast{syntax:"<time>";inherits:true;initial-value:150ms}'), css);
assert.ok(css.includes('--font-strong{syntax:"<number>";inherits:true;initial-value:700}'), css);

// A mapper names the variables
await client.transformRequest("/fixtures/themes-mapper.ts");
assert.ok(sheet("themes-mapper.ts").includes("@property --ds-size-large{"));

// A leaf may be its value under a $type (themes-bare.ts): the same tokens as themes-tokens.ts, under `--bare-…` names, and
// the token part of the sheet (the @property rules and the aliases on :root) with the names put back is the same one. The
// classes differ by their hash, which holds the call site.
await client.transformRequest("/fixtures/themes-bare.ts");
const tokensOf = (s) => s.slice(0, s.indexOf("@layer _.a {"));
const bare = sheet("themes-bare.ts");
assert.ok(bare.includes("@property --bare-color-bg{"), bare);
assert.equal(tokensOf(bare).replaceAll("--bare-", "--"), tokensOf(sheet("themes-tokens.ts")));
const bareErr = await failure("fixtures/themes-bare-no-type.ts");
assert.match(
  bareErr.message,
  /^cssints: createTokens\(\): color\.bg is a value with no \$type in scope \(a type is not guessed from the value\)/,
);

// Errors, located at the call of createTokens
let e = await failure("fixtures/themes-cycle.ts");
assert.match(
  e.message,
  /^cssints: createTokens\(\): aliases go round in a circle: color\.a -> color\.b -> color\.c -> color\.a$/,
);
assert.deepEqual(at(e), { line: 3, column: 17 });
e = await failure("fixtures/themes-mismatch.ts");
assert.match(
  e.message,
  /^cssints: createTokens\(\): space\.gap is a dimension, and its alias \{color\.brand\} is a color$/,
);
e = await failure("fixtures/themes-unsupported.ts");
assert.match(
  e.message,
  /^cssints: createTokens\(\): type\.body has \$type "typography", which has no token type/,
);
e = await failure("fixtures/themes-bad-shadow.ts");
assert.match(e.message, /^cssints: shadow\.bad is not a DTCG shadow: \{ color, offsetX/);
e = await failure("fixtures/themes-bad-value.ts");
assert.match(e.message, /^cssints: createTokens\(\): color\.badbg value "blu" is not a <color>$/);

// A key that starts with a digit is read as _<key> (t.dg._2xs); its variable, references and DTCG data keep the key.
const digit = (await client.transformRequest("/fixtures/themes-digit.ts")).code;
assert.match(digit, /"_2xs": "var\(--dg-2xs\)"/);
assert.match(sheet("themes-digit.ts"), /\.dg\{--dg-2xs:3px/);
e = await failure("fixtures/themes-digit-clash.ts");
assert.match(
  e.message,
  /^cssints: createTokens\(\): dgc\.2xs and dgc\._2xs are both read as t\.dgc\._2xs$/,
);

console.log("themes: tokens from DTCG data, aliases flattened and live, errors located");

// createGlobalTheme: rules in layer _.k after the :root aliases, in source order, media before selectors; an alias
// of an overridden token is declared again in the theme; nothing of it ships to the client.
const themed = await client.transformRequest("/fixtures/themes-theme.ts");
assert.ok(!/createGlobalTheme|css\./.test(themed.code), themed.code);
css = sheet("themes-theme.ts");
const k = css.slice(css.indexOf("@layer _.k {"), css.indexOf("@layer _.a {"));
assert.equal(
  k,
  `@layer _.k {
  :root{--th-link:var(--th-accent);--th-link-hover:var(--th-link)}
  @media (prefers-color-scheme: dark){:root{--th-bg:#0b0b0f;--th-fg:#f3f4f6}}
  @container card (width < 30rem){:where(*){--gap-md:8px}}
  .light{--th-accent:color(srgb 0.1 0.4 0.9);--th-link:var(--th-accent);--th-link-hover:var(--th-link)}
  [data-tight]{--gap-md:4px}
}
`,
);
assert.ok(css.lastIndexOf("@property") < css.indexOf("@layer _.k {"), css);
// themes are the rules of the module that calls createGlobalTheme
assert.ok(!sheet("themes-mapper.ts").includes("@media"), "a theme belongs to its own module");

// a module that only uses tokens has the rules that set them, from the module that made those
await client.transformRequest("/fixtures/themes-use.ts");
css = sheet("themes-use.ts");
assert.ok(css.includes("@media (prefers-color-scheme: dark){:root{--th-bg:#0b0b0f"), css);
assert.ok(css.includes("[data-tight]{--gap-md:4px}"), css);
assert.ok(!css.includes(".light{"), "a theme that sets no token it uses stays out");
// the @property rules are those of the tokens it uses, not of every token a theme of them sets (--th-fg)
assert.deepEqual(
  [...css.matchAll(/@property (--[\w-]+)/g)].map((m) => m[1]),
  ["--gap-md", "--th-bg"],
  css,
);

// cubicBezier and shadow: DTCG values to CSS, `@property` syntax "*" (no registrable syntax), a theme sets them
await client.transformRequest("/fixtures/themes-easing-shadow.ts");
css = sheet("themes-easing-shadow.ts");
for (const rule of [
  '@property --es-ease-out{syntax:"*";inherits:true;initial-value:cubic-bezier(0, 0, 0.3, 1)}',
  '@property --es-quick{syntax:"*";inherits:true;initial-value:ease-out}',
  '@property --es-shadow-sm{syntax:"*";inherits:true;initial-value:0px 1px 2px 0rem #0000001a}',
  "initial-value:0 4px 8px -2px #0000001a, inset 0 0 0 1px color(srgb 0 0 0 / 0.2)}",
  ".es-dark{--es-shadow-sm:0 1px 2px 0.5rem #000;--es-ease-out:cubic-bezier(0.2, 0, 0, 1)}",
  "{box-shadow:var(--es-shadow-lg)}",
])
  assert.ok(css.includes(rule), `${rule}\n${css}`);

// the composites: a family list (names with a space quoted), a gradient as an image, a border, a transition
await client.transformRequest("/fixtures/themes-composite.ts");
css = sheet("themes-composite.ts");
for (const rule of [
  '@property --co-font-body{syntax:"*";inherits:true;initial-value:Inter, "Helvetica Neue", sans-serif}',
  '@property --co-font-mono{syntax:"*";inherits:true;initial-value:ui-monospace}',
  "initial-value:linear-gradient(#ffffff 0%, oklch(0.5 0.2 260) 100%)}",
  '@property --co-border-card{syntax:"*";inherits:true;initial-value:1px solid #111111}',
  '@property --co-transition-fade{syntax:"*";inherits:true;initial-value:200ms cubic-bezier(0, 0, 0.3, 1) 0ms}',
  '@property --co-transition-spin{syntax:"*";inherits:true;initial-value:1s ease-in-out 0s}',
  "font-family:var(--co-font-body)",
  "background-image:var(--co-gradient-fade)",
  "border:var(--co-border-card)",
  "transition:var(--co-transition-fade)",
])
  assert.ok(css.includes(rule), `${rule}\n${css}`);

// Errors, located at the call: an unknown path, a value of another type, a condition that is not a theme
for (const [f, message, column] of [
  ["bad-path", /^cssints: createGlobalTheme\(\): there is no token at badpath\.nope$/, 0],
  ["bad-override", /^cssints: createGlobalTheme\(\): badval\.bg value "blu" is not a <color>$/, 0],
  ["bad-condition", /^cssints: createGlobalTheme\(\): :hover is not a theme/, 0],
]) {
  e = await failure(`fixtures/themes-${f}.ts`);
  assert.match(e.message, message);
  assert.deepEqual(at(e), { line: 4, column });
}

// Dev: a changed theme value updates the sheet, and a removed theme leaves it.
const tmp = mkdtempSync(join(root, ".tmp-themes-"));
const file = join(tmp, "hmr.ts");
const write = (bg, theme = true) =>
  writeFileSync(
    file,
    `import * as css from "cssints" with { type: "cssints" };
export const t = css.createTokens({ hmrt: { $type: "color", bg: { $value: "#fff" } } });
${theme ? `css.createGlobalTheme(t, css.media("(prefers-color-scheme: dark)"), { hmrt: { bg: "${bg}" } });` : ""}
`,
  );
const SHEET = "\0virtual:cssints.css";
const served = async () =>
  JSON.parse((await client.transformRequest(SHEET)).code.match(/const __vite__css = (".*")/)[1]);
const edit = async (...args) => {
  write(...args);
  server.watcher.emit("change", file);
  await sleep(300);
  await client.transformRequest(`/${tmp.split("/").pop()}/hmr.ts`);
  return served();
};
try {
  css = await edit("#000");
  assert.match(css, /@media \(prefers-color-scheme: dark\)\{:root\{--hmrt-bg:#000\}\}/);
  css = await edit("#111");
  assert.match(css, /--hmrt-bg:#111\}\}/);
  assert.equal(css.match(/--hmrt-bg:#/g).length, 1, css);
  css = await edit("#111", false);
  assert.ok(!css.includes("@media (prefers-color-scheme: dark){:root{--hmrt-bg"), css);
  assert.ok(css.includes("@property --hmrt-bg"), css);
  // the last site of a module goes: its tokens and theme leave the sheet
  writeFileSync(
    file,
    `import * as css from "cssints" with { type: "cssints" };\nexport const y = 1;\n`,
  );
  server.watcher.emit("change", file);
  await sleep(300);
  await client.transformRequest(`/${tmp.split("/").pop()}/hmr.ts`);
  assert.ok(!(await served()).includes("--hmrt-bg"), "a module without a site leaves the sheet");
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log("themes: theme rules in layer _.k, aliases declared again, edits reach the sheet");

// css.check.contrast: passes (the theme is declared after the check), and a build error names the theme and both values.
await client.transformRequest("/fixtures/themes-contrast-pass.ts");
assert.deepEqual(warnings, []);
e = await failure("fixtures/themes-contrast-fail.ts");
assert.equal(
  e.message,
  [
    "cssints: contrast 1.11 is below 4.5: cfail.link #111827 on cfail.bg #222222, in theme @media (prefers-color-scheme: dark)",
    "cssints: contrast 1.24 is below 4.5: cfail.link #888888 on cfail.bg #999999, in theme .dim",
  ].join("\n"),
);
assert.deepEqual(at(e), {
  line:
    readFileSync(`${root}/fixtures/themes-contrast-fail.ts`, "utf8")
      .split("\n")
      .findIndex((l) => l.startsWith("css.check.contrast")) + 1,
  column: 0,
});
e = await failure("fixtures/themes-contrast-default.ts");
assert.equal(
  e.message,
  "cssints: contrast 4.47 is below 4.5: cdef.fg #777777 on cdef.bg #ffffff, in the default values",
);

// A derived colour is read per theme: the theme's values go into its template, through a chain of derived tokens too.
e = await failure("fixtures/themes-contrast-derived-fail.ts");
assert.equal(
  e.message,
  [
    "cssints: contrast 1.15 is below 4.5: cdf.fg oklch(0.95 0 0) on cdf.bg #ffffff, in theme .x",
    "cssints: contrast 1.34 is below 4.5: cdf.fg oklch(0.9 0 0) on cdf.bg #ffffff, in theme .y",
  ].join("\n"),
);
warnings.length = 0;
await client.transformRequest("/fixtures/themes-contrast-derived-pass.ts");
assert.deepEqual(warnings, [], "a derived colour that stays readable passes");
e = await failure("fixtures/themes-contrast-derived-chain.ts");
assert.equal(
  e.message,
  "cssints: contrast 1.34 is below 4.5: cdc.fg oklch(0.9 0 0) on cdc.bg #ffffff, in theme .x",
);

// A value the check cannot evaluate is a warning that names the token, once.
await client.transformRequest("/fixtures/themes-contrast-warn.ts");
assert.deepEqual(
  warnings.map(
    (w) =>
      stripVTControlCharacters(w)
        .replace(/^.*?cssints:/, "cssints:")
        .split("\n")[0],
  ),
  [
    'cssints: contrast is not checked for cwarn.mixed in the default values: "color-mix(in oklab, #000, #222 30%)" is not a colour the check can read',
    'cssints: contrast is not checked for cwarn.glass in the default values: "rgb(0 0 0 / 50%)" is translucent, and has no contrast without a backdrop',
    'cssints: contrast is not checked for cwarn.plain in theme .x: "currentColor" is not a colour the check can read',
  ],
);
warnings.length = 0;
await client.transformRequest("/fixtures/themes-contrast-warn.ts");
assert.deepEqual(warnings, [], "a warning is given once per build");

await server.close();

// A derived colour (color-mix over another token) cannot be read: the warning reaches the logger once for each evaluation
// of the module, so an edit in dev shows it again, and a build says it once however many modules import the check.
const derived = `import * as css from "cssints" with { type: "cssints" };
export const t = css.createTokens({
  cder: {
    $type: "color",
    bg: { $value: "#ffffff" },
    base: { $value: "#1d4ed8" },
    mix: { $value: "color-mix(in oklab, {cder.base}, black 15%)" },
  },
});
css.check.contrast(t.cder.mix, t.cder.bg, { min: 4.5 });
css.check.contrast(t.cder.mix, t.cder.base, { min: 1 });
`;
const derivedWarning = [
  'cssints: contrast is not checked for cder.mix in the default values: "color-mix(in oklab, #1d4ed8, black 15%)" is not a colour the check can read',
];
const first = (w) =>
  stripVTControlCharacters(w)
    .replace(/^.*?cssints:/, "cssints:")
    .split("\n")[0];
// Each server below logs into its own list, and only the warnings of cssints count: a late log of another server of
// this process, or one of Vite's own, cannot reach the assertion.
const collector = () => {
  const list = [];
  const warn = (m) => void (stripVTControlCharacters(m).includes("cssints:") && list.push(m));
  return { list, logger: { ...createLogger("warn"), warn } };
};
const tmpd = mkdtempSync(join(root, ".tmp-themes-dev-"));
globalThis.__cssints.checks.clear();
try {
  writeFileSync(join(tmpd, "tokens.ts"), derived);
  const log = collector();
  const dev = await createServer({
    root: tmpd,
    configFile: false,
    logLevel: "warn",
    customLogger: log.logger,
    server: { middlewareMode: true, ws: false },
    plugins: cssints(),
  });
  // FSEvents can report the write above to the watcher started after it: let that event pass first
  await sleep(300);
  const devClient = dev.environments.client;
  await devClient.transformRequest("/tokens.ts");
  assert.deepEqual(log.list.map(first), derivedWarning, "dev: a derived colour warns once");
  // the edit is seen once hotUpdate has invalidated the module (it forgets the file's warnings first), not on a fixed sleep
  writeFileSync(join(tmpd, "tokens.ts"), `${derived}// edited\n`);
  const mod = devClient.moduleGraph.getModuleById(join(tmpd, "tokens.ts"));
  for (let i = 0; i < 200 && mod?.transformResult; i++) await sleep(50);
  assert.equal(mod?.transformResult, null, "dev: the edit did not invalidate tokens.ts");
  log.list.length = 0;
  await devClient.transformRequest("/tokens.ts");
  assert.deepEqual(
    log.list.map(first),
    derivedWarning,
    "dev: the warning shows again after an edit",
  );
  await dev.close();
} finally {
  rmSync(tmpd, { recursive: true, force: true });
}

// A build checks again at its end: a theme of a module that came after the check still counts, and culori stays out of the bundle.
globalThis.__cssints.checks.clear(); // the fixtures above failed on purpose, in this process
const tmpb = mkdtempSync(join(root, ".tmp-themes-build-"));
try {
  const w = (f, text) => writeFileSync(join(tmpb, f), text);
  w(
    "tokens.ts",
    `import * as css from "cssints" with { type: "cssints" };
export const t = css.createTokens({ late: { $type: "color", bg: { $value: "#fff" }, fg: { $value: "#000" } } });
`,
  );
  w(
    "a.ts",
    `import * as css from "cssints" with { type: "cssints" };
import { t } from "./tokens.ts" with { type: "cssints" };
css.check.contrast(t.late.fg, t.late.bg, { min: 4.5 });
`,
  );
  w(
    "b.ts",
    `import * as css from "cssints" with { type: "cssints" };
import { t } from "./tokens.ts" with { type: "cssints" };
css.createGlobalTheme(t, ".low", { late: { fg: "#aaa" } });
`,
  );
  w("main.ts", `import "./a.ts";\nimport "./b.ts";\nexport const x = 1;\n`);
  const run = (input) =>
    build({
      root: tmpb,
      configFile: false,
      logLevel: "silent",
      plugins: cssints(),
      build: { write: false, rollupOptions: { input: join(tmpb, input) } },
    });
  await assert.rejects(
    run("main.ts"),
    /contrast 2\.32 is below 4\.5: late\.fg #aaa on late\.bg #fff, in theme \.low/,
  );
  w("b.ts", `import * as css from "cssints" with { type: "cssints" };\nexport const y = 1;\n`);
  w("main.ts", `import "./a.ts";\nimport "./b.ts";\nexport const x = 1;\n`);
  const ok = await run("main.ts");
  const code = [ok]
    .flat()
    .flatMap((o) => o.output)
    .map((f) => String(f.code ?? f.source))
    .join("\n");
  assert.ok(!/culori|wcag|rebeccapurple/i.test(code), "the colour library is build only");

  // The same derived colour checked in a module that two others import: one warning for the build, not one per pass or module.
  globalThis.__cssints.warned.clear(); // the dev server above warned in this process
  globalThis.__cssints.checks.clear(); // and the build above left the check of a.ts, whose tokens this build replaces
  w("tokens.ts", derived);
  w("a.ts", `import "./tokens.ts" with { type: "cssints" };\nexport const a = 1;\n`);
  w("b.ts", `import "./tokens.ts" with { type: "cssints" };\nexport const b = 1;\n`);
  w("main.ts", `import "./a.ts";\nimport "./b.ts";\nexport const x = 1;\n`);
  const log = collector();
  await build({
    root: tmpb,
    configFile: false,
    logLevel: "warn",
    customLogger: log.logger,
    plugins: cssints(),
    build: { write: false, rollupOptions: { input: join(tmpb, "main.ts") } },
  });
  assert.deepEqual(log.list.map(first), derivedWarning, "build: a derived colour warns once");
} finally {
  rmSync(tmpb, { recursive: true, force: true });
}
console.log("themes: contrast passes, fails with the theme and values, warns, build only");
process.exit(0);
