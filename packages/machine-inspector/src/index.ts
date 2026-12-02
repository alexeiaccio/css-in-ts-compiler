import {
  createMachine,
  type MachineDefinition,
  type MachineOptions,
  type PayloadMap,
  type TransitionRecord,
} from "@cssints/machine";
import { type Edge, layout, place, route, type RoutePoint, type Size } from "@cssints/graph-layout";

type RawTransition = string | { readonly target: string; readonly guard?: unknown };

interface RawState {
  readonly on?: Readonly<Record<string, RawTransition | readonly RawTransition[]>> | undefined;
  readonly after?: Readonly<Record<string, RawTransition | readonly RawTransition[]>> | undefined;
}

/** One transition of the machine, as the graph draws it. */
export interface InspectorTransition {
  /** The state it leaves. */
  readonly from: string;
  /** The event, or the delay of an `after` entry in ms. */
  readonly event: string;
  /** The state it enters. */
  readonly to: string;
  /** `event` for an `on` entry, `after` for a timer. */
  readonly kind: "event" | "after";
  /** Whether the transition has a guard, so an inspector can mark it conditional. */
  readonly guarded: boolean;
}

/** One step of the log: an event delivered, and where it left the machine. */
export interface InspectorStep {
  /** `clock.now()` when the event was delivered. */
  readonly at: number;
  readonly event: string;
  readonly from: string;
  readonly to: string;
  /** Whether a transition was taken. */
  readonly taken: boolean;
}

/** A state as drawn: its box, its layer and the events it accepts. */
export interface InspectorNode {
  readonly id: string;
  readonly layer: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly events: ReadonlyArray<string>;
}

/** One line as drawn: the layout bundles every event between the same two states into one edge. */
export interface InspectorEdge {
  readonly id: string;
  /** The end the line is drawn from: the model's order, so a backwards transition is drawn against its own arrow. */
  readonly source: string;
  readonly target: string;
  /** The events on the line, in declaration order, one per event however many transitions carry it. */
  readonly events: ReadonlyArray<string>;
  /** The transitions behind the line, each with the state it really leaves and enters. */
  readonly transitions: ReadonlyArray<InspectorTransition>;
  readonly points: ReadonlyArray<RoutePoint>;
  readonly curve?: string | undefined;
}

/** The drawing, and where the machine is on it. */
export interface InspectorFrame {
  readonly nodes: ReadonlyArray<InspectorNode>;
  readonly edges: ReadonlyArray<InspectorEdge>;
  /** The state the machine is in. */
  readonly current: string;
  /** The last step of the log. */
  readonly last: InspectorStep | undefined;
  /** The steps kept, oldest first. */
  readonly log: ReadonlyArray<InspectorStep>;
  /** The events the current state accepts now. */
  readonly canSend: ReadonlyArray<string>;
}

/** What the geometry needs: the box every state takes, and the gaps between them. */
export interface InspectorGeometry {
  readonly size?: Size | undefined;
  readonly spacing?: { readonly nodes?: number; readonly layers?: number } | undefined;
}

/** A live inspector: the drawing, the machine, and the events it can take. */
export interface Inspector {
  frame(): InspectorFrame;
  subscribe(listener: (frame: InspectorFrame) => void): () => void;
  send(event: string): void;
}

/** The static half: the graph of a definition, with no machine running. */
export interface InspectorDiagram {
  readonly nodes: ReadonlyArray<InspectorNode>;
  readonly edges: ReadonlyArray<InspectorEdge>;
  readonly transitions: ReadonlyArray<InspectorTransition>;
}

const isTarget = (one: RawTransition): one is string => typeof one === "string";

const listOf = (one: RawTransition | readonly RawTransition[]) =>
  Array.isArray(one) ? (one as ReadonlyArray<RawTransition>) : [one as RawTransition];

const statesOf = <C extends object, St, P extends PayloadMap>(
  definition: MachineDefinition<C, St, P>,
) => definition.states as unknown as Readonly<Record<string, RawState>>;

/**
 * Every transition the definition declares: `on` entries and `after` timers, in declaration order.
 *
 * @param {MachineDefinition<C, St, P>} definition the machine to read
 * @returns {ReadonlyArray<InspectorTransition>} the transitions, as the graph and the log use them
 */
export const transitionsOf = <C extends object, St, P extends PayloadMap>(
  definition: MachineDefinition<C, St, P>,
) => {
  const states = statesOf(definition);
  const transitions: InspectorTransition[] = [];
  for (const [from, state] of Object.entries(states)) {
    for (const kind of ["event", "after"] as const) {
      const entries = kind === "event" ? state.on : state.after;
      if (entries === undefined) {
        continue;
      }
      for (const [event, declared] of Object.entries(entries)) {
        for (const one of listOf(declared)) {
          transitions.push({
            from,
            event,
            to: isTarget(one) ? one : one.target,
            kind,
            guarded: !isTarget(one) && one.guard !== undefined,
          });
        }
      }
    }
  }
  return transitions;
};

/**
 * The graph of a definition, laid out: the states' boxes, the edges' routes and the transitions behind them.
 *
 * @param {MachineDefinition<C, St, P>} definition the machine to draw
 * @param {InspectorGeometry} geometry the box every state takes (144×44 by default) and the gaps between them
 * @returns {InspectorDiagram} the nodes, the edges and the transitions the two are built from
 */
export const diagram = <C extends object, St, P extends PayloadMap>(
  definition: MachineDefinition<C, St, P>,
  geometry: InspectorGeometry = {},
) => {
  const transitions = transitionsOf(definition);
  const ids = Object.keys(statesOf(definition));
  const size = geometry.size ?? { width: 144, height: 44 };
  const sizes: Record<string, Size> = {};
  for (const id of ids) {
    sizes[id] = size;
  }
  const position = new Map<string, number>(ids.map((id, index) => [id, index] as const));
  const keyOf = (from: string, to: string) =>
    (position.get(to) ?? 0) < (position.get(from) ?? 0) ? `${to}>${from}` : `${from}>${to}`;
  const bundles = new Map<string, InspectorTransition[]>();
  const edges: Edge[] = [];
  for (const transition of transitions) {
    const key = keyOf(transition.from, transition.to);
    const known = bundles.get(key);
    if (known === undefined) {
      bundles.set(key, [transition]);
      edges.push({ source: transition.from, target: transition.to });
      continue;
    }
    known.push(transition);
  }
  const graph = { nodes: ids, edges, sizes };
  const laid = layout(graph);
  const boxes = place(graph, laid, geometry.spacing ?? {});
  const boxOf = new Map<string, (typeof boxes)[number]>(boxes.map((box) => [box.id, box] as const));
  const layerOf = new Map<string, number>();
  laid.layers.forEach((layer, at) => layer.forEach((id) => layerOf.set(id, at)));
  const nodes = ids.map((id) => {
    const box = boxOf.get(id);
    const accepted = new Set<string>();
    for (const transition of transitions) {
      if (transition.from === id && transition.kind === "event") {
        accepted.add(transition.event);
      }
    }
    return {
      id,
      layer: layerOf.get(id) ?? 0,
      x: box?.x ?? 0,
      y: box?.y ?? 0,
      width: box?.width ?? size.width,
      height: box?.height ?? size.height,
      events: [...accepted],
    };
  });
  const lines = route(graph, laid, boxes).map((one) => {
    const bundle = bundles.get(one.id) ?? [];
    return {
      id: one.id,
      source: one.source,
      target: one.target,
      events: [...new Set(bundle.map((transition) => transition.event))],
      transitions: bundle,
      points: one.points,
      curve: one.curve,
    };
  });
  return { nodes, edges: lines, transitions };
};

/** What the live inspector needs beyond the geometry. */
export interface InspectorOptions extends InspectorGeometry {
  readonly clock?: MachineOptions["clock"];
  readonly autoStart?: boolean | undefined;
  /** How many steps the log keeps, 50 by default. */
  readonly log?: number | undefined;
}

/**
 * Run the machine and follow it: the drawing, the log, and `send` for the events a state accepts.
 *
 * @param {MachineDefinition<C, St, P>} definition the machine to run
 * @param {InspectorOptions} options the geometry, the clock, whether to start, and how many steps the log keeps
 * @returns {Inspector} the frame, a subscription to it, and `send`
 */
export const inspect = <C extends object, St, P extends PayloadMap>(
  definition: MachineDefinition<C, St, P>,
  options: InspectorOptions = {},
) => {
  const drawn = diagram(definition, options);
  const limit = options.log ?? 50;
  const steps: InspectorStep[] = [];
  const listeners = new Set<(frame: InspectorFrame) => void>();
  const machine = createMachine(definition, {
    clock: options.clock,
    autoStart: options.autoStart,
    onTransition: (record: TransitionRecord) => {
      steps.push({
        at: record.at,
        event: record.event,
        from: record.from,
        to: record.to,
        taken: record.taken,
      });
      if (steps.length > limit) {
        steps.shift();
      }
    },
  });
  const frame = () => {
    const current = machine.getState().state;
    const canSend = new Set<string>();
    for (const transition of drawn.transitions) {
      if (transition.from === current && transition.kind === "event") {
        canSend.add(transition.event);
      }
    }
    return {
      nodes: drawn.nodes,
      edges: drawn.edges,
      current,
      last: steps.at(-1),
      log: [...steps],
      canSend: [...canSend],
    };
  };
  const notify = () => {
    const next = frame();
    for (const listener of listeners) {
      listener(next);
    }
  };
  machine.subscribe(notify);
  return {
    frame,
    subscribe: (listener: (frame: InspectorFrame) => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    send: (event: string) => {
      const before = machine.getState().state;
      (machine.send as unknown as (delivered: { type: string }) => void)({ type: event });
      if (machine.getState().state === before) {
        notify();
      }
    },
  };
};
