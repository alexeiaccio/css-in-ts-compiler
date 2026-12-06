import type { AppBskyFeedDefs } from "@atcute/bluesky";
import type { Command, Paged, Step, UpdateContext } from "@cssints/tea";
import { failed, loading, paged, query, ready, stepOf } from "@cssints/tea";

import { homeScreen, type Page } from "../api.ts";
import { FEEDS } from "./feeds.ts";

export type FeedItem = AppBskyFeedDefs.FeedViewPost;

/** What the screen needs from the document: a sentinel's visibility and the end of its lifetime. */
export interface Sentinel {
  look(selector: string, onVisible: () => void): void;
  dispose(): void;
}

export interface HomeProps {
  readonly sentinel: Sentinel;
}

export interface HomeModel {
  readonly active: number;
  readonly opened: ReadonlyArray<number>;
  readonly scroll: ReadonlyArray<number>;
  readonly panels: ReadonlyArray<Paged<FeedItem>>;
  readonly revealed: ReadonlySet<string>;
}

export type HomeMessage =
  | { readonly type: "select"; readonly index: number; readonly scrollY: number }
  | {
      readonly type: "first";
      readonly index: number;
      readonly request: number;
      readonly page: Page<FeedItem>;
    }
  | {
      readonly type: "firstFailed";
      readonly index: number;
      readonly request: number;
      readonly error: unknown;
    }
  | { readonly type: "more"; readonly index: number }
  | {
      readonly type: "moreDone";
      readonly index: number;
      readonly request: number;
      readonly from: string;
      readonly page: Page<FeedItem>;
    }
  | {
      readonly type: "moreFailed";
      readonly index: number;
      readonly request: number;
      readonly from: string;
      readonly error: unknown;
    }
  | { readonly type: "reveal"; readonly uri: string }
  | { readonly type: "retry"; readonly index: number };

const empty = (): HomeModel => ({
  active: 0,
  opened: [0],
  scroll: FEEDS.map(() => 0),
  panels: FEEDS.map(() => paged<FeedItem>()),
  revealed: new Set(),
});

const withPanel = (model: HomeModel, index: number, panel: Paged<FeedItem>): HomeModel => ({
  ...model,
  panels: model.panels.map((current, at) => (at === index ? panel : current)),
});

const scrollTo =
  (y: number): Command<HomeMessage> =>
  () => {
    if (typeof window !== "undefined") window.scrollTo(0, y);
  };

const observe =
  (props: HomeProps, index: number): Command<HomeMessage> =>
  (dispatch) => {
    props.sentinel.look(`[data-sentinel="${FEEDS[index]!.uri}"]`, () =>
      dispatch({ type: "more", index }),
    );
  };

const loadFirst = (model: HomeModel, index: number): Step<HomeModel, HomeMessage> => {
  const panel = model.panels[index]!;
  const request = panel.request + 1;
  const next = withPanel(model, index, {
    ...panel,
    request,
    status: loading(),
    more: "idle",
    cursor: undefined,
  });
  return stepOf<HomeModel, HomeMessage>(next).run(
    query<HomeMessage, Page<FeedItem>>(
      request,
      (signal) => homeScreen(undefined, FEEDS[index]!.uri, signal),
      {
        ok: (request, page) => ({ type: "first", index, request, page }),
        fail: (request, error) => ({ type: "firstFailed", index, request, error }),
      },
    ),
  );
};

const loadMore = (model: HomeModel, index: number): Step<HomeModel, HomeMessage> => {
  const panel = model.panels[index]!;
  const from = panel.cursor;
  if (from === undefined || panel.more === "loading") return stepOf(model);
  const next = withPanel(model, index, { ...panel, more: "loading" });
  return stepOf<HomeModel, HomeMessage>(next).run(
    query<HomeMessage, Page<FeedItem>>(
      panel.request,
      (signal) => homeScreen(from, FEEDS[index]!.uri, signal),
      {
        ok: (request, page) => ({ type: "moreDone", index, request, from, page }),
        fail: (request, error) => ({ type: "moreFailed", index, request, from, error }),
      },
    ),
  );
};

const reveal = (model: HomeModel, uri: string): HomeModel => {
  if (model.revealed.has(uri)) return model;
  const panels = model.panels.map((panel) => {
    if (panel.status.status !== "ready") return panel;
    if (!panel.status.data.some((item) => item.post.uri === uri)) return panel;
    return {
      ...panel,
      status: ready(panel.status.data.map((item) => (item.post.uri === uri ? { ...item } : item))),
    };
  });
  return { ...model, revealed: new Set([...model.revealed, uri]), panels };
};

export const init = (): Step<HomeModel, HomeMessage> => loadFirst(empty(), 0);

export const update = (
  $: UpdateContext<HomeModel, HomeMessage, HomeProps>,
  message: HomeMessage,
): Step<HomeModel, HomeMessage> => {
  switch (message.type) {
    case "select": {
      const scroll = [...$.model.scroll];
      scroll[$.model.active] = message.scrollY;
      const opened = $.model.opened.includes(message.index)
        ? $.model.opened
        : [...$.model.opened, message.index];
      const model = { ...$.model, active: message.index, opened, scroll };
      const panel = model.panels[message.index]!;
      const step = panel.request === 0 ? loadFirst(model, message.index) : $.set(model);
      return step.run(scrollTo(scroll[message.index] ?? 0)).run(observe($.props, message.index));
    }
    case "first": {
      const panel = $.model.panels[message.index]!;
      if (message.request !== panel.request) return $.set($.model);
      const next = withPanel($.model, message.index, {
        ...panel,
        status: ready(message.page.items),
        cursor: message.page.cursor,
        more: "idle",
      });
      return $.set(next).run(observe($.props, message.index));
    }
    case "firstFailed": {
      const panel = $.model.panels[message.index]!;
      if (message.request !== panel.request) return $.set($.model);
      return $.set(withPanel($.model, message.index, { ...panel, status: failed(message.error) }));
    }
    case "more":
      return loadMore($.model, message.index);
    case "moreDone": {
      const panel = $.model.panels[message.index]!;
      if (message.request !== panel.request || message.from !== panel.cursor) return $.set($.model);
      const items = panel.status.status === "ready" ? panel.status.data : [];
      const next = withPanel($.model, message.index, {
        ...panel,
        status: ready([...items, ...message.page.items]),
        cursor: message.page.cursor,
        more: "idle",
      });
      if (message.page.items.length === 0 && message.page.cursor !== undefined) {
        return loadMore(next, message.index);
      }
      return $.set(next).run(observe($.props, message.index));
    }
    case "moreFailed": {
      const panel = $.model.panels[message.index]!;
      if (message.request !== panel.request || message.from !== panel.cursor) return $.set($.model);
      return $.set(withPanel($.model, message.index, { ...panel, more: "failed" }));
    }
    case "reveal":
      return $.set(reveal($.model, message.uri));
    case "retry": {
      const panel = $.model.panels[message.index]!;
      if (panel.status.status === "failed") return loadFirst($.model, message.index);
      if (panel.more === "failed") return loadMore($.model, message.index);
      return $.set($.model);
    }
  }
};
