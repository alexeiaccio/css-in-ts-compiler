import { defineMachine } from "@cssints/machine";
import type { Meta, Story } from "@cssints/stories";

import { MachineInspector } from "./machine-inspector.tsx";

/**
 * The fetch machine, without its `after` timer: a story is read in a minute, and a timer that moves the machine while
 * nobody is looking would make two readers see two graphs. `loaded` accepts `FETCH` behind a guard that is never true, so
 * the drawing shows the `?` and the log shows a refused step.
 */
const fetcher = defineMachine({
  start: "idle",
  initial: { attempts: 0 },
  states: {
    idle: { on: { FETCH: "loading" } },
    loading: { on: { RESOLVE: "loaded", REJECT: "error" } },
    loaded: { on: { FETCH: [{ target: "loading", guard: (context) => context.attempts > 0 }] } },
    error: { on: { RETRY: "loading" } },
  },
});

const meta = { title: "Machine inspector" } satisfies Meta;
export default meta;

/** The machine the package's test draws: send an event from the buttons the state accepts and watch the marks move. */
export const Default: Story = {
  render: () => <MachineInspector definition={fetcher} />,
};
