import type { H, Tree } from "./h.ts";

export type Cleanup = () => void;

/** A side effect `update` asks for: the runtime runs it after the model is written, with the dispatcher and its cleanup. */
export type Command<Message> = (dispatch: (message: Message) => void) => void | Cleanup;

/** The result of an update: the next model, the commands to run, the events emitted back into the log. */
export interface Step<Model, Message> {
  readonly model: Model;
  readonly commands: ReadonlyArray<Command<Message>>;
  readonly events: ReadonlyArray<Message>;
  set(model: Model): Step<Model, Message>;
  run(command: Command<Message>): Step<Model, Message>;
  emit(event: Message): Step<Model, Message>;
}

export type Result<Model, Message> = Model | Step<Model, Message>;

export interface InitContext<Model, Message, Props> {
  readonly props: Props;
  readonly set: (model: Model) => Step<Model, Message>;
}

export interface UpdateContext<Model, Message, Props> extends InitContext<Model, Message, Props> {
  readonly model: Model;
  readonly run: (command: Command<Message>) => Step<Model, Message>;
  readonly emit: (event: Message) => Step<Model, Message>;
}

export interface Definition<Model extends object, Message, Props> {
  readonly name?: string;
  readonly init: (context: InitContext<Model, Message, Props>) => Result<Model, Message>;
  readonly update: (
    context: UpdateContext<Model, Message, Props>,
    message: Message,
  ) => Result<Model, Message>;
  readonly view: (h: H<Message>, model: Model, props: Props) => Tree<Message>;
}

export interface Component<Model extends object, Message, Props> extends Definition<
  Model,
  Message,
  Props
> {
  readonly name: string;
}

export interface Builder<Model extends object, Message, Props> {
  make: () => Component<Model, Message, Props>;
}

export const define = <Model extends object, Message, Props>(
  definition: Definition<Model, Message, Props>,
): Builder<Model, Message, Props> => ({
  make: () => ({ ...definition, name: definition.name ?? "component" }),
});

export const stepOf = <Model, Message>(
  model: Model,
  commands: ReadonlyArray<Command<Message>> = [],
  events: ReadonlyArray<Message> = [],
): Step<Model, Message> => ({
  model,
  commands,
  events,
  set: (next) => stepOf(next, commands, events),
  run: (command) => stepOf(model, [...commands, command], events),
  emit: (event) => stepOf(model, commands, [...events, event]),
});

export const isStep = <Model, Message>(
  value: Result<Model, Message>,
): value is Step<Model, Message> =>
  typeof value === "object" && value !== null && "model" in value && "commands" in value;

export interface InitResult<Model, Message> {
  readonly model: Model;
  readonly commands: ReadonlyArray<Command<Message>>;
}

export const initOf = <Model extends object, Message, Props>(
  component: Component<Model, Message, Props>,
  props: Props,
): InitResult<Model, Message> => {
  const context: InitContext<Model, Message, Props> = {
    props,
    set: (model) => stepOf<Model, Message>(model),
  };
  const result = component.init(context);
  return isStep(result)
    ? { model: result.model, commands: result.commands }
    : { model: result, commands: [] };
};

export const contextOf = <Model, Message, Props>(
  props: Props,
  model: Model,
): UpdateContext<Model, Message, Props> => ({
  props,
  model,
  set: (next) => stepOf<Model, Message>(next),
  run: (command) => stepOf<Model, Message>(model, [command]),
  emit: (event) => stepOf<Model, Message>(model, [], [event]),
});

export const applyUpdate = <Model extends object, Message, Props>(
  component: Component<Model, Message, Props>,
  props: Props,
  model: Model,
  message: Message,
): Step<Model, Message> => {
  const result = component.update(contextOf<Model, Message, Props>(props, model), message);
  return isStep(result) ? result : stepOf(result);
};
