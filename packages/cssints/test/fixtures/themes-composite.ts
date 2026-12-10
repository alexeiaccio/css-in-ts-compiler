import * as css from "cssints" with { type: "cssints" };

// the DTCG composites: a family list, a gradient (an image), a border and a transition, with no syntax of their own
export const t = css.createTokens({
  co: {
    font: {
      $type: "fontFamily",
      body: { $value: ["Inter", "Helvetica Neue", "sans-serif"] },
      mono: { $value: "ui-monospace" },
    },
    gradient: {
      $type: "gradient",
      fade: {
        $value: [
          { color: "#ffffff", position: 0 },
          { color: { colorSpace: "oklch", components: [0.5, 0.2, 260] }, position: 1 },
        ],
      },
    },
    border: {
      $type: "border",
      card: { $value: { width: { value: 1, unit: "px" }, style: "solid", color: "#111111" } },
      hair: { $value: "1px dashed black" },
    },
    transition: {
      $type: "transition",
      fade: {
        $value: {
          duration: { value: 200, unit: "ms" },
          delay: "0ms",
          timingFunction: [0, 0, 0.3, 1],
        },
      },
      spin: { $value: { duration: "1s", delay: "0s", timingFunction: "ease-in-out" } },
    },
  },
});

export const use = css.cn(
  css.fontFamily(t.co.font.body),
  css.backgroundImage(t.co.gradient.fade),
  css.border(t.co.border.card),
  css.transition(t.co.transition.fade),
);
