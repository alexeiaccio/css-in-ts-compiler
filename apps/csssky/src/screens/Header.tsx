import { createEffect } from "solid-js";
import * as css from "cssints" with { type: "cssints" };

import { narrow } from "../layout.ts" with { type: "cssints" };
import { t } from "../theme.ts" with { type: "cssints" };

const header = css.cn(
  css.position("sticky"),
  css.top(0),
  css.zIndex(5),
  css.flex().alignItems("center"),
  css.minHeight(t.layout.headerHeight),
  css.paddingInline(t.gutter.base),
  css.bg(t.color.bg),
  css.borderBottom(t.border.width, "solid", t.color.border),
  narrow(css.paddingInline(t.gutter.compact)),
);
const title = css.cn(
  css.fontSize(t.fontSize.xl),
  css.fontWeight(t.fontWeight.bold),
  css.margin("0"),
  narrow(css.fontSize(t.fontSize.lg)),
);

// The screen's title bar; it also sets the document title. `heading` hands the h1 to a screen that moves the focus into
// itself (a thread opened beside the feed).
export function Header(props: { title: string; heading?: (el: HTMLHeadingElement) => void }) {
  createEffect(
    () => props.title,
    (name) => {
      document.title = `${name} · sky`;
    },
  );
  return (
    <header class={header}>
      <h1 class={title} tabindex={-1} ref={props.heading}>
        {props.title}
      </h1>
    </header>
  );
}
