import type { Meta, Story } from "@cssints/stories";
import { Show } from "solid-js";

import { Dialog, type DialogProps } from "./dialog.ts";
import { devtoolsSkin, dialogSkin, storyStack } from "./dialog-skin.ts" with { type: "cssints" };
import { RuntimeDevtools } from "./devtools.tsx";
import { useStoryHost } from "./story-host.tsx";

const DialogView = (props: DialogProps) => {
  const dialog = useStoryHost(Dialog, props);
  return <div ref={dialog.attach} />;
};

const DialogLogView = (props: DialogProps) => {
  const dialog = useStoryHost(Dialog, props);
  return (
    <div class={storyStack}>
      <div ref={dialog.attach} />
      <Show when={dialog.instance()}>
        {(instance) => (
          <RuntimeDevtools
            instance={instance()}
            label={(message) => message.type}
            skin={devtoolsSkin}
          />
        )}
      </Show>
    </div>
  );
};

export default {
  title: "DS/Dialog",
  component: DialogView,
  args: {
    id: "ds-dialog",
    title: "Add delivery address",
    description: "A modal dialog: Escape closes it and the focus returns to the trigger.",
    children: "The open state is the model, so the log can replay and rewind it.",
    trigger: "Open dialog",
    confirm: "Save",
    skin: dialogSkin,
  },
} satisfies Meta<DialogProps>;

export const Closed: Story<DialogProps> = {};

export const Opened: Story<DialogProps> = { name: "Opened", args: { defaultOpen: true } };

export const WithTheLog: Story<DialogProps> = {
  name: "With the log",
  render: (args) => <DialogLogView {...args} />,
};
