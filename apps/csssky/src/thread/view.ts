import {
  bg,
  bottom,
  border,
  borderRadius,
  calc,
  cn,
  color,
  containerName,
  containerType,
  cv,
  fontSize,
  fontWeight,
  flex,
  height,
  left,
  marginLeft,
  marginTop,
  minHeight,
  padding,
  paddingLeft,
  position,
  scrollMarginTop,
  textAlign,
  top,
  width,
} from "cssints" with { type: "cssints" };
import {
  type Child,
  type Command,
  type Component,
  type H,
  type Remote,
  type Tree,
  define,
  failed,
  loading,
  query,
  ready,
} from "@cssints/tea";

import { threadScreen } from "../api.ts";
import type { ThreadNode } from "../api.ts";
import { feed, post, postCell, tomb } from "../post/view.ts";
import { t } from "../theme.ts" with { type: "cssints" };
import { wide } from "../post/layout.ts" with { type: "cssints" };
import { branches, goneText, keyOf, moreLabel, repliesOf, threadTitle } from "./model.ts";
import type { Branch } from "./model.ts";

// ---- the connector lines ---------------------------------------------------------------------
// Every row is a "post" container like the card inside it, so that wide() here and in the card agree. The centre of the
// card's avatar is its border, its padding (0.5rem, 0.75rem when wide) and half the avatar, less half the line's 2 px:
// that is how far from the card's left (and top) a line must sit to run through the avatar.
const centre = calc(t.border.width, "+", "0.5rem", "+", t.avatar.feed, "/", 2, "-", "1px");
const centreWide = calc(t.border.width, "+", "0.75rem", "+", t.avatar.feed, "/", 2, "-", "1px");
const line = bg(t.color.borderStrong);

const rowClass = cn(
  position("relative"),
  containerType("inline-size"),
  containerName("post"),
  scrollMarginTop(calc(t.layout.headerHeight, "+", t.space.sm)),
);

// Under a parent: from the card's bottom to the next card, in the gap of the feed, through the avatar.
const down = cn(
  position("absolute"),
  top("100%"),
  left(centre),
  wide(left(centreWide)),
  width("2px"),
  height(t.space.sm),
  line,
);

// The replies of a post: indented by the avatar's centre, so the line the children hang on is the avatar's. Each child
// draws its own part of it (from the gap above to the bottom, or to its elbow when it is the last) and an elbow into its card.
const kidsClass = cn(
  flex().direction("column").gap(t.space.sm),
  marginTop(t.space.sm),
  marginLeft(centre),
  wide(marginLeft(centreWide)),
  paddingLeft(t.space.lg),
);
const vline = cv({
  base: cn(
    position("absolute"),
    left(calc("0px", "-", t.space.lg)),
    top(calc("0px", "-", t.space.sm)),
    width("2px"),
    line,
  ),
  variants: {
    end: {
      through: bottom("0"),
      card: cn(
        height(calc(t.space.sm, "+", centre, "+", "2px")),
        wide(height(calc(t.space.sm, "+", centreWide, "+", "2px"))),
      ),
      mid: height(calc(t.space.sm, "+", "50%", "+", "1px")),
    },
  },
});
const elbow = cv({
  base: cn(
    position("absolute"),
    left(calc("0px", "-", t.space.lg)),
    width(t.space.lg),
    height("2px"),
    line,
  ),
  variants: {
    at: {
      card: cn(top(centre), wide(top(centreWide))),
      mid: top("calc(50% - 1px)"),
    },
  },
});

const moreBox = cn(position("relative"), flex().alignItems("center"));
const moreButton = cn(
  minHeight("2rem"),
  padding("0", t.space.md),
  border(t.border.width, "solid", t.color.border),
  borderRadius(t.radius.button),
  bg(t.color.bg),
  color(t.color.link),
  fontSize(t.fontSize.sm),
  fontWeight(t.fontWeight.semiBold),
);

const message = cn(padding(t.gutter.base), color(t.color.textMedium), textAlign("center"));

export interface ThreadProps {
  readonly handle: string;
  readonly rkey: string;
}

type ThreadData = Awaited<ReturnType<typeof threadScreen>>;

export interface ThreadModel {
  readonly request: number;
  readonly remote: Remote<ThreadData>;
  readonly open: ReadonlySet<string>;
  readonly revealed: ReadonlySet<string>;
}

export type ThreadMessage =
  | { readonly type: "loaded"; readonly request: number; readonly data: ThreadData }
  | { readonly type: "failed"; readonly request: number; readonly error: unknown }
  | { readonly type: "retry" }
  | { readonly type: "more"; readonly uri: string }
  | { readonly type: "reveal"; readonly uri: string };

// The document title and the scroll to the focused post both need the rows drawn, so they run as a command after the
// model is written: `mount` draws before it returns, and one message's flush has patched the DOM by then.
const settle =
  (root: ThreadNode): Command<ThreadMessage> =>
  () => {
    document.title = `${threadTitle(root)} · sky`;
    document
      .querySelector<HTMLElement>("[data-row][data-focus]")
      ?.scrollIntoView?.({ block: "start" });
  };

const load = (props: ThreadProps, request: number): Command<ThreadMessage> =>
  query<ThreadMessage, ThreadData>(
    request,
    (signal) => threadScreen(props.handle, props.rkey, signal),
    {
      ok: (request, data) => ({ type: "loaded", request, data }),
      fail: (request, error) => ({ type: "failed", request, error }),
    },
  );

const tie = (
  h: H<ThreadMessage>,
  last: boolean,
  mid = false,
): ReadonlyArray<Tree<ThreadMessage>> => [
  h
    .el("span")
    .attr("class", vline({ end: last ? (mid ? "mid" : "card") : "through" }))
    .attr("aria-hidden", "true"),
  h
    .el("span")
    .attr("class", elbow({ at: mid ? "mid" : "card" }))
    .attr("aria-hidden", "true"),
];

interface RowOptions {
  readonly focus?: boolean;
  readonly down?: boolean;
  readonly tie?: { readonly last: boolean };
  readonly children?: Child<ThreadMessage>;
}

// A row is a card (or a tombstone) with its own part of its parent's line before it and its replies after it.
const rowView = (
  h: H<ThreadMessage>,
  model: ThreadModel,
  node: ThreadNode,
  options: RowOptions,
): Tree<ThreadMessage> => {
  const nodeTie = options.tie;
  return h
    .el("div")
    .attr("class", rowClass)
    .attr("data-row", "")
    .attr("data-focus", options.focus ? "" : undefined)
    .children(
      nodeTie ? tie(h, nodeTie.last) : null,
      node.kind === "post"
        ? h
            .el("article")
            .attr("class", postCell)
            .children(
              post(h, node.post, {
                focus: options.focus,
                revealed: model.revealed.has(node.post.uri),
                onReveal: (uri) => ({ type: "reveal", uri }),
              }),
            )
        : tomb(h, goneText[node.why]),
      options.down ? h.el("span").attr("class", down).attr("aria-hidden", "true") : null,
      options.children ?? null,
    );
};

const moreView = (
  h: H<ThreadMessage>,
  node: ThreadNode,
  more: { count: number },
): Tree<ThreadMessage> =>
  h
    .el("div")
    .attr("class", moreBox)
    .children(
      tie(h, true, true),
      h
        .el("button")
        .attr("class", moreButton)
        .attr("type", "button")
        .on("click", () => ({ type: "more", uri: keyOf(node) }))
        .children(moreLabel(more.count)),
    );

const replies = (
  h: H<ThreadMessage>,
  model: ThreadModel,
  items: readonly Branch[],
  trail: boolean,
  top = false,
): ReadonlyArray<Tree<ThreadMessage>> =>
  items.map((branch, index) => {
    const more = branch.more;
    return rowView(h, model, branch.node, {
      tie: top ? undefined : { last: !trail && index === items.length - 1 },
      children:
        branch.replies.length > 0 || more
          ? h
              .el("div")
              .attr("class", kidsClass)
              .children(
                replies(h, model, branch.replies, more !== undefined),
                more ? moreView(h, branch.node, more) : null,
              )
          : undefined,
    });
  });

export const ThreadPanel: Component<ThreadModel, ThreadMessage, ThreadProps> = define<
  ThreadModel,
  ThreadMessage,
  ThreadProps
>({
  name: "Thread",
  init: ($) => {
    const model: ThreadModel = {
      request: 1,
      remote: loading(),
      open: new Set(),
      revealed: new Set(),
    };
    return $.set(model).run(load($.props, model.request));
  },
  update: ($, message) => {
    switch (message.type) {
      case "loaded": {
        if (message.request !== $.model.request) return $.model;
        return $.set({ ...$.model, remote: ready(message.data) }).run(settle(message.data.root));
      }
      case "failed": {
        if (message.request !== $.model.request) return $.model;
        return $.set({ ...$.model, remote: failed(message.error) });
      }
      case "retry": {
        const request = $.model.request + 1;
        return $.set({ ...$.model, request, remote: loading() }).run(load($.props, request));
      }
      case "more": {
        return $.set({ ...$.model, open: new Set([...$.model.open, message.uri]) });
      }
      case "reveal": {
        return $.set({ ...$.model, revealed: new Set([...$.model.revealed, message.uri]) });
      }
    }
  },
  view: (h, model) => {
    const remote = model.remote;
    if (remote.status === "failed") {
      return h
        .el("p")
        .attr("class", message)
        .children(
          `Could not load the thread: ${String(remote.error)} `,
          h
            .el("button")
            .attr("type", "button")
            .on("click", () => ({ type: "retry" }))
            .children("Retry"),
        );
    }
    if (remote.status !== "ready") return h.el("p").attr("class", message).children("Loading…");
    const data = remote.data;
    return feed(h, [
      data.parents.map((parent) => rowView(h, model, parent, { down: true })),
      rowView(h, model, data.root, { focus: true }),
      replies(h, model, branches(repliesOf(data.root), 1, model.open), false, true),
    ]);
  },
}).make();
