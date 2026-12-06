import type { Meta, Story } from "@cssints/stories";
import * as css from "cssints" with { type: "cssints" };
import { Show, createSignal, onCleanup, onSettled } from "solid-js";

import { Dialog, type DialogMessage, type DialogModel, type DialogProps } from "./dialog.ts";
import { type DevtoolsSkin, RuntimeDevtools } from "./devtools.tsx";
import { type Instance, mount } from "./runtime/index.ts";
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

const accept = css.cn(
  css.padding(t.space.sm, t.space.md),
  css.border("1px solid", t.color.accent),
  css.borderRadius(t.radius.md),
  css.bg(t.color.accent),
  css.color(t.color.onAccent),
  css.fontSize(t.font.sizeSm),
  css.cursor("pointer"),
  css.focusVisible(css.outline("2px solid", t.color.focusRing), css.outlineOffset("2px")),
);

const dismiss = css.cn(
  css.justifySelf("end"),
  css.padding(t.space.sm, t.space.md),
  css.border("1px solid", t.color.line),
  css.borderRadius(t.radius.md),
  css.bg(t.color.surface),
  css.color(t.color.text),
  css.fontSize(t.font.sizeSm),
  css.cursor("pointer"),
  css.focusVisible(css.outline("2px solid", t.color.focusRing), css.outlineOffset("2px")),
);

const skin = { root, trigger, backdrop, dialog, title, body, confirm: accept, dismiss };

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

const devtoolsSkin: DevtoolsSkin = {
  root: panel,
  bar,
  count: muted,
  list,
  row,
  current,
  replay,
  result: muted,
};

interface Mounted {
  host?: HTMLDivElement;
  instance?: Instance<DialogModel, DialogMessage>;
}

const useDialog = (props: DialogProps) => {
  const [instance, setInstance] = createSignal<Instance<DialogModel, DialogMessage>>();
  const mounted: Mounted = {};
  onCleanup(() => mounted.instance?.dispose());
  onSettled(() => {
    if (mounted.host !== undefined && mounted.instance === undefined) {
      mounted.instance = mount(Dialog, { ...props }, mounted.host);
      setInstance(mounted.instance);
    }
  });
  const attach = (element: HTMLDivElement) => {
    mounted.host = element;
  };
  return { instance, attach };
};

const DialogView = (props: DialogProps) => {
  const dialog = useDialog(props);
  return <div ref={dialog.attach} />;
};

const DialogLogView = (props: DialogProps) => {
  const dialog = useDialog(props);
  return (
    <div class={stack}>
      <div ref={dialog.attach} />
      <Show when={dialog.instance()}>
        {(instance) => (
          <RuntimeDevtools
            instance={instance()}
            label={(message) => message.type}
            skin={devtoolsSkin}
          />
        )}
      </Show>
    </div>
  );
};

export default {
  title: "DS/Dialog",
  component: DialogView,
  args: {
    id: "ds-dialog",
    title: "Add delivery address",
    description: "A modal dialog: Escape closes it and the focus returns to the trigger.",
    children: "The open state is the model, so the log can replay and rewind it.",
    trigger: "Open dialog",
    confirm: "Save",
    skin,
  },
} satisfies Meta<DialogProps>;

export const Closed: Story<DialogProps> = {};

export const Opened: Story<DialogProps> = { name: "Opened", args: { defaultOpen: true } };

export const WithTheLog: Story<DialogProps> = {
  name: "With the log",
  render: (args) => <DialogLogView {...args} />,
};
