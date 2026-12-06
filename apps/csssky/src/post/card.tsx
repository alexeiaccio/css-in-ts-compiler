import type { AppBskyFeedDefs } from "@atcute/bluesky";
import type { Facet } from "@atcute/bluesky-richtext-segmenter";
import { define, mount } from "@cssints/tea";
import type { JSX } from "@solidjs/web";
import { onCleanup } from "solid-js";

import type { Feature } from "./model.ts";
import { feedClass, post, postCell, richBody, textClass, tombClass } from "./view.ts";

export interface CardProps {
  post: AppBskyFeedDefs.PostView;
  focus?: boolean;
}

export type CardMessage = { readonly type: "reveal"; readonly uri: string };

const CardView = define<{ revealed: boolean }, CardMessage, CardProps>({
  name: "PostCard",
  init: () => ({ revealed: false }),
  update: (context, message) => (message.type === "reveal" ? { revealed: true } : context.model),
  view: (h, model, props) =>
    post(h, props.post, {
      focus: props.focus,
      revealed: model.revealed,
      onReveal: (uri) => ({ type: "reveal", uri }),
    }),
}).make();

export interface RichTextProps {
  text: string;
  facets?: Facet<Feature>[];
}

const RichTextView = define<Record<string, never>, never, RichTextProps>({
  name: "RichText",
  init: () => ({}),
  update: (context) => context.model,
  view: (h, _model, props) =>
    h.el("span").children(richBody(h, { text: props.text, facets: props.facets })),
}).make();

// The element is Solid's and the tea view draws its contents: mount renders on the flush the component
// belongs to, which is after this returns, so a node the instance produced is not here yet. The article
// stays the card's direct child, as the thread rows and the profile's pin label read it.
export function Card(props: CardProps) {
  const article = document.createElement("article");
  article.setAttribute("class", postCell);
  const instance = mount(CardView, props, article);
  onCleanup(() => instance.dispose());
  return article;
}

export function RichText(props: RichTextProps) {
  const paragraph = document.createElement("p");
  paragraph.setAttribute("class", textClass);
  const instance = mount(RichTextView, props, paragraph);
  onCleanup(() => instance.dispose());
  return paragraph;
}

export function Tomb(props: { children: string }) {
  return <div class={tombClass}>{props.children}</div>;
}

export function Feed(props: { children?: JSX.Element }) {
  return <div class={feedClass}>{props.children}</div>;
}
