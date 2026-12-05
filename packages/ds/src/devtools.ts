import { toJSON } from "seroval";

import type { Instance } from "./runtime/index.ts";

export const logRows = <Model, Message>(
  instance: Instance<Model, Message>,
  label: (message: Message) => string,
) => {
  instance.version();
  const last = instance.log.length - 1;
  return instance.log.map((entry, index) => ({
    index,
    seq: entry.seq,
    label: label(entry.message),
    current: index === last,
  }));
};

export const sliderOf = <Model, Message>(instance: Instance<Model, Message>) => {
  instance.version();
  const max = instance.log.length - 1;
  return { min: -1, max, value: max, disabled: max < 0 };
};

export const replayMatches = <Model, Message>(instance: Instance<Model, Message>) =>
  JSON.stringify(toJSON(instance.replay())) === JSON.stringify(toJSON(instance.model()));
