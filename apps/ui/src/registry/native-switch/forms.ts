import { forms } from "@cssints/forms" with { type: "cssints" };

import { t } from "../theme.ts" with { type: "cssints" };

export const f = forms({
  accent: t.color.highlight,
  surface: t.color.surface,
  line: t.color.border,
  ink: t.color.onHighlight,
});
