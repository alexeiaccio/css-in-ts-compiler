import { type Component, type UpdateContext, define } from "./runtime/index.ts";

export interface DialogModel {
  readonly open: boolean;
}

export type DialogMessage =
  | { readonly type: "open" | "close" | "escape" | "backdrop" | "confirm" }
  | { readonly type: "tab"; readonly shift: boolean };

export interface DialogSkin {
  readonly root?: string;
  readonly trigger?: string;
  readonly backdrop?: string;
  readonly dialog?: string;
  readonly title?: string;
  readonly body?: string;
  readonly confirm?: string;
  readonly dismiss?: string;
}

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

interface Parts {
  readonly trigger: string;
  readonly backdrop: string;
  readonly dialog: string;
  readonly title: string;
  readonly description: string;
}

const partsOf = (props: DialogProps) => {
  const base = props.id ?? "dialog";
  return {
    trigger: `${base}-trigger`,
    backdrop: `${base}-backdrop`,
    dialog: `${base}-dialog`,
    title: `${base}-title`,
    description: `${base}-description`,
  };
};

const focusId = (id: string) => () => {
  document.getElementById(id)?.focus();
};

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

const tabIn = (id: string, shift: boolean) => () => {
  const dialog = document.getElementById(id);
  if (dialog === null) return;
  const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const current = items.findIndex((item) => item === document.activeElement);
  const last = items.length - 1;
  const next = shift
    ? current <= 0
      ? last
      : current - 1
    : current < 0 || current === last
      ? 0
      : current + 1;
  if (next < 0) dialog.focus();
  else items[next]?.focus();
};

const close = ($: UpdateContext<DialogModel, DialogMessage, DialogProps>, parts: Parts) =>
  $.model.open ? $.set({ open: false }).run(focusId(parts.trigger)) : $.model;

export const Dialog: Component<DialogModel, DialogMessage, DialogProps> = define<
  DialogModel,
  DialogMessage,
  DialogProps
>({
  name: "Dialog",
  init: ($) => {
    const model: DialogModel = { open: $.props.defaultOpen ?? false };
    return model.open ? $.set(model).run(focusId(partsOf($.props).dialog)) : model;
  },
  update: ($, message) => {
    const parts = partsOf($.props);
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
    const parts = partsOf(props);
    const skin = props.skin;
    const open = model.open;
    return h
      .el(
        "div",
        h
          .el("button")
          .attr("data-part", "trigger")
          .attr("class", skin?.trigger)
          .attr("id", parts.trigger)
          .attr("type", "button")
          .attr("aria-haspopup", "dialog")
          .attr("aria-expanded", open ? "true" : "false")
          .attr("aria-controls", parts.dialog)
          .on("click", { type: "open" })
          .children(props.trigger ?? "Open dialog"),
        h
          .el("div")
          .attr("data-part", "backdrop")
          .attr("class", skin?.backdrop)
          .attr("id", parts.backdrop)
          .attr("hidden", !open)
          .on("click", { type: "backdrop" }),
        h
          .el("div")
          .attr("data-part", "dialog")
          .attr("class", skin?.dialog)
          .attr("id", parts.dialog)
          .attr("role", "dialog")
          .attr("aria-modal", open ? "true" : undefined)
          .attr("aria-labelledby", parts.title)
          .attr("aria-describedby", props.description === undefined ? undefined : parts.description)
          .attr("tabindex", -1)
          .attr("hidden", !open)
          .on("keydown", (event) => {
            const key = (event as KeyboardEvent).key;
            if (key === "Escape") return { type: "escape" };
            if (key !== "Tab") return undefined;
            event.preventDefault();
            return { type: "tab", shift: (event as KeyboardEvent).shiftKey };
          })
          .children(
            h.el("h2").attr("id", parts.title).attr("class", skin?.title).children(props.title),
            props.description === undefined
              ? null
              : h.el("p").attr("id", parts.description).children(props.description),
            props.children === undefined
              ? null
              : h.el("p").attr("class", skin?.body).children(props.children),
            props.confirm === undefined
              ? null
              : h
                  .el("button")
                  .attr("data-part", "confirm")
                  .attr("class", skin?.confirm)
                  .attr("type", "button")
                  .on("click", { type: "confirm" })
                  .children(props.confirm),
            h
              .el("button")
              .attr("data-part", "dismiss")
              .attr("class", skin?.dismiss)
              .attr("type", "button")
              .attr("aria-label", "Close")
              .on("click", { type: "close" })
              .children("Close"),
          ),
      )
      .attr("data-part", "root")
      .attr("class", skin?.root);
  },
}).make();
