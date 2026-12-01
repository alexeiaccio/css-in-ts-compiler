import {
  type QuintModelValue,
  decodeDefinition,
  makeReferenceModel,
  violatedInvariants,
} from "@quint-machine/core";
import { describe, expect, it } from "vite-plus/test";
import { explore, stateKey } from "@quint-machine/core/testing";
import definitionJson from "../../src/patterns/switch-drag.model.generated.json";
import { switchDragBridge } from "../../src/patterns/switch-drag.bridge";
import { parseScenarioFile, replayScenario, specDriver } from "../../src/scenario";
import scenarios from "../../scenarios/patterns/switch-drag.spec.json";

// Spec-only verification for specs/patterns/switch-drag.qnt: a fallback switch rail's drag — the phase
// (idle, pressed, dragging), the value at the press, the 4 px threshold, the midpoint and the platform's click that
// follows a drag release. `explore` walks the eight actions (the two nondet pools expand to both values) and checks
// every invariant after every step.

const definition = decodeDefinition(definitionJson);
const model = makeReferenceModel(definition);

const invariants = model.invariants.map((invariant) => invariant.name);

const step = (state: QuintModelValue, event: Record<string, unknown>): QuintModelValue => {
  const next = model.transition(state, event);
  expect(violatedInvariants(model, next)).toEqual([]);
  return next;
};

const run = (
  start: QuintModelValue,
  ...events: ReadonlyArray<Record<string, unknown>>
): QuintModelValue => events.reduce<QuintModelValue>((state, event) => step(state, event), start);

const initial = model.initial;
const pressed = run(initial, { _tag: "press" });
const dragging = run(pressed, { _tag: "move", across: false });
const crossed = run(pressed, { _tag: "move", across: true });

describe("patterns switch-drag (spec-only)", () => {
  it("declares every invariant the spec owns", () => {
    expect(invariants).toEqual([
      "DraggingMoved",
      "PressHoldsTheValue",
      "SuppressionFollowsTheDrag",
      "CrossedOnlyAfterAMove",
    ]);
  });

  it("invariants have teeth on hand-built bad states", () => {
    // a drag that has not travelled, in both directions of the threshold
    expect(violatedInvariants(model, { ...initial, phase: "dragging" })).toEqual(["DraggingMoved"]);
    expect(violatedInvariants(model, { ...initial, phase: "dragging", moved: true })).toEqual([]);

    // a value that turned while the pointer was down: the press holds it
    expect(violatedInvariants(model, { ...pressed, checked: true })).toEqual([
      "PressHoldsTheValue",
    ]);
    expect(
      violatedInvariants(model, { ...dragging, moved: true, checked: true, from: false }),
    ).toEqual(["PressHoldsTheValue"]);

    // suppression without a drag, and a suppression that lies about the turn
    expect(violatedInvariants(model, { ...initial, suppressed: true })).toEqual([
      "SuppressionFollowsTheDrag",
    ]);
    const released = run(crossed, { _tag: "release" });
    expect(violatedInvariants(model, released)).toEqual([]);
    expect(violatedInvariants(model, { ...released, crossed: false })).toEqual([
      "SuppressionFollowsTheDrag",
    ]);
    expect(violatedInvariants(model, { ...released, checked: false })).toEqual([
      "SuppressionFollowsTheDrag",
    ]);

    // a crossing nobody read: crossed is written only by a move past the threshold
    expect(violatedInvariants(model, { ...initial, crossed: true })).toEqual([
      "CrossedOnlyAfterAMove",
    ]);
  });

  it("starts idle, unchecked, enabled", () => {
    expect(initial).toMatchObject({
      checked: false,
      phase: "idle",
      from: false,
      moved: false,
      crossed: false,
      suppressed: false,
      disabled: false,
    });
  });

  it("a press holds the value and a move under the threshold is not a drag", () => {
    expect(pressed).toMatchObject({ phase: "pressed", from: false, moved: false, crossed: false });
    const jiggle = run(pressed, { _tag: "move_near" });
    expect(jiggle).toMatchObject({ phase: "pressed", moved: false, crossed: false });
    // a release from pressed changes nothing, and the platform's click is what toggles
    expect(run(pressed, { _tag: "release" })).toMatchObject({ phase: "idle", checked: false });
    expect(run(pressed, { _tag: "release" }, { _tag: "click" })).toMatchObject({ checked: true });
  });

  it("a move past the threshold starts the drag and reads the midpoint", () => {
    expect(dragging).toMatchObject({
      phase: "dragging",
      moved: true,
      crossed: false,
      checked: false,
    });
    expect(crossed).toMatchObject({
      phase: "dragging",
      moved: true,
      crossed: true,
      checked: false,
    });

    // a far move in either direction is still the drag, and a jiggle keeps the side it read
    expect(run(crossed, { _tag: "move", across: true })).toMatchObject({
      phase: "dragging",
      crossed: true,
    });
    expect(run(crossed, { _tag: "move_near" })).toMatchObject({
      phase: "dragging",
      moved: true,
      crossed: true,
    });
  });

  it("a release commits across the midpoint and suppresses the platform's click", () => {
    const on = run(crossed, { _tag: "release" });
    expect(on).toMatchObject({
      phase: "idle",
      checked: true,
      from: false,
      moved: true,
      crossed: true,
      suppressed: true,
    });
    // the click the browser sends next changes nothing, and only the one after it toggles
    expect(run(on, { _tag: "click" })).toMatchObject({ checked: true, suppressed: false });
    expect(run(on, { _tag: "click" }, { _tag: "click" })).toMatchObject({ checked: false });

    // a drag that came back restores the value and still swallows the click
    const back = run(crossed, { _tag: "move", across: false }, { _tag: "release" });
    expect(back).toMatchObject({ phase: "idle", checked: false, suppressed: true });
    expect(run(back, { _tag: "click" })).toMatchObject({ checked: false, suppressed: false });
  });

  it("a cancel puts the value back and leaves nothing to swallow", () => {
    expect(run(crossed, { _tag: "cancel" })).toMatchObject({
      phase: "idle",
      checked: false,
      suppressed: false,
    });
    // and the value goes back even from an on switch dragged toward off
    const on = run(initial, { _tag: "click" }, { _tag: "press" }, { _tag: "move", across: false });
    expect(on).toMatchObject({ checked: true, from: true, phase: "dragging" });
    expect(run(on, { _tag: "cancel" })).toMatchObject({ checked: true, phase: "idle" });
  });

  it("a disabled switch does not begin a gesture, and disabling mid-drag keeps it", () => {
    const off = step(initial, { _tag: "set_disabled", off: true });
    expect(off).toMatchObject({ disabled: true });
    // the press is inert: no phase, no threshold, no value
    expect(run(off, { _tag: "press" })).toMatchObject({ phase: "idle", moved: false });
    expect(
      run(off, { _tag: "press" }, { _tag: "move", across: true }, { _tag: "release" }),
    ).toMatchObject({
      phase: "idle",
      checked: false,
      suppressed: false,
    });
    // disabled between the press and the release: the gesture is already the pointer's
    const stuck = step(crossed, { _tag: "set_disabled", off: true });
    expect(stuck).toMatchObject({ disabled: true, phase: "dragging", checked: false });
    expect(run(stuck, { _tag: "release" })).toMatchObject({ checked: true, suppressed: true });
  });

  it("no reachable state violates an invariant (bounded exploration)", () => {
    const report = explore(model, { maxDepth: 6, maxStates: 20_000 });
    expect(report.violations).toEqual([]);
    const distinct = new Set(report.states.map((state) => stateKey(model, state)));
    expect(distinct.size).toBeGreaterThan(30);
  });
});

describe("switch drag scenarios (spec driver)", () => {
  const file = parseScenarioFile(scenarios);
  for (const scenario of file.scenarios) {
    it(scenario.id, async () => {
      const result = await replayScenario(scenario, switchDragBridge, (config) =>
        specDriver(model, switchDragBridge, config),
      );
      // our own scenarios must be expressible: an `unsupported` here is a gap in the bridge, not a step we drop
      expect(result.status).toBe("passed");
    });
  }
});
