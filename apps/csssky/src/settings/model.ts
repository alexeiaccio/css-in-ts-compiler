import type { UpdateContext } from "@cssints/tea";

import { apply, defaults, save, type Settings } from "../settings.ts";

export type SettingsMessage =
  | { readonly type: "hue"; readonly value: number }
  | { readonly type: "mode"; readonly mode: Settings["mode"] }
  | { readonly type: "squareButtons"; readonly on: boolean }
  | { readonly type: "squareAvatars"; readonly on: boolean };

export interface SettingsSkin {
  readonly root: string;
  readonly section: string;
  readonly heading: string;
  readonly legend: string;
  readonly hint: string;
  readonly row: string;
  readonly option: string;
  readonly control: string;
  readonly slider: string;
  readonly swatch: string;
  readonly chips: ReadonlyArray<string>;
  readonly button: string;
  readonly buttonLabel: string;
  readonly avatarBig: string;
  readonly avatarSmall: string;
  readonly fieldset: string;
}

export interface SettingsProps {
  readonly skin: SettingsSkin;
}

const nextOf = (model: Settings, message: SettingsMessage): Settings => {
  switch (message.type) {
    case "hue":
      return { ...model, hue: message.value };
    case "mode":
      return { ...model, mode: message.mode };
    case "squareButtons":
      return { ...model, squareButtons: message.on };
    case "squareAvatars":
      return { ...model, squareAvatars: message.on };
  }
};

export const init = (): Settings => ({ ...defaults });

export const update = (
  $: UpdateContext<Settings, SettingsMessage, SettingsProps>,
  message: SettingsMessage,
) => {
  const next = nextOf($.model, message);
  return $.set(next).run(() => {
    save(next);
    apply(next);
  });
};
