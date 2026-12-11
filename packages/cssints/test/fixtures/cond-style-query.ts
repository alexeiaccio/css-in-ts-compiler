import * as css from "cssints" with { type: "cssints" };

// A style query names a custom property, with a value or alone (the flag: not the initial value)
const active = css.container("style(--active)");
const dark = css.container("style(--theme: dark)");
const idle = css.container("not style(--active)");

export const live = css.cn(
  active(css.color("red")),
  dark(css.background("#0b0b0f")),
  idle(css.opacity(0.5)),
  css.container("style(--big) and style(--round)")(css.borderRadius("1rem")),
);
