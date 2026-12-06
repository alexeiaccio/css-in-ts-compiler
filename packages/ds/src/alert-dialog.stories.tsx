import type { Meta, Story } from "@cssints/stories";
import * as css from "cssints" with { type: "cssints" };

import { AlertDialog, type AlertDialogProps } from "./alert-dialog.ts";
import type { DialogSkin } from "./dialog-core.ts";
import { useStoryHost } from "./story-host.tsx";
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

const cancel = css.cn(
  button,
  css.border("1px solid", t.color.line),
  css.bg(t.color.surface),
  css.color(t.color.text),
);

const confirm = css.cn(
  button,
  css.border("1px solid", t.color.danger),
  css.bg(t.color.danger),
  css.color(t.color.onAccent),
);

const skin: DialogSkin = {
  root,
  trigger,
  backdrop,
  dialog,
  title,
  body,
  actions,
  cancel,
  confirm,
};

const AlertDialogView = (props: AlertDialogProps) => {
  const dialog = useStoryHost(AlertDialog, props);
  return <div ref={dialog.attach} />;
};

export default {
  title: "DS/AlertDialog",
  component: AlertDialogView,
  args: {
    id: "ds-alert",
    title: "Discard notes?",
    description: "The notes will be lost, and this cannot be undone.",
    children: "Keep editing, or discard the notes for good.",
    trigger: "Discard notes",
    cancel: "Keep editing",
    confirm: "Discard",
    skin,
  },
} satisfies Meta<AlertDialogProps>;

export const Closed: Story<AlertDialogProps> = {};

export const Opened: Story<AlertDialogProps> = { name: "Opened", args: { defaultOpen: true } };
