import * as css from "cssints" with { type: "cssints" };

export const t = css.createTokens({
  type: {
    body: {
      $type: "typography",
      $value: {
        fontFamily: "Inter",
        fontSize: "1rem",
        fontWeight: 400,
        letterSpacing: "0",
        lineHeight: 1.5,
      },
    },
  },
});
