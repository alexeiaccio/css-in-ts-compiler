// The field's stories: a label, a control and the message under it, wired by ids the field owns. `hint` describes, `error`
// marks invalid and announces itself, and `required` reaches the control.
import type { Meta, Story } from "@cssints/stories";

import { Blueprint } from "../../docs/blueprint.tsx";
import { Input } from "../input/input.tsx";
import { Field, FieldControl, FieldLabel, FieldMessage } from "./field.tsx";

const meta = { title: "Field" } satisfies Meta;
export default meta;

/** The parts a field is made of, drawn from this story's own field: the words are the parts it emits. */
export const Anatomy: Story = {
  render: () => (
    <Blueprint
      parts={[
        { part: "field", label: "Field", side: "inline-start" },
        { part: "label", label: "Label", side: "block-start" },
        { part: "input", label: "Control", side: "inline-end" },
        { part: "hint", label: "Hint", side: "block-end" },
      ]}
    >
      <Field id="story-anatomy" hint="We never share it">
        <FieldLabel>Email</FieldLabel>
        <FieldControl />
        <FieldMessage />
      </Field>
    </Blueprint>
  ),
};

export const Hint: Story = {
  render: () => (
    <Field id="story-email" hint="We never share it">
      <FieldLabel>Email</FieldLabel>
      <FieldControl
        render={(props) => <Input {...props} type="email" placeholder="you@example.com" />}
      />
    </Field>
  ),
};

// `error` is the message and the invalid state in one prop: the control wears `aria-invalid` and the message is announced.
export const Error: Story = {
  render: () => (
    <Field id="story-name" error="A name is required" required>
      <FieldLabel>Name</FieldLabel>
      <FieldControl />
      <FieldMessage />
    </Field>
  ),
};
