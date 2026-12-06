import type { AppBskyFeedDefs } from "@atcute/bluesky";
import type { Facet } from "@atcute/bluesky-richtext-segmenter";
import {
  alignSelf,
  aspectRatio,
  bg,
  border,
  borderColor,
  borderRadius,
  cn,
  color,
  containerName,
  containerType,
  cv,
  display,
  filter,
  flex,
  flexShrink,
  fontSize,
  fontWeight,
  gap,
  grid,
  gridColumn,
  gridRow,
  gridTemplateColumns,
  group,
  height,
  hover,
  inset,
  left,
  lineHeight,
  margin,
  marginTop,
  maxHeight,
  minHeight,
  minWidth,
  objectFit,
  overflow,
  overflowWrap,
  padding,
  pointerEvents,
  position,
  textDecoration,
  textOverflow,
  top,
  transform,
  WebkitBoxOrient,
  WebkitLineClamp,
  whiteSpace,
  width,
  within,
  zIndex,
} from "cssints" with { type: "cssints" };
import { frame } from "cssints/frame" with { type: "cssints" };
import { surface } from "cssints/surface" with { type: "cssints" };
import type { Child, H, Tree } from "@cssints/tea";

import { mediaHidden, postVerdict } from "../api.ts";
import type { Quote } from "../api.ts";
import { ph } from "../icons.ts" with { type: "cssints" };
import { t } from "../theme.ts" with { type: "cssints" };
import { wide } from "./layout.ts" with { type: "cssints" };
import {
  ago,
  count,
  embedParts,
  fullTime,
  gridOf,
  hostOf,
  parts,
  postHref,
  quoteMedia,
  recordOf,
  safeHref,
  stats,
} from "./model.ts";
import type { Feature, Media, Tile } from "./model.ts";

// The cell is the container the card's width is read from. The card is a frame (rounded, padded, bordered) on a surface
// one tonal step above the feed's; the quote and the media inside it are concentric with it and a step from it.
export const postCell = cn(containerType("inline-size"), containerName("post"));
// The focused post of a thread is the same card with bigger text; its timestamp and counts come in a row of their own.
const card = cv({
  base: cn(
    group(),
    frame().radius(t.radius.xl).padding(2).border(t.border.width),
    wide(frame().padding(3)),
    surface().lighten(0.04),
    borderColor(t.color.border),
    grid().templateColumns("auto minmax(0, 1fr)").columnGap(t.space.sm).rowGap(t.space.xs),
  ),
  variants: { look: { focus: fontSize(t.fontSize.xl) } },
});
export const tombClass = cn(
  frame().radius(t.radius.xl).padding(3).border(t.border.width),
  surface().lighten(0.04),
  borderColor(t.color.border),
  color(t.color.textMedium),
  fontSize(t.fontSize.sm),
);

// Narrow: the avatar sits in a row with the name, the text runs full width under it. Wide: the avatar is a column beside
// the name and the text.
const avatarSlot = cn(
  gridColumn("1"),
  gridRow("1"),
  alignSelf("start"),
  wide(gridRow("1 / span 2")),
);
const head = cn(
  gridColumn("2"),
  gridRow("1"),
  flex().alignItems("baseline").gap(t.space.xs),
  minWidth("0"),
  alignSelf("center"),
  wide(alignSelf("start")),
);
const body = cn(gridColumn("1 / -1"), gridRow("2"), minWidth("0"), wide(gridColumn("2")));
const name = cn(
  fontWeight(t.fontWeight.bold),
  color(t.color.text),
  textDecoration("none"),
  overflow("hidden"),
  textOverflow("ellipsis"),
  whiteSpace("nowrap"),
  flexShrink(1),
);
const meta = cn(
  color(t.color.textMedium),
  fontSize(t.fontSize.sm),
  textDecoration("none"),
  whiteSpace("nowrap"),
  overflow("hidden"),
  textOverflow("ellipsis"),
  hover(textDecoration("underline")),
);
// The timestamp turns from muted to full colour while the pointer is anywhere on the card (the card is a group).
const time = cn(meta, flexShrink(0), within(hover)(color(t.color.text)));

const guard = position("relative");
const content = flex().direction("column").gap(t.space.sm);
const blurred = cn(
  filter("blur(14px)"),
  pointerEvents("none"),
  overflow("hidden"),
  maxHeight("16rem"),
);
const reveal = cn(
  position("absolute"),
  top("50%"),
  left("50%"),
  transform("translate(-50%, -50%)"),
  padding(t.space.sm, t.space.lg),
  borderRadius(t.radius.button),
  border(t.border.width, "solid", t.color.borderStrong),
  bg(t.color.bg),
  color(t.color.text),
  fontWeight(t.fontWeight.semiBold),
);

const stamp = cn(color(t.color.textMedium), fontSize(t.fontSize.sm), marginTop(t.space.sm));
const counts = cn(
  flex().wrap("wrap").gap(t.space.lg),
  fontSize(t.fontSize.sm),
  color(t.color.textMedium),
  marginTop(t.space.sm),
);
const num = cn(fontWeight(t.fontWeight.bold), color(t.color.text));

const actions = cn(
  flex().alignItems("center").gap(t.space._3xl),
  color(t.color.textMedium),
  fontSize(t.fontSize.sm),
  marginTop(t.space.sm),
);
const action = cn(flex().alignItems("center").gap(t.space.xs), minWidth("3rem"));
const actionIcon = fontSize(t.fontSize.xl);
const replyIcon = cn(ph("chat-circle"), actionIcon);
const repostIcon = cn(ph("repeat"), actionIcon);
const likeIcon = cn(ph("heart"), actionIcon);

// ---- text ------------------------------------------------------------------------------------
export const textClass = cn(
  margin("0"),
  whiteSpace("pre-wrap"),
  overflowWrap("anywhere"),
  lineHeight(t.lineHeight.snug),
);
const link = cn(color(t.color.link), textDecoration("none"), hover(textDecoration("underline")));

// ---- avatars ---------------------------------------------------------------------------------
const avatarClass = cv({
  base: cn(display("block"), flexShrink(0), objectFit("cover"), bg(t.color.bgMuted)),
  variants: {
    size: {
      lg: cn(width(t.avatar.feed), height(t.avatar.feed), borderRadius(t.radius.avatar)),
      sm: cn(width("20px"), height("20px"), borderRadius(t.radius.avatarSmall)),
    },
  },
  defaultVariants: { size: "lg" },
});

// ---- media -----------------------------------------------------------------------------------
// Every media box is a frame with no padding of its own: inside the card its radius is the card's inner radius, inside
// the quote it is the quote's, so the three corners stay concentric without a radius written here.
const mediaBox = cn(frame(), position("relative"), overflow("hidden"));
const block = display("block");

// The columns come from the card's width ("post" container), the variant from how many images there are.
const mediaGrid = cv({
  base: cn(display("grid"), gap(t.space._2xs)),
  variants: {
    n: {
      "1": gridTemplateColumns("minmax(0, 1fr)"),
      "2": gridTemplateColumns("repeat(2, minmax(0, 1fr))"),
      "3": cn(
        gridTemplateColumns("repeat(2, minmax(0, 1fr))"),
        wide(gridTemplateColumns("repeat(3, minmax(0, 1fr))")),
      ),
      "4": gridTemplateColumns("repeat(2, minmax(0, 1fr))"),
      gallery: cn(
        gridTemplateColumns("repeat(2, minmax(0, 1fr))"),
        wide(gridTemplateColumns("repeat(4, minmax(0, 1fr))")),
      ),
    },
  },
  defaultVariants: { n: "1" },
});
// With three images the first is a banner across a narrow card and one of three columns in a wide one.
const mediaCell = cv({
  base: cn(display("block"), position("relative"), minWidth("0")),
  variants: {
    banner: {
      yes: cn(gridColumn("1 / -1"), wide(gridColumn("auto"))),
      no: zIndex(0),
    },
  },
  defaultVariants: { banner: "no" },
});
const pic = cv({
  base: cn(display("block"), width("100%"), objectFit("cover"), bg(t.color.bgMuted)),
  variants: {
    shape: {
      single: maxHeight("34rem"), // the ratio is inline (data); a tall image is cropped
      tile: aspectRatio("4 / 3"),
      banner: cn(aspectRatio("16 / 9"), wide(aspectRatio("4 / 3"))),
    },
  },
});
const more = cn(
  position("absolute"),
  inset("0"),
  flex().alignItems("center").justifyContent("center"),
  bg("rgb(0 0 0 / 0.5)"),
  color("#ffffff"),
  fontSize(t.fontSize.xl),
  fontWeight(t.fontWeight.bold),
);

const ext = cn(
  frame().border(t.border.width),
  surface().contrast(0.03),
  borderColor(t.color.border),
  display("block"),
  overflow("hidden"),
  textDecoration("none"),
  color(t.color.text),
);
const extBody = cn(
  flex().direction("column").gap(t.space._2xs),
  padding(t.space.md),
  minWidth("0"),
);
const muted = cn(color(t.color.textMedium), fontSize(t.fontSize.sm));
const extHost = cn(muted, overflow("hidden"), textOverflow("ellipsis"), whiteSpace("nowrap"));
const extTitle = cn(fontWeight(t.fontWeight.semiBold), overflowWrap("anywhere"));
const extDesc = cn(
  muted,
  margin("0"),
  display("-webkit-box"), // -webkit-line-clamp needs the box in every engine (LightningCSS adds nothing)
  WebkitBoxOrient("vertical"),
  WebkitLineClamp(2),
  overflow("hidden"),
  overflowWrap("anywhere"),
);

const play = cn(
  position("absolute"),
  top("50%"),
  left("50%"),
  transform("translate(-50%, -50%)"),
  flex().alignItems("center").justifyContent("center"),
  width("3.5rem"),
  height("3.5rem"),
  borderRadius(t.radius.full),
  bg("rgb(0 0 0 / 0.6)"),
  color("#ffffff"),
  fontSize("1.75rem"),
);

// ---- the quote -------------------------------------------------------------------------------
// A tonal step from the card (surface().contrast: darker on a light card, lighter on a dark one) and concentric with it.
const quoteClass = cn(
  frame().padding(1).border(t.border.width),
  surface().contrast(0.03),
  borderColor(t.color.border),
  flex().direction("column").gap(t.space.xs),
);
const quoteBody = cn(
  flex().direction("column").gap(t.space.xs),
  padding(t.space.sm),
  minWidth("0"),
);
const quoteHead = cn(
  flex().alignItems("center").gap(t.space.xs),
  color(t.color.textMedium),
  fontSize(t.fontSize.sm),
  textDecoration("none"),
  minWidth("0"),
);
const quoteName = cn(
  color(t.color.text),
  fontWeight(t.fontWeight.semiBold),
  overflow("hidden"),
  textOverflow("ellipsis"),
  whiteSpace("nowrap"),
);
const quoteTomb = cn(padding(t.space.sm), color(t.color.textMedium), fontSize(t.fontSize.sm));

const gone = {
  hidden: "Post hidden",
  blocked: "Blocked post",
  detached: "The author removed this post from the quote",
  notFound: "Post not found",
};

// ---- the feed --------------------------------------------------------------------------------
// The base surface of a list of cards: each card is a tonal step above it, each quote a step from its card.
export const feedClass = cn(
  surface().color(t.color.bgMuted),
  flex().direction("column").gap(t.space.sm),
  padding(t.gutter.compact),
  minHeight("100%"),
);

export const feed = <Message>(h: H<Message>, children: Child<Message>): Tree<Message> =>
  h.el("div").attr("class", feedClass).children(children);

export const tomb = <Message>(h: H<Message>, label: string): Tree<Message> =>
  h.el("div").attr("class", tombClass).children(label);

// `src` is undefined when the account has none or its profile is labeled adult (mediaHidden): a plain disc then.
export const avatar = <Message>(
  h: H<Message>,
  props: { src?: string; size?: "lg" | "sm" },
): Tree<Message> =>
  props.src
    ? h
        .el("img")
        .attr("class", avatarClass({ size: props.size }))
        .attr("src", props.src)
        .attr("alt", "")
        .attr("loading", "lazy")
    : h.el("span").attr("class", avatarClass({ size: props.size }));

// The text as its facets: a link goes to feature.uri (http and https only), a mention to the profile route.
export const richBody = <Message>(
  h: H<Message>,
  props: { text: string; facets?: Facet<Feature>[] },
): ReadonlyArray<Child<Message>> =>
  parts(props.text, props.facets).map((part) =>
    part.link
      ? h
          .el("a")
          .attr("class", link)
          .attr("href", part.link)
          .attr("target", "_blank")
          .attr("rel", "noopener noreferrer nofollow")
          .children(part.text)
      : part.mention
        ? h.el("a").attr("class", link).attr("href", `/profile/${part.mention}`).children(part.text)
        : part.tag
          ? h.el("span").attr("class", link).children(part.text)
          : part.text,
  );

export const richText = <Message>(
  h: H<Message>,
  props: { text: string; facets?: Facet<Feature>[] },
): Tree<Message> => h.el("p").attr("class", textClass).children(richBody(h, props));

const tiles = <Message>(h: H<Message>, media: Media & { tiles: Tile[] }): Tree<Message> => {
  const n = gridOf(media);
  return h
    .el("div")
    .attr("class", cn(mediaBox, mediaGrid({ n })))
    .children(
      media.tiles.map((tile, index) => {
        const banner = n === "3" && index === 0;
        return h
          .el("a")
          .attr("class", mediaCell({ banner: banner ? "yes" : "no" }))
          .attr("href", safeHref(tile.full))
          .attr("target", "_blank")
          .attr("rel", "noopener noreferrer")
          .children(
            h
              .el("img")
              .attr("class", pic({ shape: n === "1" ? "single" : banner ? "banner" : "tile" }))
              .attr("style", n === "1" ? `aspect-ratio: ${tile.ratio}` : undefined)
              .attr("src", tile.thumb)
              .attr("alt", tile.alt)
              .attr("loading", "lazy"),
            media.kind === "gallery" && index === 3 && media.more > 0
              ? h.el("span").attr("class", more).children(`+${media.more}`)
              : null,
          );
      }),
    );
};

const external = <Message>(h: H<Message>, media: Media & { kind: "external" }): Tree<Message> =>
  h
    .el("a")
    .attr("class", ext)
    .attr("href", safeHref(media.uri))
    .attr("target", "_blank")
    .attr("rel", "noopener noreferrer nofollow")
    .children(
      media.thumb
        ? h
            .el("img")
            .attr("class", pic({ shape: "tile" }))
            .attr("style", "aspect-ratio: 1.91 / 1")
            .attr("src", media.thumb)
            .attr("alt", "")
            .attr("loading", "lazy")
        : null,
      h
        .el("div")
        .attr("class", extBody)
        .children(
          h.el("span").attr("class", extHost).children(hostOf(media.uri)),
          h.el("span").attr("class", extTitle).children(media.title),
          media.description ? h.el("p").attr("class", extDesc).children(media.description) : null,
        ),
    );

// No HLS player: the poster with a play mark, linking to the post on bsky.app. A gif has no mark.
const video = <Message>(
  h: H<Message>,
  media: Media & { kind: "video" },
  href: string,
): Tree<Message> =>
  h
    .el("a")
    .attr("class", cn(mediaBox, block))
    .attr("href", href)
    .attr("target", "_blank")
    .attr("rel", "noopener noreferrer")
    .attr("aria-label", media.alt || "Play the video on bsky.app")
    .children(
      h
        .el("img")
        .attr("class", pic({ shape: "single" }))
        .attr("style", `aspect-ratio: ${media.ratio}`)
        .attr("src", media.poster)
        .attr("alt", "")
        .attr("loading", "lazy"),
      media.gif
        ? null
        : h
            .el("span")
            .attr("class", play)
            .children(h.el("span").attr("class", cn(ph("play-fill")))),
    );

// One media embed; `href` is where a video plays (on bsky.app).
const mediaView = <Message>(h: H<Message>, media: Media, href: string): Tree<Message> =>
  media.kind === "external"
    ? external(h, media)
    : media.kind === "video"
      ? video(h, media, href)
      : tiles(h, media);

const quoteCard = <Message>(h: H<Message>, quote: Quote): Tree<Message> => {
  if (quote.kind === "hidden")
    return h
      .el("div")
      .attr("class", quoteClass)
      .children(h.el("div").attr("class", quoteTomb).children(gone.hidden));
  if (quote.kind === "gone")
    return h
      .el("div")
      .attr("class", quoteClass)
      .children(h.el("div").attr("class", quoteTomb).children(gone[quote.why]));
  const record = recordOf(quote.post);
  const media = quoteMedia(quote.post);
  return h
    .el("div")
    .attr("class", quoteClass)
    .children(
      h
        .el("div")
        .attr("class", quoteBody)
        .children(
          h
            .el("a")
            .attr("class", quoteHead)
            .attr("href", postHref(quote.post))
            .children(
              avatar(h, { src: quote.post.author.avatar, size: "sm" }),
              h
                .el("span")
                .attr("class", quoteName)
                .children(quote.post.author.displayName || quote.post.author.handle),
              h.el("span").children(`@${quote.post.author.handle}`),
              h.el("span").children("· ", ago(record.createdAt ?? quote.post.indexedAt)),
            ),
          record.text ? richText(h, { text: record.text, facets: record.facets }) : null,
        ),
      media ? mediaView(h, media, `https://bsky.app${postHref(quote.post)}`) : null,
    );
};

// The embed of a post: its media first, then the quote (a post can have both: recordWithMedia).
export const embed = <Message>(
  h: H<Message>,
  post: AppBskyFeedDefs.PostView,
): ReadonlyArray<Child<Message>> => {
  const { media, quote } = embedParts(post);
  const href = `https://bsky.app${postHref(post)}`;
  return [media ? mediaView(h, media, href) : null, quote ? quoteCard(h, quote) : null];
};

const countOf = <Message>(
  h: H<Message>,
  icon: string,
  label: string,
  value: number | undefined,
): Tree<Message> =>
  h
    .el("span")
    .attr("class", action)
    .attr("aria-label", label)
    .children(h.el("span").attr("class", icon), count(value));

// A post as a card: author, text, embed, counts. A moderated post is hidden or blurred behind a reveal button.
export const post = <Message>(
  h: H<Message>,
  view: AppBskyFeedDefs.PostView,
  options: { focus?: boolean; revealed: boolean; onReveal: (uri: string) => Message },
): Tree<Message> => {
  const verdict = postVerdict(view);
  const covered = verdict === "warn" && !options.revealed;
  const record = recordOf(view);
  return verdict === "hide"
    ? tomb(h, gone.hidden)
    : h
        .el("div")
        .attr("class", card({ look: options.focus ? "focus" : undefined }))
        .children(
          h
            .el("div")
            .attr("class", avatarSlot)
            .children(
              avatar(h, {
                src: mediaHidden(view.author.did, view.author.labels)
                  ? undefined
                  : view.author.avatar,
              }),
            ),
          h
            .el("div")
            .attr("class", head)
            .children(
              h
                .el("a")
                .attr("class", name)
                .attr("href", `/profile/${view.author.handle}`)
                .children(view.author.displayName || view.author.handle),
              h.el("span").attr("class", meta).children(`@${view.author.handle}`),
              options.focus
                ? null
                : h
                    .el("a")
                    .attr("class", time)
                    .attr("href", postHref(view))
                    .children("· ", ago(record.createdAt ?? view.indexedAt)),
            ),
          h
            .el("div")
            .attr("class", body)
            .children(
              h
                .el("div")
                .attr("class", guard)
                .children(
                  h
                    .el("div")
                    .attr("class", covered ? cn(content, blurred) : content)
                    .attr("inert", covered)
                    .children(
                      record.text
                        ? richText(h, { text: record.text, facets: record.facets })
                        : null,
                      embed(h, view),
                    ),
                  covered
                    ? h
                        .el("button")
                        .attr("class", reveal)
                        .attr("type", "button")
                        .on("click", () => options.onReveal(view.uri))
                        .children("Show anyway")
                    : null,
                ),
              options.focus
                ? h
                    .el("div")
                    .attr("class", stamp)
                    .children(fullTime(record.createdAt ?? view.indexedAt))
                : null,
              options.focus
                ? h
                    .el("div")
                    .attr("class", counts)
                    .children(
                      stats(view).map((s) =>
                        h
                          .el("span")
                          .children(h.el("span").attr("class", num).children(s.n), " ", s.label),
                      ),
                    )
                : null,
              h
                .el("div")
                .attr("class", actions)
                .children(
                  countOf(h, replyIcon, `${view.replyCount ?? 0} replies`, view.replyCount),
                  countOf(h, repostIcon, `${view.repostCount ?? 0} reposts`, view.repostCount),
                  countOf(h, likeIcon, `${view.likeCount ?? 0} likes`, view.likeCount),
                ),
            ),
        );
};
