import type { H, Tree } from "./h.ts";

/** A side effect `update` asks for; the runtime runs it after the model is written. */
export type Command = () => void;

/** The result of an update: the next model, the commands to run, the events emitted back into the log. */
export interface Step<Model, Message> {
  readonly model: Model;
  readonly commands: ReadonlyArray<Command>;
  readonly events: ReadonlyArray<Message>;
  set(model: Model): Step<Model, Message>;
  run(command: Command): Step<Model, Message>;
  emit(event: Message): Step<Model, Message>;
}

export type Result<Model, Message> = Model | Step<Model, Message>;

export interface InitContext<Model, Message, Props> {
  readonly props: Props;
  readonly set: (model: Model) => Step<Model, Message>;
}

export interface UpdateContext<Model, Message, Props> extends InitContext<Model, Message, Props> {
  readonly model: Model;
  readonly run: (command: Command) => Step<Model, Message>;
  readonly emit: (event: Message) => Step<Model, Message>;
}

export interface Definition<Model extends object, Message, Props> {
  readonly name?: string;
  readonly init: (context: InitContext<Model, Message, Props>) => Result<Model, Message>;
  readonly update: (
    context: UpdateContext<Model, Message, Props>,
    message: Message,
  ) => Result<Model, Message>;
  readonly view: (h: H<Message>, model: Model) => Tree<Message>;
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
  commands: ReadonlyArray<Command> = [],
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
