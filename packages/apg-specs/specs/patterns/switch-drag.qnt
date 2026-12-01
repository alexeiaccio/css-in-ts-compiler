// The rail drag of a fallback switch: the press, the 4 px threshold, the midpoint a release commits across, and the
// platform's click that follows it.
//
// NOT an APG pattern: there is no WAI-ARIA APG page for dragging a switch, and the APG's switch page does not have a
// pointer gesture at all. The accessible contract is the element itself — `<input type="checkbox" switch>` with its
// label, its form value, Space and the platform's click — and `@cssints/forms` draws the rail only where the engine
// draws no switch (`hasNativeSwitch()`); Safari's own switch already drags, so this gesture exists for the fallback
// rail alone. A pattern without an APG page lives in `specs/patterns/`, not `specs/apg/`.
//
// Source of truth for the events: the Pointer Events model (`pointerdown`, `pointermove`, `pointerup`,
// `pointercancel`, `lostpointercapture`) and HTML's activation behaviour of a checkbox — the platform flips `checked`
// before it dispatches the `click` that follows a pointer release, and a cancelled click puts it back. The machine is
// `packages/forms/src/switch-drag.ts`, the adapter `attachSwitchDrag` in `attach-switch-drag.ts`, and the rail's split
// point is the CSS side (`--forms-at` and `data-forms-side`), which is geometry and is not modelled here.
//
// MODELLED. `phase` is the gesture — "idle", "pressed" (a press that has not travelled) or "dragging" (past the
// threshold) — and "dragging" implies `moved`. `from` is `checked` at the press, so a release can commit `!from` or
// restore `from` without the model remembering a pointer. `moved` is the 4 px threshold crossed, `crossed` is the
// pointer past the rail's midpoint, and `suppressed` is the platform's click after a drag release: it must change
// nothing, which is the double-toggle bug class as a state rather than as a flag in a handler. `move` and `move_near`
// are the two distances the threshold has (past it, under it); `move` carries `across` as a nondet choice, since the
// generator takes one nondet per action. The crossing is read only once a move is past the threshold: a jiggle under
// 4 px is the same state, so `crossed` keeps its value there. A disabled switch ignores a press (the host's
// `disabled`), and disabling mid-gesture changes nothing until the release.
//
// INVARIANTS. Dragging is past the threshold. A gesture holds the value it started with — nothing turns while the
// pointer is down. And suppression exists only right after a release that read the midpoint, and says what that release
// did: `checked` is `!from` when it crossed and `from` when it did not.
//
// NOT MODELLED (each is geometry, a browser detail or the host's):
//   - The rail's box, the thumb's position and the split point: `(clientX - left) / width`, the thumb's leading edge in
//     `--forms-at`, and whether the fraction is measured from the left or the right edge (`:dir(rtl)`). The browser
//     test reads the computed box-shadow.
//   - The distance in pixels beyond "under 4" and "past 4": the pointer's path between two moves is the browser's, and
//     the machine is sent where it is now, not how it got there.
//   - Touch, pen, a long press and momentum: one primary button, one pointer, no inertia — `pointerType` and `button`
//     are checked by the adapter (the DOM test covers them), not by the model.
//   - A controlled host that refuses the turn: the primitive writes the input back in `change`, which is a DOM
//     interaction, not a gesture state.
//   - The role, the name and the keyboard: Space, Enter and the focus ring stay the platform's for a native input, and
//     the scenario carries no attributes for them.
module patterns_switch_drag {
  var checked: bool     // the switch's value, as the platform holds it
  var phase: str        // "idle" | "pressed" | "dragging"
  var from: bool        // checked at the press
  var moved: bool       // the press travelled past the threshold
  var crossed: bool     // the pointer is past the rail's midpoint; read only once moved
  var suppressed: bool  // the platform's click after a drag release must change nothing
  var disabled: bool    // the host's disabled attribute

  def MOVE_PX: int = 4

  def idle(st: str): bool = st == "idle"
  def pressed(st: str): bool = st == "pressed"
  def dragging(st: str): bool = st == "dragging"
  // a disabled switch does not begin a gesture, and one press at a time
  def ready(st: str, off: bool): bool = and(idle(st), not(off))
  // an end event is only the end of a gesture that began
  def ending(st: str): bool = not(idle(st))
  // a click the platform sends on its own toggles; one that follows a drag release is swallowed
  def toggles(st: str, sup: bool): bool = and(idle(st), not(sup))
  def swallows(st: str, sup: bool): bool = and(idle(st), sup)

  action init = all {
    checked' = false,
    phase' = "idle",
    from' = false,
    moved' = false,
    crossed' = false,
    suppressed' = false,
    disabled' = false
  }

  action press = all {
    phase' = if (ready(phase, disabled)) "pressed" else phase,
    from' = if (ready(phase, disabled)) checked else from,
    checked' = checked,
    moved' = if (ready(phase, disabled)) false else moved,
    crossed' = if (ready(phase, disabled)) false else crossed,
    suppressed' = if (ready(phase, disabled)) false else suppressed,
    disabled' = disabled
  }

  // under the threshold: the gesture is where it was, and the pointer's side was not read
  action move_near = all {
    checked' = checked,
    phase' = phase,
    from' = from,
    moved' = moved,
    crossed' = crossed,
    suppressed' = suppressed,
    disabled' = disabled
  }

  // past the threshold: the first one starts the drag, and each one reads the pointer's side of the midpoint
  action move = {
    nondet across = Set(true, false).oneOf()
    all {
      phase' = if (ending(phase)) "dragging" else phase,
      moved' = if (ending(phase)) true else moved,
      crossed' = if (ending(phase)) across else crossed,
      checked' = checked,
      from' = from,
      suppressed' = suppressed,
      disabled' = disabled
    }
  }

  // a press that never travelled ends silently and the platform's click toggles; a drag ends here
  action release = all {
    phase' = if (ending(phase)) "idle" else phase,
    checked' = if (and(dragging(phase), crossed)) not(from) else (if (dragging(phase)) from else checked),
    suppressed' = if (ending(phase)) dragging(phase) else suppressed,
    from' = from,
    moved' = moved,
    crossed' = crossed,
    disabled' = disabled
  }

  // the pointer was taken away: the value goes back to what the press held, and nothing is left to swallow
  action cancel = all {
    phase' = if (ending(phase)) "idle" else phase,
    checked' = if (ending(phase)) from else checked,
    suppressed' = if (ending(phase)) false else suppressed,
    from' = from,
    moved' = moved,
    crossed' = crossed,
    disabled' = disabled
  }

  action click = all {
    checked' = if (toggles(phase, suppressed)) not(checked) else checked,
    suppressed' = if (swallows(phase, suppressed)) false else suppressed,
    phase' = phase,
    from' = from,
    moved' = moved,
    crossed' = crossed,
    disabled' = disabled
  }

  action set_disabled = {
    nondet off = Set(true, false).oneOf()
    all {
      disabled' = off,
      checked' = checked,
      phase' = phase,
      from' = from,
      moved' = moved,
      crossed' = crossed,
      suppressed' = suppressed
    }
  }

  action step = any {
    init, press, move_near, move, release, cancel, click, set_disabled
  }

  // a drag is past the threshold by construction
  val DraggingMoved: bool = or(not(dragging(phase)), moved)
  // nothing turns while the pointer is down: the value is the press's until the release
  val PressHoldsTheValue: bool = or(idle(phase), checked == from)
  // suppression exists only right after a release that read the midpoint, and it says what that release did
  val SuppressionFollowsTheDrag: bool =
    or(not(suppressed), and(moved, if (crossed) checked != from else checked == from))
  // an unread midpoint cannot be crossed: `crossed` is only written by a move past the threshold, so a state that
  // remembers one is a state that dragged
  val CrossedOnlyAfterAMove: bool = or(not(crossed), moved)
}
