// The thread as a tea component under happy-dom, on the recorded threads: the parents and the replies cut at MAX_DEPTH,
// "show more" opening in place, a stale reply dropped, the not-found and tombstone states, a reveal, and a retry after a
// failure. The component's module imports cssints, so it is built by Vite first, as posts-tea.mjs does; the model's pure
// helpers (thread/model.ts) are imported as they are. fetch is stubbed: nothing here reaches the network.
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

const root = `${import.meta.dirname}/..`;
const out = await build({
  root,
  logLevel: "warn",
  build: {
    write: false,
    minify: false,
    lib: { entry: join(root, "src/thread/view.ts"), formats: ["es"], fileName: "thread" },
  },
});
const code = [out]
  .flat()
  .flatMap((o) => o.output ?? [])
  .find((c) => c.type === "chunk").code;
const dir = mkdtempSync(join(tmpdir(), "csssky-thread-"));
const file = join(dir, "thread.mjs");
writeFileSync(file, code);

const fixture = (name) =>
  JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", `${name}.json`), "utf8"));

let answer = () => assert.fail("unexpected request");
const requests = [];
globalThis.fetch = (url) => {
  requests.push(new URL(url));
  const { status = 200, body } = answer();
  return Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  );
};

const { applyUpdate, initOf, mount } = await import("@cssints/tea");
const { ThreadPanel } = await import(pathToFileURL(file).href);
const { branches, repliesOf, threadTitle } = await import("../src/thread/model.ts");
const api = await import("../src/api.ts");

const serve = (name) => {
  answer = () => ({ body: fixture(name) });
};
const propsOf = (name) => {
  const raw = fixture(name).thread;
  return { handle: "someone.bsky.social", rkey: raw.post.uri.split("/").pop() };
};

const cleanups = [];
// A query command answers once, asynchronously; its cleanup aborts the run.
const reply = async (command) => {
  const got = Promise.withResolvers();
  let message;
  cleanups.push(
    command((next) => {
      message = next;
      got.resolve();
    }),
  );
  await got.promise;
  return message;
};
// The load's own commands (the title and the scroll) run on the flush after the rows are drawn, and dispatch nothing.
const settle = (step) => {
  for (const command of step.commands)
    command((message) => assert.fail(`unexpected ${message.type}`));
  return step.model;
};
const load = async (props) => {
  const start = initOf(ThreadPanel, props);
  assert.equal(start.model.remote.status, "loading");
  const received = await reply(start.commands[0]);
  return settle(applyUpdate(ThreadPanel, props, start.model, received));
};

const rowsOf = (items) => items.reduce((sum, b) => sum + 1 + rowsOf(b.replies), 0);
const countIn = (pane) => pane.querySelectorAll("[data-row]").length;

// ---- a deep thread with parents ----------------------------------------------------------------
const deep = propsOf("thread-deep");
serve("thread-deep");
let model = await load(deep);
assert.equal(requests.length, 1);
assert.deepEqual(
  [requests[0].searchParams.get("depth"), requests[0].searchParams.get("parentHeight")],
  ["6", "20"],
  "the replies come six levels deep",
);
assert.equal(model.remote.status, "ready");
assert.equal(model.remote.data.parents.length, 2, "the parents of the focused post");
assert.equal(document.title, `${threadTitle(model.remote.data.root)} · sky`);

const pane = document.createElement("section");
document.body.appendChild(pane);
const instance = mount(ThreadPanel, deep, pane, { model });

const cutOf = (m) => branches(repliesOf(m.remote.data.root), 1, m.open);
const expected = (m) => 1 + m.remote.data.parents.length + rowsOf(cutOf(m));
assert.equal(countIn(pane), expected(model), "the parents, the post and its replies");
assert.equal(pane.querySelectorAll("[data-focus]").length, 1, "one focused post");
const focus = pane.querySelector("[data-focus]");
assert.equal(focus.querySelectorAll(":scope > article").length, 1, "the focused post is a card");
assert.equal(
  pane.querySelectorAll("[data-row]")[0].querySelectorAll(":scope > span[aria-hidden]").length,
  1,
  "a parent has a down-line",
);
assert.equal(pane.textContent.includes("Show "), true, "a deep branch is collapsed");

// ---- show more: in place, and the button goes ---------------------------------------------------
const button = [...pane.querySelectorAll("button")].find((b) =>
  /^Show \d+ more repl/.test(b.textContent),
);
const n = Number(/\d+/.exec(button.textContent)[0]);
const before = countIn(pane);
button.click();
assert.equal(instance.model().open.size, 1);
assert.equal(button.isConnected, false, "the button is gone");
assert.equal(countIn(pane), before + n, `the ${n} replies came in place`);
assert.equal(countIn(pane), expected(instance.model()), "the opened cut is the one drawn");
assert.equal(
  pane.textContent.includes("Post hidden"),
  true,
  "the recorded hidden reply is a tombstone",
);

// ---- a stale reply is dropped -------------------------------------------------------------------
const stale = applyUpdate(ThreadPanel, deep, instance.model(), {
  type: "loaded",
  request: instance.model().request - 1,
  data: { parents: [], root: { kind: "gone", why: "notFound", uri: "at://x" } },
});
assert.equal(stale.model, instance.model(), "an older request's reply changes nothing");

instance.dispose();
pane.remove();

// ---- a reveal ------------------------------------------------------------------------------------
{
  const raw = fixture("thread-deep");
  raw.thread.post.labels = [{ src: api.BSKY_MOD, uri: raw.thread.post.uri, val: "!warn", cts: "" }];
  answer = () => ({ body: raw });
  const props = { handle: "someone.bsky.social", rkey: raw.thread.post.uri.split("/").pop() };
  const warned = await load(props);
  const box = document.createElement("section");
  document.body.appendChild(box);
  const shown = mount(ThreadPanel, props, box, { model: warned });
  const cover = box.querySelector("[inert]");
  assert.ok(cover, "a warned post is covered");
  const reveal = [...box.querySelectorAll("button")].find((b) => b.textContent === "Show anyway");
  assert.ok(reveal, "with a reveal button");
  reveal.click();
  assert.deepEqual([...shown.model().revealed], [raw.thread.post.uri]);
  assert.equal(box.querySelector("[inert]"), null, "the reveal unblurs the card");
  assert.equal(box.textContent.includes("Show anyway"), false);
  shown.dispose();
  box.remove();
}

// ---- not found: a state, not a failure ----------------------------------------------------------
{
  answer = () => ({ status: 400, body: { error: "NotFound", message: "Post not found: at://x" } });
  const props = { handle: "bsky.app", rkey: "3zzzzzzzzzzzz" };
  const missing = await load(props);
  assert.equal(missing.remote.status, "ready");
  assert.deepEqual(
    [missing.remote.data.parents, missing.remote.data.root.kind, missing.remote.data.root.why],
    [[], "gone", "notFound"],
  );
  assert.equal(document.title, "Post deleted or not found · sky");
  const box = document.createElement("section");
  document.body.appendChild(box);
  const missingView = mount(ThreadPanel, props, box, { model: missing });
  assert.equal(box.textContent.includes("Post deleted or not found"), true);
  assert.equal(box.querySelector("button"), null, "a state, not a failure");
  missingView.dispose();
  box.remove();
}

// ---- a blocked parent and a hidden post ---------------------------------------------------------
{
  serve("thread-blocked");
  const props = propsOf("thread-blocked");
  const blocked = await load(props);
  assert.deepEqual(
    blocked.remote.data.parents.map((p) => [p.kind, p.why]),
    [["gone", "blocked"]],
  );
  assert.equal(threadTitle(blocked.remote.data.root), "Post hidden");
  const box = document.createElement("section");
  document.body.appendChild(box);
  const blockedView = mount(ThreadPanel, props, box, { model: blocked });
  assert.equal((box.textContent.match(/Blocked post/g) ?? []).length, 1);
  assert.equal((box.textContent.match(/Post hidden/g) ?? []).length, 1);
  assert.equal(document.title, "Post hidden · sky");
  blockedView.dispose();
  box.remove();
}

// ---- a retry after a failure --------------------------------------------------------------------
{
  answer = () => ({ status: 500, body: { error: "InternalServerError", message: "boom" } });
  const props = propsOf("thread-deep");
  const failed = await load(props);
  assert.equal(failed.remote.status, "failed");
  assert.match(String(failed.remote.error), /boom|InternalServerError/);
  const box = document.createElement("section");
  document.body.appendChild(box);
  const errorView = mount(ThreadPanel, props, box, { model: failed });
  const retry = [...box.querySelectorAll("button")].find((b) => b.textContent === "Retry");
  assert.ok(retry, "a failure offers a retry");
  errorView.dispose();
  box.remove();

  const asked = requests.length;
  const step = applyUpdate(ThreadPanel, props, failed, { type: "retry" });
  assert.equal(step.model.request, failed.request + 1, "a new token");
  assert.equal(step.model.remote.status, "loading");
  assert.equal(requests.length, asked, "and nothing is asked until the command runs");
  serve("thread-deep");
  const received = await reply(step.commands[0]);
  const retried = settle(applyUpdate(ThreadPanel, props, step.model, received));
  assert.equal(retried.remote.status, "ready");
  assert.equal(retried.remote.data.parents.length, 2);
}

for (const cleanup of cleanups) if (cleanup) cleanup();
rmSync(dir, { recursive: true, force: true });

console.log("thread tea: parents, replies, show more, stale, states, reveal, retry");
process.exit(0);
