// The Home screen's model on its own (happy-dom for the window a tab switch scrolls): the two feeds,
// their paging and scroll, the request tokens, the failed first page and its retry, and a reveal.
//   node --conditions=browser test/home-tea.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { Window } from "happy-dom";

const window = new Window();
window.scrollTo = () => {};
globalThis.window = window;

const fixture = (name) =>
  JSON.parse(readFileSync(`${import.meta.dirname}/fixtures/${name}.json`, "utf8"));
const discover1 = fixture("home-discover-1");
const discover2 = fixture("home-discover-2");
const science1 = fixture("home-science-1");

const json = (body) =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

const requests = [];
let news = () => new Response("nope", { status: 500 });

const respond = (url) => {
  const u = new URL(url);
  const { feed, cursor } = Object.fromEntries(u.searchParams);
  requests.push({ feed, cursor });
  if (feed.endsWith("/whats-hot")) {
    if (!cursor) return json(discover1);
    assert.equal(cursor, discover1.cursor, "the second page is asked with the first's cursor");
    return json(discover2);
  }
  if (feed.endsWith("/for-science")) return json(science1);
  if (feed.endsWith("/verified-news")) return news();
  return assert.fail(`unexpected feed ${feed}`);
};

globalThis.fetch = (url) => Promise.resolve(respond(url));

const { applyUpdate, initOf } = await import("@cssints/tea");
const api = await import("../src/api.ts");
const { init, update } = await import("../src/home/model.ts");

const Home = { name: "Home", init, update, view: () => ({ k: "text", value: "" }) };
const props = { sentinel: { look: () => {}, dispose: () => {} } };
const cleanups = [];

const shown = (page) => page.feed.filter((i) => api.postVerdict(i.post) !== "hide").length;

async function run(model, commands) {
  let next = model;
  for (const command of commands) {
    const replies = [];
    const received = Promise.withResolvers();
    const cleanup = command((reply) => {
      replies.push(reply);
      received.resolve();
    });
    if (cleanup === undefined) continue;
    cleanups.push(cleanup);
    await received.promise;
    for (const reply of replies) next = await dispatch(next, reply);
  }
  return next;
}

async function dispatch(model, message) {
  const step = applyUpdate(Home, props, model, message);
  let next = step.model;
  for (const event of step.events) next = await dispatch(next, event);
  return run(next, step.commands);
}

const boot = async () => {
  const { model, commands } = initOf(Home, props);
  return run(model, commands);
};

// ---- the first page --------------------------------------------------------------------------
let state = await boot();
assert.equal(state.active, 0);
assert.deepEqual(state.opened, [0]);
assert.equal(state.panels[0].status.status, "ready");
assert.equal(state.panels[0].status.data.length, shown(discover1));
assert.equal(state.panels[0].cursor, discover1.cursor);
assert.equal(requests.length, 1);

// ---- tabs: their own pages and their own scroll ----------------------------------------------
const discover = state.panels[0];
state = await dispatch(state, { type: "select", index: 1, scrollY: 1200 });
assert.equal(state.active, 1);
assert.deepEqual(state.opened, [0, 1]);
assert.equal(state.scroll[0], 1200, "Discover was left at 1200");
assert.equal(state.scroll[1], 0);
assert.equal(state.panels[0], discover, "the tab that was left keeps its pages");
assert.equal(state.panels[1].status.data.length, shown(science1));

const asked = requests.length;
state = await dispatch(state, { type: "select", index: 0, scrollY: 340 });
assert.equal(state.active, 0);
assert.equal(state.scroll[1], 340, "Science was left at 340");
assert.equal(requests.length, asked, "a tab with its pages asks for nothing again");

// ---- the next page: appended, the cursor moves -----------------------------------------------
const first = state.panels[0].status.data.length;
state = await dispatch(state, { type: "more", index: 0 });
const uris = state.panels[0].status.data.map((i) => i.post.uri);
assert.equal(uris.length, first + shown(discover2));
assert.equal(new Set(uris).size, uris.length, "no post twice");
assert.equal(state.panels[0].cursor, discover2.cursor);
assert.equal(requests.at(-1).cursor, discover1.cursor);

// ---- a stale reply is dropped ----------------------------------------------------------------
const kept = state.panels[0];
let stale = await dispatch(state, {
  type: "first",
  index: 0,
  request: kept.request + 4,
  page: { items: [], cursor: "stale" },
});
assert.equal(stale.panels[0], kept, "a first page from another request is dropped");
stale = await dispatch(state, {
  type: "moreDone",
  index: 0,
  request: kept.request,
  from: "stale",
  page: { items: [], cursor: "stale" },
});
assert.equal(stale.panels[0], kept, "a next page from another cursor is dropped");

// ---- a failed first page and its retry -------------------------------------------------------
state = await dispatch(state, { type: "select", index: 2, scrollY: 0 });
assert.equal(state.active, 2);
assert.equal(state.panels[2].status.status, "failed");
assert.equal(state.panels[2].status.error.status, 500);
const failedRequest = state.panels[2].request;

news = () => json(science1);
state = await dispatch(state, { type: "retry", index: 2 });
assert.equal(state.panels[2].request, failedRequest + 1, "retry starts a new request");
assert.equal(state.panels[2].status.status, "ready");
assert.equal(state.panels[2].status.data.length, shown(science1));

// ---- a reveal flips that post, and only that row is replaced ---------------------------------
const before = state.panels[0].status.data;
const uri = before[0].post.uri;
state = await dispatch(state, { type: "reveal", uri });
assert.ok(state.revealed.has(uri));
assert.notEqual(state.panels[0].status.data[0], before[0], "the row is replaced");
assert.equal(state.panels[0].status.data[1], before[1], "the other rows are kept");
assert.equal(state.panels[0].status.data.length, before.length);

for (const cleanup of cleanups) if (cleanup) cleanup();
console.log("home tea: tabs, pages, scroll, request tokens, retry and reveal ok");
process.exit(0);
