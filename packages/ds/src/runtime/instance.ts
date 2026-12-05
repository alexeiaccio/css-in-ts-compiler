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

import {
  type Command,
  type Component,
  type InitContext,
  type UpdateContext,
  isStep,
  stepOf,
} from "./define.ts";
import { adoptRoot, createDom, materialize, patch } from "./dom.ts";
import { createH, type Tree } from "./h.ts";

export interface Instance<Model, Message> {
  readonly store: Store<Model>;
  readonly model: Accessor<Model>;
  readonly log: Array<Message>;
  readonly dispatch: (message: Message) => void;
  readonly dispose: () => void;
}

export interface MountOptions<Model> {
  readonly model?: Model;
  readonly hydrate?: boolean;
}

export interface InitResult<Model> {
  readonly model: Model;
  readonly commands: ReadonlyArray<Command>;
}

export const initOf = <Model extends object, Message, Props>(
  component: Component<Model, Message, Props>,
  props: Props,
): InitResult<Model> => {
  const context: InitContext<Model, Message, Props> = {
    props,
    set: (model) => stepOf<Model, Message>(model),
  };
  const result = component.init(context);
  return isStep(result)
    ? { model: result.model, commands: result.commands }
    : { model: result, commands: [] };
};

export const mount = <Model extends object, Message, Props>(
  component: Component<Model, Message, Props>,
  props: Props,
  container: Element,
  options: MountOptions<Model> = {},
): Instance<Model, Message> => {
  const init =
    options.model === undefined
      ? initOf(component, props)
      : { model: options.model, commands: [] as ReadonlyArray<Command> };
  const initial = init.model;

  const instance = createRoot((disposeRoot) => {
    const [model, setModel] = createSignal<Model>(initial as never, { equals: false });
    const [store, setStore] = createStore<Model>(initial as never);
    const log: Array<Message> = [];
    const dom = createDom<Message>((message) => dispatch(message));
    const h = createH<Message>();

    function dispatch(message: Message): void {
      log.push(message);
      const context: UpdateContext<Model, Message, Props> = {
        props,
        model: untrack(model),
        set: (next) => stepOf<Model, Message>(next),
        run: (command) => stepOf<Model, Message>(untrack(model), [command]),
        emit: (event) => stepOf<Model, Message>(untrack(model), [], [event]),
      };
      const result = component.update(context, message);
      const step = isStep(result) ? result : stepOf<Model, Message>(result);
      setModel(() => step.model);
      setStore(reconcile(step.model, "id"));
      for (const command of step.commands) command();
      for (const event of step.events) log.push(event);
      flush();
    }

    let previous: Tree<Message> | undefined;
    createEffect(
      () => component.view(h, store),
      (tree) => {
        if (previous === undefined) {
          if (options.hydrate === true) adoptRoot(tree, container, dom);
          else materialize(tree, container, dom);
        } else {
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
      dispatch,
      dispose: () => disposeRoot(),
    } satisfies Instance<Model, Message>;
  });

  for (const command of init.commands) command();
  return instance;
};
