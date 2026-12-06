import assert from "node:assert/strict";

import { Window } from "happy-dom";

const window = new Window();
globalThis.window = window;
globalThis.document = window.document;

const { createH } = await import("../src/h.ts");
const { createDom, materialize, patch } = await import("../src/dom.ts");
const { define, mount, renderServer } = await import("../src/index.ts");

const posts = (count, from = 0) =>
  Array.from({ length: count }, (_, index) => ({
    id: from + index,
    title: `post ${from + index}`,
  }));

const measured = (h) => {
  const calls = new Map();
  return {
    calls,
    total: () => [...calls.values()].reduce((sum, count) => sum + count, 0),
    row: (post) => {
      calls.set(post.id, (calls.get(post.id) ?? 0) + 1);
      return h.el("li", post.title);
    },
  };
};

const dom = createDom(() => {});
const host = document.createElement("section");
document.body.appendChild(host);

const h = createH();
const meter = measured(h);
const build = (items) => h.el("ul", h.for("feed", items, meter.row));
const rows = () => [...host.querySelectorAll("li")];

const initial = posts(3);
let tree = build(initial);
materialize(tree, host, dom);
let nodes = rows();
assert.equal(meter.total(), 3);
assert.deepEqual(
  nodes.map((node) => node.textContent),
  ["post 0", "post 1", "post 2"],
);

const changed = initial.map((post) => (post.id === 1 ? { ...post, title: "post 1!" } : post));
const next = build(changed);
patch(host, tree, next, dom);
tree = next;
assert.equal(meter.calls.get(0), 1);
assert.equal(meter.calls.get(1), 2);
assert.equal(meter.calls.get(2), 1);
assert.equal(rows()[0], nodes[0]);
assert.equal(rows()[2], nodes[2]);
assert.equal(rows()[1].textContent, "post 1!");
nodes = rows();

const grown = [...changed, { id: 3, title: "post 3" }];
const appended = build(grown);
patch(host, tree, appended, dom);
tree = appended;
assert.equal(rows().length, 4);
assert.equal(rows()[0], nodes[0]);
assert.equal(rows()[1], nodes[1]);
assert.equal(rows()[2], nodes[2]);
assert.equal(meter.total(), 5);
assert.equal(meter.calls.get(3), 1);
nodes = rows();

const trimmed = grown.slice(0, 2);
const removed = build(trimmed);
patch(host, tree, removed, dom);
tree = removed;
assert.equal(rows().length, 2);
assert.equal(rows()[0], nodes[0]);
assert.equal(rows()[1], nodes[1]);
assert.equal(meter.total(), 5);
nodes = rows();

const readded = build(grown);
patch(host, tree, readded, dom);
tree = readded;
assert.equal(rows().length, 4);
assert.equal(meter.calls.get(0), 1);
assert.equal(meter.calls.get(1), 2);
assert.equal(meter.calls.get(2), 2);
assert.equal(meter.calls.get(3), 2);
assert.equal(meter.total(), 7);

const bigHost = document.createElement("section");
document.body.appendChild(bigHost);
const bigMeter = measured(h);
const big = posts(500);
let bigTree = h.el("ul", h.for("big", big, bigMeter.row));
materialize(bigTree, bigHost, dom);
assert.equal(bigMeter.total(), 500);

const start = bigMeter.total();
let writes = 0;
const insert = bigHost.insertBefore.bind(bigHost);
bigHost.insertBefore = (node, child) => {
  writes += 1;
  return insert(node, child);
};
const idle = h.el("ul", h.for("big", big, bigMeter.row));
patch(bigHost, bigTree, idle, dom);
bigHost.insertBefore = insert;
bigTree = idle;
const idleCalls = bigMeter.total() - start;

const one = big.map((post) => (post.id === 250 ? { ...post, title: "post 250!" } : post));
const shifted = h.el("ul", h.for("big", one, bigMeter.row));
patch(bigHost, bigTree, shifted, dom);
bigTree = shifted;
const oneCalls = bigMeter.total() - start;

assert.equal(idleCalls, 0);
assert.equal(writes, 0);
assert.equal(oneCalls, 1);
assert.equal(bigMeter.calls.get(250), 2);
assert.equal(bigHost.querySelectorAll("li").length, 500);
assert.equal(bigHost.querySelectorAll("li")[250].textContent, "post 250!");
assert.equal(bigHost.querySelectorAll("li")[499].textContent, "post 499");

const plain = posts(3);
const plainMeter = measured(h);
const first = h.for(plain, plainMeter.row);
const second = h.for(plain, plainMeter.row);
assert.equal(plainMeter.total(), 6);
assert.equal(plainMeter.calls.get(0), 2);
assert.notEqual(first.rows[0].tree, second.rows[0].tree);

let mountCalls = 0;

const Feed = define({
  name: "Feed",
  init: ($) => $.set({ posts: posts(3) }),
  update: ($, message) => {
    switch (message.tag) {
      case "Edit":
        return $.set({
          ...$.model,
          posts: $.model.posts.map((post) =>
            post.id === 1 ? { ...post, title: `${post.title}!` } : post,
          ),
        });
      case "Append":
        return $.set({
          ...$.model,
          posts: [...$.model.posts, { id: 3, title: "post 3" }],
        });
      default:
        return $.model;
    }
  },
  view: (h, model) =>
    h.el(
      "ul",
      h.for("feed", model.posts, (post) => {
        mountCalls += 1;
        return h.el("li", post.title);
      }),
    ),
}).make();

const mountedHost = document.createElement("section");
document.body.appendChild(mountedHost);
const app = mount(Feed, {}, mountedHost);
assert.equal(mountCalls, 3);
const mounted = [...mountedHost.querySelectorAll("li")];

app.dispatch({ tag: "Edit" });
assert.equal(mountCalls, 4);
assert.equal(mountedHost.querySelectorAll("li")[0], mounted[0]);
assert.equal(mountedHost.querySelectorAll("li")[2], mounted[2]);
assert.equal(mountedHost.querySelectorAll("li")[1].textContent, "post 1!");

app.dispatch({ tag: "Append" });
assert.equal(mountCalls, 5);
assert.equal(mountedHost.querySelectorAll("li").length, 4);
assert.equal(mountedHost.querySelectorAll("li")[0], mounted[0]);
assert.equal(mountedHost.querySelectorAll("li")[3].textContent, "post 3");

const server = renderServer(Feed, {});
assert.equal(mountCalls, 8);
assert.match(server.html, /post 2/);

const otherHost = document.createElement("section");
document.body.appendChild(otherHost);
mount(Feed, {}, otherHost);
assert.equal(mountCalls, 11);

console.log(
  `memo: keyed rows — 500 rows: ${idleCalls} row calls and ${writes} DOM moves for an unchanged message, ${oneCalls} row call for one changed item; unkeyed ${plainMeter.total()} for two runs of 3; a server render and a second mount each built all 3`,
);
