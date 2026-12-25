import { reset } from "@cssints/reset" with { type: "cssints" };
import {
  bg,
  borderRadius,
  cn,
  color,
  display,
  fontWeight,
  gap,
  gridTemplateColumns,
  p,
  var as v,
} from "cssints" with { type: "cssints" };
import { evenlch } from "@cssints/evenlab" with { type: "cssints" };

reset();

// Twelve hues at one lightness and one chroma: the text stays readable on all of them, because Evenlab's lightness is
// the luminance and so the contrast.
const list = cn(
  display("grid"),
  gridTemplateColumns("repeat(4, minmax(0, 1fr))"),
  gap("0.5rem"),
  p("16px"),
);
const chip = cn(
  borderRadius("8px"),
  fontWeight(600),
  p("12px 8px"),
  display("grid"),
  color(v("--evenlab-text")),
);

const tones = [
  [evenlch().l(0.44).c(0.2).h(0), "0°"],
  [evenlch().l(0.44).c(0.2).h(30), "30°"],
  [evenlch().l(0.44).c(0.2).h(60), "60°"],
  [evenlch().l(0.44).c(0.2).h(90), "90°"],
  [evenlch().l(0.44).c(0.2).h(120), "120°"],
  [evenlch().l(0.44).c(0.2).h(150), "150°"],
  [evenlch().l(0.44).c(0.2).h(180), "180°"],
  [evenlch().l(0.44).c(0.2).h(210), "210°"],
  [evenlch().l(0.44).c(0.2).h(240), "240°"],
  [evenlch().l(0.44).c(0.2).h(270), "270°"],
  [evenlch().l(0.44).c(0.2).h(300), "300°"],
  [evenlch().l(0.44).c(0.2).h(330), "330°"],
] as const;

export default function App() {
  return (
    <div className={list}>
      {tones.map(([tone, label]) => (
        <div className={cn(chip, tone, bg(v("--evenlab-color")))}>{label}</div>
      ))}
    </div>
  );
}
