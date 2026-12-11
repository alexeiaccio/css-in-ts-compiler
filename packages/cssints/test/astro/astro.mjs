// A real Astro app, installed from npm on the tarballs of css-grammar and cssints: `astro build` must put the atomic classes
// in the prerendered HTML (a module's sites and a page's frontmatter) and the rules in the page's CSS; `astro dev` must render
// the same pages, and an edit of a style module must reach the page without a restart (Astro renders in the ssr environment,
// so classes come from `astro: true`, and the plugin's own evaluation server has no watcher of its own).
//   node test/astro/astro.mjs        (bun run test:astro; not part of `bun run test`: it builds, packs and npm installs)
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const here = import.meta.dirname;
const repo = resolve(here, "../../../..");
const pkgs = {
  grammar: join(repo, "packages/css-grammar"),
  cssints: join(repo, "packages/cssints"),
};

let failed = 0;
const ok = (cond, what, detail = "") => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}${!cond && detail ? `\n${detail}` : ""}`);
  if (!cond) failed++;
};
const run = (cmd, args, cwd, allowFail = false) => {
  try {
    return {
      code: 0,
      out: execFileSync(cmd, args, {
        cwd,
        encoding: "utf8",
        stdio: "pipe",
        maxBuffer: 1 << 26,
        timeout: 600_000,
      }),
    };
  } catch (e) {
    if (!allowFail)
      throw new Error(`${cmd} ${args.join(" ")} failed in ${cwd}\n${e.stdout}\n${e.stderr}`);
    return { code: e.status, out: `${e.stdout}${e.stderr}` };
  }
};
const classesOf = (html) => [...html.matchAll(/class="([^"]*)"/g)].map((m) => m[1]);
const atomic = (classes) =>
  classes.length > 0 && classes.every((c) => c.split(" ").every((t) => /^_[a-z0-9]{4,}$/.test(t)));
const waited = async (url, test) => {
  let body = "";
  for (let i = 0; i < 40 && !test(body); i++) {
    try {
      body = await (await fetch(url)).text();
    } catch {}
    if (!test(body)) await new Promise((r) => setTimeout(r, 500));
  }
  return body;
};

// 1. the tarballs a user gets
for (const dir of Object.values(pkgs)) {
  run("bun", ["run", "build"], dir);
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".tgz")))
    run("rm", [join(dir, f)], dir);
  run("bun", ["run", "pack:tgz"], dir);
}
const tgz = (dir) => {
  const f = readdirSync(dir).find((f) => f.endsWith(".tgz"));
  if (!f) throw new Error(`no tarball in ${dir}`);
  return join(dir, f);
};

// 2. an Astro app: a style module, a page that imports it, and a page with its own sites in the frontmatter
const app = mkdtempSync(join(process.env.CSSINTS_ASTRO_TMP ?? tmpdir(), "cssints-astro-"));
console.log(`app: ${app}`);
const put = (name, text) => {
  mkdirSync(join(app, name, ".."), { recursive: true });
  writeFileSync(join(app, name), text);
};
const putJson = (name, value) => put(name, JSON.stringify(value, null, 2));
putJson("package.json", {
  name: "cssints-astro",
  private: true,
  type: "module",
  dependencies: { astro: "^7.5.0" },
  devDependencies: { cssints: `file:${tgz(pkgs.cssints)}`, lightningcss: "^1.32.0" },
  // Not on the registry: the dependency of cssints on css-grammar resolves to the tarball.
  overrides: { "@cssints/css-grammar": `file:${tgz(pkgs.grammar)}` },
});
put(
  "astro.config.mjs",
  `import { defineConfig } from "astro/config";
import cssints, { cssTarget, targets } from "cssints/vite";

export default defineConfig({
  vite: {
    plugins: [cssints({ astro: true })],
    css: { transformer: "lightningcss", lightningcss: { targets } },
    build: { cssMinify: "lightningcss", cssTarget },
  },
});
`,
);
put(
  "src/styles.ts",
  `import { css } from "cssints" with { type: "cssints" };

// Two sites: a row and the padding the page puts on its body.
export const flex = css.flex().alignItems("center");
export const pad = css.padding(8);
`,
);
put(
  "src/pages/index.astro",
  `---
import "virtual:cssints.css";
import { flex, pad } from "../styles";
---
<html lang="en">
  <head><title>cssints</title></head>
  <body class={pad}><main class={flex}>astro</main></body>
</html>
`,
);
put(
  "src/pages/frontmatter.astro",
  `---
import "virtual:cssints.css";
import { css } from "cssints" with { type: "cssints" };
const page = css.padding(12);
const red = css.backgroundColor("#ff0000");
---
<html lang="en">
  <head><title>frontmatter</title></head>
  <body><main class={\`\${page} \${red}\`}>frontmatter</main></body>
</html>
`,
);
run("npm", ["install", "--no-audit", "--no-fund"], app);
const astro = join(app, "node_modules/.bin/astro");

// 3. a build: the prerendered HTML carries the classes, the page's CSS the rules
const build = run(astro, ["build"], app, true);
ok(build.code === 0, "astro build", build.out.slice(-2000));
const index = readFileSync(join(app, "dist/index.html"), "utf8");
const frontmatter = readFileSync(join(app, "dist/frontmatter/index.html"), "utf8");
const indexClasses = classesOf(index);
const frontmatterClasses = classesOf(frontmatter);
const css = /<style>([\s\S]*?)<\/style>/.exec(frontmatter)?.[1] ?? "";
ok(
  atomic(indexClasses),
  "a module's sites are classes in the prerendered HTML",
  JSON.stringify(indexClasses),
);
ok(
  frontmatterClasses.length === 1 && frontmatterClasses[0].split(" ").length === 2,
  "a frontmatter's two sites are two classes",
  JSON.stringify(frontmatterClasses),
);
ok(
  /padding:\s*2rem/.test(css) && /display:\s*flex/.test(css) && /align-items:\s*center/.test(css),
  "the page's CSS has the rules of the module's sites",
  css,
);
ok(
  /padding:\s*3rem/.test(css) && /background-color:\s*red/.test(css),
  "the page's CSS has the rules of the frontmatter's sites",
  css,
);
ok(css.includes("@layer _.a{"), "the rules sit in their layer", css);
ok(
  !index.includes("object Object") && !frontmatter.includes("object Object"),
  "no raw css.* value in the HTML",
  `${JSON.stringify(indexClasses)} ${JSON.stringify(frontmatterClasses)}`,
);

// 4. dev: the same pages, and an edit of a style module reaches the page
run(astro, ["dev", "stop"], app, true);
run(astro, ["dev", "--background", "--port", "4467"], app);
const devIndex = await waited("http://localhost:4467/", (body) => classesOf(body).length > 0);
const devFrontmatter = await waited(
  "http://localhost:4467/frontmatter/",
  (body) => classesOf(body).length > 0,
);
const devIndexClasses = classesOf(devIndex);
ok(
  JSON.stringify(devIndexClasses) === JSON.stringify(indexClasses),
  "astro dev renders the module's classes",
  `${JSON.stringify(devIndexClasses)} vs ${JSON.stringify(indexClasses)}`,
);
ok(
  JSON.stringify(classesOf(devFrontmatter)) === JSON.stringify(frontmatterClasses),
  "astro dev renders the frontmatter's classes",
  `${JSON.stringify(classesOf(devFrontmatter))} vs ${JSON.stringify(frontmatterClasses)}`,
);
ok(
  /padding:\s*2rem/.test(devIndex) &&
    /display:\s*flex/.test(devIndex) &&
    /padding:\s*3rem/.test(devFrontmatter),
  "astro dev serves the rules",
  devIndex.slice(0, 1000),
);

put(
  "src/styles.ts",
  readFileSync(join(app, "src/styles.ts"), "utf8").replace(
    'alignItems("center")',
    'alignItems("flex-start")',
  ),
);
const hot = await waited("http://localhost:4467/", (body) =>
  /align-items:\s*flex-start/.test(body),
);
const hotClasses = classesOf(hot);
ok(
  /align-items:\s*flex-start/.test(hot),
  "an edit of a style module reaches the page",
  hot.slice(0, 1000),
);
ok(
  !hotClasses.includes(indexClasses[1]),
  "the old class of the edited site is gone",
  JSON.stringify(hotClasses),
);
ok(!/align-items:\s*center/.test(hot), "the old rule has left the sheet", hot.slice(0, 1000));
run(astro, ["dev", "stop"], app, true);

// 5. a site or an imported name in the template is a build error, not a ReferenceError at render
put(
  "src/pages/bad.astro",
  `---
import { cn, css } from "cssints" with { type: "cssints" };
const page = css.padding(8);
---
<html lang="en"><head><title>bad</title></head><body><main class={cn(page)}>x</main></body></html>
`,
);
const bad = run(astro, ["build"], app, true);
ok(bad.code !== 0, "a build-time import in the template fails the build");
ok(
  /used in the template, which is not compiled/.test(bad.out),
  "the error says the template is not compiled",
  bad.out.slice(-800),
);
ok(
  /bad\.astro:5:/.test(bad.out),
  "the error is located at the name in the template",
  bad.out.slice(-800),
);

console.log(failed ? `\n${failed} failed` : "\nall ok");
process.exit(failed ? 1 : 0);
