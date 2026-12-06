// The card as a tea view under happy-dom, on the recorded posts. The app's own build bundles src/post/view.ts for
// the client first: the classes the tree writes are the build's strings, not the untransformed source's values.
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
    lib: { entry: join(root, "src/post/view.ts"), formats: ["es"], fileName: "view" },
  },
});
const code = [out]
  .flat()
  .flatMap((o) => o.output ?? [])
  .find((c) => c.type === "chunk").code;
const dir = mkdtempSync(join(tmpdir(), "csssky-post-"));
const file = join(dir, "view.mjs");
writeFileSync(file, code);

const { define, mount } = await import("@cssints/tea");
const { post, postCell } = await import(pathToFileURL(file).href);
const posts = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures/posts.json"), "utf8"));

const MOD = "did:plc:ar7c4by46qjdydhdevvrndac";
const warned = {
  ...posts.images2,
  labels: [{ src: MOD, uri: posts.images2.uri, val: "!warn", cts: "" }],
};

const Card = define({
  name: "TestCard",
  init: () => ({ revealed: false }),
  update: (context, message) => (message.type === "reveal" ? { revealed: true } : context.model),
  view: (h, model, props) =>
    post(h, props.post, {
      focus: props.focus,
      revealed: model.revealed,
      onReveal: (uri) => ({ type: "reveal", uri }),
    }),
}).make();

// the article is the adapter's (see src/post/card.tsx): the tea view draws its contents
const host = () => {
  const element = document.createElement("article");
  element.setAttribute("class", postCell);
  document.body.appendChild(element);
  return element;
};
const classes = (element) => element.getAttribute("class").split(" ");

try {
  // an images post: the author, the text, the tile, the three counts
  const article = host();
  mount(Card, { post: posts.images1 }, article);
  const author = posts.images1.author;
  assert.equal(article.querySelector("a").getAttribute("href"), `/profile/${author.handle}`);
  assert.equal(article.querySelector("a").textContent, author.displayName || author.handle);
  assert.ok(article.textContent.includes(`@${author.handle}`));
  assert.ok(article.textContent.includes(posts.images1.record.text.slice(0, 40)));

  const tile = article.querySelector("a[target=_blank] > img");
  assert.ok(tile, "the images embed is a grid of linked images");
  assert.equal(tile.getAttribute("src"), posts.images1.embed.images[0].thumb);
  assert.equal(tile.getAttribute("alt"), posts.images1.embed.images[0].alt);
  assert.equal(tile.getAttribute("loading"), "lazy");
  assert.equal(tile.closest("a").getAttribute("href"), posts.images1.embed.images[0].fullsize);

  assert.equal(article.querySelector('[aria-label="117 replies"]').textContent, "117");
  assert.equal(article.querySelector('[aria-label="157 reposts"]').textContent, "157");
  assert.equal(article.querySelector('[aria-label="2342 likes"]').textContent, "2.3K");

  // a link facet is an anchor to the feature's uri, not to the text
  const videoHost = host();
  mount(Card, { post: posts.video }, videoHost);
  const paragraph = videoHost.querySelector("p");
  const facet = paragraph.querySelector("a");
  const feature = posts.video.record.facets[0].features[0];
  assert.equal(facet.getAttribute("href"), feature.uri);
  assert.equal(facet.getAttribute("target"), "_blank");
  assert.equal(facet.getAttribute("rel"), "noopener noreferrer nofollow");

  // a quote: a card of its own inside the card, headed by a link to the quoted post
  const quoteArticle = host();
  mount(Card, { post: posts.quoteImages }, quoteArticle);
  const quoted = posts.quoteImages.embed.record.record;
  assert.ok(quoteArticle.textContent.includes(quoted.value.text.slice(0, 40)));
  assert.ok(quoteArticle.textContent.includes(`@${quoted.author.handle}`));
  const head = [...quoteArticle.querySelectorAll('a[href^="/profile/"]')].find((anchor) =>
    anchor
      .getAttribute("href")
      .endsWith(`/post/${quoted.uri.slice(quoted.uri.lastIndexOf("/") + 1)}`),
  );
  assert.ok(head, "the quote heads a link to the quoted post");

  // a warned post: the content is inert and a class blurrier than a plain card's, with a reveal button
  const plain = host();
  mount(Card, { post: posts.images2 }, plain);
  const content = plain.querySelector("p").parentElement;

  const warnArticle = host();
  const warn = mount(Card, { post: warned }, warnArticle);
  const covered = warnArticle.querySelector("[inert]");
  assert.ok(covered, "a warned post hides its content behind inert");
  assert.notEqual(
    covered.getAttribute("class"),
    content.getAttribute("class"),
    "the blur is classes on the content",
  );
  assert.ok(
    classes(content).every((name) => classes(covered).includes(name)),
    "and it only adds to the content's classes",
  );
  const button = warnArticle.querySelector("button");
  assert.equal(button.getAttribute("type"), "button");
  assert.equal(button.textContent, "Show anyway");

  button.dispatchEvent(new window.Event("click"));
  assert.deepEqual(warn.model(), { revealed: true });
  assert.deepEqual(warn.log[0].message, { type: "reveal", uri: posts.images2.uri });
  assert.equal(warnArticle.querySelector("[inert]"), null, "the reveal unblurs the content");
  assert.equal(warnArticle.querySelector("button"), null, "and takes the button away");
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log("posts tea: author, text, counts, images, quote, blur and the reveal");
process.exit(0);
