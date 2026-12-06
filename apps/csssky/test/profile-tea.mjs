// The profile screen as a tea component, on the recorded responses and under happy-dom: the header's remote and its
// retry, a tab switch starting its own first page, an append, a reply from an earlier request dropped, and a reveal
// redrawing its row. The app's own build bundles the module first, so the classes the tree writes are the client's.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

const fixture = (name) =>
  JSON.parse(readFileSync(join(import.meta.dirname, `fixtures/${name}.json`), "utf8"));
const head = fixture("profile-head");
const pages = {
  posts_no_replies: fixture("profile-posts"),
  posts_with_replies: fixture("profile-replies"),
  posts_with_media: fixture("profile-media"),
};
const second = { feed: [], cursor: undefined };

const requests = [];
let answer = {
  actor: () => ({ body: head }),
  feed: (params) => ({ body: params.cursor ? second : pages[params.filter] }),
};
globalThis.fetch = (url) => {
  const u = new URL(url);
  const method = u.pathname.replace("/xrpc/", "");
  const params = Object.fromEntries(u.searchParams);
  requests.push({ method, params });
  const { status = 200, body } =
    answer[method === "app.bsky.actor.getProfile" ? "actor" : "feed"](params);
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
};

const root = `${import.meta.dirname}/..`;
const out = await build({
  root,
  logLevel: "warn",
  build: {
    write: false,
    minify: false,
    lib: { entry: join(root, "src/profile/view.ts"), formats: ["es"], fileName: "profile" },
  },
});
const code = [out]
  .flat()
  .flatMap((o) => o.output ?? [])
  .find((c) => c.type === "chunk").code;
const dir = mkdtempSync(join(tmpdir(), "csssky-profile-"));
writeFileSync(join(dir, "view.mjs"), code);

const { applyUpdate, initOf, mount } = await import("@cssints/tea");
const api = await import("../src/api.ts");
const { failure } = await import("../src/profile/model.ts");
const { ProfileScreen, titleOf } = await import(pathToFileURL(join(dir, "view.mjs")).href);

const props = { handle: "bsky.app" };
const visible = (page) => page.feed.filter((i) => api.postVerdict(i.post) !== "hide");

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
  const step = applyUpdate(ProfileScreen, props, model, message);
  let next = step.model;
  for (const event of step.events) next = await dispatch(next, event);
  return run(next, step.commands);
}
const boot = async () => {
  const { model, commands } = initOf(ProfileScreen, props);
  return run(model, commands);
};

// ---- the header and the first page ------------------------------------------------------------
let state = await boot();
assert.equal(state.head.status, "ready");
assert.equal(state.head.data.profile.handle, "bsky.app");
assert.equal(titleOf(state, props), "Bluesky (@bsky.app)");
assert.deepEqual(
  requests.map((r) => r.method),
  ["app.bsky.actor.getProfile", "app.bsky.feed.getAuthorFeed"],
);
assert.equal(requests[0].params.actor, "bsky.app");
assert.equal(requests[1].params.filter, "posts_no_replies");
assert.equal(requests[1].params.includePins, "true");
assert.equal(state.feed.status.status, "ready");
assert.equal(state.feed.status.data.length, visible(pages.posts_no_replies).length);
assert.equal(state.feed.cursor, pages.posts_no_replies.cursor);
const postsState = state;

// ---- the tab switch asks for its own filter ---------------------------------------------------
const asked = requests.length;
state = await dispatch(state, { type: "tab", tab: "replies" });
assert.equal(state.tab, "replies");
assert.equal(state.feed.request, postsState.feed.request + 1, "a new request token");
assert.equal(requests.length, asked + 1);
assert.equal(requests.at(-1).params.filter, "posts_with_replies");
assert.equal(requests.at(-1).params.includePins, "false", "the pin is on Posts only");
assert.equal(state.feed.status.data.length, visible(pages.posts_with_replies).length);
state = await dispatch(state, { type: "tab", tab: "replies" });
assert.equal(requests.length, asked + 1, "the open tab does not ask again");

// ---- a stale reply is dropped ------------------------------------------------------------------
const staleFirst = await dispatch(state, {
  type: "firstDone",
  request: state.feed.request - 1,
  page: { items: [], cursor: "stale" },
});
assert.equal(staleFirst, state, "a first page from an earlier request is dropped");
const staleMore = await dispatch(state, {
  type: "moreDone",
  request: state.feed.request,
  from: "stale",
  page: { items: [], cursor: undefined },
});
assert.equal(staleMore, state, "a page from an earlier cursor is dropped");

// ---- an append ---------------------------------------------------------------------------------
second.feed = visible(pages.posts_with_replies).slice(0, 2);
second.cursor = undefined;
const before = state.feed.status.data.length;
state = await dispatch(state, { type: "more" });
assert.equal(requests.at(-1).params.cursor, pages.posts_with_replies.cursor);
assert.equal(state.feed.status.data.length, before + second.feed.length);
assert.equal(state.feed.cursor, undefined);
assert.equal(state.feed.more, "idle");

// ---- the header fails, and its retry asks again -------------------------------------------------
answer.actor = () => ({ status: 500, body: { error: "InternalServerError", message: "boom" } });
const feedRequest = state.feed.request;
state = await dispatch(state, { type: "retryHead" });
assert.equal(state.head.status, "failed");
assert.equal(failure(state.head.error), "failed");
assert.equal(titleOf(state, props), "Could not load the profile");
assert.equal(state.feed.request, feedRequest + 1, "the retry restarts the list too");
assert.equal(state.feed.status.status, "ready");
answer.actor = () => ({ body: head });
state = await dispatch(state, { type: "retryHead" });
assert.equal(state.head.status, "ready");
assert.equal(titleOf(state, props), "Bluesky (@bsky.app)");

// ---- the feed fails, and its retry asks again ---------------------------------------------------
answer.feed = () => ({ status: 500, body: { error: "InternalServerError", message: "boom" } });
const again = state.feed.request;
state = await dispatch(state, { type: "retryFeed" });
assert.equal(state.feed.status.status, "failed");
assert.equal(state.feed.request, again + 1);
answer.feed = (params) => ({ body: params.cursor ? second : pages[params.filter] });
state = await dispatch(state, { type: "retryFeed" });
assert.equal(state.feed.status.status, "ready");

// ---- a reveal is the model's set -----------------------------------------------------------------
const uri = state.feed.status.data[0].post.uri;
state = await dispatch(state, { type: "reveal", uri });
assert.deepEqual([...state.revealed], [uri]);

// ---- the view: the header, the tabs, the rows ------------------------------------------------------
const container = document.createElement("section");
document.body.appendChild(container);
const screen = mount(ProfileScreen, props, container, { model: postsState });

const header = container.querySelector("header");
assert.ok(header, "the profile header");
assert.equal(header.querySelector("h2").textContent, "Bluesky");
assert.match(header.textContent, /@bsky\.app/);
assert.match(header.textContent, /35M followers/);
assert.match(header.textContent, /15 following/);
assert.match(header.textContent, /865 posts/);
assert.match(header.textContent, /official Bluesky account/);
assert.equal(header.querySelectorAll("[data-profile-avatar]").length, 1);

const tabs = [...container.querySelectorAll('[role="tab"]')];
assert.deepEqual(
  tabs.map((t) => t.textContent),
  ["Posts", "Replies", "Media"],
);
assert.equal(tabs[0].getAttribute("aria-selected"), "true");
assert.equal(tabs[1].getAttribute("aria-selected"), "false");

const articles = [...container.querySelectorAll("article")];
assert.equal(articles.length, visible(pages.posts_no_replies).length);
assert.equal(articles[0].parentElement.firstElementChild.textContent, "Pinned");
assert.equal(
  container.querySelector("[data-after]").getAttribute("data-after"),
  pages.posts_no_replies.cursor,
);
screen.dispose();

// ---- a warned post: the reveal redraws its row ----------------------------------------------------
const base = visible(pages.posts_no_replies)[0];
const warned = {
  ...base,
  post: {
    ...base.post,
    labels: [{ src: api.BSKY_MOD, uri: base.post.uri, val: "!warn", cts: "" }],
  },
};
const warnedState = {
  ...postsState,
  feed: { ...postsState.feed, status: { status: "ready", data: [warned] } },
};
const warnedHost = document.createElement("section");
document.body.appendChild(warnedHost);
const covered = mount(ProfileScreen, props, warnedHost, { model: warnedState });
assert.ok(warnedHost.querySelector("[inert]"), "a warned post is inert");
const button = warnedHost.querySelector("article button");
assert.equal(button.textContent, "Show anyway");
button.dispatchEvent(new window.Event("click"));
assert.deepEqual([...covered.model().revealed], [warned.post.uri]);
assert.equal(warnedHost.querySelector("[inert]"), null, "the reveal redraws the row");
assert.equal(warnedHost.querySelector("article button"), null);
covered.dispose();

// ---- the header's failure is a state with a retry -------------------------------------------------
const failedHost = document.createElement("section");
document.body.appendChild(failedHost);
const failedState = { ...postsState, head: { status: "failed", error: new Error("boom") } };
const failed = mount(ProfileScreen, props, failedHost, { model: failedState });
const failedView = failedHost.querySelector("[data-state=failed]");
assert.ok(failedView);
assert.equal(failedView.querySelector("h2").textContent, "Could not load the profile");
assert.equal(failedView.querySelector("p").textContent, "Error: boom");
assert.equal(failedView.querySelector("button").textContent, "Try again");
assert.equal(failedHost.querySelectorAll("article").length, 0);
failed.dispose();

for (const cleanup of cleanups) if (cleanup) cleanup();
rmSync(dir, { recursive: true, force: true });

console.log("profile tea: header, tab request, append, stale reply, retries and the reveal");
process.exit(0);
