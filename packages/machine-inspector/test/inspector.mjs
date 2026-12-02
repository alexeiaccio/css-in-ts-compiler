import assert from "node:assert/strict";

import { defineMachine } from "@cssints/machine";

import { diagram, inspect, transitionsOf } from "../src/index.ts";

const fetcher = defineMachine({
  start: "idle",
  initial: { attempts: 0 },
  states: {
    idle: { on: { FETCH: "loading" } },
    loading: { on: { RESOLVE: "loaded", REJECT: "error" } },
    loaded: { on: { FETCH: [{ target: "loading", guard: (context) => context.attempts > 0 }] } },
    error: { on: { RETRY: "loading" }, after: { 5000: "idle" } },
  },
});

const transitions = transitionsOf(fetcher);
assert.deepEqual(
  transitions.map((one) => one.from + ":" + one.event + ">" + one.to),
  [
    "idle:FETCH>loading",
    "loading:RESOLVE>loaded",
    "loading:REJECT>error",
    "loaded:FETCH>loading",
    "error:RETRY>loading",
    "error:5000>idle",
  ],
);
assert.equal(transitions[3].guarded, true);
assert.equal(transitions.at(-1).kind, "after");

const drawn = diagram(fetcher);
assert.deepEqual(
  drawn.nodes.map((node) => node.id),
  ["idle", "loading", "loaded", "error"],
);
assert.deepEqual(
  drawn.nodes.map((node) => node.layer),
  [0, 1, 2, 2],
);
assert.equal(new Set(drawn.nodes.map((node) => node.x)).size, 3);
assert.deepEqual(
  drawn.nodes.map((node) => node.width),
  [144, 144, 144, 144],
);
assert.deepEqual(
  drawn.nodes.map((node) => node.events),
  [["FETCH"], ["RESOLVE", "REJECT"], ["FETCH"], ["RETRY"]],
);

assert.deepEqual(drawn.edges.map((edge) => edge.id).sort(), [
  "idle>error",
  "idle>loading",
  "loading>error",
  "loading>loaded",
]);
const bundled = drawn.edges.find((edge) => edge.id === "loading>loaded");
assert.deepEqual(bundled.events, ["RESOLVE", "FETCH"]);
assert.deepEqual(
  bundled.transitions.map((one) => one.from + ">" + one.to),
  ["loading>loaded", "loaded>loading"],
);
const timer = drawn.edges.find((edge) => edge.id === "idle>error");
assert.deepEqual(timer.events, ["5000"]);
assert.equal(timer.transitions[0].from, "error");
assert.equal(timer.transitions[0].to, "idle");
for (const edge of drawn.edges) {
  assert.ok(edge.points.length >= 2);
  const first = edge.points[0];
  const last = edge.points.at(-1);
  assert.ok(first.x !== last.x || first.y !== last.y);
}

const inspector = inspect(fetcher);
assert.equal(inspector.frame().current, "idle");
assert.deepEqual(inspector.frame().canSend, ["FETCH"]);
assert.deepEqual(inspector.frame().log, []);

const seen = [];
const off = inspector.subscribe((frame) => seen.push(frame.current));
inspector.send("FETCH");
assert.deepEqual(seen, ["loading"]);
const afterFetch = inspector.frame();
assert.equal(afterFetch.current, "loading");
assert.deepEqual(afterFetch.canSend.sort(), ["REJECT", "RESOLVE"]);
assert.equal(afterFetch.last.event, "FETCH");
assert.equal(afterFetch.last.from, "idle");
assert.equal(afterFetch.last.to, "loading");
assert.equal(afterFetch.last.taken, true);
off();

inspector.send("RESOLVE");
inspector.send("FETCH");
const guarded = inspector.frame();
assert.equal(guarded.current, "loaded");
assert.equal(guarded.last.taken, false);
assert.equal(guarded.log.length, 3);

console.log(
  "machine-inspector: the graph, the bundled events and the live state are what the test says",
);
