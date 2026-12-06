import {
  animation,
  background,
  backgroundImage,
  backgroundPosition,
  backgroundSize,
  border,
  borderBottom,
  borderColor,
  borderRadius,
  bottom,
  cn,
  color,
  cursor,
  cv,
  display,
  flex,
  flexBasis,
  flexGrow,
  flexShrink,
  focusVisible,
  fontSize,
  fontWeight,
  height,
  hover,
  keyframes,
  left,
  linearGradient,
  margin,
  minHeight,
  outline,
  outlineOffset,
  padding,
  position,
  textAlign,
  top,
  transition,
  width,
  zIndex,
} from "cssints" with { type: "cssints" };
import type { Child, H, Tree } from "@cssints/tea";
import { define } from "@cssints/tea";
import { frame } from "cssints/frame" with { type: "cssints" };
import { surface } from "cssints/surface" with { type: "cssints" };

import { reduced } from "../layout.ts" with { type: "cssints" };
import { feed, post, postCell } from "../post/view.ts";
import { t } from "../theme.ts" with { type: "cssints" };
import { FEEDS } from "./feeds.ts";
import {
  type HomeMessage,
  type HomeModel,
  type HomeProps,
  init,
  type Sentinel,
  update,
} from "./model.ts";

const hidden = cn(display("none"));
const note = cn(
  margin("0"),
  padding(t.space.lg),
  textAlign("center"),
  color(t.color.textMedium),
  fontSize(t.fontSize.sm),
);

const bar = cn(
  position("sticky"),
  top(t.layout.headerHeight),
  zIndex(4),
  flex(),
  surface().color(t.color.bg),
  borderBottom(t.border.width, "solid", t.color.border),
);

const tab = cv({
  base: cn(
    flexGrow(1),
    flexBasis("0"),
    cursor("pointer"),
    border("0"),
    fontSize(t.fontSize.md),
    minHeight(t.layout.navItem),
    padding(t.space.sm),
    surface().color(t.color.bg),
    hover(surface().darken(0.03)),
    focusVisible(outline("2px solid", t.color.accent), outlineOffset("-2px")),
  ),
  variants: {
    active: {
      yes: cn(fontWeight(t.fontWeight.bold), color(t.color.text)),
      no: cn(fontWeight(t.fontWeight.medium), color(t.color.textMedium)),
    },
  },
  defaultVariants: { active: "no" },
});

const indicator = cn(
  position("absolute"),
  left("0"),
  bottom("0"),
  height("3px"),
  borderRadius(t.radius.full),
  background(t.color.accent),
  transition("transform 250ms ease-out"),
  reduced(transition("none")),
);

const sweep = keyframes({
  from: backgroundPosition("200% 0"),
  to: backgroundPosition("-200% 0"),
});

const shimmer = cn(
  backgroundImage(
    linearGradient(
      "90deg",
      [t.color.bgMuted, "25%"],
      [t.color.border, "50%"],
      [t.color.bgMuted, "75%"],
    ),
  ),
  backgroundSize("200% 100%"),
  animation(sweep, "1.4s", "linear", "infinite"),
  reduced(animation("none")),
);

const skeletonCard = cn(
  frame().radius(t.radius.xl).padding(3).border(t.border.width),
  surface().lighten(0.04),
  borderColor(t.color.border),
  flex().gap(t.space.sm),
);
const skeletonColumn = cn(flex().direction("column").gap(t.space.sm), flexShrink(1), width("100%"));
const disc = cn(
  shimmer,
  width(t.avatar.feed),
  height(t.avatar.feed),
  flexShrink(0),
  borderRadius(t.radius.avatar),
);
const text = cn(shimmer, height("0.8em"), borderRadius(t.radius.xs));
const short = cn(text, width("40%"));
const full = cn(text, width("100%"));
const most = cn(text, width("85%"));

const button = <Message>(h: H<Message>, label: string, click: () => Message): Tree<Message> =>
  h.el("button").attr("type", "button").on("click", click).children(label);

const skeletonPost = <Message>(h: H<Message>): Tree<Message> =>
  h
    .el("div")
    .attr("class", skeletonCard)
    .attr("aria-hidden", "true")
    .attr("data-testid", "skeleton")
    .children(
      h.el("span").attr("class", disc),
      h
        .el("div")
        .attr("class", skeletonColumn)
        .children(
          h.el("span").attr("class", short),
          h.el("span").attr("class", full),
          h.el("span").attr("class", most),
        ),
    );

const tabBar = (h: H<HomeMessage>, model: HomeModel): Tree<HomeMessage> =>
  h
    .el("div")
    .attr("class", bar)
    .attr("role", "tablist")
    .children(
      FEEDS.map((feed, index) =>
        h
          .el("button")
          .attr("role", "tab")
          .attr("type", "button")
          .attr("class", tab({ active: index === model.active ? "yes" : "no" }))
          .attr("aria-selected", index === model.active ? "true" : "false")
          .on("click", () => ({ type: "select", index, scrollY: window.scrollY }))
          .children(feed.name),
      ),
      h
        .el("span")
        .attr("class", indicator)
        .attr("data-testid", "indicator")
        .attr(
          "style",
          `width: ${100 / FEEDS.length}%; transform: translateX(${model.active * 100}%)`,
        ),
    );

const panelBody = (
  h: H<HomeMessage>,
  model: HomeModel,
  index: number,
): ReadonlyArray<Child<HomeMessage>> => {
  const generator = FEEDS[index]!;
  const page = model.panels[index]!;
  const failed = page.status.status === "failed";
  const error = page.status.status === "failed" ? page.status.error : undefined;
  const ready = page.status.status === "ready";
  const items = page.status.status === "ready" ? page.status.data : [];
  const cursor = ready ? page.cursor : undefined;
  return [
    h.show(!ready && !failed, () => h.for([0, 1, 2], () => skeletonPost(h))),
    h.show(failed, () =>
      h
        .el("p")
        .attr("class", note)
        .children(
          `Could not load ${generator.name}: ${String(error)} `,
          button(h, "Retry", () => ({ type: "retry", index })),
        ),
    ),
    h.for(`feed:${index}`, items, (item) =>
      h
        .el("article")
        .attr("class", postCell)
        .children(
          post(h, item.post, {
            revealed: model.revealed.has(item.post.uri),
            onReveal: (uri) => ({ type: "reveal", uri }),
          }),
        ),
    ),
    h.show(ready && cursor === undefined, () =>
      h.el("p").attr("class", note).attr("data-testid", "end").children("That's all for now."),
    ),
    h.show(ready && page.more === "failed", () =>
      h
        .el("p")
        .attr("class", note)
        .children(
          "Could not load more. ",
          button(h, "Retry", () => ({ type: "more", index })),
        ),
    ),
    h.show(ready && cursor !== undefined && page.more === "loading", () => skeletonPost(h)),
    h.show(ready && cursor !== undefined && page.more !== "failed", () =>
      h.el("div").attr("data-sentinel", generator.uri).attr("aria-hidden", "true"),
    ),
  ];
};

const panel = (h: H<HomeMessage>, model: HomeModel, index: number): Tree<HomeMessage> => {
  const generator = FEEDS[index]!;
  return h
    .el("div")
    .attr("role", "tabpanel")
    .attr("aria-label", generator.name)
    .attr("class", index === model.active ? undefined : hidden)
    .children(feed(h, panelBody(h, model, index)));
};

export const HomeView = define<HomeModel, HomeMessage, HomeProps>({
  name: "Home",
  init,
  update,
  view: (h, model) =>
    h.el("div").children(
      tabBar(h, model),
      FEEDS.map((_, index) => h.show(model.opened.includes(index), () => panel(h, model, index))),
    ),
}).make();

export const createSentinel = (): Sentinel => {
  if (typeof IntersectionObserver === "undefined") {
    return { look: () => {}, dispose: () => {} };
  }
  const handlers = new Map<Element, () => void>();
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (entry === undefined || !entry.isIntersecting) return;
      handlers.get(entry.target)?.();
    },
    { rootMargin: "800px" },
  );
  return {
    look(selector, onVisible) {
      const element = document.querySelector(selector);
      if (element === null) return;
      handlers.set(element, onVisible);
      observer.unobserve(element);
      observer.observe(element);
    },
    dispose() {
      observer.disconnect();
      handlers.clear();
    },
  };
};
