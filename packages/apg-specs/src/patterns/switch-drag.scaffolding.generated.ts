// GENERATED FILE — DO NOT EDIT.
// Generated from: ../../specs/patterns/switch-drag.qnt
// Spec hash (sha256): 570e882eea852d7e9df587443c83792fcc96409920c8806a73c333f4abf24b56
// Regenerate with: npm run generate:model
import { Machine } from "@typeonce/effect-machine";
import { Schema } from "effect";
export const PatternsSwitchDragFields = {
    checked: Schema.Boolean,
    phase: Schema.String,
    from: Schema.Boolean,
    moved: Schema.Boolean,
    crossed: Schema.Boolean,
    suppressed: Schema.Boolean,
    disabled: Schema.Boolean
};
export const PatternsSwitchDragStates = Machine.state({
    fields: PatternsSwitchDragFields
});
export const PatternsSwitchDragEvents = Machine.events({
    init: {},
    press: {},
    move_near: {},
    move: {
        across: Schema.Boolean
    },
    release: {},
    cancel: {},
    click: {},
    set_disabled: {
        off: Schema.Boolean
    }
});
export const PatternsSwitchDragDefinition = Machine.make({
    id: "PatternsSwitchDrag",
    root: PatternsSwitchDragStates,
    events: PatternsSwitchDragEvents
});
export type PatternsSwitchDragEvent = Machine.EventOf<typeof PatternsSwitchDragEvents>;
