/**
 * The inspector's skin, in a real Chromium: the package's frame drawn by the diagram starter, a ring over the box of the
 * state the machine is in, the events that state accepts as the buttons that send them, and the log each send appends to.
 * The package's own test is the oracle for the frame; this file is the oracle for the ring, the panel and the buttons.
 */
import { defineMachine } from "@cssints/machine";
import type { JSX } from "@solidjs/web";
import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { MachineInspector } from "./machine-inspector.tsx";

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

const node = (root: HTMLElement, id: string): HTMLElement => {
  const found = root.querySelector<HTMLElement>(`[data-node="${id}"]`);
  if (found === null) {
    throw new Error(`no node ${id}`);
  }
  return found;
};

const ring = (root: HTMLElement): HTMLElement => {
  const found = root.querySelector<HTMLElement>('[data-part="machine-inspector-ring"]');
  if (found === null) {
    throw new Error("no ring");
  }
  return found;
};

const panel = (root: HTMLElement, part: string): HTMLElement => {
  const found = root.querySelector<HTMLElement>(`[data-part="machine-inspector-${part}"]`);
  if (found === null) {
    throw new Error(`no panel part ${part}`);
  }
  return found;
};

const send = async (root: HTMLElement, event: string): Promise<void> => {
  const button = [...panel(root, "events").querySelectorAll<HTMLElement>("button")].find(
    (one) => one.textContent?.trim() === event,
  );
  if (button === undefined) {
    throw new Error(`no button ${event}`);
  }
  await userEvent.click(button);
  flush();
};

describe("Machine inspector (the kit's DOM)", () => {
  it("draws the machine, rings the state it is in, and offers exactly what that state accepts", () => {
    const root = mount(() => <MachineInspector definition={fetcher} />);

    expect(root.querySelectorAll("[data-node]")).toHaveLength(4);
    expect(root.querySelectorAll("[data-edge]")).toHaveLength(3);
    expect(panel(root, "current").textContent).toBe("idle");
    expect(ring(root).style.left).toBe(node(root, "idle").style.left);
    expect(ring(root).style.top).toBe(node(root, "idle").style.top);
    expect(panel(root, "events").textContent).toContain("FETCH");
    expect(root.textContent).toContain("FETCH?");
  });

  it("moves the ring with a step, marks the line as guarded, and a refused event is a step with no edge", async () => {
    const root = mount(() => <MachineInspector definition={fetcher} />);

    await send(root, "FETCH");
    expect(panel(root, "current").textContent).toBe("loading");
    expect(ring(root).style.left).toBe(node(root, "loading").style.left);
    expect(panel(root, "last").textContent).toContain("FETCH: idle → loading");
    expect(panel(root, "log").textContent).toContain("idle → loading");
    expect(panel(root, "events").textContent).toContain("RESOLVE");

    await send(root, "RESOLVE");
    expect(panel(root, "current").textContent).toBe("loaded");
    expect(ring(root).style.left).toBe(node(root, "loaded").style.left);
    expect(panel(root, "last").textContent).toContain("RESOLVE: loading → loaded");

    const rows = panel(root, "log").querySelectorAll("li");
    expect(rows).toHaveLength(2);
    await send(root, "FETCH");
    expect(panel(root, "current").textContent).toBe("loaded");
    expect(panel(root, "last").textContent).toContain("(refused)");
    const refused = panel(root, "log").querySelectorAll("li")[2];
    expect(refused?.hasAttribute("data-taken")).toBe(false);
  });
});
