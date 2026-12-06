import {
  type DialogAction,
  type DialogMessage,
  type DialogModel,
  type DialogParts,
  type DialogSkin,
  focusId,
  partsOf,
  renderDialog,
  tabIn,
} from "./dialog-core.ts";
import { type Component, type UpdateContext, define } from "./runtime/index.ts";

export type { DialogMessage, DialogModel, DialogSkin } from "./dialog-core.ts";

export interface DialogProps {
  readonly id?: string;
  readonly title: string;
  readonly description?: string;
  readonly children?: string;
  readonly trigger?: string;
  readonly defaultOpen?: boolean;
  readonly dismissable?: boolean;
  readonly keyboardDismissDisabled?: boolean;
  readonly confirm?: string;
  readonly skin?: DialogSkin;
}

const close = ($: UpdateContext<DialogModel, DialogMessage, DialogProps>, parts: DialogParts) =>
  $.model.open ? $.set({ open: false }).run(focusId(parts.trigger)) : $.model;

export const Dialog: Component<DialogModel, DialogMessage, DialogProps> = define<
  DialogModel,
  DialogMessage,
  DialogProps
>({
  name: "Dialog",
  init: ($) => {
    const model: DialogModel = { open: $.props.defaultOpen ?? false };
    return model.open ? $.set(model).run(focusId(partsOf($.props.id).dialog)) : model;
  },
  update: ($, message) => {
    const parts = partsOf($.props.id);
    switch (message.type) {
      case "open":
        return $.model.open ? $.model : $.set({ open: true }).run(focusId(parts.dialog));
      case "escape":
        return $.props.keyboardDismissDisabled === true ? $.model : close($, parts);
      case "backdrop":
        return $.props.dismissable === false ? $.model : close($, parts);
      case "tab":
        return $.model.open ? $.run(tabIn(parts.dialog, message.shift)) : $.model;
      default:
        return close($, parts);
    }
  },
  view: (h, model, props) => {
    const skin = props.skin;
    const actions: Array<DialogAction> = [];
    if (props.confirm !== undefined) {
      actions.push({
        part: "confirm",
        label: props.confirm,
        message: { type: "confirm" },
        class: skin?.confirm,
      });
    }
    actions.push({
      part: "dismiss",
      label: "Close",
      message: { type: "close" },
      class: skin?.dismiss,
    });
    return renderDialog(h, {
      parts: partsOf(props.id),
      role: "dialog",
      open: model.open,
      title: props.title,
      description: props.description,
      children: props.children,
      trigger: props.trigger ?? "Open dialog",
      skin,
      actions,
    });
  },
}).make();
