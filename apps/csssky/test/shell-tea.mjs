// The app frame's model on its own, under happy-dom: the router's messages with the offset they carry, the feed and the
// detail pane side by side at the rail's width and one column below it, the scroll of each route put back on the way home,
// and the item the open page marks.
//   node --conditions=browser test/shell-tea.mjs
import assert from "node:assert/strict";

import { Window } from "happy-dom";

const window = new Window();
const frames = [];
const scrolls = [];
window.requestAnimationFrame = (fn) => frames.push(fn);
window.scrollTo = (x, y) => scrolls.push([x, y]);
globalThis.window = window;
globalThis.document = window.document;
globalThis.requestAnimationFrame = (fn) => frames.push(fn);

const { applyUpdate, initOf } = await import("@cssints/tea");
const { detailLook, feedLook, init, isCurrent, isThread, master, update } =
  await import("../src/shell/model.ts");

const Frame = { name: "Frame", init, update, view: () => ({ k: "text", value: "" }) };
const props = { path: "/" };
const thread = "/profile/someone.test/post/3focus";

const main = document.createElement("main");
const feed = document.createElement("div");
feed.setAttribute("data-pane", "feed");
main.appendChild(feed);
document.body.appendChild(main);

const cleanups = [];
const dispatch = (model, message) => {
  const step = applyUpdate(Frame, props, model, message);
  for (const command of step.commands) {
    const cleanup = command(() => {});
    if (cleanup !== undefined) cleanups.push(cleanup);
  }
  return step.model;
};
const flush = () => frames.splice(0).forEach((fn) => fn());

// ---- the frame arrives as one column with the feed in it -------------------------------------
const boot = initOf(Frame, props);
let state = boot.model;
for (const command of boot.commands) {
  const cleanup = command(() => {});
  if (cleanup !== undefined) cleanups.push(cleanup);
}
assert.equal(isThread("/"), false);
assert.equal(isThread(thread), true);
assert.equal(state.path, "/");
assert.equal(state.split, false);
assert.equal(feedLook(state), "column");
assert.equal(detailLook(state), "gone", "the feed owns the column");
assert.equal(master(state), true, "the feed is mounted");
assert.equal(isCurrent(state, "/"), true, "the open page is marked");
assert.equal(isCurrent(state, "/settings"), false);

// ---- the rail's media query, as a message ---------------------------------------------------
state = dispatch(state, { type: "wide", wide: true });
assert.equal(state.wide, true);

// ---- opening a thread: the split happens before the URL moves --------------------------------
state = dispatch(state, {
  type: "leave",
  to: thread,
  windowScroll: 1200,
  feedScroll: 0,
});
assert.equal(state.split, true, "the panes exist before the route renders");
assert.equal(feedLook(state), "column", "the feed still owns the column until the route lands");
assert.equal(detailLook(state), "split", "the thread has a pane to mount into");
assert.equal(state.scroll["/"], 1200, "the feed's window offset was taken");
assert.equal(state.left, false);

state = dispatch(state, { type: "route", path: thread });
assert.equal(state.path, thread);
assert.equal(state.split, true);
assert.equal(feedLook(state), "split");
assert.equal(detailLook(state), "split");
assert.equal(master(state), true, "the feed stays mounted beside the thread");
assert.equal(feed.scrollTop, 1200, "the feed's pane picks up where the window left it");
assert.equal(isCurrent(state, "/"), false, "a thread marks no navigation item");

// ---- back to the feed: the offset once the column is whole again -----------------------------
state = dispatch(state, { type: "leave", to: "/", windowScroll: 0, feedScroll: 1200 });
assert.equal(state.scroll[thread], 1200, "the thread's route kept the feed's pane offset");
assert.equal(state.left, true);

state = dispatch(state, { type: "route", path: "/" });
assert.equal(state.split, false, "one column again");
assert.equal(feedLook(state), "column");
assert.equal(detailLook(state), "gone");
assert.equal(state.left, false);
assert.equal(document.title, "Home · sky", "the feed is not re-rendered: the frame sets its title");
assert.deepEqual(scrolls, [], "the window waits for the column");
flush();
assert.deepEqual(scrolls.at(-1), [0, 1200], "and then goes where the feed was left");

// ---- a thread opened from anywhere but the feed replaces the column -------------------------
state = dispatch(state, { type: "leave", to: "/profile/someone.test", windowScroll: 1200 });
flush();
assert.equal(state.split, false, "a profile is not a split");
state = dispatch(state, { type: "route", path: "/profile/someone.test" });
assert.equal(feedLook(state), "gone", "the feed leaves the page");
assert.equal(detailLook(state), "column");
assert.equal(master(state), false);
const scrollsBefore = scrolls.length;
state = dispatch(state, { type: "leave", to: thread, windowScroll: 400, feedScroll: 0 });
state = dispatch(state, { type: "route", path: thread });
assert.equal(state.split, false, "a thread from a profile takes the column");
assert.equal(feedLook(state), "gone");
assert.equal(detailLook(state), "column");
assert.equal(scrolls.length, scrollsBefore, "and nothing of the feed is touched");

// ---- the same location twice changes nothing -------------------------------------------------
assert.equal(dispatch(state, { type: "route", path: thread }), state);

// ---- below the rail's width the feed is not mounted, even beside a thread --------------------
state = dispatch(state, { type: "wide", wide: false });
state = dispatch(state, { type: "route", path: "/" });
state = dispatch(state, { type: "leave", to: thread, windowScroll: 0, feedScroll: 0 });
state = dispatch(state, { type: "route", path: thread });
assert.equal(state.split, true, "the panes are still marked");
assert.equal(master(state), false, "but the feed's DOM is not built");

// ---- a thread by its URL is split on the way in ---------------------------------------------
const linked = initOf(Frame, { path: thread });
assert.equal(linked.model.split, true);
assert.equal(detailLook(linked.model), "split");
assert.equal(feedLook(linked.model), "split");

for (const cleanup of cleanups) cleanup();
console.log("shell tea: the split, the panes, the offsets and the marked item ok");
process.exit(0);
