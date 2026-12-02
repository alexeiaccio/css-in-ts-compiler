/**
 * The blueprint is the docs' own drawing, so this file is its oracle: a dot lands on the border of the part it names, a
 * side stacks its labels instead of overlapping them, a text part is aimed at its word, a part with no layout gets
 * nothing, and a component that changes size drags its dots with it.
 */
import type { JSX } from "@solidjs/web";
import { render } from "@solidjs/web";
import { createSignal, flush } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { Blueprint } from "./blueprint.tsx";

const frame = (): Promise<void> => {
  const shown = Promise.withResolvers<void>();
  requestAnimationFrame(() => requestAnimationFrame(() => shown.resolve()));
  return shown.promise;
};

const waitFor = async (done: () => boolean, limit = 2000): Promise<void> => {
  const start = performance.now();
  while (!done()) {
    if (performance.now() - start > limit) {
      throw new Error("waitFor timed out");
    }
    await frame();
  }
};

const live: Array<() => void> = [];

const mount = (view: () => JSX.Element): HTMLElement => {
  const root = document.createElement("div");
  document.body.append(root);
  const dispose = render(view, root);
  live.push(() => {
    dispose();
    root.remove();
  });
  flush();
  return root;
};

afterEach(() => {
  for (const dispose of live.splice(0)) {
    dispose();
  }
});

const labels = (root: HTMLElement): ReadonlyArray<HTMLElement> => [
  ...root.querySelectorAll<HTMLElement>(".blueprint__label"),
];

const labelFor = (root: HTMLElement, text: string): HTMLElement => {
  const found = labels(root).find((element) => element.textContent === text);
  if (found === undefined) {
    throw new Error(`no label ${text}`);
  }
  return found;
};

const dotFor = (root: HTMLElement, text: string): HTMLElement => {
  const dot = labelFor(root, text).nextElementSibling?.nextElementSibling;
  if (!(dot instanceof HTMLElement) || !dot.classList.contains("blueprint__dot")) {
    throw new Error(`no dot after ${text}`);
  }
  return dot;
};

const leaderFor = (root: HTMLElement, text: string): HTMLElement => {
  const leader = labelFor(root, text).nextElementSibling;
  if (!(leader instanceof HTMLElement) || !leader.classList.contains("blueprint__leader")) {
    throw new Error(`no leader after ${text}`);
  }
  return leader;
};

const partOf = (root: HTMLElement, name: string): HTMLElement => {
  const part = root.querySelector<HTMLElement>(`[data-part="${name}"]`);
  if (part === null) {
    throw new Error(`no part ${name}`);
  }
  return part;
};

const centre = (element: HTMLElement): { readonly x: number; readonly y: number } => {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
};

interface SampleProps {
  readonly height?: number;
  readonly ghost?: boolean;
}

const Sample = (props: SampleProps): JSX.Element => (
  <div style={{ display: "grid", gap: "6px" }}>
    <span
      data-part="one"
      style={{ display: "block", width: "160px", height: `${props.height ?? 24}px` }}
    />
    <span data-part="two" style={{ display: "block", width: "90px", height: "12px" }} />
    {props.ghost === true ? <span data-part="ghost" style={{ display: "none" }} /> : null}
  </div>
);

describe("Blueprint", () => {
  it("puts a dot on the border of the part a word names, and stacks a side's labels instead of overlapping them", () => {
    const root = mount(() => (
      <Blueprint
        parts={[
          { part: "one", label: "One", side: "inline-start" },
          { part: "two", label: "Two", side: "inline-start" },
        ]}
      >
        <Sample />
      </Blueprint>
    ));

    const stage = root.querySelector<HTMLElement>(".blueprint");
    expect(stage?.style.padding).toBe("96px");

    for (const [name, text] of [
      ["one", "One"],
      ["two", "Two"],
    ] as const) {
      const part = partOf(root, name).getBoundingClientRect();
      const dot = centre(dotFor(root, text));
      expect(Math.abs(dot.x - part.left)).toBeLessThan(1);
      expect(dot.y).toBeGreaterThan(part.top);
      expect(dot.y).toBeLessThan(part.bottom);
      const leader = leaderFor(root, text).getBoundingClientRect();
      expect(Math.abs(leader.right - dot.x)).toBeLessThan(1);
      expect(Math.abs(leader.top + leader.height / 2 - dot.y)).toBeLessThan(1);
    }

    const first = labelFor(root, "One").getBoundingClientRect();
    const second = labelFor(root, "Two").getBoundingClientRect();
    expect(second.top - (first.top + first.height)).toBeGreaterThanOrEqual(7);
  });

  it("aims a part of text at its word, and a part of parts at its middle", () => {
    const root = mount(() => (
      <Blueprint
        parts={[
          { part: "word", label: "Word", side: "block-start" },
          { part: "holder", label: "Holder", side: "block-end" },
        ]}
      >
        <div style={{ display: "grid", width: "220px" }}>
          <span data-part="word" style={{ display: "block" }}>
            Short
          </span>
          <div data-part="holder" style={{ display: "grid", "place-items": "center" }}>
            <span>a</span>
          </div>
        </div>
      </Blueprint>
    ));

    const word = partOf(root, "word");
    const range = document.createRange();
    range.selectNodeContents(word);
    const ink = range.getBoundingClientRect();
    expect(Math.abs(centre(dotFor(root, "Word")).x - (ink.left + ink.width / 2))).toBeLessThan(1);
    expect(ink.width).toBeLessThan(word.getBoundingClientRect().width / 2);

    const holder = partOf(root, "holder").getBoundingClientRect();
    expect(
      Math.abs(centre(dotFor(root, "Holder")).x - (holder.left + holder.width / 2)),
    ).toBeLessThan(1);
  });

  it("gives a part with no layout nothing at all, rather than a dot in the corner of the stage", () => {
    const root = mount(() => (
      <Blueprint
        parts={[
          { part: "one", label: "One", side: "block-start" },
          { part: "ghost", label: "Ghost", side: "block-end" },
        ]}
      >
        <Sample ghost />
      </Blueprint>
    ));

    expect(labelFor(root, "Ghost").style.visibility).toBe("hidden");
    expect(root.querySelectorAll(".blueprint__dot")).toHaveLength(1);
    expect(root.querySelectorAll(".blueprint__leader")).toHaveLength(1);
    const part = partOf(root, "one").getBoundingClientRect();
    const dot = centre(dotFor(root, "One"));
    expect(Math.abs(dot.y - part.top)).toBeLessThan(1);
    expect(dot.x).toBeGreaterThan(part.left);
    expect(dot.x).toBeLessThan(part.right);
  });

  it("follows the component when it changes size", async () => {
    const [height, setHeight] = createSignal(24);
    const root = mount(() => (
      <Blueprint
        parts={[
          { part: "one", label: "One", side: "inline-end" },
          { part: "two", label: "Two", side: "inline-end" },
        ]}
      >
        <Sample height={height()} />
      </Blueprint>
    ));

    const before = centre(dotFor(root, "Two")).y;
    setHeight(96);
    flush();
    await waitFor(() => centre(dotFor(root, "Two")).y > before + 20);
    const part = partOf(root, "two").getBoundingClientRect();
    const dot = centre(dotFor(root, "Two"));
    expect(Math.abs(dot.x - part.right)).toBeLessThan(1);
    expect(dot.y).toBeGreaterThan(part.top);
    expect(dot.y).toBeLessThan(part.bottom);
  });

  it("reads its sides in the stage's direction", () => {
    const root = mount(() => (
      <div dir="rtl">
        <Blueprint
          parts={[
            { part: "one", label: "One", side: "inline-start" },
            { part: "two", label: "Two", side: "inline-end" },
          ]}
        >
          <Sample />
        </Blueprint>
      </div>
    ));

    const one = partOf(root, "one").getBoundingClientRect();
    const two = partOf(root, "two").getBoundingClientRect();
    expect(Math.abs(centre(dotFor(root, "One")).x - one.right)).toBeLessThan(1);
    expect(Math.abs(centre(dotFor(root, "Two")).x - two.left)).toBeLessThan(1);
    expect(labelFor(root, "One").getBoundingClientRect().left).toBeGreaterThan(one.right);
    expect(labelFor(root, "Two").getBoundingClientRect().right).toBeLessThan(two.left);
  });
});
