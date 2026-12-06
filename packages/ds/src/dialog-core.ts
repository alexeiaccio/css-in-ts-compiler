import type { H } from "./runtime/index.ts";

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
  readonly actions?: string;
  readonly confirm?: string;
  readonly cancel?: string;
  readonly dismiss?: string;
}

export interface DialogParts {
  readonly base: string;
  readonly trigger: string;
  readonly backdrop: string;
  readonly dialog: string;
  readonly title: string;
  readonly description: string;
}

export const partsOf = (id?: string) => {
  const base = id ?? "dialog";
  return {
    base,
    trigger: `${base}-trigger`,
    backdrop: `${base}-backdrop`,
    dialog: `${base}-dialog`,
    title: `${base}-title`,
    description: `${base}-description`,
  };
};

export const focusId = (id: string) => () => {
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

export const tabIn = (id: string, shift: boolean) => () => {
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

export interface DialogAction {
  readonly part: string;
  readonly label: string;
  readonly message: DialogMessage;
  readonly class?: string;
}

export interface DialogViewProps {
  readonly parts: DialogParts;
  readonly role: "dialog" | "alertdialog";
  readonly open: boolean;
  readonly title: string;
  readonly description?: string;
  readonly children?: string;
  readonly trigger: string;
  readonly skin?: DialogSkin;
  readonly actions: ReadonlyArray<DialogAction>;
}

export const renderDialog = (h: H<DialogMessage>, view: DialogViewProps) => {
  const { parts, skin, open } = view;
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
        .children(view.trigger),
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
        .attr("role", view.role)
        .attr("aria-modal", open ? "true" : undefined)
        .attr("aria-labelledby", parts.title)
        .attr("aria-describedby", view.description === undefined ? undefined : parts.description)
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
          h.el("h2").attr("id", parts.title).attr("class", skin?.title).children(view.title),
          view.description === undefined
            ? null
            : h
                .el("p")
                .attr("id", parts.description)
                .attr("class", skin?.body)
                .children(view.description),
          view.children === undefined
            ? null
            : h.el("p").attr("class", skin?.body).children(view.children),
          h
            .el("div")
            .attr("data-part", "actions")
            .attr("class", skin?.actions)
            .children(
              view.actions.map((action) =>
                h
                  .el("button")
                  .attr("data-part", action.part)
                  .attr("class", action.class)
                  .attr("id", `${parts.base}-${action.part}`)
                  .attr("type", "button")
                  .on("click", action.message)
                  .children(action.label),
              ),
            ),
        ),
    )
    .attr("data-part", "root")
    .attr("class", skin?.root);
};
