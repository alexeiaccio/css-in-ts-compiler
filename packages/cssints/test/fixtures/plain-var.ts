import * as css from "cssints" with { type: "cssints" };

export const a = css.padding(css.var("--brand", "4px"));
export const b = css.color(css.var("--brand", "red"));
export const c = css.padding(css.var("--brand"));
export const d = css.cn(css.margin(css.var("--gap-page")));
