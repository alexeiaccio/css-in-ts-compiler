import { For, Show, createSignal } from "solid-js";

import { logRows, replayMatches, sliderOf } from "./devtools.ts";
import type { Instance } from "./runtime/index.ts";

export interface DevtoolsSkin {
  readonly root?: string;
  readonly bar?: string;
  readonly count?: string;
  readonly slider?: string;
  readonly list?: string;
  readonly row?: string;
  readonly current?: string;
  readonly replay?: string;
  readonly result?: string;
}

export interface RuntimeDevtoolsProps<Model, Message> {
  readonly instance: Instance<Model, Message>;
  readonly label: (message: Message) => string;
  readonly skin?: DevtoolsSkin;
}

export function RuntimeDevtools<Model, Message>(props: RuntimeDevtoolsProps<Model, Message>) {
  const [report, setReport] = createSignal<string>();
  const rows = () => logRows(props.instance, props.label);
  const slider = () => sliderOf(props.instance);
  const pick = (index: number) => {
    props.instance.rewind(index);
    setReport(undefined);
  };
  return (
    <section class={props.skin?.root} data-part="devtools">
      <div class={props.skin?.bar}>
        <strong>Log</strong>
        <span class={props.skin?.count}>{rows().length} messages</span>
      </div>
      <input
        class={props.skin?.slider}
        type="range"
        min={slider().min}
        max={slider().max}
        value={slider().value}
        disabled={slider().disabled}
        onInput={(event) => pick(Number(event.currentTarget.value))}
      />
      <ol class={props.skin?.list}>
        <For each={rows()}>
          {(row) => (
            <li>
              <button
                type="button"
                class={
                  row.current
                    ? `${props.skin?.row ?? ""} ${props.skin?.current ?? ""}`.trim()
                    : props.skin?.row
                }
                aria-current={row.current ? "true" : undefined}
                onClick={() => pick(row.index)}
              >
                {row.seq} · {row.label}
              </button>
            </li>
          )}
        </For>
      </ol>
      <div class={props.skin?.bar}>
        <button
          type="button"
          class={props.skin?.replay}
          onClick={() =>
            setReport(replayMatches(props.instance) ? "replay matches the model" : "replay differs")
          }
        >
          Replay
        </button>
        <Show when={report()}>{(text) => <span class={props.skin?.result}>{text()}</span>}</Show>
      </div>
    </section>
  );
}
