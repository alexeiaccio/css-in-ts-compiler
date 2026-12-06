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

type RowBuilder<Message, Item> = (item: Item, index: number) => Tree<Message>;

/** The builder a view writes its tree with. Values only: the runtime diffs the trees it returns. */
export interface H<Message> {
  el(tag: string, ...children: ReadonlyArray<Child<Message>>): ElementTree<Message>;
  show(condition: unknown, branch: () => Tree<Message>): ShowTree<Message>;
  /**
   * Without a key, `row` runs for every item on every view run.
   *
   * With a key, an item's reference identifies its row: `row` runs only for an item the previous
   * run of this list did not hold, and an item that is `===` identical to the previous run's keeps
   * the previous row's tree. That makes items immutable by contract — mutating one in place will
   * not update its row, replacing it will, with a new row and a new DOM node. A key is unique per
   * component view; the cache lives as long as the mount, and an item the next list omits is
   * evicted, so adding it back builds its row again. `renderServer` builds a builder of its own,
   * hence an empty cache.
   */
  for<Item>(
    ...args:
      | [items: ReadonlyArray<Item>, row: RowBuilder<Message, Item>]
      | [key: string, items: ReadonlyArray<Item>, row: RowBuilder<Message, Item>]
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

export const createH = <Message>(): H<Message> => {
  const caches = new Map<string, Map<unknown, Tree<Message>>>();
  return {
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
    for(...args) {
      if (args.length === 2) {
        const [items, row] = args;
        return {
          k: "for",
          rows: items.map((item, index) => ({ key: item, tree: row(item, index) })),
        };
      }
      const [key, items, row] = args;
      const previous = caches.get(key);
      const cache = new Map<unknown, Tree<Message>>();
      const rows = items.map((item, index) => {
        const tree = previous?.get(item) ?? row(item, index);
        cache.set(item, tree);
        return { key: item, tree };
      });
      caches.set(key, cache);
      return { k: "for", rows };
    },
    t(strings, ...values) {
      let value = "";
      for (let index = 0; index < strings.length; index += 1) {
        value += strings[index] ?? "";
        if (index < values.length) value += String(values[index]);
      }
      return { k: "text", value };
    },
  };
};
