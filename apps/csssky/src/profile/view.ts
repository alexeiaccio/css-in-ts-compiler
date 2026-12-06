import type { AppBskyFeedDefs } from "@atcute/bluesky";
import {
  aspectRatio,
  bg,
  border,
  borderBottom,
  borderBottomColor,
  borderRadius,
  boxSizing,
  cn,
  color,
  cursor,
  cv,
  display,
  flex,
  flexGrow,
  fontFamily,
  fontSize,
  fontWeight,
  height,
  hover,
  lineHeight,
  margin,
  marginTop,
  minWidth,
  objectFit,
  overflowWrap,
  padding,
  paddingInline,
  position,
  textAlign,
  top,
  width,
  zIndex,
} from "cssints" with { type: "cssints" };
import {
  type Component,
  define,
  failed,
  type H,
  loading,
  type Paged,
  query,
  ready,
  type Remote,
  type Tree,
} from "@cssints/tea";

import { loadAuthorFeed, loadProfile } from "../api.ts";
import type { Page } from "../api.ts";
import { narrow } from "../layout.ts" with { type: "cssints" };
import { feedClass, post, postCell, richText } from "../post/view.ts";
import { t } from "../theme.ts" with { type: "cssints" };
import {
  bioFacets,
  failure,
  pinnedFirst,
  reason,
  stat,
  TABS,
  titleOf as profileTitle,
} from "./model.ts";
import type { Failure } from "./model.ts";

type Item = AppBskyFeedDefs.FeedViewPost;
type Loaded = Awaited<ReturnType<typeof loadProfile>>;

// ---- the header --------------------------------------------------------------------------------
const banner = cn(display("block"), width("100%"), aspectRatio("3 / 1"), bg(t.color.bgMuted));
const bannerImg = cn(display("block"), width("100%"), height("100%"), objectFit("cover"));
const avatarRow = cn(
  flex().alignItems("flex-end").gap(t.space.md),
  paddingInline(t.gutter.base),
  narrow(
    flex().direction("column").alignItems("flex-start").gap(t.space.sm),
    paddingInline(t.gutter.compact),
  ),
);
const avatar = cn(
  display("block"),
  boxSizing("border-box"),
  width("96px"),
  height("96px"),
  marginTop("-48px"),
  objectFit("cover"),
  bg(t.color.bgMuted),
  border("4px", "solid", t.color.bg),
  borderRadius(t.radius.avatar),
  narrow(width("72px"), height("72px"), marginTop("-36px")),
);
const ident = cn(minWidth("0"), padding(t.space.xs, "0"));
const name = cn(
  margin("0"),
  fontSize(t.fontSize._2xl),
  lineHeight(t.lineHeight.tight),
  fontWeight(t.fontWeight.bold),
  overflowWrap("anywhere"),
  narrow(fontSize(t.fontSize.xl)),
);
const handle = cn(color(t.color.textMedium), overflowWrap("anywhere"));
const body = cn(
  flex().direction("column").gap(t.space.sm),
  padding(t.space.sm, t.gutter.base, t.space.lg),
  narrow(paddingInline(t.gutter.compact)),
);
const counts = cn(flex().wrap("wrap").gap(t.space.lg), color(t.color.textMedium));
const strong = cn(color(t.color.text), fontWeight(t.fontWeight.bold));

// ---- the tabs and the list ---------------------------------------------------------------------
const tabs = cn(
  flex(),
  position("sticky"),
  top(t.layout.headerHeight),
  zIndex(4),
  bg(t.color.bg),
  borderBottom(t.border.width, "solid", t.color.border),
);
const tab = cv({
  base: cn(
    flexGrow(1),
    padding(t.space.md, t.space.lg),
    bg("transparent"),
    border("0"),
    borderBottom("3px", "solid", "transparent"),
    fontFamily("inherit"),
    fontSize(t.fontSize.md),
    fontWeight(t.fontWeight.semiBold),
    cursor("pointer"),
    hover(bg(t.color.bgSubtle)),
  ),
  variants: {
    active: {
      yes: cn(color(t.color.text), borderBottomColor(t.color.accent)),
      no: color(t.color.textMedium),
    },
  },
  defaultVariants: { active: "no" },
});
const reasonLine = cn(
  color(t.color.textMedium),
  fontSize(t.fontSize.sm),
  fontWeight(t.fontWeight.semiBold),
  padding("0", t.space.sm, t.space.xs),
);
const note = cn(
  margin("0"),
  padding(t.space._2xl, t.gutter.base),
  textAlign("center"),
  color(t.color.textMedium),
);
const retry = cn(
  padding(t.space.sm, t.space.lg),
  borderRadius(t.radius.button),
  border(t.border.width, "solid", t.color.borderStrong),
  bg(t.color.bg),
  color(t.color.text),
  fontFamily("inherit"),
  fontWeight(t.fontWeight.semiBold),
  cursor("pointer"),
);
const stateTitle = cn(margin("0", "0", t.space.xs), fontSize(t.fontSize.xl));

const STATES: Record<Failure | "hidden", { title: string; text: (handle: string) => string }> = {
  notFound: { title: "Profile not found", text: (h) => `There is no account named @${h}.` },
  suspended: { title: "Account suspended", text: (h) => `@${h} has been suspended.` },
  deactivated: {
    title: "Account deactivated",
    text: (h) => `@${h} has deactivated their account.`,
  },
  hidden: {
    title: "Not shown",
    text: (h) => `@${h} asks not to be shown to people who are logged out.`,
  },
  failed: { title: "Could not load the profile", text: () => "" },
};

// ---- the model ---------------------------------------------------------------------------------
export interface ProfileProps {
  readonly handle: string;
}

export interface ProfileModel {
  readonly request: number;
  readonly head: Remote<Loaded>;
  readonly feed: Paged<Item>;
  readonly tab: string;
  readonly revealed: ReadonlySet<string>;
}

export type ProfileMessage =
  | { readonly type: "headDone"; readonly request: number; readonly data: Loaded }
  | { readonly type: "headFailed"; readonly request: number; readonly error: unknown }
  | { readonly type: "retryHead" }
  | { readonly type: "tab"; readonly tab: string }
  | { readonly type: "firstDone"; readonly request: number; readonly page: Page<Item> }
  | { readonly type: "firstFailed"; readonly request: number; readonly error: unknown }
  | { readonly type: "retryFeed" }
  | { readonly type: "more" }
  | {
      readonly type: "moreDone";
      readonly request: number;
      readonly from: string;
      readonly page: Page<Item>;
    }
  | {
      readonly type: "moreFailed";
      readonly request: number;
      readonly from: string;
      readonly error: unknown;
    }
  | { readonly type: "reveal"; readonly uri: string };

const filterOf = (tab: string) => (TABS.find((x) => x.id === tab) ?? TABS[0]!).filter;

const headQuery = (request: number, handle: string) =>
  query<ProfileMessage, Loaded>(request, () => loadProfile(handle), {
    ok: (request, data) => ({ type: "headDone", request, data }),
    fail: (request, error) => ({ type: "headFailed", request, error }),
  });

const firstQuery = (request: number, handle: string, tab: string) =>
  query<ProfileMessage, Page<Item>>(
    request,
    (signal) => loadAuthorFeed(handle, filterOf(tab), undefined, signal),
    {
      ok: (request, page) => ({ type: "firstDone", request, page }),
      fail: (request, error) => ({ type: "firstFailed", request, error }),
    },
  );

const nextQuery = (request: number, handle: string, tab: string, from: string) =>
  query<ProfileMessage, Page<Item>>(
    request,
    (signal) => loadAuthorFeed(handle, filterOf(tab), from, signal),
    {
      ok: (request, page) => ({ type: "moreDone", request, from, page }),
      fail: (request, error) => ({ type: "moreFailed", request, from, error }),
    },
  );

const restarted = (request: number): Paged<Item> => ({
  request,
  status: loading(),
  more: "idle",
  cursor: undefined,
});

// ---- the view ----------------------------------------------------------------------------------
const statLine = (
  h: H<ProfileMessage>,
  value: number | undefined,
  label: string,
): Tree<ProfileMessage> =>
  h.el("span").children(h.el("span").attr("class", strong).children(stat(value)), ` ${label}`);

const headerView = (
  h: H<ProfileMessage>,
  loaded: Loaded,
  hidden: boolean,
): Tree<ProfileMessage> => {
  const p = loaded.profile;
  const source = hidden ? undefined : p.avatar;
  return h.el("header").children(
    h
      .el("div")
      .attr("class", banner)
      .children(
        !hidden && p.banner
          ? h.el("img").attr("class", bannerImg).attr("src", p.banner).attr("alt", "")
          : null,
      ),
    h
      .el("div")
      .attr("class", avatarRow)
      .children(
        source
          ? h
              .el("img")
              .attr("class", avatar)
              .attr("src", source)
              .attr("alt", "")
              .attr("data-profile-avatar", "")
          : h.el("span").attr("class", avatar).attr("data-profile-avatar", ""),
        h
          .el("div")
          .attr("class", ident)
          .children(
            h
              .el("h2")
              .attr("class", name)
              .children(p.displayName || p.handle),
            h.el("div").attr("class", handle).children(`@${p.handle}`),
          ),
      ),
    h
      .el("div")
      .attr("class", body)
      .children(
        p.description
          ? richText(h, { text: p.description, facets: bioFacets(p.description) })
          : null,
        h
          .el("div")
          .attr("class", counts)
          .children(
            statLine(h, p.followersCount, "followers"),
            statLine(h, p.followsCount, "following"),
            statLine(h, p.postsCount, "posts"),
          ),
      ),
  );
};

const stateView = (
  h: H<ProfileMessage>,
  kind: Failure | "hidden",
  handle: string,
  action: { readonly error?: unknown; readonly retry?: ProfileMessage } = {},
): Tree<ProfileMessage> => {
  const s = STATES[kind];
  return h
    .el("div")
    .attr("class", note)
    .attr("role", "status")
    .attr("data-state", kind)
    .children(
      h.el("h2").attr("class", stateTitle).children(s.title),
      h.el("p").children(kind === "failed" ? String(action.error) : s.text(handle)),
      action.retry === undefined
        ? null
        : h
            .el("button")
            .attr("type", "button")
            .attr("class", retry)
            .on("click", action.retry)
            .children("Try again"),
    );
};

const noteView = (h: H<ProfileMessage>, text: string): Tree<ProfileMessage> =>
  h.el("p").attr("class", note).children(text);

const tabsView = (h: H<ProfileMessage>, model: ProfileModel): Tree<ProfileMessage> =>
  h
    .el("div")
    .attr("class", tabs)
    .attr("role", "tablist")
    .children(
      TABS.map((x) =>
        h
          .el("button")
          .attr("type", "button")
          .attr("role", "tab")
          .attr("class", tab({ active: model.tab === x.id ? "yes" : "no" }))
          .attr("aria-selected", model.tab === x.id ? "true" : "false")
          .on("click", { type: "tab", tab: x.id })
          .children(x.label),
      ),
    );

const feedRow = (
  h: H<ProfileMessage>,
  item: Item,
  revealed: ReadonlySet<string>,
): Tree<ProfileMessage> => {
  const why = reason(item);
  return h.el("div").children(
    why === undefined ? null : h.el("div").attr("class", reasonLine).children(why),
    h
      .el("article")
      .attr("class", postCell)
      .children(
        post(h, item.post, {
          revealed: revealed.has(item.post.uri),
          onReveal: (uri) => ({ type: "reveal", uri }),
        }),
      ),
  );
};

const feedView = (
  h: H<ProfileMessage>,
  model: ProfileModel,
  handle: string,
): Tree<ProfileMessage> => {
  const feed = model.feed;
  if (feed.status.status === "failed") {
    return stateView(h, "failed", handle, {
      error: feed.status.error,
      retry: { type: "retryFeed" },
    });
  }
  if (feed.status.status !== "ready") return noteView(h, "Loading…");
  const items = pinnedFirst([...feed.status.data]);
  // The keyed rows are memoised by item reference, and a reveal is model state rather than item data: the cache is
  // renamed once per reveal so the row it touches is built again.
  const rows = h.for(`feed:${model.tab}:${model.revealed.size}`, items, (item) =>
    feedRow(h, item, model.revealed),
  );
  return h.el("div").children(
    items.length === 0
      ? noteView(h, "Nothing here yet.")
      : h.el("div").attr("class", feedClass).children(rows),
    feed.cursor !== undefined && feed.more === "idle"
      ? h.el("div").attr("aria-hidden", "true").attr("data-after", feed.cursor)
      : null,
    feed.more === "loading" ? noteView(h, "Loading…") : null,
    feed.more === "failed"
      ? h
          .el("p")
          .attr("class", note)
          .children(
            "Could not load more. ",
            h
              .el("button")
              .attr("type", "button")
              .attr("class", retry)
              .on("click", { type: "more" })
              .children("Try again"),
          )
      : null,
  );
};

const content = (
  h: H<ProfileMessage>,
  model: ProfileModel,
  props: ProfileProps,
): Tree<ProfileMessage> | ReadonlyArray<Tree<ProfileMessage>> => {
  const head = model.head;
  if (head.status === "failed") {
    const kind = failure(head.error);
    return stateView(h, kind, props.handle, {
      error: head.error,
      retry: kind === "failed" ? { type: "retryHead" } : undefined,
    });
  }
  if (head.status !== "ready") return noteView(h, "Loading…");
  if (head.data.verdict === "hide") return stateView(h, "hidden", props.handle);
  return [
    headerView(h, head.data, head.data.mediaHidden),
    tabsView(h, model),
    feedView(h, model, props.handle),
  ];
};

export const titleOf = (model: ProfileModel, props: ProfileProps): string => {
  const head = model.head;
  if (head.status === "ready") {
    return head.data.verdict === "hide" ? STATES.hidden.title : profileTitle(head.data.profile);
  }
  if (head.status === "failed") return STATES[failure(head.error)].title;
  return `@${props.handle}`;
};

export const ProfileScreen: Component<ProfileModel, ProfileMessage, ProfileProps> = define<
  ProfileModel,
  ProfileMessage,
  ProfileProps
>({
  name: "Profile",
  init: ($) => {
    const handle = $.props.handle;
    const tab = TABS[0]!.id;
    const model: ProfileModel = {
      request: 1,
      head: loading(),
      feed: restarted(1),
      tab,
      revealed: new Set(),
    };
    return $.set(model)
      .run(headQuery(1, handle))
      .run(firstQuery(1, handle, tab));
  },
  update: ($, message) => {
    const model = $.model;
    switch (message.type) {
      case "headDone":
        return message.request === model.request
          ? $.set({ ...model, head: ready(message.data) })
          : model;
      case "headFailed":
        return message.request === model.request
          ? $.set({ ...model, head: failed(message.error) })
          : model;
      case "retryHead": {
        const request = model.request + 1;
        const feed = restarted(model.feed.request + 1);
        return $.set({ ...model, request, head: loading(), feed })
          .run(headQuery(request, $.props.handle))
          .run(firstQuery(feed.request, $.props.handle, model.tab));
      }
      case "tab": {
        if (message.tab === model.tab) return model;
        const feed = restarted(model.feed.request + 1);
        return $.set({ ...model, tab: message.tab, feed }).run(
          firstQuery(feed.request, $.props.handle, message.tab),
        );
      }
      case "firstDone": {
        const feed = model.feed;
        if (message.request !== feed.request) return model;
        return $.set({
          ...model,
          feed: {
            ...feed,
            status: ready(message.page.items),
            more: "idle",
            cursor: message.page.cursor,
          },
        });
      }
      case "firstFailed": {
        if (message.request !== model.feed.request) return model;
        return $.set({ ...model, feed: { ...model.feed, status: failed(message.error) } });
      }
      case "retryFeed": {
        const feed = restarted(model.feed.request + 1);
        return $.set({ ...model, feed }).run(firstQuery(feed.request, $.props.handle, model.tab));
      }
      case "more": {
        const feed = model.feed;
        if (feed.cursor === undefined || feed.status.status !== "ready") return model;
        if (feed.more === "loading") return model;
        const from = feed.cursor;
        return $.set({ ...model, feed: { ...feed, more: "loading" } }).run(
          nextQuery(feed.request, $.props.handle, model.tab, from),
        );
      }
      case "moreDone": {
        const feed = model.feed;
        if (message.request !== feed.request || message.from !== feed.cursor) return model;
        const items = feed.status.status === "ready" ? feed.status.data : [];
        const page = message.page;
        if (page.items.length === 0 && page.cursor !== undefined) {
          const from = page.cursor;
          return $.set({ ...model, feed: { ...feed, more: "loading", cursor: from } }).run(
            nextQuery(feed.request, $.props.handle, model.tab, from),
          );
        }
        return $.set({
          ...model,
          feed: {
            ...feed,
            status: ready([...items, ...page.items]),
            more: "idle",
            cursor: page.cursor,
          },
        });
      }
      case "moreFailed": {
        if (message.request !== model.feed.request || message.from !== model.feed.cursor) {
          return model;
        }
        return $.set({ ...model, feed: { ...model.feed, more: "failed" } });
      }
      case "reveal":
        return $.set({ ...model, revealed: new Set(model.revealed).add(message.uri) });
    }
  },
  view: (h, model, props) => h.el("div").children(content(h, model, props)),
}).make();
