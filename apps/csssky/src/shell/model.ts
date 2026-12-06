import type { Command, InitContext, Step, UpdateContext } from "@cssints/tea";

import { railQuery } from "../breakpoints.ts";

export const threadPath = /^\/profile\/[^/]+\/post\/[^/]+$/;

// The URL of a post drawn beside the feed: the frame splits for it, wherever it was opened from.
export const isThread = (path: string): boolean => threadPath.test(path);

/**
 * What the frame needs from the router: the location it is mounted at. Every later move arrives as
 * a `route` message, and the feed's offset is read on `leave`, before the URL changes.
 */
export interface FrameProps {
  readonly path: string;
}

export interface FrameModel {
  /** The router's last location. */
  readonly path: string;
  /** The rail's media query: true from 1100. */
  readonly wide: boolean;
  /** The feed stands beside the detail pane; a thread opened from the feed turns it on before the URL moves. */
  readonly split: boolean;
  /** The feed's offset when a route was left, keyed by the route that owned it ("/" is the feed's own). */
  readonly scroll: Readonly<Record<string, number>>;
  /** The feed's pane, not the window, held that offset: put it back once the column is whole again. */
  readonly left: boolean;
}

export type FrameMessage =
  | { readonly type: "route"; readonly path: string }
  | {
      readonly type: "leave";
      readonly to: string;
      readonly windowScroll: number;
      readonly feedScroll: number;
    }
  | { readonly type: "wide"; readonly wide: boolean };

export type PaneLook = "column" | "split" | "gone";

// Which pane the feed is drawn in: the column itself, its own scroller beside a thread, or not at all.
export const feedLook = (model: FrameModel): PaneLook =>
  model.path === "/" ? "column" : model.split ? "split" : "gone";

// The other pane: the thread's beside the feed, the whole column on every other route, or absent on the feed.
export const detailLook = (model: FrameModel): PaneLook =>
  model.split ? "split" : model.path === "/" ? "gone" : "column";

// The feed is mounted on "/" and beside a thread, and not below the rail's width, where nothing of it is on screen.
export const master = (model: FrameModel): boolean =>
  model.path === "/" || (model.split && model.wide);

// The navigation item of the open page: the router's exact match, now the frame's.
export const isCurrent = (model: FrameModel, href: string): boolean => model.path === href;

const titleOf =
  (name: string): Command<FrameMessage> =>
  () => {
    document.title = `${name} · sky`;
  };

// The window's offset, once the document is the height of one column again: the browser clamped it while the panes were up.
const scrollWindow =
  (y: number): Command<FrameMessage> =>
  () => {
    requestAnimationFrame(() => window.scrollTo(0, y));
  };

// The feed pane's own offset, once it has become the scroller.
const scrollFeed =
  (y: number): Command<FrameMessage> =>
  () => {
    const feed = document.querySelector<HTMLElement>('[data-pane="feed"]');
    if (feed !== null) feed.scrollTop = y;
  };

const watchRail = (): Command<FrameMessage> => (dispatch) => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
  const media = window.matchMedia(railQuery);
  const listen = (event: MediaQueryListEvent) => dispatch({ type: "wide", wide: event.matches });
  media.addEventListener("change", listen);
  return () => media.removeEventListener("change", listen);
};

const initialWide = (): boolean =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(railQuery).matches
    : false;

export const init = (
  $: InitContext<FrameModel, FrameMessage, FrameProps>,
): Step<FrameModel, FrameMessage> => {
  const model: FrameModel = {
    path: $.props.path,
    wide: initialWide(),
    split: isThread($.props.path),
    scroll: {},
    left: false,
  };
  return $.set(model).run(watchRail());
};

export const update = (
  $: UpdateContext<FrameModel, FrameMessage, FrameProps>,
  message: FrameMessage,
): Step<FrameModel, FrameMessage> => {
  switch (message.type) {
    case "wide":
      return $.set({ ...$.model, wide: message.wide });
    case "leave": {
      const from = $.model.path;
      if (from === "/" && isThread(message.to)) {
        return $.set({
          ...$.model,
          split: true,
          scroll: { ...$.model.scroll, "/": message.windowScroll },
          left: false,
        });
      }
      if (isThread(from) && $.model.split && $.model.wide) {
        return $.set({
          ...$.model,
          scroll: { ...$.model.scroll, [from]: message.feedScroll },
          left: true,
        });
      }
      return $.set($.model);
    }
    case "route": {
      const before = $.model.path;
      const path = message.path;
      if (path === before) return $.set($.model);
      const model: FrameModel = {
        ...$.model,
        path,
        split: isThread(path) ? $.model.split : false,
        left: path === "/" ? false : $.model.left,
      };
      const commands: Array<Command<FrameMessage>> = [];
      if (isThread(path) && before === "/" && $.model.wide) {
        const feed = $.model.scroll["/"];
        if (feed !== undefined) commands.push(scrollFeed(feed));
      }
      if (path === "/" && isThread(before) && $.model.left) {
        commands.push(scrollWindow($.model.scroll[before] ?? 0));
      }
      if (path === "/") commands.push(titleOf("Home"));
      return commands.reduce((step, command) => step.run(command), $.set(model));
    }
  }
};
