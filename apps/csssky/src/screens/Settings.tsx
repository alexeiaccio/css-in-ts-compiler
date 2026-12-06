import {
  accentColor,
  bg,
  border,
  borderBottom,
  borderRadius,
  cn,
  color,
  cursor,
  display,
  flex,
  flexGrow,
  fontSize,
  fontWeight,
  height,
  margin,
  marginBottom,
  padding,
  width,
} from "cssints" with { type: "cssints" };
import { frame } from "cssints/frame" with { type: "cssints" };
import { mount } from "@cssints/tea";
import { onCleanup } from "solid-js";

import { Header } from "../Shell.tsx";
import { apply, load, save } from "../settings.ts";
import { SettingsPanel } from "../settings/panel.ts";
import type { SettingsSkin } from "../settings/model.ts";
import { t } from "../theme.ts" with { type: "cssints" };

const section = cn(
  flex().direction("column").gap(3),
  padding(t.gutter.base),
  borderBottom(t.border.width, "solid", t.color.border),
  margin("0"),
);
const heading = cn(fontSize(t.fontSize.lg), fontWeight(t.fontWeight.bold), margin("0"));
const legend = cn(heading, padding("0"), marginBottom(t.space.md));
const hint = cn(margin("0"), color(t.color.textMedium), fontSize(t.fontSize.sm));
const row = cn(flex().alignItems("center").gap(3));
const option = cn(flex().alignItems("center").gap(2));
const control = cn(accentColor(t.color.accent), margin("0"));
const slider = cn(control, flexGrow(1));

// The derived accent colours, drawn from the tokens: they follow the slider and the mode.
const swatch = cn(
  flex().direction("column").alignItems("center").gap(1),
  fontSize(t.fontSize.xs),
  color(t.color.textMedium),
);
const chip = cn(
  width(t.avatar.feed),
  height(t.avatar.feed),
  borderRadius(t.radius.sm),
  border(t.border.width, "solid", t.color.border),
);
const swatches = [
  ["accent", cn(chip, bg(t.color.accent))],
  ["hover", cn(chip, bg(t.color.accentHover))],
  ["strong", cn(chip, bg(t.color.accentStrong))],
  ["soft", cn(chip, bg(t.color.accentSoft))],
] as const;

// The two square flags: a button made of two frames (the inner radius follows the outer one) and the two avatar sizes.
const button = cn(
  frame().radius(t.radius.button).padding(1),
  bg(t.color.accentHover),
  display("inline-flex"),
);
const buttonLabel = cn(
  frame().padding(3),
  bg(t.color.accent),
  color(t.color.onAccent),
  fontWeight(t.fontWeight.semiBold),
);
const avatar = cn(bg(t.color.accent), display("block"));
const avatarBig = cn(
  avatar,
  width(t.avatar.feed),
  height(t.avatar.feed),
  borderRadius(t.radius.avatar),
);
const avatarSmall = cn(avatar, width("24px"), height("24px"), borderRadius(t.radius.avatarSmall));

const fieldset = cn(border("0"), padding("0"), margin("0"), section);

const root = cn(display("contents"));
const undoRow = cn(
  padding(t.gutter.base),
  flex().alignItems("center").gap(3),
  borderBottom(t.border.width, "solid", t.color.border),
);
const undoButton = cn(
  padding(t.space.sm, t.space.md),
  border(t.border.width, "solid", t.color.border),
  borderRadius(t.radius.sm),
  bg("transparent"),
  color(t.color.text),
  fontSize(t.fontSize.sm),
  cursor("pointer"),
);

const skin: SettingsSkin = {
  root,
  section,
  heading,
  legend,
  hint,
  row,
  option,
  control,
  slider,
  swatch,
  chips: swatches.map(([, cls]) => cls),
  button,
  buttonLabel,
  avatarBig,
  avatarSmall,
  fieldset,
};

export default function SettingsScreen() {
  const pane = document.createElement("div");
  const instance = mount(SettingsPanel, { skin }, pane, { model: load() });
  onCleanup(() => instance.dispose());

  const canUndo = () => {
    instance.version();
    return instance.log.length > 0;
  };

  const undo = () => {
    if (instance.log.length === 0) return;
    instance.rewind(instance.log.length - 2);
    const next = instance.model();
    save(next);
    apply(next);
  };

  return (
    <>
      <Header title="Settings" />
      <div
        ref={(element) => {
          element.appendChild(pane);
        }}
      />
      <section class={undoRow}>
        <button
          type="button"
          class={undoButton}
          data-testid="undo"
          disabled={!canUndo()}
          onClick={undo}
        >
          Undo
        </button>
        <span class={hint}>One step back through the settings log.</span>
      </section>
    </>
  );
}
