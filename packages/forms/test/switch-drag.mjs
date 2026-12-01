// The rail drag of a fallback switch: the machine on @cssints/machine driven through the harness (the threshold, the
// commit, the cancel, the swallowed click, disabled), then the same scenarios that check the spec ("switch-drag.spec.json")
// replayed against the machine through the bridge's driver, then the differential walk of the generated model and the
// machine over the same alphabet. The DOM is apps/ui's native-switch browser test; this file is the gesture's oracle.
// Run: bun test/switch-drag.mjs
import assert from "node:assert/strict";

import {
  differentialWalk,
  parseScenarioFile,
  replayScenario,
  specDriver,
} from "@cssints/apg-specs/scenario";
import {
  switchDragBridge,
  switchDragConfig,
  switchDragDriver,
  switchDragProbe,
  switchDragSteps,
} from "@cssints/apg-specs/patterns/switch-drag.bridge";
import definitionJson from "@cssints/apg-specs/patterns/switch-drag.model.json" with { type: "json" };
import scenarios from "@cssints/apg-specs/scenarios/patterns/switch-drag.spec.json" with { type: "json" };
import { harness } from "@cssints/machine";
import { decodeDefinition, makeReferenceModel } from "@quint-machine/core";

import { createSwitchDrag, switchDragDefinition } from "../src/switch-drag.ts";

const model = makeReferenceModel(decodeDefinition(definitionJson));

const press = (checked = false) => ({ type: "press", checked });
const move = (distance, pastMidpoint) => ({ type: "move", distance, pastMidpoint });
const release = { type: "release" };
const cancel = { type: "cancel" };
const click = { type: "click" };

const at = (run) => run.machine.getState();

// --- the harness: the machine alone, no browser, no DOM ------------------------------------------------------------

{
  const run = harness(switchDragDefinition);
  assert.equal(at(run).state, "idle");

  run.send(press());
  assert.equal(at(run).state, "pressed");
  assert.equal(at(run).context.from, false);

  // a move under the 4 px threshold is not a drag, and neither is the release: the platform's click toggles
  run.send(move(3, true));
  assert.equal(at(run).state, "pressed");
  assert.equal(at(run).context.crossed, false);
  run.send(release);
  assert.equal(at(run).state, "idle");
  assert.equal(at(run).context.checked, false);
  assert.equal(at(run).context.suppressed, false);
  run.send(click);
  assert.equal(at(run).context.checked, true);
}

// the threshold is configurable, and the kit's default is 4
{
  const run = harness(switchDragDefinition);
  run.send(press());
  run.send(move(4, true));
  assert.equal(at(run).state, "pressed", "4 px is not past 4");
  run.send(move(5, true));
  assert.equal(at(run).state, "dragging");

  const wide = createSwitchDrag({ threshold: 8 });
  wide.machine.send(press());
  wide.machine.send(move(6, true));
  assert.equal(wide.dragging(), false);
  wide.machine.send(move(9, true));
  assert.equal(wide.dragging(), true);
}

// a drag past the midpoint commits once on release, and the platform's click after it changes nothing
{
  const run = harness(switchDragDefinition);
  run.send(press());
  run.send(move(9, true));
  assert.equal(at(run).state, "dragging");
  assert.deepEqual(
    [at(run).context.checked, at(run).context.crossed, at(run).context.moved],
    [false, true, true],
  );

  run.send(release);
  assert.equal(at(run).state, "idle");
  assert.equal(at(run).context.checked, true);
  assert.equal(at(run).context.suppressed, true);

  run.send(click);
  assert.equal(at(run).context.checked, true, "the click after the drag is swallowed");
  assert.equal(at(run).context.suppressed, false);
  run.send(click);
  assert.equal(at(run).context.checked, false, "the one after that is the platform's");
}

// a drag that comes back before the midpoint changes nothing, and still swallows the click
{
  const run = harness(switchDragDefinition);
  run.send(press(true));
  run.send(move(9, false));
  run.send(release);
  assert.equal(at(run).context.checked, true);
  assert.equal(at(run).context.suppressed, true);
  run.send(click);
  assert.equal(at(run).context.checked, true);
}

// the click the platform sends after a press that did not travel is a turn: nothing is suppressed
{
  const run = harness(switchDragDefinition);
  run.send(press());
  run.send(release);
  assert.equal(at(run).context.suppressed, false);
  run.send(click);
  assert.equal(at(run).context.checked, true);
}

// a lost capture or a pointercancel puts the value back and leaves nothing to swallow
{
  const run = harness(switchDragDefinition);
  run.send(press());
  run.send(move(9, true));
  run.send(cancel);
  assert.equal(at(run).state, "idle");
  assert.equal(at(run).context.checked, false);
  assert.equal(at(run).context.suppressed, false);
  run.send(click);
  assert.equal(at(run).context.checked, true);
}

// a disabled switch begins no gesture, and the guard is the machine's rather than the adapter's
{
  const run = harness(switchDragDefinition);
  run.send({ type: "setDisabled", disabled: true });
  run.send(press());
  assert.equal(at(run).state, "idle");
  run.send(move(9, true));
  run.send(release);
  assert.equal(at(run).context.checked, false);
  assert.equal(at(run).context.suppressed, false);

  run.send({ type: "setDisabled", disabled: false });
  run.send(press());
  run.send(move(9, true));
  run.send(release);
  assert.equal(at(run).context.checked, true);
}

// one press at a time: the second is not a press
{
  const run = harness(switchDragDefinition);
  run.send(press());
  run.send(press(true));
  assert.equal(at(run).context.from, false);
}

// --- the scenarios, replayed against the machine --------------------------------------------------------------------

const file = parseScenarioFile(scenarios);
let replayed = 0;
for (const scenario of file.scenarios) {
  const result = await replayScenario(scenario, switchDragBridge, (config) =>
    switchDragDriver(createSwitchDrag().machine, switchDragConfig(config)),
  );
  assert.equal(result.status, "passed", `${scenario.id}: ${result.reason ?? ""}`);
  replayed += 1;
}

// --- the differential walk: the generated model and the machine, the same steps ------------------------------------

await differentialWalk({
  alphabet: switchDragSteps,
  probe: switchDragProbe,
  makePair: () =>
    Promise.resolve([
      specDriver(model, switchDragBridge, {}),
      switchDragDriver(createSwitchDrag().machine, { disabled: false }),
    ]),
  runs: 12,
  steps: 30,
  seed: 17,
});

// --- the cost of one gesture ----------------------------------------------------------------------------------------

const GESTURES = 10_000;
const timed = createSwitchDrag();
const started = performance.now();
for (let index = 0; index < GESTURES; index += 1) {
  timed.machine.send(press(index % 2 === 0));
  timed.machine.send(move(9, true));
  timed.machine.send(release);
  timed.machine.send(click);
}
const total = performance.now() - started;
const perGesture = (total / GESTURES) * 1000;
console.log(
  `switch-drag: ${file.scenarios.length} scenarios replayed against the machine, ` +
    `${GESTURES} gestures in ${total.toFixed(0)} ms (${perGesture.toFixed(1)} µs per press-move-release-click)`,
);
assert.ok(perGesture < 100, `one gesture is ${perGesture} µs`);
assert.ok(replayed === 10);
console.log("switch-drag: ok");
