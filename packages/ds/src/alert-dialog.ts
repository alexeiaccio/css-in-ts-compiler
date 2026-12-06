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

export interface AlertDialogProps {
  readonly id?: string;
  readonly title: string;
  readonly description: string;
  readonly children?: string;
  readonly trigger?: string;
  readonly defaultOpen?: boolean;
  readonly cancel?: string;
  readonly confirm?: string;
  readonly onCancel?: () => void;
  readonly onConfirm?: () => void;
  readonly skin?: DialogSkin;
}

const cancelId = (parts: DialogParts) => `${parts.base}-cancel`;

const closeWith = (
  $: UpdateContext<DialogModel, DialogMessage, AlertDialogProps>,
  parts: DialogParts,
  done?: () => void,
) =>
  $.model.open
    ? $.set({ open: false }).run(() => {
        focusId(parts.trigger)();
        done?.();
      })
    : $.model;

export const AlertDialog: Component<DialogModel, DialogMessage, AlertDialogProps> = define<
  DialogModel,
  DialogMessage,
  AlertDialogProps
>({
  name: "AlertDialog",
  init: ($) => {
    const parts = partsOf($.props.id);
    const model: DialogModel = { open: $.props.defaultOpen ?? false };
    return model.open ? $.set(model).run(focusId(cancelId(parts))) : model;
  },
  update: ($, message) => {
    const parts = partsOf($.props.id);
    switch (message.type) {
      case "open":
        return $.model.open ? $.model : $.set({ open: true }).run(focusId(cancelId(parts)));
      case "escape":
        return closeWith($, parts, $.props.onCancel);
      case "confirm":
        return closeWith($, parts, $.props.onConfirm);
      case "close":
        return closeWith($, parts, $.props.onCancel);
      case "tab":
        return $.model.open ? $.run(tabIn(parts.dialog, message.shift)) : $.model;
      default:
        return $.model;
    }
  },
  view: (h, model, props) => {
    const skin = props.skin;
    const actions: ReadonlyArray<DialogAction> = [
      {
        part: "cancel",
        label: props.cancel ?? "No",
        message: { type: "close" },
        class: skin?.cancel,
      },
      {
        part: "confirm",
        label: props.confirm ?? "Yes",
        message: { type: "confirm" },
        class: skin?.confirm,
      },
    ];
    return renderDialog(h, {
      parts: partsOf(props.id),
      role: "alertdialog",
      open: model.open,
      title: props.title,
      description: props.description,
      children: props.children,
      trigger: props.trigger ?? "Open alert dialog",
      skin,
      actions,
    });
  },
}).make();
