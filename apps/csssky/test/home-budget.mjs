// What one Home message costs on a 200-post feed, and the budget it must stay inside.
//
// The numbers that matter are structural, not temporal: a view run per message (the TEA contract), a
// row the list may rebuild (one, for the post that changed), and DOM nodes created (none for a
// message that changes nothing). The time is recorded beside them for the record; the counts are what
// fail the check, because they do not move with the load of the machine.
//
// The feed is the recorded posts, cloned until there are 200 with distinct uris, so every row is a
// real card and the keyed list has real work to skip.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { Window } from "happy-dom";
import { build } from "vite";

const window = new Window();
globalThis.window = window;
for (const key of Object.getOwnPropertyNames(window)) {
  if (key in globalThis) continue;
  const value = window[key];
  globalThis[key] = typeof value === "function" ? value.bind(window) : value;
}

// the view imports cssints with import attributes, which plain Node refuses: bundle it first
const root = `${import.meta.dirname}/..`;
const out = await build({
  root,
  logLevel: "warn",
  build: {
    write: false,
    minify: false,
    lib: { entry: join(root, "src/home/view.ts"), formats: ["es"], fileName: "view" },
  },
});
const code = [out]
  .flat()
  .flatMap((o) => o.output ?? [])
  .find((c) => c.type === "chunk").code;
const file = join(mkdtempSync(join(tmpdir(), "csssky-home-budget-")), "view.mjs");
writeFileSync(file, code);

const { mount } = await import("@cssints/tea");
const { HomeView } = await import(pathToFileURL(file).href);
const { FEEDS } = await import("../src/home/feeds.ts");

const recorded = JSON.parse(
  readFileSync(`${import.meta.dirname}/fixtures/home-discover-1.json`, "utf8"),
);

const feedOf = (count) =>
  Array.from({ length: count }, (_, index) => {
    const post = recorded.feed[index % recorded.feed.length];
    return {
      ...post,
      post: { ...post.post, uri: `${post.post.uri}-${index}` },
    };
  });

// a builder that counts what the view builds: element descriptors, and rows the keyed list rebuilds
const counted = (h, counts) =>
  new Proxy(h, {
    get(target, key) {
      const value = target[key];
      if (key === "el") {
        return (...args) => {
          counts.elements += 1;
          return value.apply(target, args);
        };
      }
      if (key === "for") {
        return (...args) => {
          const list = typeof args[0] === "string" ? args[0] : "unkeyed";
          const row = args[args.length - 1];
          const countedRow = (item, index) => {
            counts.rows[list] = (counts.rows[list] ?? 0) + 1;
            return row(item, index);
          };
          return value.apply(target, [...args.slice(0, -1), countedRow]);
        };
      }
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

let counts = { elements: 0, rows: {} };
let runs = 0;
const Counted = {
  ...HomeView,
  view: (h, model, props) => {
    runs += 1;
    return HomeView.view(counted(h, counts), model, props);
  },
};

const nodes = { created: 0 };
const createElement = document.createElement.bind(document);
const createTextNode = document.createTextNode.bind(document);
document.createElement = (...args) => {
  nodes.created += 1;
  return createElement(...args);
};
document.createTextNode = (...args) => {
  nodes.created += 1;
  return createTextNode(...args);
};

const sentinel = { look: () => {}, dispose: () => {} };
const items = feedOf(200);
const model = {
  active: 0,
  opened: [0],
  scroll: FEEDS.map(() => 0),
  panels: FEEDS.map((_, index) =>
    index === 0
      ? { request: 1, status: { status: "ready", data: items }, more: "idle", cursor: "c1" }
      : { request: 1, status: { status: "idle" }, more: "idle", cursor: undefined },
  ),
  revealed: new Set(),
};

const container = document.createElement("section");
document.body.appendChild(container);

const mounted = mount(Counted, { sentinel }, container, { model, log: false });
const mountedNodes = nodes.created;
const cards = container.querySelectorAll("article").length;
assert.equal(cards, 200, "the 200 rows are in the page");

const message = (label, payload) => {
  counts = { elements: 0, rows: {} };
  runs = 0;
  nodes.created = 0;
  const started = performance.now();
  mounted.dispatch(payload);
  const ms = performance.now() - started;
  const feed = counts.rows["feed:0"] ?? 0;
  const rowsOf = Object.values(counts.rows).reduce((sum, n) => sum + n, 0);
  return { label, ms, runs, feed, rowsOf, elements: counts.elements, nodes: nodes.created };
};

const idle = message("a tab selected again", { type: "select", index: 0, scrollY: 0 });
const reveal = message("one post revealed", { type: "reveal", uri: items[100].post.uri });
const append = message("20 posts appended", {
  type: "moreDone",
  index: 0,
  request: 1,
  from: "c1",
  page: {
    items: feedOf(20).map((item) => ({
      ...item,
      post: { ...item.post, uri: `${item.post.uri}-more` },
    })),
    cursor: "c2",
  },
});

const rows = [
  { when: "mount", nodes: mountedNodes, runs: 1, elements: "-", feed: 200, rowsOf: 200 },
  idle,
  reveal,
  append,
];

const nodesBefore = container.querySelectorAll("*").length;
for (let index = 0; index < 100; index += 1) {
  mounted.dispatch({ type: "reveal", uri: items[index].post.uri });
}
const nodesAfter = container.querySelectorAll("*").length;

for (const row of rows) {
  const cells = [
    row.label ?? row.when,
    row.runs,
    row.elements,
    row.feed,
    row.rowsOf,
    row.nodes,
    row.ms,
  ];
  console.log(
    `  ${String(cells[0]).padEnd(22)} view ${String(cells[1]).padStart(2)}  elements ${String(cells[2]).padStart(4)}  feed rows ${String(cells[3]).padStart(3)}  rows at all ${String(cells[4]).padStart(3)}  nodes made ${String(cells[5]).padStart(4)}  ${(cells[6] ?? 0).toFixed(1)}ms`,
  );
}

assert.equal(idle.runs, 1, "one view run per message");
assert.equal(idle.feed, 0, "the keyed feed list rebuilds no row for a message that changes none");
assert.equal(idle.nodes, 0, "and the patch writes no node");
assert.equal(reveal.feed, 1, "a reveal rebuilds one feed row");
assert.ok(reveal.nodes < 100, `a reveal writes one row's nodes, not the feed's (${reveal.nodes})`);
assert.equal(append.feed, 20, "an append builds its own rows and no others");
assert.equal(mounted.log.length, 0, "a feed keeps no log: 100 messages leave nothing behind");
assert.equal(nodesAfter, nodesBefore, "and the page does not grow with them");

console.log(
  `home budget: 200 posts, one view run and no feed row rebuilt per message, a reveal's single row, 100 messages leave no log and no node`,
);
