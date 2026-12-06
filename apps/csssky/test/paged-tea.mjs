import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const fixture = (name) =>
  JSON.parse(readFileSync(`${import.meta.dirname}/fixtures/${name}.json`, "utf8"));
const discover1 = fixture("home-discover-1");
const discover2 = fixture("home-discover-2");
const science1 = fixture("home-science-1");

const json = (body) =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

const requests = [];
let scienceNext = () => new Response("nope", { status: 500 });

const respond = (url) => {
  const u = new URL(url);
  const { feed, cursor } = Object.fromEntries(u.searchParams);
  if (feed.endsWith("/whats-hot")) {
    if (!cursor) return json(discover1);
    assert.equal(cursor, discover1.cursor, "the second page is asked with the first's cursor");
    return json(discover2);
  }
  if (feed.endsWith("/for-science")) return cursor ? scienceNext() : json(science1);
  return assert.fail(`unexpected feed ${feed}`);
};

globalThis.fetch = (url, init) => {
  requests.push({ url, signal: init?.signal });
  return Promise.resolve(respond(url));
};

const { applyUpdate, define, failed, initOf, loading, paged, query, ready } =
  await import("@cssints/tea");
const api = await import("../src/api.ts");
const { FEEDS } = await import("../src/home/feeds.ts");

const shown = (page) => page.feed.filter((i) => api.postVerdict(i.post) !== "hide").length;

const first = (model, uri) => {
  const current = model.panels[uri] ?? paged();
  const request = current.request + 1;
  const panel = { ...current, request, status: loading(), more: "idle", cursor: undefined };
  return {
    model: { ...model, panels: { ...model.panels, [uri]: panel } },
    command: query(request, (signal) => api.homeScreen(undefined, uri, signal), {
      ok: (request, page) => ({ type: "firstDone", uri, request, page }),
      fail: (request, error) => ({ type: "firstFailed", uri, request, error }),
    }),
  };
};

const more = (model, uri) => {
  const panel = model.panels[uri];
  const from = panel.cursor;
  return {
    model: { ...model, panels: { ...model.panels, [uri]: { ...panel, more: "loading" } } },
    command: query(panel.request, (signal) => api.homeScreen(from, uri, signal), {
      ok: (request, page) => ({ type: "moreDone", uri, request, from, page }),
      fail: (request, error) => ({ type: "moreFailed", uri, request, from, error }),
    }),
  };
};

const Screen = define({
  name: "Home",
  init: ($) => {
    const uri = FEEDS[0].uri;
    const model = { active: 0, panels: { [uri]: paged() } };
    const load = first(model, uri);
    return $.set(load.model).run(load.command);
  },
  update: ($, message) => {
    const uri = message.uri;
    const panel = uri === undefined ? undefined : $.model.panels[uri];
    switch (message.type) {
      case "select": {
        const next = FEEDS[message.index].uri;
        const model = { ...$.model, active: message.index };
        if (model.panels[next] !== undefined) return $.set(model);
        const load = first(model, next);
        return $.set(load.model).run(load.command);
      }
      case "firstDone": {
        if (panel === undefined || message.request !== panel.request) return $.model;
        const next = {
          ...panel,
          status: ready(message.page.items),
          cursor: message.page.cursor,
        };
        return $.set({ ...$.model, panels: { ...$.model.panels, [uri]: next } });
      }
      case "firstFailed": {
        if (panel === undefined || message.request !== panel.request) return $.model;
        const next = { ...panel, status: failed(message.error) };
        return $.set({ ...$.model, panels: { ...$.model.panels, [uri]: next } });
      }
      case "more": {
        if (panel === undefined || panel.cursor === undefined || panel.more === "loading") {
          return $.model;
        }
        const load = more($.model, uri);
        return $.set(load.model).run(load.command);
      }
      case "moreDone": {
        if (
          panel === undefined ||
          message.request !== panel.request ||
          message.from !== panel.cursor
        ) {
          return $.model;
        }
        const items = panel.status.status === "ready" ? panel.status.data : [];
        const next = {
          ...panel,
          status: ready([...items, ...message.page.items]),
          more: "idle",
          cursor: message.page.cursor,
        };
        return $.set({ ...$.model, panels: { ...$.model.panels, [uri]: next } });
      }
      case "moreFailed": {
        if (
          panel === undefined ||
          message.request !== panel.request ||
          message.from !== panel.cursor
        ) {
          return $.model;
        }
        const next = { ...panel, more: "failed" };
        return $.set({ ...$.model, panels: { ...$.model.panels, [uri]: next } });
      }
      default:
        return $.model;
    }
  },
  view: (h) => h.el("div"),
}).make();

const cleanups = [];

async function run(model, commands) {
  let next = model;
  for (const command of commands) {
    const replies = [];
    const received = Promise.withResolvers();
    cleanups.push(
      command((reply) => {
        replies.push(reply);
        received.resolve();
      }),
    );
    await received.promise;
    for (const reply of replies) next = await dispatch(next, reply);
  }
  return next;
}

async function dispatch(model, message) {
  const step = applyUpdate(Screen, {}, model, message);
  let next = step.model;
  for (const event of step.events) next = await dispatch(next, event);
  return run(next, step.commands);
}

const boot = async () => {
  const { model, commands } = initOf(Screen, {});
  return run(model, commands);
};

const discover = FEEDS[0].uri;
const science = FEEDS[1].uri;

let state = await boot();
assert.equal(state.active, 0);
assert.equal(state.panels[discover].status.status, "ready");
assert.equal(state.panels[discover].status.data.length, shown(discover1));
assert.equal(state.panels[discover].cursor, discover1.cursor);
assert.equal(requests.length, 1);
assert.ok(requests[0].signal instanceof AbortSignal, "the loader gets an AbortSignal");

state = await dispatch(state, { type: "select", index: 1 });
assert.equal(state.active, 1);
assert.equal(state.panels[science].status.status, "ready");
assert.equal(state.panels[science].status.data.length, shown(science1));
assert.equal(state.panels[discover].status.data.length, shown(discover1));

const beforeSwitchBack = requests.length;
state = await dispatch(state, { type: "select", index: 0 });
assert.equal(requests.length, beforeSwitchBack, "a tab that has its pages does not load again");

state = await dispatch(state, { type: "more", uri: discover });
const uris = state.panels[discover].status.data.map((i) => i.post.uri);
assert.equal(uris.length, shown(discover1) + shown(discover2));
assert.equal(new Set(uris).size, uris.length);
assert.equal(state.panels[discover].cursor, discover2.cursor);

const kept = state.panels[discover];
state = await dispatch(state, {
  type: "moreDone",
  uri: discover,
  request: kept.request,
  from: discover1.cursor,
  page: { items: [], cursor: "stale" },
});
assert.equal(
  state.panels[discover],
  kept,
  "a reply from the cursor before the last page is dropped",
);
assert.equal(state.panels[discover].cursor, discover2.cursor);

state = await dispatch(state, { type: "select", index: 1 });
state = await dispatch(state, { type: "more", uri: science });
assert.equal(state.panels[science].more, "failed");
assert.equal(state.panels[science].cursor, science1.cursor);

scienceNext = () => json({ feed: science1.feed.slice(0, 2), cursor: undefined });
state = await dispatch(state, { type: "more", uri: science });
assert.equal(state.panels[science].more, "idle");
assert.equal(
  state.panels[science].status.data.length,
  shown(science1) + shown({ feed: science1.feed.slice(0, 2) }),
);
assert.equal(state.panels[science].cursor, undefined);

for (const cleanup of cleanups) if (cleanup) cleanup();

console.log("paged tea: tabs, append, retry, stale cursor");
