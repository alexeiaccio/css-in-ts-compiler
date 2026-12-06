export type AttrValue = string | number | boolean | null | undefined;

export type Attr = readonly [name: string, value: AttrValue];

export type Prop = readonly [name: string, value: AttrValue];

export type Handler<Message> = (event: Event) => Message | undefined;

export type HandlerEntry<Message> = Message | Handler<Message>;

export type HandlerMap<Message> = { [event: string]: HandlerEntry<Message> };

export interface TextTree {
  readonly k: "text";
  readonly value: string;
  node?: Text;
}

export interface ElementTree<Message> {
  readonly k: "el";
  readonly tag: string;
  readonly attrs: Array<Attr>;
  readonly props: Array<Prop>;
  readonly handlers: HandlerMap<Message>;
  readonly kids: Array<Tree<Message>>;
  node?: Element;
  on(event: string, message: HandlerEntry<Message>): ElementTree<Message>;
  attr(name: string, value: AttrValue): ElementTree<Message>;
  prop(name: string, value: AttrValue): ElementTree<Message>;
  children(...children: ReadonlyArray<Child<Message>>): ElementTree<Message>;
}

export interface ShowTree<Message> {
  readonly k: "show";
  readonly on: boolean;
  readonly branch: Tree<Message>;
  start?: Comment;
  end?: Comment;
}

export interface Row<Message> {
  readonly key: unknown;
  readonly tree: Tree<Message>;
}

export interface ForTree<Message> {
  readonly k: "for";
  rows: Array<Row<Message>>;
  start?: Comment;
  end?: Comment;
}

export type Tree<Message> = TextTree | ElementTree<Message> | ShowTree<Message> | ForTree<Message>;

export type Child<Message> =
  | Tree<Message>
  | string
  | number
  | boolean
  | null
  | undefined
  | ReadonlyArray<Child<Message>>;

/** The builder a view writes its tree with. Values only: the runtime diffs the trees it returns. */
export interface H<Message> {
  el(tag: string, ...children: ReadonlyArray<Child<Message>>): ElementTree<Message>;
  show(condition: unknown, branch: () => Tree<Message>): ShowTree<Message>;
  for<Item>(
    items: ReadonlyArray<Item>,
    row: (item: Item, index: number) => Tree<Message>,
  ): ForTree<Message>;
  t(strings: TemplateStringsArray, ...values: ReadonlyArray<unknown>): TextTree;
}

const isList = <Message>(value: Child<Message>): value is ReadonlyArray<Child<Message>> =>
  Array.isArray(value);

const push = <Message>(
  target: Array<Tree<Message>>,
  children: ReadonlyArray<Child<Message>>,
): void => {
  for (const child of children) {
    if (isList(child)) {
      push(target, child);
      continue;
    }
    if (child === null || child === undefined || typeof child === "boolean") continue;
    if (typeof child === "string" || typeof child === "number") {
      target.push({ k: "text", value: String(child) });
      continue;
    }
    target.push(child);
  }
};

export const createH = <Message>(): H<Message> => ({
  el(tag, ...children) {
    const node: ElementTree<Message> = {
      k: "el",
      tag,
      attrs: [],
      props: [],
      handlers: {},
      kids: [],
      on(event, message) {
        node.handlers[event] = message;
        return node;
      },
      attr(name, value) {
        node.attrs.push([name, value]);
        return node;
      },
      prop(name, value) {
        node.props.push([name, value]);
        return node;
      },
      children(...more) {
        push(node.kids, more);
        return node;
      },
    };
    push(node.kids, children);
    return node;
  },
  show(condition, branch) {
    return { k: "show", on: Boolean(condition), branch: branch() };
  },
  for(items, row) {
    return {
      k: "for",
      rows: items.map((item, index) => ({ key: item, tree: row(item, index) })),
    };
  },
  t(strings, ...values) {
    let value = "";
    for (let index = 0; index < strings.length; index += 1) {
      value += strings[index] ?? "";
      if (index < values.length) value += String(values[index]);
    }
    return { k: "text", value };
  },
});
