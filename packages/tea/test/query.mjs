import assert from "node:assert/strict";

import { Window } from "happy-dom";

const window = new Window();
globalThis.window = window;
globalThis.document = window.document;

const { define, failed, idle, loading, mount, paged, query, ready } =
  await import("../src/index.ts");

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

const deferred = () => Promise.withResolvers();

assert.deepEqual(paged(), {
  request: 0,
  status: { status: "idle" },
  more: "idle",
  cursor: undefined,
});

const Latest = define({
  name: "Latest",
  init: () => ({ request: 0, remote: idle() }),
  update: ($, message) => {
    switch (message.type) {
      case "load": {
        const request = $.model.request + 1;
        return $.set({ ...$.model, request, remote: loading() }).run(
          query(request, () => message.promise, {
            ok: (request, data) => ({ type: "ok", request, data }),
            fail: (request, error) => ({ type: "fail", request, error }),
          }),
        );
      }
      case "ok":
        if (message.request !== $.model.request) return $.model;
        return $.set({ ...$.model, remote: ready(message.data) });
      case "fail":
        if (message.request !== $.model.request) return $.model;
        return $.set({ ...$.model, remote: failed(message.error) });
      default:
        return $.model;
    }
  },
  view: (h, model) => h.el("div", model.remote.status),
}).make();

const latest = mount(Latest, {}, document.createElement("div"));
const first = deferred();
const second = deferred();
latest.dispatch({ type: "load", promise: first.promise });
latest.dispatch({ type: "load", promise: second.promise });
assert.equal(latest.model().request, 2);
second.resolve("second");
await settle();
assert.deepEqual(latest.model().remote, { status: "ready", data: "second" });
first.resolve("first");
await settle();
assert.deepEqual(latest.model().remote, { status: "ready", data: "second" });

let signal;
let landed = 0;
const pending = deferred();

const Disposable = define({
  name: "Disposable",
  init: () => ({ remote: idle() }),
  update: ($, message) => {
    if (message.type === "load") {
      return $.set({ ...$.model, remote: loading() }).run(
        query(
          1,
          (abortSignal) => {
            signal = abortSignal;
            return pending.promise;
          },
          {
            ok: () => ({ type: "ok" }),
            fail: () => ({ type: "fail" }),
          },
        ),
      );
    }
    landed += 1;
    return $.set({ ...$.model, remote: idle() });
  },
  view: (h, model) => h.el("div", model.remote.status),
}).make();

const disposable = mount(Disposable, {}, document.createElement("div"));
disposable.dispatch({ type: "load" });
await settle();
assert.ok(signal instanceof AbortSignal);
disposable.dispose();
assert.equal(signal.aborted, true);
pending.resolve("late");
await settle();
assert.equal(landed, 0);
assert.equal(disposable.log.length, 1);

const Retry = define({
  name: "Retry",
  init: () => ({ request: 0, remote: idle() }),
  update: ($, message) => {
    switch (message.type) {
      case "load": {
        const request = $.model.request + 1;
        return $.set({ ...$.model, request, remote: loading() }).run(
          query(request, () => message.promise, {
            ok: (request, data) => ({ type: "ok", request, data }),
            fail: (request, error) => ({ type: "fail", request, error }),
          }),
        );
      }
      case "ok":
        if (message.request !== $.model.request) return $.model;
        return $.set({ ...$.model, remote: ready(message.data) });
      case "fail":
        if (message.request !== $.model.request) return $.model;
        return $.set({ ...$.model, remote: failed(message.error) });
      default:
        return $.model;
    }
  },
  view: (h, model) => h.el("div", model.remote.status),
}).make();

const retry = mount(Retry, {}, document.createElement("div"));
retry.dispatch({ type: "load", promise: Promise.reject(new Error("boom")) });
await settle();
assert.equal(retry.model().remote.status, "failed");
assert.equal(retry.model().remote.error.message, "boom");
retry.dispatch({ type: "load", promise: Promise.resolve("again") });
assert.equal(retry.model().remote.status, "loading");
await settle();
assert.deepEqual(retry.model().remote, { status: "ready", data: "again" });

const pages = {
  first: { items: ["a1", "a2"], cursor: "c1" },
  c1: { items: ["b1"], cursor: "c2" },
  c2: { items: [], cursor: "c3" },
  c3: { items: ["d1"], cursor: undefined },
};
const load = (cursor) => Promise.resolve(pages[cursor ?? "first"]);

const moreCommand = (model, from) =>
  query(model.request, () => load(from), {
    ok: (request, page) => ({ type: "moreDone", request, from, page }),
    fail: (request, error) => ({ type: "moreFailed", request, from, error }),
  });

const PagedScreen = define({
  name: "Paged",
  init: ($) => {
    const model = { ...paged(), request: 1, status: loading() };
    return $.set(model).run(
      query(1, () => load(undefined), {
        ok: (request, page) => ({ type: "first", request, page }),
        fail: (request, error) => ({ type: "firstFailed", request, error }),
      }),
    );
  },
  update: ($, message) => {
    switch (message.type) {
      case "first":
        if (message.request !== $.model.request) return $.model;
        return $.set({
          ...$.model,
          status: ready(message.page.items),
          cursor: message.page.cursor,
        });
      case "firstFailed":
        if (message.request !== $.model.request) return $.model;
        return $.set({ ...$.model, status: failed(message.error) });
      case "more":
        if ($.model.cursor === undefined || $.model.more === "loading") return $.model;
        return $.set({ ...$.model, more: "loading" }).run(moreCommand($.model, $.model.cursor));
      case "moreDone": {
        if (message.request !== $.model.request || message.from !== $.model.cursor) {
          return $.model;
        }
        const items = $.model.status.status === "ready" ? $.model.status.data : [];
        const model = {
          ...$.model,
          status: ready([...items, ...message.page.items]),
          more: "idle",
          cursor: message.page.cursor,
        };
        const next = $.set(model);
        return message.page.items.length === 0 && message.page.cursor !== undefined
          ? next.run(moreCommand(model, model.cursor))
          : next;
      }
      case "moreFailed":
        if (message.request !== $.model.request || message.from !== $.model.cursor) {
          return $.model;
        }
        return $.set({ ...$.model, more: "failed" });
      default:
        return $.model;
    }
  },
  view: (h, model) => h.el("div", model.status.status),
}).make();

const paging = mount(PagedScreen, {}, document.createElement("div"));
await settle();
assert.deepEqual(paging.model().status, { status: "ready", data: ["a1", "a2"] });
assert.equal(paging.model().cursor, "c1");

paging.dispatch({ type: "more" });
assert.equal(paging.model().more, "loading");
await settle();
assert.deepEqual(paging.model().status.data, ["a1", "a2", "b1"]);
assert.equal(paging.model().cursor, "c2");

paging.dispatch({
  type: "moreDone",
  request: paging.model().request,
  from: "c1",
  page: { items: ["stale"], cursor: undefined },
});
assert.deepEqual(paging.model().status.data, ["a1", "a2", "b1"]);
assert.equal(paging.model().cursor, "c2");

paging.dispatch({ type: "more" });
await settle();
assert.deepEqual(paging.model().status.data, ["a1", "a2", "b1", "d1"]);
assert.equal(paging.model().cursor, undefined);

console.log("query: latest wins, dispose aborts, retry, paging, stale cursor, empty page");
