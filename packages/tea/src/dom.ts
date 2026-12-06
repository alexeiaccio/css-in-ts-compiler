import type { Attr, HandlerEntry, HandlerMap, Prop, Row, Tree } from "./h.ts";

export interface Dom<Message> {
  readonly dispatch: (message: Message) => void;
  readonly bindings: WeakMap<Element, HandlerMap<Message>>;
  readonly attached: WeakMap<Element, Set<string>>;
}

export const createDom = <Message>(dispatch: (message: Message) => void): Dom<Message> => ({
  dispatch,
  bindings: new WeakMap(),
  attached: new WeakMap(),
});

interface Cursor {
  readonly nodes: ReadonlyArray<Node>;
  i: number;
}

const present = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Error(`${what} is not mounted`);
  return value;
};

const at = <T>(items: ReadonlyArray<T>, index: number): T => {
  const item = items[index];
  if (item === undefined) throw new Error(`no item at ${index}`);
  return item;
};

const edge = <Message>(tree: Tree<Message>, side: "start" | "end"): Node => {
  if (tree.k === "show" || tree.k === "for") return present(tree[side], `${tree.k} ${side}`);
  return present(tree.node, tree.k === "text" ? "text" : "element");
};

const anchor = <Message>(tree: Tree<Message>): Node => edge(tree, "start");

const tail = <Message>(tree: Tree<Message>): Node => edge(tree, "end");

const isHandler = <Message>(
  entry: HandlerEntry<Message>,
): entry is (event: Event) => Message | undefined => typeof entry === "function";

const listen = <Message>(node: Element, event: string, dom: Dom<Message>): void => {
  let events = dom.attached.get(node);
  if (events === undefined) {
    events = new Set();
    dom.attached.set(node, events);
  }
  if (events.has(event)) return;
  events.add(event);
  node.addEventListener(event, (browserEvent) => {
    const entry = dom.bindings.get(node)?.[event];
    if (entry === undefined) return;
    const message = isHandler(entry) ? entry(browserEvent) : entry;
    if (message !== undefined) dom.dispatch(message);
  });
};

const writeAttrs = (node: Element, attrs: ReadonlyArray<Attr>): void => {
  for (const [name, value] of attrs) {
    if (value === false || value === null || value === undefined) continue;
    node.setAttribute(name, String(value));
  }
};

const writeProps = (node: Element, props: ReadonlyArray<Prop>): void => {
  for (const [name, value] of props) {
    if (value === null || value === undefined) continue;
    Object.assign(node, { [name]: value });
  }
};

const applyProps = (
  node: Element,
  previous: ReadonlyArray<Prop>,
  next: ReadonlyArray<Prop>,
): void => {
  const before = new Map(previous);
  for (const [name, value] of next) {
    if (before.get(name) === value) continue;
    if (value === null || value === undefined) continue;
    Object.assign(node, { [name]: value });
  }
};

const applyAttrs = (
  node: Element,
  previous: ReadonlyArray<Attr>,
  next: ReadonlyArray<Attr>,
): void => {
  const before = new Map(previous);
  const names = new Set(next.map(([name]) => name));
  for (const [name, value] of next) {
    if (before.get(name) === value) continue;
    if (value === false || value === null || value === undefined) node.removeAttribute(name);
    else node.setAttribute(name, String(value));
  }
  for (const [name] of previous) {
    if (!names.has(name)) node.removeAttribute(name);
  }
};

export const materialize = <Message>(
  tree: Tree<Message>,
  parent: Node,
  dom: Dom<Message>,
): void => {
  switch (tree.k) {
    case "text": {
      const node = document.createTextNode(tree.value);
      tree.node = node;
      parent.appendChild(node);
      return;
    }
    case "el": {
      const node = document.createElement(tree.tag);
      tree.node = node;
      writeAttrs(node, tree.attrs);
      writeProps(node, tree.props);
      dom.bindings.set(node, tree.handlers);
      for (const event of Object.keys(tree.handlers)) listen(node, event, dom);
      parent.appendChild(node);
      for (const kid of tree.kids) materialize(kid, node, dom);
      return;
    }
    case "show": {
      const start = document.createComment("show");
      const end = document.createComment("/show");
      tree.start = start;
      tree.end = end;
      parent.appendChild(start);
      parent.appendChild(end);
      if (tree.on) {
        materialize(tree.branch, parent, dom);
        parent.insertBefore(anchor(tree.branch), end);
      }
      return;
    }
    case "for": {
      const start = document.createComment("for");
      const end = document.createComment("/for");
      tree.start = start;
      tree.end = end;
      parent.appendChild(start);
      parent.appendChild(end);
      for (const row of tree.rows) {
        materialize(row.tree, parent, dom);
        parent.insertBefore(anchor(row.tree), end);
      }
      return;
    }
  }
};

export const remove = <Message>(tree: Tree<Message>): void => {
  switch (tree.k) {
    case "text":
      present(tree.node, "text").remove();
      return;
    case "el":
      present(tree.node, "element").remove();
      return;
    case "show": {
      if (tree.on) remove(tree.branch);
      present(tree.start, "show start").remove();
      present(tree.end, "show end").remove();
      return;
    }
    case "for": {
      for (const row of tree.rows) remove(row.tree);
      present(tree.start, "for start").remove();
      present(tree.end, "for end").remove();
      return;
    }
  }
};

export const patch = <Message>(
  parent: Node,
  oldTree: Tree<Message>,
  newTree: Tree<Message>,
  dom: Dom<Message>,
): void => {
  if (oldTree.k === "text" && newTree.k === "text") {
    const node = (newTree.node = present(oldTree.node, "text"));
    if (oldTree.value !== newTree.value) node.data = newTree.value;
    return;
  }
  if (oldTree.k === "el" && newTree.k === "el") {
    if (oldTree.tag !== newTree.tag) {
      remove(oldTree);
      materialize(newTree, parent, dom);
      return;
    }
    const node = (newTree.node = present(oldTree.node, "element"));
    applyAttrs(node, oldTree.attrs, newTree.attrs);
    applyProps(node, oldTree.props, newTree.props);
    dom.bindings.set(node, newTree.handlers);
    for (const event of Object.keys(newTree.handlers)) listen(node, event, dom);
    const shared = Math.min(oldTree.kids.length, newTree.kids.length);
    for (let index = 0; index < shared; index += 1) {
      patch(node, at(oldTree.kids, index), at(newTree.kids, index), dom);
    }
    for (let index = shared; index < newTree.kids.length; index += 1) {
      materialize(at(newTree.kids, index), node, dom);
    }
    for (let index = shared; index < oldTree.kids.length; index += 1) {
      remove(at(oldTree.kids, index));
    }
    return;
  }
  if (oldTree.k === "show" && newTree.k === "show") {
    const end = (newTree.end = present(oldTree.end, "show end"));
    newTree.start = present(oldTree.start, "show start");
    if (oldTree.on && newTree.on) {
      patch(parent, oldTree.branch, newTree.branch, dom);
      return;
    }
    if (oldTree.on) remove(oldTree.branch);
    if (newTree.on) {
      materialize(newTree.branch, parent, dom);
      parent.insertBefore(anchor(newTree.branch), end);
    }
    return;
  }
  if (oldTree.k === "for" && newTree.k === "for") {
    const start = (newTree.start = present(oldTree.start, "for start"));
    newTree.end = present(oldTree.end, "for end");
    const before = new Map<unknown, Row<Message>>();
    for (const row of oldTree.rows) before.set(row.key, row);
    const rows: Array<Row<Message>> = [];
    for (const row of newTree.rows) {
      const previous = before.get(row.key);
      if (previous === undefined) {
        materialize(row.tree, parent, dom);
        rows.push({ key: row.key, tree: row.tree });
        continue;
      }
      if (previous.tree === row.tree) {
        rows.push(previous);
        continue;
      }
      patch(parent, previous.tree, row.tree, dom);
      rows.push({ key: row.key, tree: previous.tree });
    }
    const kept = new Set(rows.map((row) => row.key));
    for (const row of oldTree.rows) {
      if (!kept.has(row.key)) remove(row.tree);
    }
    let cursor: Node = start;
    for (const row of rows) {
      const node = anchor(row.tree);
      if (node.previousSibling !== cursor) parent.insertBefore(node, cursor.nextSibling);
      cursor = tail(row.tree);
    }
    newTree.rows = rows;
    return;
  }
  remove(oldTree);
  materialize(newTree, parent, dom);
};

const take = (cursor: Cursor): Node => {
  const node = cursor.nodes[cursor.i];
  cursor.i += 1;
  if (node === undefined) throw new Error("hydration: out of nodes");
  return node;
};

const takeComment = (cursor: Cursor, data: string): Comment => {
  const node = take(cursor);
  if (node.nodeType !== 8 || node.nodeValue !== data) {
    throw new Error(`hydration: expected <!--${data}-->, got ${node.nodeName}`);
  }
  return node as Comment;
};

export const adopt = <Message>(tree: Tree<Message>, cursor: Cursor, dom: Dom<Message>): void => {
  switch (tree.k) {
    case "text": {
      const node = take(cursor);
      if (node.nodeType !== 3) {
        throw new Error(`hydration: expected text, got ${node.nodeName}`);
      }
      tree.node = node as Text;
      if (node.nodeValue !== tree.value) node.nodeValue = tree.value;
      return;
    }
    case "el": {
      const node = take(cursor);
      const element = node as Element;
      if (node.nodeType !== 1 || element.localName !== tree.tag) {
        throw new Error(`hydration: expected <${tree.tag}>, got ${node.nodeName}`);
      }
      tree.node = element;
      writeAttrs(tree.node, tree.attrs);
      writeProps(tree.node, tree.props);
      dom.bindings.set(tree.node, tree.handlers);
      for (const event of Object.keys(tree.handlers)) listen(tree.node, event, dom);
      const inner: Cursor = { nodes: [...tree.node.childNodes], i: 0 };
      for (const kid of tree.kids) adopt(kid, inner, dom);
      return;
    }
    case "show": {
      tree.start = takeComment(cursor, "show");
      const nodes = cursor.nodes;
      let to = cursor.i;
      while (
        to < nodes.length &&
        !(nodes[to]?.nodeType === 8 && nodes[to]?.nodeValue === "/show")
      ) {
        to += 1;
      }
      const end = nodes[to];
      if (end === undefined) throw new Error("hydration: unterminated show");
      tree.end = end as Comment;
      if (to > cursor.i) {
        adopt(tree.branch, { nodes: nodes.slice(cursor.i, to), i: 0 }, dom);
      }
      cursor.i = to + 1;
      return;
    }
    case "for": {
      tree.start = takeComment(cursor, "for");
      const nodes = cursor.nodes;
      let to = cursor.i;
      while (to < nodes.length && !(nodes[to]?.nodeType === 8 && nodes[to]?.nodeValue === "/for")) {
        to += 1;
      }
      const end = nodes[to];
      if (end === undefined) throw new Error("hydration: unterminated for");
      tree.end = end as Comment;
      const inner: Cursor = { nodes: nodes.slice(cursor.i, to), i: 0 };
      for (const row of tree.rows) adopt(row.tree, inner, dom);
      cursor.i = to + 1;
      return;
    }
  }
};

export const adoptRoot = <Message>(
  tree: Tree<Message>,
  container: Node,
  dom: Dom<Message>,
): void => {
  adopt(tree, { nodes: [...container.childNodes], i: 0 }, dom);
};

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

const escape = (value: string): string => value.replace(/[&<>"]/g, (char) => ESCAPES[char] ?? char);

export const stringOf = <Message>(tree: Tree<Message>): string => {
  switch (tree.k) {
    case "text":
      return escape(tree.value);
    case "el": {
      const attrs = tree.attrs
        .map(([name, value]) =>
          value === false || value === null || value === undefined
            ? ""
            : ` ${name}="${escape(String(value))}"`,
        )
        .join("");
      const props = tree.props
        .map(([name, value]) =>
          value === null || value === undefined || value === false
            ? ""
            : value === true
              ? ` ${name}`
              : ` ${name}="${escape(String(value))}"`,
        )
        .join("");
      return `<${tree.tag}${attrs}${props}>${tree.kids.map(stringOf).join("")}</${tree.tag}>`;
    }
    case "show":
      return `<!--show-->${tree.on ? stringOf(tree.branch) : ""}<!--/show-->`;
    case "for":
      return `<!--for-->${tree.rows.map((row) => stringOf(row.tree)).join("")}<!--/for-->`;
  }
};
