import type { MachineDefinition, PayloadMap } from "@cssints/machine";
import { inspect } from "@cssints/machine-inspector";
import type { JSX } from "@solidjs/web";
import * as css from "cssints" with { type: "cssints" };
import { For, Show, createSignal, onSettled, untrack } from "solid-js";

import { Button } from "../button/button.tsx";
import {
  Diagram,
  type DiagramEdgeInput,
  type DiagramLabelBand,
  type DiagramNodeInput,
} from "../diagram/diagram.tsx";
import { t } from "../theme.ts" with { type: "cssints" };

export interface MachineInspectorProps<C extends object, St, P extends PayloadMap> {
  /** The definition to run; its state and payload types are the machine's. */
  readonly definition: MachineDefinition<C, St, P>;
  /** How many steps the log keeps; the package's own 50 by default. */
  readonly log?: number | undefined;
  readonly class?: string | undefined;
}

const rootClass = css.cn(css.display("grid"), css.gap(t.space._3), css.alignContent("start"));
const stageClass = css.cn(
  css.position("relative"),
  css.display("grid"),
  css.minWidth("0"),
  css.overflowX("auto"),
);

const ringClass = css.cn(
  css.position("absolute"),
  css.pointerEvents("none"),
  css.borderRadius(t.radius.md),
  css.boxShadow("inset 0 0 0 2px", t.color.highlight),
  css.transition("left 120ms, top 120ms"),
);

const panelClass = css.cn(
  css.display("grid"),
  css.gap(t.space._2),
  css.padding(t.space._3),
  css.border("1px solid", t.color.border),
  css.borderRadius(t.radius.md),
  css.fontSize(t.font.sizeSm),
);

const rowClass = css.cn(
  css.display("flex"),
  css.flexWrap("wrap"),
  css.alignItems("center"),
  css.gap(t.space._2),
);

const logClass = css.cn(
  css.display("grid"),
  css.gap(t.space._1),
  css.margin("0"),
  css.padding("0"),
  css.listStyle("none"),
  css.fontFamily("ui-monospace, monospace"),
  css.fontSize(t.font.sizeSm),
);

const quietClass = css.cn(css.color(t.color.muted));
const refusedClass = css.cn(css.color(t.color.muted), css.textDecoration("line-through"));

/**
 * A state machine as an inspector sees it: the states and transitions as a diagram, the state the machine is in ringed,
 * and beside it the events that state accepts (as buttons that send them) and the log of what each send did.
 *
 * The drawing is the `Diagram` starter, so the keyboard, the live region and the routes are its own; the skin keeps the
 * state the package reports and puts one ring over the box of the current node, in the frame's own coordinates. The ring
 * is a layer rather than a recolour because a node is the starter's own button and a skin cannot paint one from outside.
 * A label gets a band at the middle of its two boxes: the starter places a label along a diagonal line otherwise, and a
 * machine's short edges would put the words over the nodes. A machine that never moves draws no ring and an empty log.
 *
 * @param {MachineInspectorProps} props the definition to run, and how many steps the log keeps
 * @returns {JSX.Element} the diagram, the events the current state accepts, and the log
 */
export const MachineInspector = <C extends object, St, P extends PayloadMap>(
  props: MachineInspectorProps<C, St, P>,
): JSX.Element => {
  const inspector = untrack(() =>
    inspect(props.definition, {
      log: props.log,
      size: { width: 116, height: 48 },
      spacing: { nodes: 40, layers: 172 },
    }),
  );
  const [frame, setFrame] = createSignal(inspector.frame());

  onSettled(() => inspector.subscribe(setFrame));

  const nodes = (): ReadonlyArray<DiagramNodeInput> =>
    frame().nodes.map((node) => ({
      id: node.id,
      label: node.id,
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
    }));

  const edges = (): ReadonlyArray<DiagramEdgeInput> =>
    frame().edges.map((edge) => ({
      id: edge.id,
      from: edge.source,
      to: edge.target,
      label: edge.events
        .map((event) =>
          edge.transitions.some((one) => one.event === event && one.guarded) ? `${event}?` : event,
        )
        .join(" · "),
    }));

  const labelSlots = (): Readonly<Record<string, DiagramLabelBand>> => {
    const slots: Record<string, DiagramLabelBand> = {};
    for (const edge of frame().edges) {
      const a = frame().nodes.find((node) => node.id === edge.source);
      const b = frame().nodes.find((node) => node.id === edge.target);
      if (a === undefined || b === undefined) {
        continue;
      }
      const middle = {
        x: (a.x + a.width / 2 + b.x + b.width / 2) / 2,
        y: (a.y + a.height / 2 + b.y + b.height / 2) / 2,
      };
      slots[`${a.id}>${b.id}`] = { x: middle.x - 72, y: middle.y - 28, width: 144, height: 18 };
    }
    return slots;
  };

  const current = () => frame().nodes.find((node) => node.id === frame().current);

  return (
    <div data-part="machine-inspector" class={css.cn(rootClass, props.class)}>
      <div class={stageClass} data-part="machine-inspector-stage">
        <Diagram
          nodes={nodes()}
          edges={edges()}
          labelSlots={labelSlots()}
          labels={{ diagram: "State machine", edges: "transitions" }}
        />
        <Show when={current()}>
          {(node) => (
            <span
              data-part="machine-inspector-ring"
              aria-hidden="true"
              class={ringClass}
              style={{
                left: `${node().x}px`,
                top: `${node().y}px`,
                width: `${node().width}px`,
                height: `${node().height}px`,
              }}
            />
          )}
        </Show>
      </div>
      <section data-part="machine-inspector-panel" class={panelClass}>
        <p class={rowClass}>
          <span class={quietClass}>Current</span>
          <b data-part="machine-inspector-current">{frame().current}</b>
          <Show when={frame().last}>
            {(step) => (
              <span class={quietClass} data-part="machine-inspector-last">
                last {step().event}: {step().from} → {step().to}
                {step().taken ? "" : " (refused)"}
              </span>
            )}
          </Show>
        </p>
        <div class={rowClass} data-part="machine-inspector-events">
          <For
            each={frame().canSend}
            fallback={<span class={quietClass}>The state accepts no event.</span>}
          >
            {(event) => (
              <Button size="sm" tone="quiet" onClick={() => inspector.send(event)}>
                {event}
              </Button>
            )}
          </For>
        </div>
        <Show when={frame().log.length > 0} fallback={<span class={quietClass}>No step yet.</span>}>
          <ol class={logClass} data-part="machine-inspector-log">
            <For each={frame().log}>
              {(step) => (
                <li
                  class={step.taken ? undefined : refusedClass}
                  data-taken={step.taken ? "true" : undefined}
                >
                  {step.event} · {step.from} → {step.to}
                </li>
              )}
            </For>
          </ol>
        </Show>
      </section>
    </div>
  );
};
