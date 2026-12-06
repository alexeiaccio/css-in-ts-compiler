import type { Component, H, Tree } from "@cssints/tea";
import { define } from "@cssints/tea";
import * as css from "cssints" with { type: "cssints" };
import { frame } from "cssints/frame" with { type: "cssints" };

import { ph } from "../icons.ts" with { type: "cssints" };
import { gtMobile, gtPhone, gtRail, gtTablet } from "../layout.ts" with { type: "cssints" };
import { t } from "../theme.ts" with { type: "cssints" };
import {
  detailLook,
  feedLook,
  type FrameMessage,
  type FrameModel,
  type FrameProps,
  init,
  isCurrent,
  update,
} from "./model.ts";

// Mu's shell: below 800 one column with a bottom bar; from 800 the navigation (icons) beside a 600 px column; from 1100 a
// right rail; from 1300 the navigation with labels and a wider rail. One grid, centred; the parts that do not fit are
// display: none. A thread opened from the feed does not replace the column above 1100: the thread takes the rail's place
// beside it (600 + 400), and the feed keeps its rows, its tab and its scroll.
const root = css.cn(
  css.display("grid"),
  css.gridTemplateColumns("minmax(0, 1fr)"),
  css.justifyContent("center"),
  css.minHeight("100dvh"),
  css.bg(t.color.bg),
  css.color(t.color.text),
  css.fontFamily(
    '"Inter Variable", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  ),
  css.fontSize(t.fontSize.md),
  css.lineHeight(t.lineHeight.relaxed),
  gtMobile(css.gridTemplateColumns(t.layout.leftNavMinimalWidth, t.layout.centerWidth)),
);
// The rail's column, or the thread's while a thread is open (the rail is not rendered then).
const rootNo = css.cn(
  gtRail(
    css.gridTemplateColumns(
      t.layout.leftNavMinimalWidth,
      t.layout.centerWidth,
      t.layout.rightRailNarrowWidth,
    ),
  ),
  gtTablet(
    css.gridTemplateColumns(t.layout.leftNavWidth, t.layout.centerWidth, t.layout.rightRailWidth),
  ),
);
const rootSplit = css.cn(
  gtRail(
    css.gridTemplateColumns(
      t.layout.leftNavMinimalWidth,
      css.calc(t.layout.centerWidth, "+", t.layout.threadWidth),
    ),
  ),
  gtTablet(
    css.gridTemplateColumns(
      t.layout.leftNavWidth,
      css.calc(t.layout.centerWidth, "+", t.layout.threadWidth),
    ),
  ),
);

const sticky = css.cn(css.position("sticky"), css.top(0), css.alignSelf("start"));

const nav = css.cn(
  css.display("none"),
  gtMobile(
    css.flex().direction("column").alignItems("center").gap(1),
    sticky,
    css.height("100dvh"),
    css.padding(t.space.sm),
  ),
  gtTablet(css.alignItems("stretch")),
);

const brand = css.cn(
  css.fontSize(t.fontSize._2xl),
  css.fontWeight(t.fontWeight.bold),
  css.color(t.color.accent),
  css.textDecoration("none"),
  css.padding(t.space.md),
  css.textAlign("center"),
  gtTablet(css.textAlign("start")),
);

const bar = css.cn(
  css.position("fixed"),
  css.left("0"),
  css.right("0"),
  css.bottom("0"),
  css.zIndex(10),
  css.flex().alignItems("center").justifyContent("space-around"),
  css.height("calc(52px + env(safe-area-inset-bottom))"),
  css.paddingBottom("env(safe-area-inset-bottom)"),
  css.bg(t.color.bg),
  css.borderTop(t.border.width, "solid", t.color.border),
  gtMobile(css.display("none")),
);

const navItem = css.cv({
  base: css.cn(
    css.flex().alignItems("center").gap(3),
    css.textDecoration("none"),
    css.color(t.color.textHigh),
    css.fontWeight(t.fontWeight.medium),
    css.hover(css.bg(t.color.bgMuted)),
    // the frame marks the open page with the attribute the router used to set
    css.attr(
      "aria-current",
      "page",
    )(css.cn(css.fontWeight(t.fontWeight.bold), css.color(t.color.text))),
  ),
  variants: {
    place: {
      side: css.cn(
        css.minHeight(t.layout.navItem),
        css.paddingInline(t.space.md),
        css.borderRadius(t.radius.button),
      ),
      bar: css.cn(
        css.flex().direction("column").justifyContent("center").gap(1),
        css.flexGrow(1),
        css.height("100%"),
        css.fontSize(t.fontSize.xs),
      ),
    },
  },
  defaultVariants: { place: "side" },
});

const icon = css.cn(css.width(t.layout.navIcon), css.height(t.layout.navIcon));
const sideLabel = css.cn(css.display("none"), gtTablet(css.display("inline")));
const barLabel = css.cn(css.display("none"), gtPhone(css.display("inline")));

// A pane is a column a screen draws itself in: a container named "column", so the screens' rules (narrow, the profile
// header) read the width of their own pane, 600 in the feed and 400 while a thread sits beside it.
const pane = css.cn(
  css.containerType("inline-size"),
  css.containerName("column"),
  css.minHeight("100dvh"),
  css.paddingBottom("calc(52px + env(safe-area-inset-bottom))"),
  gtMobile(css.paddingBottom("0"), css.borderInline(t.border.width, "solid", t.color.border)),
);
// The feed: the column itself on "/", its own scroller beside a thread (the window does not scroll then). Below the rail's
// breakpoint it is not on screen at all.
const feedSplit = css.cn(
  pane,
  css.display("none"),
  gtRail(css.display("block"), css.height("100dvh"), css.overflowY("auto")),
);
const gone = css.cn(pane, css.display("none"));
// The screen that is not the feed: the whole column (pane), or the thread's pane. Its start border is the feed's end border
// while the two are side by side.
const detailSplit = css.cn(
  pane,
  gtRail(css.height("100dvh"), css.overflowY("auto"), css.borderInlineStart("0")),
);
// The 600 px column, or the feed and the thread side by side from the rail's breakpoint (the Shell marks itself split).
const main = css.cn(
  css.display("grid"),
  css.gridTemplateColumns("minmax(0, 1fr)"),
  css.minHeight("100dvh"),
  css.attr(
    "data-split",
    "yes",
  )(gtRail(css.gridTemplateColumns(t.layout.centerWidth, t.layout.threadWidth))),
);

const rail = css.cn(
  css.display("none"),
  gtRail(css.display("block"), sticky, css.padding(t.space.lg)),
);
const card = css.cn(
  frame().radius(t.radius.lg).padding(3).border(t.border.width),
  css.bg(t.color.bgSubtle),
  css.borderColor(t.color.border),
  css.flex().direction("column").gap(3),
);
const note = css.cn(
  frame().padding(2).border(t.border.width),
  css.bg(t.color.accentSoft),
  css.color(t.color.accentStrong),
  css.borderColor(t.color.accentSoft),
  css.fontSize(t.fontSize.sm),
);
const cardText = css.cn(
  css.margin("0"),
  css.color(t.color.textMedium),
  css.fontSize(t.fontSize.sm),
);

const rootLook = { column: css.cn(root, rootNo), split: css.cn(root, rootSplit) } as const;
const feedPanes = { column: pane, split: feedSplit, gone } as const;
const detailPanes = { column: pane, split: detailSplit, gone } as const;

interface Item {
  readonly href: string;
  readonly label: string;
  readonly icon: string;
}

const items: ReadonlyArray<Item> = [
  { href: "/", label: "Home", icon: css.cn(ph("house"), icon) },
  { href: "/profile/bsky.app", label: "bsky.app", icon: css.cn(ph("user-circle"), icon) },
  { href: "/settings", label: "Settings", icon: css.cn(ph("gear"), icon) },
];

const navLink = (
  h: H<FrameMessage>,
  model: FrameModel,
  item: Item,
  place: "side" | "bar",
): Tree<FrameMessage> =>
  h
    .el("a")
    .attr("href", item.href)
    .attr("class", navItem({ place }))
    .attr("aria-label", item.label)
    .attr("aria-current", isCurrent(model, item.href) ? "page" : undefined)
    .children(
      h.el("span").attr("class", item.icon),
      h
        .el("span")
        .attr("class", place === "side" ? sideLabel : barLabel)
        .children(item.label),
    );

const aside = (h: H<FrameMessage>): Tree<FrameMessage> =>
  h
    .el("aside")
    .attr("class", rail)
    .children(
      h
        .el("div")
        .attr("class", card)
        .children(
          h.el("strong").children("sky"),
          h
            .el("p")
            .attr("class", cardText)
            .children("A read-only client for Bluesky, written to show what cssints can do."),
          h.el("div").attr("class", note).children("No login, no posting."),
        ),
    );

export const FrameView: Component<FrameModel, FrameMessage, FrameProps> = define<
  FrameModel,
  FrameMessage,
  FrameProps
>({
  name: "Frame",
  init,
  update,
  view: (h, model) =>
    h
      .el("div")
      .attr("class", rootLook[model.split ? "split" : "column"])
      .children(
        h
          .el("nav")
          .attr("class", nav)
          .attr("aria-label", "Main")
          .children(
            h
              .el("a")
              .attr("href", "/")
              .attr("class", brand)
              .attr("aria-current", isCurrent(model, "/") ? "page" : undefined)
              .children("sky"),
            items.map((item) => navLink(h, model, item, "side")),
          ),
        h
          .el("main")
          .attr("class", main)
          .attr("data-split", model.split ? "yes" : undefined)
          .children(
            h.el("div").attr("class", feedPanes[feedLook(model)]).attr("data-pane", "feed"),
            h.el("div").attr("class", detailPanes[detailLook(model)]).attr("data-pane", "detail"),
          ),
        h.show(!model.split, () => aside(h)),
        h
          .el("nav")
          .attr("class", bar)
          .attr("aria-label", "Main")
          .children(items.map((item) => navLink(h, model, item, "bar"))),
      ),
}).make();
