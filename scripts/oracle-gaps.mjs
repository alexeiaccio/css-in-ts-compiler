#!/usr/bin/env node
/**
 * Mutate one implementation at a time and report which suites stay green.
 *
 * A green suite is a claim about the checks; a mutant that survives is a claim about
 * the suite being blind. Every suite is run once on the clean tree first: a suite that
 * is already red cannot tell a killed mutant from a broken checkout.
 *
 * Usage:
 *   node scripts/oracle-gaps.mjs                 # calibrate, mutate, report
 *   node scripts/oracle-gaps.mjs --list          # the table, no runs
 *   node scripts/oracle-gaps.mjs --self-check    # every `find` occurs once; apply/restore is byte-exact
 *   node scripts/oracle-gaps.mjs --only tabs     # mutants whose id contains "tabs"
 *
 * Browser suites need a browser: PLAYWRIGHT_BROWSERS_PATH must point at one.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const vp = join(root, "node_modules/.bin/vp");
const TIMEOUT = 20 * 60 * 1000;

const MUTANTS = [
  {
    id: "tabs/roving",
    law: "a programmatic selection of a disabled tab leaves the tab stop on the first enabled one",
    file: "packages/headless/src/tabs.ts",
    find: "const roving = (): number => (disabled.has(selected()) ? firstEnabled() : selected());",
    replace: "const roving = (): number => selected();",
    suite: {
      cwd: "packages/headless",
      command: [vp, "test", "run", "test/tabs.browser.test.tsx"],
    },
  },
  {
    id: "tabs/tabindex",
    law: "a disabled tab is not an item of the group and renders tabindex -1",
    file: "packages/headless/src/tabs.ts",
    find: "        return disabled.has(index) ? -1 : undefined;",
    replace: "        return undefined;",
    suite: {
      cwd: "packages/headless",
      command: [vp, "test", "run", "test/tabs.browser.test.tsx"],
    },
  },
  {
    id: "graph-layout/single-sweep",
    law: "the sweep returns a layout on no more crossings than it was given",
    file: "packages/graph-layout/src/index.ts",
    find: "  const trials = 8;",
    replace: "  const trials = 1;",
    suite: { cwd: "packages/graph-layout", command: ["node", "test/properties.mjs"] },
    expected: "survived",
    why: "the contract is the direction, not the depth: fewer seeded restarts still never add a crossing. At 1000 graphs bench measures 18 003 crossings with eight and 19 124 with one; no test pins that quality, by design",
  },
  {
    id: "graph-layout/no-guard",
    law: "the sweep returns a layout no worse than the one it was given",
    file: "packages/graph-layout/src/index.ts",
    find: "  return best.count < initial ? build(oriented, best.slots) : layout;",
    replace:
      "  return build(oriented, layout.slots.map((ids, layer) => (layer % 2 === 1 ? [...ids].reverse() : [...ids])));",
    suite: { cwd: "packages/graph-layout", command: ["node", "test/properties.mjs"] },
  },
  {
    id: "graph-layout/no-tie-break",
    law: "a reorder keeps the model order where the barycentres tie",
    file: "packages/graph-layout/src/index.ts",
    find: "  blocks.sort((one, two) => blockScore(one) - blockScore(two) || blockAt(one) - blockAt(two));",
    replace: "  blocks.sort((one, two) => blockScore(one) - blockScore(two));",
    suite: { cwd: "packages/graph-layout", command: ["node", "test/properties.mjs"] },
    expected: "survived",
    why: "Array.prototype.sort is stable and the blocks arrive in model order, so the position tie-break repeats the order the array already holds; the mutant is equivalent, not blind",
  },
];

const argv = process.argv.slice(2);
const flag = (name) => {
  const at = argv.indexOf(name);
  return at === -1 ? undefined : (argv[at + 1] ?? true);
};
const only = flag("--only");
const chosen = MUTANTS.filter((mutant) => only === undefined || mutant.id.includes(String(only)));
const pad = (text, width) => String(text).padEnd(width);

const occurrences = (text, find) => text.split(find).length - 1;

const write = (relative, content) => writeFileSync(join(root, relative), content);

const apply = (mutant) => {
  const original = readFileSync(join(root, mutant.file), "utf8");
  const hits = occurrences(original, mutant.find);
  if (hits !== 1) {
    throw new Error(`${mutant.id}: ${mutant.file} holds the fragment ${hits} times, not once`);
  }
  write(
    mutant.file,
    original.replace(mutant.find, () => mutant.replace),
  );
  return () => write(mutant.file, original);
};

const run = (suite) =>
  spawnSync(suite.command[0], suite.command.slice(1), {
    cwd: join(root, suite.cwd),
    env: process.env,
    encoding: "utf8",
    timeout: TIMEOUT,
  });

const selfCheck = () => {
  const failures = [];
  for (const mutant of chosen) {
    const path = join(root, mutant.file);
    const before = readFileSync(path, "utf8");
    const hits = occurrences(before, mutant.find);
    if (hits !== 1) {
      failures.push(`${mutant.id}: the fragment occurs ${hits} times`);
      continue;
    }
    const restore = apply(mutant);
    const mutated = readFileSync(path, "utf8");
    if (mutated === before) failures.push(`${mutant.id}: the write changed nothing`);
    if (occurrences(mutated, mutant.replace) < 1) failures.push(`${mutant.id}: no replacement`);
    restore();
    if (readFileSync(path, "utf8") !== before) failures.push(`${mutant.id}: restore is not exact`);
  }
  for (const line of failures) console.error(line);
  console.log(`${chosen.length - failures.length}/${chosen.length} mutants checked`);
  return failures.length === 0;
};

if (flag("--list") === true) {
  for (const mutant of chosen)
    console.log(`${pad(mutant.id, 28)} ${mutant.law}\n${pad("", 28)} ${mutant.file}`);
  process.exit(0);
}

if (flag("--self-check") === true) {
  process.exit(selfCheck() ? 0 : 1);
}

const suites = new Map();
for (const mutant of chosen) {
  const key = `${mutant.suite.cwd} ${mutant.suite.command.join(" ")}`;
  if (!suites.has(key)) suites.set(key, mutant.suite);
}

console.log(`calibrating ${suites.size} suite(s) on the clean tree`);
const red = [...suites].filter(([key, suite]) => {
  const result = run(suite);
  if (result.status !== 0) console.log(`  RED ${key}\n${(result.stderr ?? "").slice(-800)}`);
  return result.status !== 0;
});
if (red.length > 0) {
  console.error(
    "a suite is red before any mutant: fix that first, a mutant cannot be judged against it",
  );
  process.exit(2);
}

const results = chosen.map((mutant) => {
  const restore = apply(mutant);
  try {
    const result = run(mutant.suite);
    return {
      mutant,
      status: result.status,
      signal: result.signal,
      tail: (result.stdout ?? "").slice(-400),
    };
  } finally {
    restore();
  }
});

const expected = (mutant) => mutant.expected ?? "killed";
const actual = (result) => (result.status === 0 ? "survived" : "killed");

console.log("");
for (const result of results) {
  const { mutant } = result;
  const verdict = actual(result);
  const note = verdict === expected(mutant) ? "" : `  (expected ${expected(mutant)})`;
  console.log(`${pad(verdict, 9)} ${pad(mutant.id, 28)} ${mutant.law}${note}`);
  if (verdict === "survived" && mutant.why !== undefined)
    console.log(`${pad("", 38)} lawful: ${mutant.why}`);
}

const surprises = results.filter((result) => actual(result) !== expected(result.mutant));
if (surprises.length > 0) {
  console.log("");
  console.log(
    `${surprises.length} surprise(s): an unexpected survivor is a blind check, an unexpected kill means the note is stale`,
  );
  for (const result of surprises) {
    const { mutant } = result;
    if (actual(result) === "survived")
      console.log(
        `  ${mutant.id} was not rejected by ${mutant.suite.command.join(" ")}\n${result.tail}`,
      );
    else console.log(`  ${mutant.id} is now rejected: rewrite the note or drop the mutant`);
  }
  process.exit(1);
}
