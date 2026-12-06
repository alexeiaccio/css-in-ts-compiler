import type { Meta, Story } from "@cssints/stories";

import { AlertDialog, type AlertDialogProps } from "./alert-dialog.ts";
import { dialogSkin } from "./dialog-skin.ts" with { type: "cssints" };
import { useStoryHost } from "./story-host.tsx";

const AlertDialogView = (props: AlertDialogProps) => {
  const dialog = useStoryHost(AlertDialog, props);
  return <div ref={dialog.attach} />;
};

export default {
  title: "DS/AlertDialog",
  component: AlertDialogView,
  args: {
    id: "ds-alert",
    title: "Discard notes?",
    description: "The notes will be lost, and this cannot be undone.",
    children: "Keep editing, or discard the notes for good.",
    trigger: "Discard notes",
    cancel: "Keep editing",
    confirm: "Discard",
    skin: dialogSkin,
  },
} satisfies Meta<AlertDialogProps>;

export const Closed: Story<AlertDialogProps> = {};

export const Opened: Story<AlertDialogProps> = { name: "Opened", args: { defaultOpen: true } };
