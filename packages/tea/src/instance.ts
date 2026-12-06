import {
  createEffect,
  createRoot,
  createSignal,
  createStore,
  flush,
  reconcile,
  untrack,
} from "solid-js";
import type { Accessor, Store } from "solid-js";

import { type Cleanup, type Command, type Component, applyUpdate, initOf } from "./define.ts";
import { adoptRoot, createDom, materialize, patch } from "./dom.ts";
import { createH, type Tree } from "./h.ts";
import { type Entry, type Log } from "./log.ts";

export interface Instance<Model, Message> {
  readonly store: Store<Model>;
  readonly model: Accessor<Model>;
  readonly log: Log<Model, Message>;
  readonly events: Array<Message>;
  readonly version: Accessor<number>;
  readonly dispatch: (message: Message) => void;
  readonly rewind: (index: number) => void;
  readonly replay: () => Model;
  readonly dispose: () => void;
}

export interface MountOptions<Model> {
  readonly model?: Model;
  readonly hydrate?: boolean;
  /** How many entries `log` keeps: `undefined` unbounded, a number a window, `false` none. */
  readonly log?: number | false;
}

export const mount = <Model extends object, Message, Props>(
  component: Component<Model, Message, Props>,
  props: Props,
  container: Element,
  options: MountOptions<Model> = {},
): Instance<Model, Message> => {
  const init =
    options.model === undefined
      ? initOf(component, props)
      : { model: options.model, commands: [] as ReadonlyArray<Command<Message>> };
  const initial = init.model;

  const cleanups: Array<Cleanup> = [];
  let execute: (command: Command<Message>) => void = () => {};

  const instance = createRoot((disposeRoot) => {
    const [model, setModel] = createSignal<Model>(initial as never, { equals: false });
    const [store, setStore] = createStore<Model>(initial as never);
    const log: Log<Model, Message> = Object.assign([] as Array<Entry<Model, Message>>, {
      base: initial,
    });
    const keep = options.log === false ? false : options.log;
    let sequence = 0;
    const events: Array<Message> = [];
    const [version, setVersion] = createSignal(0, { equals: false });
    const dom = createDom<Message>((message) => dispatch(message));
    const h = createH<Message>();

    function runCommand(command: Command<Message>): void {
      const cleanup = command(dispatch);
      if (cleanup !== undefined) cleanups.push(cleanup);
    }

    execute = runCommand;

    function dispatch(message: Message): void {
      const step = applyUpdate(component, props, untrack(model), message);
      if (keep !== false) {
        log.push({ seq: sequence, message, model: step.model });
        sequence += 1;
        if (keep !== undefined) {
          while (log.length > keep) {
            const dropped = log.shift();
            if (dropped !== undefined) log.base = dropped.model;
          }
        }
      }
      setVersion((current) => current + 1);
      setModel(() => step.model);
      setStore(reconcile(step.model, "id"));
      for (const event of step.events) events.push(event);
      flush();
      for (const command of step.commands) runCommand(command);
    }

    function rewind(index: number): void {
      if (index < -1 || index >= log.length) {
        throw new Error(`rewind: ${index} is outside -1..${log.length - 1} of the log window`);
      }
      const entry = index < 0 ? undefined : log[index];
      const next = entry === undefined ? log.base : entry.model;
      log.length = index + 1;
      sequence = log.length;
      setVersion((current) => current + 1);
      setModel(() => next);
      setStore(reconcile(next, "id"));
      flush();
    }

    let previous: Tree<Message> | undefined;
    const eager = options.hydrate !== true;
    let booted = false;
    if (eager) {
      previous = untrack(() => component.view(h, model(), props));
      materialize(previous, container, dom);
    }
    createEffect(
      () => {
        version();
        if (eager && !booted) {
          booted = true;
          return previous as Tree<Message>;
        }
        return component.view(h, model(), props);
      },
      (tree) => {
        if (previous === undefined) {
          if (options.hydrate === true) adoptRoot(tree, container, dom);
          else materialize(tree, container, dom);
        } else if (tree !== previous) {
          patch(container, previous, tree, dom);
        }
        previous = tree;
      },
    );
    flush();

    return {
      store,
      model,
      log,
      events,
      version,
      dispatch,
      rewind,
      replay: () => {
        let folded = log.base;
        for (const entry of log) {
          folded = applyUpdate(component, props, folded, entry.message).model;
        }
        return folded;
      },
      dispose: () => {
        for (const cleanup of cleanups.reverse()) cleanup();
        disposeRoot();
      },
    } satisfies Instance<Model, Message>;
  });

  for (const command of init.commands) execute(command);
  return instance;
};
