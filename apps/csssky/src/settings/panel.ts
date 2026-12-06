import { type Component, define } from "@cssints/tea";

import { MODES, type Settings } from "../settings.ts";
import { init, update, type SettingsMessage, type SettingsProps } from "./model.ts";

const NAMES = ["accent", "hover", "strong", "soft"] as const;

export const SettingsPanel: Component<Settings, SettingsMessage, SettingsProps> = define<
  Settings,
  SettingsMessage,
  SettingsProps
>({
  name: "Settings",
  init,
  update,
  view: (h, model, props) => {
    const skin = props.skin;
    return h
      .el(
        "div",
        h
          .el("section")
          .attr("class", skin.section)
          .children(
            h.el("h2").attr("class", skin.heading).children("Accent hue"),
            h
              .el("div")
              .attr("class", skin.row)
              .children(
                h
                  .el("input")
                  .attr("type", "range")
                  .attr("class", skin.slider)
                  .attr("min", -180)
                  .attr("max", 180)
                  .attr("step", 1)
                  .attr("aria-label", "Accent hue")
                  .prop("value", model.hue)
                  .on("input", (event) => ({
                    type: "hue",
                    value: (event.currentTarget as HTMLInputElement).valueAsNumber,
                  })),
                h.el("output").attr("data-testid", "hue").children(model.hue),
              ),
            h
              .el("div")
              .attr("class", skin.row)
              .children(
                skin.chips.map((chip, index) =>
                  h
                    .el("div")
                    .attr("class", skin.swatch)
                    .children(
                      h
                        .el("span")
                        .attr("class", chip)
                        .attr("data-testid", `swatch-${NAMES[index]}`),
                      NAMES[index],
                    ),
                ),
              ),
            h
              .el("p")
              .attr("class", skin.hint)
              .children("0 is the default pink. Every accent colour is derived from this one hue."),
          ),
        h
          .el("fieldset")
          .attr("class", skin.fieldset)
          .children(
            h.el("legend").attr("class", skin.legend).children("Theme"),
            MODES.map((mode) =>
              h
                .el("label")
                .attr("class", skin.option)
                .children(
                  h
                    .el("input")
                    .attr("type", "radio")
                    .attr("class", skin.control)
                    .attr("name", "mode")
                    .attr("value", mode)
                    .prop("checked", model.mode === mode)
                    .on("change", () => ({ type: "mode", mode })),
                  mode,
                ),
            ),
            h
              .el("p")
              .attr("class", skin.hint)
              .children("System follows the browser; dim is a soft black."),
          ),
        h
          .el("section")
          .attr("class", skin.section)
          .children(
            h.el("h2").attr("class", skin.heading).children("Shapes"),
            h
              .el("label")
              .attr("class", skin.option)
              .children(
                h
                  .el("input")
                  .attr("type", "checkbox")
                  .attr("class", skin.control)
                  .prop("checked", model.squareButtons)
                  .on("change", (event) => ({
                    type: "squareButtons",
                    on: (event.currentTarget as HTMLInputElement).checked,
                  })),
                "Square buttons",
              ),
            h
              .el("label")
              .attr("class", skin.option)
              .children(
                h
                  .el("input")
                  .attr("type", "checkbox")
                  .attr("class", skin.control)
                  .prop("checked", model.squareAvatars)
                  .on("change", (event) => ({
                    type: "squareAvatars",
                    on: (event.currentTarget as HTMLInputElement).checked,
                  })),
                "Square avatars",
              ),
            h
              .el("div")
              .attr("class", skin.row)
              .children(
                h
                  .el("span")
                  .attr("class", skin.button)
                  .attr("data-testid", "button")
                  .children(
                    h
                      .el("span")
                      .attr("class", skin.buttonLabel)
                      .attr("data-testid", "button-label")
                      .children("Button"),
                  ),
                h.el("span").attr("class", skin.avatarBig).attr("data-testid", "avatar"),
                h.el("span").attr("class", skin.avatarSmall).attr("data-testid", "avatar-small"),
              ),
          ),
      )
      .attr("class", skin.root);
  },
}).make();
