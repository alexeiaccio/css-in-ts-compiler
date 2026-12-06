import * as css from "cssints" with { type: "cssints" };

import type { DialogSkin } from "./dialog-core.ts";
import type { DevtoolsSkin } from "./devtools.tsx";
import { t } from "./theme.ts" with { type: "cssints" };

const root = css.cn(
  css.display("grid"),
  css.gap(t.space.lg),
  css.position("relative"),
  css.minHeight("18rem"),
  css.padding(t.space.xl),
  css.bg(t.color.page),
  css.borderRadius(t.radius.md),
);

const trigger = css.cn(
  css.justifySelf("start"),
  css.padding(t.space.md, t.space.lg),
  css.border("1px solid", t.color.accent),
  css.borderRadius(t.radius.md),
  css.bg(t.color.accent),
  css.color(t.color.onAccent),
  css.fontSize(t.font.size),
  css.cursor("pointer"),
  css.focusVisible(css.outline("2px solid", t.color.focusRing), css.outlineOffset("2px")),
);

const backdrop = css.cn(
  css.position("absolute"),
  css.top("0"),
  css.right("0"),
  css.bottom("0"),
  css.left("0"),
  css.bg("rgb(0 0 0 / 0.35)"),
  css.borderRadius(t.radius.md),
);

const dialog = css.cn(
  css.position("absolute"),
  css.top("50%"),
  css.left("50%"),
  css.transform("translate(-50%, -50%)"),
  css.width("min(24rem, 90%)"),
  css.padding(t.space.xl),
  css.bg(t.color.surface),
  css.color(t.color.text),
  css.borderRadius(t.radius.md),
  css.boxShadow("0 24px 64px rgb(0 0 0 / 0.3)"),
  css.display("grid"),
  css.gap(t.space.md),
);

const title = css.cn(css.margin("0"), css.fontSize(t.font.sizeLg));

const body = css.cn(css.margin("0"), css.color(t.color.muted), css.fontSize(t.font.size));

const actions = css.cn(
  css.display("flex"),
  css.justifyContent("end"),
  css.gap(t.space.sm),
  css.marginBlockStart(t.space.sm),
);

const button = css.cn(
  css.padding(t.space.sm, t.space.md),
  css.borderRadius(t.radius.md),
  css.fontSize(t.font.sizeSm),
  css.cursor("pointer"),
  css.focusVisible(css.outline("2px solid", t.color.focusRing), css.outlineOffset("2px")),
);

const quiet = css.cn(
  button,
  css.border("1px solid", t.color.line),
  css.bg(t.color.surface),
  css.color(t.color.text),
);

const loud = css.cn(
  button,
  css.border("1px solid", t.color.accent),
  css.bg(t.color.accent),
  css.color(t.color.onAccent),
);

export const dialogSkin: DialogSkin = {
  root,
  trigger,
  backdrop,
  dialog,
  title,
  body,
  actions,
  confirm: loud,
  cancel: quiet,
  dismiss: quiet,
};

const stack = css.cn(css.display("grid"), css.gap(t.space.lg));

const muted = css.cn(css.color(t.color.muted));

const panel = css.cn(
  css.display("grid"),
  css.gap(t.space.sm),
  css.padding(t.space.md),
  css.border("1px solid", t.color.line),
  css.borderRadius(t.radius.md),
  css.bg(t.color.surface),
  css.color(t.color.text),
  css.fontSize(t.font.sizeSm),
);

const bar = css.cn(
  css.display("flex"),
  css.alignItems("center"),
  css.justifyContent("space-between"),
  css.gap(t.space.sm),
);

const list = css.cn(
  css.margin("0"),
  css.padding("0"),
  css.listStyle("none"),
  css.display("grid"),
  css.gap(t.space.xs),
  css.maxHeight("10rem"),
  css.overflow("auto"),
);

const row = css.cn(
  css.width("100%"),
  css.padding(t.space.sm, t.space.md),
  css.border("1px solid", "transparent"),
  css.borderRadius(t.radius.sm),
  css.bg("transparent"),
  css.color(t.color.text),
  css.fontSize(t.font.sizeSm),
  css.textAlign("start"),
  css.cursor("pointer"),
);

const current = css.cn(css.bg(t.color.accent), css.color(t.color.onAccent));

const replay = css.cn(
  css.padding(t.space.sm, t.space.md),
  css.border("1px solid", t.color.line),
  css.borderRadius(t.radius.md),
  css.bg(t.color.surface),
  css.color(t.color.text),
  css.fontSize(t.font.sizeSm),
  css.cursor("pointer"),
);

export const devtoolsSkin: DevtoolsSkin = {
  root: panel,
  bar,
  count: muted,
  list,
  row,
  current,
  replay,
  result: muted,
};

export const storyStack = stack;
