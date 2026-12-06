import type { AppBskyFeedDefs } from "@atcute/bluesky";
import { calc, token, width } from "cssints" with { type: "cssints" };
import { define, failed, loading, query, ready, type Command, type Remote } from "@cssints/tea";
import type { H, Tree } from "@cssints/tea";

import { feedClass, post, postCell } from "../post/view.ts";
import { t } from "../theme.ts" with { type: "cssints" };

type PostView = AppBskyFeedDefs.PostView;
const MOD = "did:plc:ar7c4by46qjdydhdevvrndac";
type ExternalEmbed = Extract<
  NonNullable<PostView["embed"]>,
  { $type: "app.bsky.embed.external#view" }
>;

// Every embed kind, from posts recorded once by scripts/record-posts.mjs (dev server only: the route is not in a build).
// Five cases the API never gave us are the recorded posts with one field changed.
function samples(r: Record<string, PostView>): Record<string, PostView> {
  const quote = r.quote!;
  const quoteWith = (quoted: unknown): PostView => ({
    ...quote,
    embed: { $type: "app.bsky.embed.record#view", record: quoted } as PostView["embed"],
  });
  const external = r.external!.embed as ExternalEmbed;
  return {
    ...r,
    externalLong: {
      ...r.external!,
      embed: {
        ...external,
        external: {
          ...external.external,
          description:
            "In April 2025, Bluesky raised $100 million in Series B funding led by Bain Capital Crypto. Since our Series A, we've grown the network and the team, and shipped a lot.",
        },
      },
    },
    quoteNotFound: quoteWith({
      $type: "app.bsky.embed.record#viewNotFound",
      uri: "at://did:plc:x/app.bsky.feed.post/1",
      notFound: true,
    }),
    quoteDetached: quoteWith({
      $type: "app.bsky.embed.record#viewDetached",
      uri: "at://did:plc:x/app.bsky.feed.post/1",
      detached: true,
    }),
    blurred: {
      ...r.images2!,
      labels: [{ src: MOD, uri: r.images2!.uri, val: "!warn", cts: "" }],
    },
  };
}

// ?w=360 (or 600) fixes the card width (the feed padding comes on top), to see the layout follow it: the page sets
// --dev-width, the class adds the gutters.
const devWidth = token.length("0px", "dev-width");
const fixed = width(calc(devWidth, "+", 2, "*", t.gutter.compact));
const loadingNote = "Loading…";

export interface DevProps {
  readonly width: string | undefined;
}

export interface DevModel {
  readonly request: number;
  readonly posts: Remote<ReadonlyArray<readonly [string, PostView]>>;
  readonly revealed: ReadonlySet<string>;
}

export type DevMessage =
  | {
      readonly type: "loaded";
      readonly request: number;
      readonly posts: ReadonlyArray<readonly [string, PostView]>;
    }
  | { readonly type: "failed"; readonly request: number; readonly error: unknown }
  | { readonly type: "retry" }
  | { readonly type: "reveal"; readonly uri: string };

const load = (request: number): Command<DevMessage> =>
  query<DevMessage, ReadonlyArray<readonly [string, PostView]>>(
    request,
    async () =>
      Object.entries(
        samples((await import("../../test/fixtures/posts.json")).default as never),
      ) as ReadonlyArray<readonly [string, PostView]>,
    {
      ok: (request, posts) => ({ type: "loaded", request, posts }),
      fail: (request, error) => ({ type: "failed", request, error }),
    },
  );

const row = <Message>(
  h: H<Message>,
  name: string,
  view: PostView,
  revealed: boolean,
  onReveal: (uri: string) => Message,
) =>
  h
    .el("div")
    .attr("data-sample", name)
    .children(
      h
        .el("article")
        .attr("class", postCell)
        .children(post(h, view, { revealed, onReveal })),
    );

export const devView = () =>
  define<DevModel, DevMessage, DevProps>({
    name: "DevPosts",
    init: ($) => $.set({ request: 1, posts: loading(), revealed: new Set() }).run(load(1)),
    update: ($, message) => {
      switch (message.type) {
        case "loaded":
          if (message.request !== $.model.request) return $.model;
          return $.set({ ...$.model, posts: ready(message.posts) });
        case "failed":
          if (message.request !== $.model.request) return $.model;
          return $.set({ ...$.model, posts: failed(message.error) });
        case "retry": {
          const request = $.model.request + 1;
          return $.set({ ...$.model, request, posts: loading() }).run(load(request));
        }
        case "reveal":
          return $.set({ ...$.model, revealed: new Set([...$.model.revealed, message.uri]) });
      }
    },
    view: (h, model, props): Tree<DevMessage> => {
      const body = (): Tree<DevMessage> => {
        if (model.posts.status === "loading" || model.posts.status === "idle")
          return h.el("p").children(loadingNote);
        if (model.posts.status === "failed")
          return h
            .el("p")
            .children(`Could not read the recorded posts: ${String(model.posts.error)}`);
        return h
          .el("div")
          .attr("class", feedClass)
          .children(
            model.posts.data.map(([name, view]) =>
              row(h, name, view, model.revealed.has(view.uri), (uri) => ({ type: "reveal", uri })),
            ),
          );
      };
      return h
        .el("div")
        .attr("class", props.width === undefined ? undefined : fixed)
        .attr("style", props.width === undefined ? undefined : `--dev-width: ${props.width}px`)
        .children(body());
    },
  }).make();
