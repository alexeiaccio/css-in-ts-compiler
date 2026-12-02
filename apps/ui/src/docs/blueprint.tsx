import type { JSX } from "@solidjs/web";
import { For, Show, createSignal, onSettled } from "solid-js";

import "./blueprint.css";

/** The gutter a label is read from, in the stage's own direction: `inline-start` is the right in an RTL stage. */
export type BlueprintSide = "inline-start" | "inline-end" | "block-start" | "block-end";

/** One thing a blueprint names: the `data-part` inside it, the word beside it, and the logical side that word sits on. */
export interface BlueprintPart {
  readonly part: string;
  readonly label: string;
  readonly side: BlueprintSide;
}

export interface BlueprintProps {
  /** What to name, in reading order: a side's labels are stacked by their targets, so two never overlap. */
  readonly parts: ReadonlyArray<BlueprintPart>;
  /** The room a label keeps from the component, 96 px by default. A label wider than the gutter runs into it. */
  readonly gutter?: number;
  readonly children: JSX.Element;
}

interface Spot {
  readonly x: number;
  readonly y: number;
  readonly line: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly dot: { readonly x: number; readonly y: number };
}

interface Named {
  readonly part: BlueprintPart;
  readonly label: HTMLElement;
  readonly width: number;
  readonly height: number;
  readonly at: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly anchor: { readonly x: number; readonly y: number };
}

const DEFAULT_GUTTER = 96;
const INSET = 4;
const LABEL_GAP = 8;
const LEADER_GAP = 6;
const EDGE = 2;

const clamp = (value: number, low: number, high: number): number =>
  Math.min(Math.max(value, low), Math.max(low, high));

const SIDES = ["left", "right", "top", "bottom"] as const;

type PhysicalSide = (typeof SIDES)[number];

const PHYSICAL_LTR: Readonly<Record<BlueprintSide, PhysicalSide>> = {
  "inline-start": "left",
  "inline-end": "right",
  "block-start": "top",
  "block-end": "bottom",
};

const PHYSICAL_RTL: Readonly<Record<BlueprintSide, PhysicalSide>> = {
  "inline-start": "right",
  "inline-end": "left",
  "block-start": "top",
  "block-end": "bottom",
};

/**
 * The side a logical side lands on in a stage's direction: the inline axis follows `direction`, the block axis does not.
 * A vertical `writing-mode` would move the block axis too and is not modelled — an anatomy of a sideways component is
 * another picture.
 *
 * @param {BlueprintSide} side the side the caller named
 * @param {boolean} rtl whether the stage's computed `direction` is `rtl`
 * @returns {PhysicalSide} the side the geometry works in
 */
const physicalSide = (side: BlueprintSide, rtl: boolean): PhysicalSide =>
  (rtl ? PHYSICAL_RTL : PHYSICAL_LTR)[side];

/**
 * Where a label aims: the middle of the text a part holds, when it holds nothing but text (a label's word, a hint), or
 * the middle of the part's box. An `input` has no text node for a range to measure, so it answers with its box.
 *
 * @param {HTMLElement} element the part
 * @param {DOMRect} frame the stage, whose origin the answer is in
 * @returns {{ x: number; y: number } | undefined} the point, or undefined when the part is not text
 */
const anchorOf = (
  element: HTMLElement,
  frame: DOMRect,
): { readonly x: number; readonly y: number } | undefined => {
  if (element.children.length > 0 || (element.textContent ?? "").trim() === "") {
    return undefined;
  }
  const range = document.createRange();
  range.selectNodeContents(element);
  const ink = range.getBoundingClientRect();
  if (ink.width === 0 && ink.height === 0) {
    return undefined;
  }
  return { x: ink.left - frame.left + ink.width / 2, y: ink.top - frame.top + ink.height / 2 };
};

/**
 * The anatomy of a component, drawn in the DOM: each named `data-part` gets a label in a gutter, a leader along one axis
 * and a dot on the part's border — the picture a component page shows, measured from the component it is showing rather
 * than drawn beside it, so it cannot drift from the code.
 *
 * The labels are the only thing a blueprint knows; the geometry is three rules. A label is centred on its target on the
 * stacking axis and pushed along past the label before it, so a side never overlaps. The leader leaves the label's inner
 * edge and stops on the part's border, clamped into the part when the label had to move. The dot sits on that border, so
 * a reader can find the part the word names. A part that holds nothing but text is aimed at its text (a label's word, a
 * hint); a part that holds parts is aimed at its middle. The sides are logical — `inline-start`, `inline-end`,
 * `block-start`, `block-end` — and are read in the stage's own `direction`, so the same anatomy mirrors with the page
 * instead of keeping its labels on a physical hedge.
 *
 * A part that is absent, or laid out at no size (a hidden hint, a closed panel), gets nothing: an empty box would put a
 * dot in the corner of the stage. The stage is measured after mount and on every resize of it or of its children.
 *
 * @param {BlueprintProps} props what to name and what to name it on
 * @returns {JSX.Element} the component inside its gutters, the labels and the leaders over it
 */
export const Blueprint = (props: BlueprintProps): JSX.Element => {
  const gutter = (): number => props.gutter ?? DEFAULT_GUTTER;
  const [spots, setSpots] = createSignal<ReadonlyMap<BlueprintPart, Spot>>(new Map());
  const labels = new Map<BlueprintPart, HTMLElement>();
  let stage: HTMLDivElement | undefined;
  let content: HTMLDivElement | undefined;

  const measure = (frame: DOMRect, box: HTMLElement): ReadonlyArray<Named> =>
    props.parts.flatMap((part) => {
      const element = box.querySelector<HTMLElement>(`[data-part="${part.part}"]`);
      const label = labels.get(part);
      const rect = element === null ? undefined : element.getBoundingClientRect();
      if (element === null || label === undefined || rect === undefined) {
        return [];
      }
      if (rect.width === 0 && rect.height === 0) {
        return [];
      }
      const at = {
        x: rect.left - frame.left,
        y: rect.top - frame.top,
        width: rect.width,
        height: rect.height,
      };
      return [
        {
          part,
          label,
          width: label.offsetWidth,
          height: label.offsetHeight,
          at,
          anchor: anchorOf(element, frame) ?? { x: at.x + at.width / 2, y: at.y + at.height / 2 },
        },
      ];
    });

  const relayout = (): void => {
    const root = stage;
    const box = content;
    if (root === undefined || box === undefined) {
      return;
    }
    const frame = root.getBoundingClientRect();
    const named = measure(frame, box);
    const next = new Map<BlueprintPart, Spot>();
    const rtl = getComputedStyle(root).direction === "rtl";

    for (const side of SIDES) {
      const vertical = side === "left" || side === "right";
      const mine = named.filter((entry) => physicalSide(entry.part.side, rtl) === side);
      mine.sort((a, b) => (vertical ? a.anchor.y - b.anchor.y : a.anchor.x - b.anchor.x));

      let cursor = INSET;
      for (const entry of mine) {
        const span = vertical ? entry.height : entry.width;
        const target = vertical ? entry.anchor.y : entry.anchor.x;
        const start = Math.max(target - span / 2, cursor);
        cursor = start + span + LABEL_GAP;

        const middleX = clamp(
          start + entry.width / 2,
          entry.at.x + EDGE,
          entry.at.x + entry.at.width - EDGE,
        );
        const middleY = clamp(
          start + entry.height / 2,
          entry.at.y + EDGE,
          entry.at.y + entry.at.height - EDGE,
        );
        const x =
          side === "left" ? INSET : side === "right" ? frame.width - INSET - entry.width : start;
        const y =
          side === "top" ? INSET : side === "bottom" ? frame.height - INSET - entry.height : start;

        if (vertical) {
          const from =
            side === "left"
              ? INSET + entry.width + LEADER_GAP
              : entry.at.x + entry.at.width + LEADER_GAP;
          const to = side === "left" ? entry.at.x : frame.width - INSET - entry.width - LEADER_GAP;
          next.set(entry.part, {
            x,
            y,
            line: { x: from, y: middleY, width: Math.max(0, to - from), height: 1 },
            dot: { x: side === "left" ? entry.at.x : entry.at.x + entry.at.width, y: middleY },
          });
          continue;
        }
        const from =
          side === "top"
            ? INSET + entry.height + LEADER_GAP
            : entry.at.y + entry.at.height + LEADER_GAP;
        const to = side === "top" ? entry.at.y : frame.height - INSET - entry.height - LEADER_GAP;
        next.set(entry.part, {
          x,
          y,
          line: { x: middleX, y: from, width: 1, height: Math.max(0, to - from) },
          dot: { x: middleX, y: side === "top" ? entry.at.y : entry.at.y + entry.at.height },
        });
      }
    }
    setSpots(next);
  };

  onSettled(() => {
    relayout();
    const watcher = new ResizeObserver(() => relayout());
    if (stage !== undefined) {
      watcher.observe(stage);
    }
    if (content !== undefined) {
      watcher.observe(content);
    }
    return () => watcher.disconnect();
  });

  return (
    <div
      class="blueprint"
      ref={(element) => {
        stage = element;
      }}
      style={{ padding: `${gutter()}px` }}
    >
      <div
        class="blueprint__content"
        ref={(element) => {
          content = element;
        }}
      >
        {props.children}
      </div>
      <For each={props.parts}>
        {(part) => {
          const spot = (): Spot | undefined => spots().get(part);
          return (
            <>
              <span
                class="blueprint__label"
                ref={(element) => {
                  labels.set(part, element);
                }}
                style={{
                  left: `${spot()?.x ?? 0}px`,
                  top: `${spot()?.y ?? 0}px`,
                  visibility: spot() === undefined ? "hidden" : "visible",
                }}
              >
                {part.label}
              </span>
              <Show when={spot()}>
                {(place) => (
                  <>
                    <div
                      class="blueprint__leader"
                      aria-hidden="true"
                      style={{
                        left: `${place().line.x}px`,
                        top: `${place().line.y}px`,
                        width: `${place().line.width}px`,
                        height: `${place().line.height}px`,
                      }}
                    />
                    <i
                      class="blueprint__dot"
                      aria-hidden="true"
                      style={{ left: `${place().dot.x}px`, top: `${place().dot.y}px` }}
                    />
                  </>
                )}
              </Show>
            </>
          );
        }}
      </For>
    </div>
  );
};
