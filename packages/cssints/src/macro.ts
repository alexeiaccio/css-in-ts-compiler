// Runs inside the Vite Module Runner. css.* builds declaration nodes; __site (injected by the
// plugin) turns a node into its replacement expression and records it per call site.
//
// The css.* builders are synchronous, since user code composes them in expressions and stores them in variables.
// Everything behind them is Effect: validation, class generation and the recording of a site (`recordSite`).
// `__at` and `__site` are the two calls the plugin puts around every site; they run inside user modules, so they
// are the synchronous edge where an Effect is run (`runSite`).
import {
  checkDeclarationNow,
  checkQuery,
  checkSelector,
  checkValueNow,
  type DeclarationError,
  isDeclarationError,
} from "@cssints/css-grammar/check";
import type { QueryKind } from "@cssints/css-grammar/query";
import { messageOf, type Warning } from "@cssints/css-grammar/support";
import {
  CSS,
  CSSColorValue,
  CSSImageValue,
  CSSStyleValue,
  CSSUnitValue,
} from "@cssints/css-grammar/values";
import { Cause, Effect, Exit, Formatter, Predicate, Result, Schema } from "effect";
import { createHash } from "node:crypto";

import type { Ship } from "./author-types.ts";
import { MacroError, MemberError } from "./errors.ts";
import {
  camel,
  carried,
  merged,
  chainDecl,
  CONTEXTS,
  dropsOf,
  edge,
  fail,
  hashClass,
  isFallback,
  isNode,
  LAYER,
  MAX_CONDS,
  minWidth,
  node,
  probed,
  PROPS,
  PSEUDOS,
  settled,
  toDecls,
  VAR,
  type Cond,
  type CssNode,
  type Decl,
  type Fallback,
} from "./lib.ts";
import { addRuntime } from "./delivery.ts";
import { fns } from "./functions.ts";
import { addKernel } from "./kernel.ts";
import { groupOf } from "./group.ts";
import { engine } from "./scope-engine.ts";
import { addGlobal, addLayers, byOrder } from "./sheet.ts";
import { loweredOf } from "./lowered.ts";
import {
  type At,
  forgetKernels,
  GLOBAL,
  type Kernel,
  type KernelWarning,
  registry,
  Registry,
  type RegistryState,
  type Plug,
  type Rule,
  warn,
} from "./registry.ts";
import { CV_CALL, CX_CALL, SCV_CALL } from "./instrument.ts";
import { _cv as runtimeCv, _scv as runtimeScv, type CvRuntimeConfig } from "./runtime.ts";
import {
  addTheme,
  check,
  createGlobalTheme,
  createTokens,
  DONE,
  isDone,
  tokensOf,
} from "./theme.ts";
import { isStyle, style, token, type StyleNode } from "./token.ts";

export { CSS, CSSColorValue, CSSImageValue, CSSStyleValue, CSSUnitValue };

// A style's chain: flex() and grid() chain the container properties of their context.
const flexChain =
  (ctx: string) =>
  (name: string, args: unknown[], self: CssNode): CssNode =>
    node([...self.__cssints, chainDecl(ctx, name, args)], self, flexChain(ctx));

const member =
  (k: string) =>
  (...args: unknown[]) =>
    CONTEXTS[k] && !args.length
      ? node(toDecls(k, args), {}, flexChain(k))
      : node(toDecls(k, args), { kernels: kernelsOf(args) });

// sx(): every property is a method, so one style needs no cn(). The declarations merge as cn() does (the later value
// of a property wins, and two that overlap without containment are an error), and every step keeps what the value
// carries (kernels of a keyframes() name, a plugin's markers and plugs).
const chainStep = (name: string, args: unknown[], self: CssNode) => {
  if (!Object.hasOwn(PROPS, name) && !CONTEXTS[name])
    throw fail(
      `cssints: sx() has no .${name}(); it chains properties (p, bg, padding) and flex()/grid(), and cn() merges styles`,
    );
  const add = node(toDecls(name, args), { kernels: kernelsOf(args) });
  return node(merged([...self.__cssints, ...add.__cssints]), carried([self, add]), chainStep);
};
export const sx = () => node([], {}, chainStep);

// firstThatWorks(wanted, ...fallbacks): one part of a property that is several values; the build prints them all in one
// class. Typed OM values (tokens) become their text.
export const firstThatWorks = (...values: unknown[]): Fallback => {
  if (values.length < 2)
    throw fail(
      "cssints: firstThatWorks() takes at least two values: the one you want, then what to use where it fails",
    );
  for (const v of values) {
    if (v instanceof CSSAtRuleValue)
      throw fail(
        `cssints: firstThatWorks() cannot hold ${v.name}: a keyframes() or positionTry() name carries its at-rule, which a fallback would drop`,
      );
    if ((typeof v !== "string" || !v.trim()) && !(v instanceof CSSStyleValue))
      throw fail(
        `cssints: firstThatWorks() takes non-empty strings and Typed OM values (tokens), got ${Formatter.formatJson(v)}`,
      );
  }
  // oxlint-disable-next-line typescript/no-base-to-string -- strings and CSSStyleValues, which override toString
  return { __fallback: values.map((v) => String(v).trim()) };
};

// A local at-rule (keyframes(), positionTry()): the name that goes where the grammar wants one, and the kernel that
// defines it. A style that holds the value carries the kernel (`member`), so the rule is in the sheet of the modules
// that use it and nowhere else.
export class CSSAtRuleValue extends CSSStyleValue {
  readonly kernel: Kernel;
  readonly name: string;
  constructor(name: string, kernel: Kernel) {
    super();
    this.name = name;
    this.kernel = kernel;
  }
  override toString() {
    return this.name;
  }
}

const kernelsOf = (args: unknown[]): CssNode["kernels"] => {
  let out: Kernel[] | undefined;
  for (const a of args) if (a instanceof CSSAtRuleValue) (out ??= []).push(a.kernel);
  return out;
};

// What @position-try accepts (css-anchor-position-1 §6.4): inset, margin and sizing properties, self-alignment,
// position-anchor and position-area.
const POSITION_TRY =
  /^(?:top|right|bottom|left|inset(?:-(?:block|inline)(?:-(?:start|end))?)?|margin(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|(?:min-|max-)?(?:width|height|block-size|inline-size)|align-self|justify-self|place-self|position-anchor|position-area)$/;
const STEP = /^(?:from|to|\d+(?:\.\d+)?%)$/;

// The declarations of a block as `prop:value;...`.
const blockOf = (what: string, style: unknown, allowed?: RegExp): string => {
  if (!isNode(style))
    throw fail(
      `cssints: ${what} takes css.* declarations (a member call or cn(...)), got ${Formatter.formatJson(style)}`,
    );
  return declsOf(what, style, false, allowed)
    .map(([prop, value]) => `${prop}:${value}`)
    .join(";");
};

// The declarations of a block, checked like a class's (grammar, prose rules, support). A block is a style of member
// calls, plain declarations only; a kernel's block (`conditions`) may hold conditions too, and keyframes() and positionTry()
// names, whose at-rules go with the kernel. A kernel's support warnings go to `sink`, for the runtimes of its styles.
const declsOf = (
  what: string,
  style: CssNode,
  conditions: boolean,
  allowed?: RegExp,
  sink?: KernelWarning[],
) => {
  if (!style.__cssints.length)
    throw fail(
      `cssints: ${what} takes css.* declarations (a member call or cn(...)), got ${Formatter.formatJson(style)}`,
    );
  if (
    style.markers ||
    style.plugs ||
    (style.kernels && !(conditions && style.kernels.every((k) => k.key.startsWith("@"))))
  )
    throw fail(`cssints: ${what} takes plain declarations: no marker class or kernel of a member`);
  for (const d of style.__cssints) {
    const [prop, , conds, fallbacks] = d;
    if ((!conditions && conds?.length) || fallbacks)
      throw fail(
        `cssints: ${what} takes declarations without ${conditions ? "" : "conditions or "}firstThatWorks(...), got ${prop}`,
      );
    if (allowed && !allowed.test(prop))
      throw fail(
        `cssints: ${what}: ${prop} is not allowed in @position-try, which takes inset, margin, sizing and self-alignment properties, position-anchor and position-area`,
      );
    Result.getOrThrowWith(
      Result.try({
        try: () => checkNow(d, registry, true, sink),
        catch: (e) =>
          isDeclarationError(e)
            ? new MacroError({
                message: `cssints: ${what}: ${e.message}`,
                cause: e,
                ...registry.at,
              })
            : e,
      }),
      (e) => e,
    );
  }
  return style.__cssints;
};

// The name is a short hash of the content, so identical blocks are one name and one kernel. A kernel key that starts
// with `@` is an at-rule of local names: a custom property in its steps is a use, not a declaration (kernel.ts).
const atRule = (rule: string, prefix: string, body: string) => {
  const name = `${prefix}${createHash("sha1").update(body).digest("hex").slice(0, 8)}`;
  return new CSSAtRuleValue(name, {
    key: `@${rule} ${name}`,
    css: `@${rule} ${name}{${body}}`,
    requires: [`css.at-rules.${rule}`],
  });
};

// keyframes({ from: opacity(0), "50%": ..., to: ... }): the name of a `@keyframes` rule, for animation and animationName.
export const keyframes = (steps: unknown): CSSAtRuleValue => {
  const entries = Predicate.isObjectOrArray(steps) ? Object.entries(steps) : [];
  if (!entries.length)
    throw fail("cssints: keyframes() takes { from: style, to: style }: the steps are css.* styles");
  const body = entries.map(([step, style]) => {
    if (!STEP.test(step) || parseFloat(step) > 100)
      throw fail(
        `cssints: keyframes() step "${step}" is not from, to or a percentage from 0% to 100%`,
      );
    return `${step}{${blockOf(`keyframes() "${step}"`, style)}}`;
  });
  return atRule("keyframes", "kf-", body.join(""));
};

// `position-try` is a property too: value parts are that shorthand, one style is the rule (a style is no value of a property).
const positionTryProp = member("positionTry");
// positionTry(style): the dashed name of a `@position-try` rule, for positionTryFallbacks.
export const positionTry = (...args: unknown[]) =>
  args.length === 1 && isNode(args[0])
    ? atRule("position-try", "--pt-", blockOf("positionTry()", args[0], POSITION_TRY))
    : positionTryProp(...args);

const FN_NAME = /^--[\w-]+$/;
const QUOTED = /^(["'])([\s\S]*)\1$/;
const SYNTAX_TYPE = new Set([
  "angle",
  "color",
  "custom-ident",
  "image",
  "integer",
  "length",
  "length-percentage",
  "number",
  "percentage",
  "resolution",
  "string",
  "time",
  "transform-function",
  "transform-list",
  "url",
]);
const syntaxGrammar = (what: string, syntax: string) => {
  const s = syntax.trim();
  if (s === "*") return undefined;
  const inner = /^type\(([\s\S]*)\)$/.exec(s)?.[1]?.trim() ?? QUOTED.exec(s)?.[2]?.trim();
  if (inner) return syntaxGrammar(what, inner);
  return s
    .split("|")
    .map((part) => {
      const p = part.trim();
      const type = /^<([a-z-]+)>(?:([#+])|([#+]))?$/.exec(p);
      if (type) {
        if (!SYNTAX_TYPE.has(type[1]!))
          throw fail(
            `cssints: ${what}: "${syntax}" is not a CSS type syntax: <${type[1]}> is not a type it can name`,
          );
        return p;
      }
      if (/^[a-z-]+[#+]?$/.test(p)) return p;
      throw fail(
        `cssints: ${what}: "${syntax}" is not a CSS type syntax: "${p}" is not a type or a keyword`,
      );
    })
    .join(" | ");
};
const grammarCheck = (what: string, syntax: string, value: string) => {
  const grammar = syntaxGrammar(what, syntax);
  if (!grammar) return;
  try {
    checkValueNow(what, grammar, value);
  } catch (e) {
    throw fail(`cssints: ${what}: "${value}" is not ${syntax}: ${(e as Error).message}`);
  }
};

/**
 * The spec of a `@function` rule: the parameters with their `<syntax>` (`""` is `type(*)`), an optional `returns`, and
 * the `result` value. The call is `customFn(spec)(...)`: the name is a hash of the rule, so a call has to be made here.
 */
type CustomFnSpec = {
  readonly params?: Readonly<Record<string, string>>;
  readonly returns?: string;
  readonly result: string | CSSStyleValue;
};

export const customFn = (spec: CustomFnSpec) => {
  const params = Object.entries(spec.params ?? {});
  for (const [name, syntax] of params) {
    if (!FN_NAME.test(name))
      throw fail(`cssints: customFn(): "${name}" is not a parameter name (a dashed ident)`);
    if (syntax) syntaxGrammar(`customFn() ${name}`, syntax);
  }
  const returns = spec.returns ? ` returns ${spec.returns}` : "";
  if (spec.returns) syntaxGrammar("customFn() returns", spec.returns);
  const result = String(spec.result).trim();
  if (!result) throw fail("cssints: customFn() needs a result: the value it returns");
  if (spec.returns) grammarCheck("customFn() result", spec.returns, result);
  const content = `(${params.map(([n, s]) => (s ? `${n} ${s}` : n)).join(", ")})${returns}{result:${result}}`;
  const name = `--fn-${createHash("sha1").update(content).digest("hex").slice(0, 8)}`;
  const kernel = {
    key: `@function ${name}`,
    css: `@function ${name}${content}`,
    requires: ["css.at-rules.function" as const],
  };
  const call = (...args: unknown[]) => {
    const text = args.map((a) => String(a).trim());
    if (text.length !== params.length)
      throw fail(
        `cssints: ${name}() takes ${params.length === 1 ? "1 argument" : `${params.length} arguments`}, got ${text.length}`,
      );
    text.forEach((v, i) => {
      const [param, syntax] = params[i]!;
      if (syntax) grammarCheck(`${name}() ${param}`, syntax, v);
    });
    return new CSSAtRuleValue(`${name}(${text.join(", ")})`, kernel) as CSSStyleValue;
  };
  const self = Object.assign(call, { toString: () => name, kernel });
  Object.setPrototypeOf(self, CSSAtRuleValue.prototype);
  return self;
};

// What is known at build time merges; `false`, null and undefined are no style (`dev && p(1)` with a build-time `dev`).
export const cn = (...all: unknown[]) => {
  const args = all.filter(Boolean);
  return node(toDecls("cn", args), carried(args as CssNode[]));
};
export const flex = member("flex");
export const grid = member("grid");

// A condition: styles in, the same styles under it out. Made by media(), container(), supports() and the pseudo-class
// wrappers; `__cond` marks it, so a site that holds one records nothing but a placeholder (`inertOf`).
interface Wrapper {
  (...styles: unknown[]): CssNode;
  __cond: true;
  cond: Cond;
}
const isWrapper = (v: unknown): v is Wrapper =>
  typeof v === "function" && Predicate.hasProperty(v, "__cond");

// A pseudo-element joins the subject itself, so `.k:hover::before` works and `.k::before:hover` is a selector no browser
// applies. An element is therefore innermost in the chain — inside the states, outside the at-rules, which wrap the whole
// rule — and one element takes one. Every other order is a build error at the call that added the outer condition.
const statesOf = (cond: Cond, inner: ReadonlyArray<Cond>): void => {
  const chain = [cond, ...inner];
  const elements = chain.filter((c) => c.element);
  if (elements.length === 0) return;
  if (elements.length > 1)
    throw fail(
      `cssints: an element takes one pseudo-element, not ${elements.map((c) => c.text).join(" and ")}; wrap one inside the other's place`,
    );
  const at = chain.findIndex((c) => c.element);
  const states = chain.slice(at + 1).filter((c) => !c.text.startsWith("@"));
  if (states.length)
    throw fail(
      `cssints: ${chain[at]!.text} joins the element itself, so ${states.map((c) => c.text).join(" and ")} has to wrap it, not the other way round: a browser applies .k${states[0]!.text}${chain[at]!.text}, never .k${chain[at]!.text}${states[0]!.text}`,
    );
};

const wrapper = (cond: Cond): Wrapper =>
  Object.assign(
    (...styles: unknown[]) => {
      if (!styles.length || !styles.every(isNode))
        throw fail(
          `cssints: ${cond.text} wraps css.* styles, got ${Formatter.formatJson(styles.filter((s) => !isNode(s)))}`,
        );
      const carry = carried(styles);
      // A kernel is global CSS keyed to its marker class: the marker goes out whatever the condition, so a member with
      // no declaration of its own (pretty(), frame()) would lose it silently.
      const [bare] = carry.bare ?? [];
      if (bare)
        throw fail(
          `cssints: ${cond.text} wraps ${bare[0]}, the marker of kernel ${bare[1]}, with no declaration of its own: a kernel is global CSS keyed to its marker class and cannot be conditional, so the marker would apply everywhere. Put the member outside the condition; a condition can wrap the declarations a member sets (its methods)`,
        );
      return node(
        merged(
          styles.flatMap((n) =>
            n.__cssints.map(([p, v, inner = [], fallbacks, join]): Decl => {
              if (inner.length >= MAX_CONDS)
                throw fail(
                  `cssints: a style takes at most ${MAX_CONDS} conditions (layers ${LAYER[0]} to ${LAYER[MAX_CONDS]}); this one has ${inner.length + 1}: ${[cond, ...inner].map((c) => c.text).join(" > ")}`,
                );
              statesOf(cond, inner);
              return [p, v, [cond, ...inner], fallbacks, join];
            }),
          ),
        ),
        carry,
      );
    },
    { __cond: true as const, cond },
  );

// media("(width >= 40rem)"): the query is checked against its grammar, like a property value.
const query = (kind: QueryKind, q: unknown): Wrapper => {
  if (typeof q !== "string")
    throw fail(`cssints: ${kind}() takes a query string, got ${Formatter.formatJson(q)}`);
  const exit = Effect.runSyncExit(checkQuery(kind, q));
  if (Exit.isFailure(exit)) {
    const e = Cause.squash(exit.cause) as Error;
    throw new MacroError({ message: e.message, cause: e, ...registry.at });
  }
  const text = q.trim();
  return wrapper({ text: `@${kind} ${text}`, rank: kind === "supports" ? 0 : minWidth(text) });
};

// One query gives a wrapper, several a tuple of them, an object of queries an object of them.
const condition =
  (kind: QueryKind) =>
  (...args: unknown[]) => {
    const [only] = args;
    if (!args.length) throw fail(`cssints: ${kind}() expects a query string`);
    if (args.length > 1) return args.map((q) => query(kind, q));
    if (Predicate.isObject(only))
      return Object.fromEntries(Object.entries(only).map(([k, q]) => [k, query(kind, q)]));
    return query(kind, only);
  };

const NAME = /^-?[A-Za-z_][\w-]*$/;
const OPS = ["=", "~=", "|=", "^=", "$=", "*="];

// attr(name, value?, op?): the attribute of the element. The value is always quoted; no value is presence. It sorts
// after the pseudo-classes, so `attr("aria-current", "page")` beats `hover` in a layer.
const attr = (...args: unknown[]) => {
  const [name, value, given] = args;
  const op = typeof given === "string" ? given : "=";
  if (
    args.length > 3 ||
    typeof name !== "string" ||
    !NAME.test(name) ||
    (value !== undefined && typeof value !== "string") ||
    !OPS.includes(op) ||
    (given !== undefined && (typeof given !== "string" || value === undefined))
  )
    throw fail(
      `cssints: attr(name, value?, op?) takes an attribute name, then a string value and one of ${OPS.join(" ")}, got ${Formatter.formatJson(args)}`,
    );
  const quoted = value?.replace(/["\\]/g, "\\$&").replace(/\n/g, "\\a ");
  return wrapper({
    text: `[${name}${quoted === undefined ? "" : `${op}"${quoted}"`}]`,
    rank: 1000,
  });
};

// The marker of an ancestor: group() is `_g`, group("row") is `_g-row`. It has no rule of its own.
const markerOf = (what: string, name: unknown) => {
  if (name !== undefined && (typeof name !== "string" || !NAME.test(name)))
    throw fail(`cssints: ${what} takes a name such as "row", got ${Formatter.formatJson(name)}`);
  return name === undefined ? "_g" : `_g-${name}`;
};
const group = (name?: unknown) => node([], { markers: [[markerOf("group()", name), "group"]] });

// within(hover, "row"): the state of a marked ancestor, `:where(._g-row:hover) ._x`. :where() keeps the specificity of
// one class, so the sheet's order decides, as for every condition; the ancestor's state sorts before the element's own.
const within = (state?: unknown, name?: unknown) => {
  if (!isWrapper(state) || state.cond.ancestor || !/^[:[]/.test(state.cond.text))
    throw fail(
      "cssints: within() takes a pseudo-class wrapper (hover) or attr(...), then the name of the group",
    );
  return wrapper({
    text: `:where(.${markerOf("within()", name)}${state.cond.text})`,
    rank: state.cond.rank - 2000,
    ancestor: true,
  });
};

// The two members only a kernel written as styles has (scope-engine.ts hands it `kernelCss`).
// nest("& > *"), nest(":root:has(&)"), nest(".x &"): a selector with `&`, the kernel's class. It sorts after the element's
// own states. One complex selector, not a list. `own` when the subject is still the element: `&` in the last compound,
// outside parentheses (`.x &`, `&.on`); then what it sets is the element's, for derived conflicts.
const nest = (...args: unknown[]) => {
  const [selector] = args;
  const text = typeof selector === "string" ? selector.trim().replace(/\s+/g, " ") : "";
  let depth = 0;
  let own = false;
  let list = false;
  for (const ch of text)
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    else if (depth) continue;
    else if (ch === "&") own = true;
    else if (ch === ",") list = true;
    else if (" >+~".includes(ch)) own = false;
  if (!text.includes("&") || list)
    throw fail(
      `cssints: nest() takes one selector with & (the kernel's class): "& > *", "& p", ":root:has(&)", ".x &", got ${Formatter.formatJson(selector)}`,
    );
  const exit = Effect.runSyncExit(checkSelector(text.replaceAll("&", "._k")));
  if (Exit.isFailure(exit)) {
    const e = Cause.squash(exit.cause) as Error;
    throw new MacroError({ message: `cssints: nest(): ${e.message}`, cause: e, ...registry.at });
  }
  return wrapper({ text, rank: 3000, nest: true, ...(own ? { own: true as const } : {}) });
};

// vars({ "--_gap": "1rem" }): custom properties, values unchecked as in a chain's `emit`. A keyframes() or positionTry()
// name is a value too, and its at-rule goes with the kernel.
const vars = (...args: unknown[]) => {
  const [set] = args;
  const entries = Predicate.isObject(set) ? Object.entries(set) : [];
  const bad = entries.find(
    ([k, v]) =>
      !/^--[\w-]+$/.test(k) ||
      !(typeof v === "string" || typeof v === "number" || v instanceof CSSStyleValue),
  );
  if (!entries.length || bad)
    throw fail(
      `cssints: vars() takes { "--_name": value }, values strings, numbers or Typed OM values, got ${Formatter.formatJson(bad ?? set)}`,
    );
  // oxlint-disable-next-line typescript/no-base-to-string -- strings, numbers and CSSStyleValues, which override toString
  const decls: Decl[] = entries.map(([k, v]) => [k, String(v)]);
  return node(decls, { kernels: kernelsOf(entries.map(([, v]) => v)) });
};

// global(selector, ...styles): a rule with no class, in the sheet of the module that calls it (layer _.k, after the
// kernels and before the themes). The declarations are merged like cn(), the later of one property wins. Conditions
// that wrap the rule (media, container, supports) are allowed; a state belongs in the selector.
const globalRule = (selector?: unknown, ...styles: unknown[]) => {
  const at = registry.at;
  if (!at || typeof selector !== "string")
    throw fail("cssints: global(selector, ...styles) takes a selector string and css.* styles");
  const exit = Effect.runSyncExit(checkSelector(selector));
  if (Exit.isFailure(exit)) {
    const e = Cause.squash(exit.cause) as Error;
    throw new MacroError({ message: `cssints: global(): ${e.message}`, cause: e, ...at });
  }
  if (!styles.length || !styles.every(isNode))
    throw fail(
      `cssints: global() takes css.* styles after the selector, got ${Formatter.formatJson(styles.filter((s) => !isNode(s)))}`,
    );
  if (styles.some((s) => s.markers || s.kernels || s.plugs))
    throw fail("cssints: global() takes plain declarations: no marker class or kernel of a member");
  const blocks = new Map<string, { conds: Cond[]; body: string[] }>();
  for (const d of merged(styles.flatMap((s) => s.__cssints))) {
    const [prop, value, conds = [], fallbacks] = d;
    const state = conds.find((c) => !c.text.startsWith("@"));
    if (state)
      throw fail(
        `cssints: global() takes media(), container() and supports() conditions, not ${state.text}: write the state in the selector`,
      );
    Result.getOrThrowWith(
      Result.try({
        try: () => checkNow(d, registry),
        catch: (e) => (isDeclarationError(e) ? located(at)(e) : e),
      }),
      (e) => e,
    );
    const key = conds.map((c) => c.text).join("{");
    const block = blocks.get(key) ?? blocks.set(key, { conds, body: [] }).get(key)!;
    for (const v of fallbacks ? [...fallbacks.toReversed(), value] : [value])
      block.body.push(`${prop}:${v}`);
  }
  const css = [...blocks.values()]
    .map(({ conds, body }) =>
      conds
        .toReversed()
        .reduce((r, c) => `${c.text}{${r}}`, `${selector.trim()}{${body.join(";")}}`),
    )
    .join("")
    .replace(/[\t\n\r\f]/g, " "); // an entry of the sheet is one line, split at tabs
  const n = registry.tokens++;
  registry.themed.set(`${at.file}#${at.site}.${n}`, {
    file: at.file,
    key: `${GLOBAL}${at.file}#${String(at.site).padStart(6, "0")}.${n}`,
    css,
    names: [],
  });
  return DONE;
};

// layers("app", "author", "viewer"): declares top-level layers in order, printed after the engine's own, for themes
// and plugin rules that name one (`createGlobalTheme(..., { layer })`); `layers("reset", { before: true })` before them.
const layersRule = (...args: unknown[]) => {
  const at = registry.at;
  const last = args.at(-1);
  const options = Predicate.isObject(last) ? last : undefined;
  const names = options ? args.slice(0, -1) : args;
  if (
    !at ||
    !names.every((n) => typeof n === "string") ||
    (options && typeof options.before !== "boolean")
  )
    throw fail(
      "cssints: layers(...names, { before? }) takes the names of layers, strings, and at the end { before: true } or none",
    );
  return edge(addLayers({ names, before: options?.before === true }, at).pipe(Effect.as(DONE)));
};

const conditions = {
  media: condition("media"),
  container: condition("container"),
  supports: condition("supports"),
  starting: wrapper({ text: "@starting-style", rank: 0 }),
  attr,
  within,
  ...Object.fromEntries(Object.entries(PSEUDOS).map(([n, c]) => [n, wrapper(c)])),
};

// A style as user code writes it, where a style goes: a css.* node, or (in scv) a record of them by slot. What the
// evaluation hands over is what the public types promised; a value that is neither is caught by styleOf, which sees it.
type SlotValue = CssNode | Readonly<Record<string, CssNode>>;
type Styles = Record<string, Record<string, SlotValue | undefined>>;
interface CvConfig {
  base?: SlotValue;
  variants?: Styles;
  defaultVariants?: Record<string, string | boolean>;
  compoundVariants?: Record<string, string | boolean | CssNode | undefined>[];
}
/** What cv(config) is while a module is evaluated: the function the browser gets, and the config as written. */
interface CvFn {
  (props?: Record<string, string | boolean | undefined>): string;
  __cv: CvConfig;
}
const isCv = (v: unknown): v is CvFn => Predicate.hasProperty(v, "__cv");

// What the grammar package rejects, per declaration.
type Invalid = DeclarationError;

// A failure names the call site it happened in, so the plugin can point Vite at it.
const located = (at: At) => (e: Invalid | MacroError | MemberError) =>
  (Predicate.isTagged(e, "MacroError") || Predicate.isTagged(e, "MemberError")) &&
  e.file !== undefined
    ? e
    : Predicate.isTagged(e, "MemberError")
      ? new MemberError({ message: e.message, pluginName: e.pluginName, cause: e, ...at })
      : new MacroError({ message: e.message, cause: e, ...at });

// The rule of one declaration: its layer is the number of its conditions; pseudo-classes join the selector, the
// others wrap the rule; `cond` orders the rules of a layer (min-width, then pseudo-class places).
// A `firstThatWorks` prints its values in CSS order: the last fallback first, the wanted value last.
const ruleOf = (cls: string, [prop, value, conds = [], fallbacks]: Decl): Rule => {
  const wrap: string[] = [];
  const ranks: number[] = [];
  let before = "";
  // the class, then the states and the nested selectors in the order they wrap: `.k:hover > *`, `.k > *:hover`; a nest()
  // with `&` elsewhere takes what is built so far as its `&`: `:root:has(.k:hover)`, `:root:has(.k):hover`
  let sel = `.${cls}`;
  let width = 0;
  for (const c of conds)
    if (c.text.startsWith("@")) {
      wrap.push(c.text);
      width = Math.max(width, c.rank);
    } else {
      if (c.ancestor) before += `${c.text} `;
      else if (!c.nest) sel += c.text;
      else if (c.text.lastIndexOf("&") === 0) sel += c.text.slice(1);
      else {
        const amp = `${before}${sel}`;
        sel = c.text.replaceAll("&", /[\s>+~]/.test(amp) ? `:is(${amp})` : amp);
        before = "";
      }
      ranks.push(c.rank);
    }
  const all = fallbacks ? `${value};${fallbacks.join(";")}` : value;
  const tokens = all.includes("var(--") ? [...all.matchAll(VAR)].map((m) => m[1]!) : undefined;
  return {
    layer: LAYER[conds.length]!,
    cond: conds.length ? [width, ...ranks] : [],
    wrap,
    prop,
    css: `${before}${sel}{${fallbacks ? [...fallbacks.toReversed(), value].map((v) => `${prop}:${v}`).join(";") : `${prop}:${value}`}}`,
    tokens,
  };
};

// A kernel written as styles: its rules under the class `cls`, in the order of the sheet (fewer conditions first, then media
// by width and pseudo-classes by place, a shorthand before its longhands); the declarations of one selector under the same
// at-rules share a block. `props` are the properties it sets on the element, for the conflicts a member derives from them:
// not its custom properties, nor what a `nest()` sets on another subject (`& > *`, `:root:has(&)`; `.x &` is the element). `kernels` are the at-rules of the names it holds.
const kernelOf = (what: string, style: CssNode, cls: string) => {
  const warnings: KernelWarning[] = [];
  const decls = declsOf(what, style, true, undefined, warnings);
  type Block = { wrap: string[]; selector: string; body: string[] };
  const blocks: Block[] = [];
  // a block per selector under the same conditions (sorted, so they are a run): two nest() selectors of one rank share one
  const open = new Map<string, Block>();
  for (const r of decls.map((d) => ({ cls, ...ruleOf(cls, d) })).sort(byOrder)) {
    const brace = r.css.indexOf("{");
    const selector = r.css.slice(0, brace);
    const body = r.css.slice(brace + 1, -1);
    const key = `${r.layer}|${r.cond.join()}|${r.wrap.join("{")}|${selector}`;
    const block = open.get(key);
    if (block) block.body.push(body);
    else {
      const b = { wrap: r.wrap, selector, body: [body] };
      blocks.push(b);
      open.set(key, b);
    }
  }
  return {
    css: blocks
      .map((b) =>
        b.wrap.reduceRight((css, w) => `${w}{${css}}`, `${b.selector}{${b.body.join(";")}}`),
      )
      .join(" "),
    props: [
      ...new Set(
        decls.flatMap(([prop, , conds]) =>
          prop.startsWith("--") || conds?.some((c) => c.nest && !c.own) ? [] : [prop],
        ),
      ),
    ],
    kernels: style.kernels,
    warnings,
  };
};

// One declaration against the grammar, the prose rules and browser support. Throws at the bad token (the build-time
// twin of the type-level check) or at a prose rule. Support warnings are recorded once per file, property and BCD
// feature per build (registry.ts `warn`), not once per value. A token in the value is checked as the literals of its
// type (`probed`).
const checkValue = (prop: string, value: string, properties: RegistryState["properties"]) => {
  let out: Warning[] = [];
  for (const v of probed(value, properties)) {
    const found = Result.getOrThrowWith(
      Result.try({
        try: () => checkDeclarationNow(prop, v, true),
        catch: (e) => {
          if (v !== value && isDeclarationError(e))
            Object.assign(e, {
              message: `${e.message} ("${value}" is checked as "${v}": a token stands for a value of its type)`,
            });
          return e;
        },
      }),
      (e) => e,
    );
    out = out.length ? out.concat(found) : found;
  }
  return out;
};

// The wanted value warns for the targets that lack it; with fallbacks, only for those that lack every value too, and the
// key of the warning holds them, so a plain declaration of the same feature still warns for all of its targets.
// No warning for what LightningCSS lowers for those targets (lowered.ts), except in an inline style, which it never sees.
// With a `sink` (a kernel's declarations), the warnings go there, unrecorded.
const checkNow = (
  [prop, value, , fallbacks]: Decl,
  registry: RegistryState,
  sheet = true,
  sink?: KernelWarning[],
) => {
  const { properties, userProps } = registry;
  if (userProps.has(prop)) return; // a typed property of a scope checked its value against its own grammar
  let found = checkValue(prop, value, properties);
  if (fallbacks) {
    const lacking = [value, ...fallbacks].map(
      (v, i) => new Set((i ? checkValue(prop, v, properties) : found).flatMap((w) => w.lacking)),
    );
    found = found
      .map((w) => ({ ...w, lacking: w.lacking.filter((t) => lacking.every((s) => s.has(t))) }))
      .filter((w) => w.lacking.length);
  }
  for (const w of found) {
    if (sink) {
      if (!(sheet && loweredOf(prop, value, w))) sink.push({ prop, value, warning: w });
      continue;
    }
    const k = `${prop} ${w.key}${fallbacks ? ` ${w.lacking.join()}` : ""}`;
    if (!(sheet && loweredOf(prop, value, w)))
      warn(
        registry,
        k,
        messageOf(prop, value, w) +
          (fallbacks ? ", and no fallback of its firstThatWorks covers them" : ""),
      );
  }
};

// The classes of a style: its markers, then its declarations, registered in the sheet. A plain loop over the declarations (hash, twin,
// prose rules, support), inside the one Effect boundary of `classesOf`: an Effect step per declaration was over
// the perf budget.
const classesNow = (
  decls: Decl[],
  registry: RegistryState,
  markers: CssNode["markers"],
): string => {
  const { rules } = registry;
  const out: string[] = markers ? [...new Set(markers.map((m) => m[0]))] : [];
  for (const d of decls) {
    const cls = hashClass(d);
    checkNow(d, registry);
    if (!out.includes(cls)) out.push(cls);
    if (!rules.has(cls)) rules.set(cls, ruleOf(cls, d));
  }
  return out.join(" ");
};

// A plugin's conflicts: its marker with one of the listed properties in one style.
const conflictOf = ({ name, label = name, conflicts }: Plug, decls: Decl[], at?: At) => {
  const hit =
    conflicts &&
    decls.find(([p]) => conflicts.props.some((c) => (typeof c === "string" ? c === p : c.test(p))));
  return hit
    ? new MemberError({
        message: `cssints: ${label}: ${conflicts.message} (this style also sets ${hit[0]})`,
        pluginName: label,
        ...at,
      })
    : undefined;
};

const classesOf = Effect.fnUntraced(function* (
  { __cssints: decls, markers, kernels, globals, themes, layers, plugs }: CssNode,
  at?: At,
): Effect.fn.Return<string, Invalid | MacroError | MemberError> {
  const registry = yield* Registry;
  if (kernels) {
    const runtimes = plugs?.flatMap((p) => (p.runtime ? [p.runtime] : []));
    for (const k of kernels) yield* addKernel(k, markers ?? [], at, runtimes);
  }
  if (layers) for (const l of layers) yield* addLayers(l, at);
  if (globals) for (const g of globals) yield* addGlobal(g, at);
  if (themes && at) for (const t of themes) yield* addTheme(t, at);
  if (plugs)
    for (const plug of plugs) {
      const conflict = conflictOf(plug, decls, at);
      if (conflict) return yield* conflict;
      if (plug.runtime) yield* addRuntime(plug, at);
    }
  return yield* Effect.try({
    try: () => classesNow(decls, registry, markers),
    catch: (e) => {
      if (isDeclarationError(e)) return e;
      throw e; // a bug, not a user error: a defect
    },
  });
});

const styleOf = Effect.fnUntraced(function* (
  s: unknown,
  where: string,
  at?: At,
  engine: string = "cv()",
): Effect.fn.Return<string, Invalid | MacroError | MemberError> {
  if (!isNode(s))
    return yield* new MacroError({
      message: `cssints: ${engine} ${where} must be a css.* value (cn(...), a flex() chain or one property), got ${Formatter.formatJson(s)}. CSS strings are gone: write cn(p(4), fontSize("1rem"))`,
    });
  return yield* classesOf(s, at);
});

// cv(config with css.* values) -> the CvRuntimeConfig of class strings that the runtime `_cv` takes. `engine` is the name
// the errors use: scv() builds one cv config per slot of its own config, and names the slot there.
const cvOf = Effect.fnUntraced(function* (
  config: CvConfig,
  at?: At,
  engine: string = "cv()",
): Effect.fn.Return<string, Invalid | MacroError | MemberError> {
  const variants: Record<string, Record<string, string>> = {};
  const base = config.base === undefined ? "" : yield* styleOf(config.base, "base", at, engine);
  for (const [k, vs] of Object.entries(config.variants ?? {})) {
    const classes: Record<string, string> = {};
    // a value that styles no slot of an scv() is left out of that slot's config; the key stays, for the compounds (the
    // runtime reads the props, not the config's values, to know what is active)
    for (const [n, s] of Object.entries(vs))
      if (s !== undefined) classes[n] = yield* styleOf(s, `variant ${k}.${n}`, at, engine);
    variants[k] = classes;
  }
  const compound: { when: Record<string, string>; class: string; drops?: string }[] = [];
  const whens: { when: Record<string, string>; decls: Decl[] }[] = [];
  // where each compound stands in `whens`: one a slot has no style for keeps its index, so the errors name the entry the
  // user wrote and not the one of this slot's shorter list
  const kept: number[] = [];
  for (const [i, { class: style, ...values }] of (config.compoundVariants ?? []).entries()) {
    const named = values as Record<string, string | boolean>; // the values are the variants' keys, `class` the style
    const when = Object.fromEntries(Object.entries(named).map(([k, v]) => [k, String(v)]));
    whens.push({ when, decls: style === undefined ? [] : (style as CssNode).__cssints });
    if (style === undefined) continue;
    compound.push({
      when,
      class: yield* styleOf(style, `compoundVariants[${i}] class`, at, engine),
    });
    kept.push(whens.length - 1);
  }
  // every value is a node now (styleOf checked), or undefined (a slot of an scv() the value does not style)
  const declsOf = (s: SlotValue | undefined) => (s === undefined ? [] : (s as CssNode).__cssints);
  const { drops, compound: gone } = yield* Effect.try({
    try: () =>
      settled(
        config.base === undefined ? [] : declsOf(config.base),
        Object.fromEntries(
          Object.entries(config.variants ?? {}).map(([k, vs]) => [
            k,
            Object.fromEntries(Object.entries(vs).map(([n, s]) => [n, declsOf(s)])),
          ]),
        ),
        whens,
        engine,
      ),
    catch: (e) => {
      if (e instanceof MacroError) return e;
      throw e; // a bug, not a user error: a defect
    },
  });
  return Formatter.formatJson({
    base,
    variants,
    defaultVariants: config.defaultVariants ?? {},
    ...(Object.keys(drops).length && { drops }),
    ...(compound.length && {
      compound: compound.map((c, i) => (gone[kept[i]!] ? { ...c, drops: gone[kept[i]!] } : c)),
    }),
  });
});

// @effect-diagnostics-next-line schemaSync:off -- the text is what cvOf wrote, read back at a sync edge
const fromJson = Schema.decodeSync(Schema.fromJsonString(Schema.Unknown));

// During evaluation cv() is the function the browser will have, built from the config on its first call, so a module
// that calls it at its top level works; the plugin replaces the site by `__cv(config of class strings)` for the client.
export const cv = (config: CvConfig) => {
  const built: ReturnType<typeof runtimeCv>[] = [];
  const build = () => {
    const exit = Effect.runSyncExit(cvOf(config));
    if (Exit.isFailure(exit)) throw Cause.squash(exit.cause);
    return runtimeCv(fromJson(exit.value) as CvRuntimeConfig);
  };
  return Object.assign(
    (props?: Record<string, string | boolean | undefined>) => (built[0] ??= build())(props),
    { __cv: config },
  );
};

/** What scv(config) is while a module is evaluated: the function the browser gets, and the config as written. */
interface ScvConfig {
  slots?: Record<string, SlotValue>;
  variants?: Record<string, Record<string, SlotValue>>;
  defaultVariants?: Record<string, string | boolean>;
  compoundVariants?: Record<string, CssNode | string | boolean>[];
  /** The parts an anatomy declared: every one is a slot, styled or not (`scv(anatomy)(config)`). */
  parts?: readonly string[];
}
interface Anatomy {
  keys(): readonly string[];
}
const isAnatomy = (v: ScvConfig | Anatomy): v is Anatomy =>
  Predicate.hasProperty(v, "keys") && typeof v.keys === "function";

interface ScvFn {
  (props?: Record<string, string | boolean | undefined>): Record<string, string>;
  __scv: ScvConfig;
}
const isScv = (v: unknown): v is ScvFn => Predicate.hasProperty(v, "__scv");

// A variant value that is a record by slot (`{ base, label }`), not a style for the base slot.
const isBySlot = (v: SlotValue): v is Record<string, CssNode> =>
  !isNode(v) && Predicate.isObject(v);

// The cv() config of one slot: its base, the variant values that style it, the compounds that do, and the config's
// defaultVariants (the runtime needs them to know which values are active). A value that is a style styles the slot named
// base, one that is a record is by slot; the values a slot has nothing for are left out, but every variant keeps its key,
// which is what a compound matches the props on. `base` is the slot named base, when the config has one.
const slotOf = (config: ScvConfig, slot: string, base: string | undefined) => {
  const slots = config.slots ?? {};
  const variants = config.variants ?? {};
  const pick = (v: SlotValue) => {
    if (isNode(v)) return slot === base ? v : undefined;
    return isBySlot(v) ? v[slot] : v;
  };
  return {
    base: slots[slot],
    variants: Object.fromEntries(
      Object.entries(variants).map(([k, vs]) => [
        k,
        Object.fromEntries(Object.entries(vs).map(([n, s]) => [n, pick(s)])),
      ]),
    ),
    defaultVariants: config.defaultVariants,
    compoundVariants: (config.compoundVariants ?? []).map(({ class: style, ...rest }) => {
      // `class` is the base slot, a slot's own name styles that slot; the whens are the variant values, in the order
      // they are written (a name that is neither a variant nor a slot stays, and matches nothing, as in cv())
      const when = Object.fromEntries(
        Object.entries(rest).filter(
          ([k]) => Object.hasOwn(variants, k) || !Object.hasOwn(slots, k),
        ),
      );
      return { ...when, class: rest[slot] ?? (slot === base ? style : undefined) };
    }),
  };
};

// scv(config with css.* values) -> `{ <slot>: <cv config of class strings> }` for the runtime `_scv`. Each slot is one
// cv() config, so the rules are cv()'s: a variant wins over the base, a compound over both, and an overlap without
// containment is a build error, per slot.
const scvOf = Effect.fnUntraced(function* (config: ScvConfig, at?: At) {
  const declared = config.slots ?? {};
  for (const slot of Object.keys(declared))
    if (config.parts !== undefined && !config.parts.includes(slot))
      return yield* new MacroError({
        message: `cssints: scv(anatomy) slots names ${slot}, which is not a part: ${config.parts.join(", ")}`,
        ...at,
      });
  const slots = [...new Set(config.parts ?? Object.keys(declared))];
  const base = slots.includes("base") ? "base" : undefined;
  const variants = config.variants ?? {};
  for (const [k, vs] of Object.entries(variants))
    for (const [n, v] of Object.entries(vs)) {
      if (isNode(v)) {
        // a style styles the base slot: without one it would style nothing
        if (base === undefined)
          return yield* new MacroError({
            message: `cssints: scv() variant ${k}.${n} is a style, and slots has no slot named base: name it, { base: … }, or write { ${slots[0] ?? "…"}: … }`,
            ...at,
          });
      } else if (isBySlot(v))
        for (const s of Object.keys(v))
          if (!slots.includes(s))
            return yield* new MacroError({
              message: `cssints: scv() variant ${k}.${n} styles ${s}, which is not a slot: ${slots.join(", ")}`,
              ...at,
            });
    }
  for (const [i, entry] of (config.compoundVariants ?? []).entries())
    for (const k of Object.keys(entry))
      if (k !== "class" && !slots.includes(k) && !Object.hasOwn(variants, k))
        return yield* new MacroError({
          message: `cssints: scv() compoundVariants[${i}] styles ${k}, which is not a slot: ${slots.join(", ")}`,
          ...at,
        });
  const configs: [string, CssNode | Readonly<Record<string, CssNode>>][] = [];
  for (const slot of slots)
    configs.push([
      slot,
      fromJson(yield* cvOf(slotOf(config, slot, base), at, `scv() slot ${slot}:`)) as SlotValue,
    ]);
  return Formatter.formatJson(Object.fromEntries(configs));
});

// During evaluation scv() is the function the browser will have, built from the config on its first call (one cv runtime
// per slot), so a module that calls it at its top level works; the plugin replaces the site by `__scv({ <slot>: <cv
// config>, ... })` for the client.
export const scv = (first: ScvConfig | Anatomy) =>
  isAnatomy(first)
    ? (config: ScvConfig) => assemble({ ...config, parts: first.keys() })
    : assemble(first);

const assemble = (config: ScvConfig) => {
  const built: ReturnType<typeof runtimeScv>[] = [];
  const build = () => {
    const exit = Effect.runSyncExit(scvOf(config));
    if (Exit.isFailure(exit)) throw Cause.squash(exit.cause);
    return runtimeScv(fromJson(exit.value) as Record<string, CvRuntimeConfig>);
  };
  return Object.assign(
    (props?: Record<string, string | boolean | undefined>) => (built[0] ??= build())(props),
    { __scv: config },
  );
};

/** What __cnGroup(...) is while a module is evaluated: the static arguments of a cn() with runtime ones, and its parts. */
interface Group {
  __cnGroup: { statics: [number, unknown][]; parts: [number, number][] };
}
const isGroup = (v: unknown): v is Group => Predicate.hasProperty(v, "__cnGroup");

// The head of the `__cx(` call the plugin writes in place of a cn() with runtime arguments: the classes each conditional
// class drops, then the merged static arguments as class strings. The parts are the sites inside the runtime arguments.
const headOf = Effect.fnUntraced(function* ({ __cnGroup: { statics, parts } }: Group, at: At) {
  const { nodes } = yield* Registry;
  const merged = cn(...statics.map(([, s]) => s));
  const where = new Map<Decl, number>();
  for (const [pos, s] of statics) if (isNode(s)) for (const d of s.__cssints) where.set(d, pos);
  const all = nodes.get(at.file) ?? nodes.set(at.file, new Map()).get(at.file)!;
  all.set(at.site, merged.__cssints);
  const drops = yield* Effect.try({
    try: () =>
      dropsOf([
        ...merged.__cssints.map((decl) => ({ at: where.get(decl)!, decl, conditional: false })),
        ...parts.flatMap(([pos, site]) =>
          (all.get(site) ?? []).map((decl) => ({ at: pos, decl, conditional: true })),
        ),
      ]),
    catch: (e) => {
      if (e instanceof MacroError) return e;
      throw e; // a bug, not a user error: a defect
    },
  });
  const classes = yield* classesOf(merged, at);
  return `${CX_CALL}${Formatter.formatJson(drops)}, ${classes ? `${Formatter.formatJson(classes)}, ` : ""}`;
});

// A `cn(...)` with runtime arguments, as the module is evaluated: the static arguments, each with where it stands in the
// source, and the sites inside the runtime ones. The plugin writes its head (headOf) and keeps the runtime arguments.
export const __cnGroup = (statics: [number, unknown][], parts: [number, number][]) => ({
  __cnGroup: { statics, parts },
});
// What the call of a cn() with runtime arguments is at the top level of the module, where it runs once, at load.
export const __nocn = () => undefined;

// Any name besides these (css.p, css.alignItems) is a property. Named imports of build-time members come from
// here too: the plugin rewrites them to destructure `css`, so the property list stays derived from the grammar.
const named: Record<string, unknown> = {
  cn,
  sx,
  firstThatWorks,
  ...fns,
  keyframes,
  positionTry,
  customFn,
  flex,
  grid,
  cv,
  scv,
  group,
  global: globalRule,
  layers: layersRule,
  ...conditions,
  token,
  style,
  createTokens,
  createGlobalTheme,
  check,
  CSS,
  CSSColorValue,
  CSSImageValue,
  CSSStyleValue,
  CSSUnitValue,
};
export const css = new Proxy(named, {
  get: (t, k) => (Object.hasOwn(t, k) ? t[k as string] : member(String(k))),
});
named.css = css;
// The members of an export group (instrument.ts rewrites an import of `cssints/<group>` to a call of this).
export const __group = (id: string) => groupOf(css, id);
const kernelCss = new Proxy(
  { ...named, nest, vars },
  { get: (t, k) => (Object.hasOwn(t, k) ? t[k as keyof typeof t] : member(String(k))) },
);
registry.lib = { css: kernelCss, kernelOf };
registry.engine = engine;

// A condition, or a tuple or an object of them, held in a variable (`const [md, lg] = css.media(a, b)`): nothing of it
// ships. Every call of it is a site of its own (instrument.ts), so the client keeps a placeholder of the same shape.
const inertOf = (v: unknown): string | undefined => {
  if (isWrapper(v) || isFallback(v)) return "null";
  if (Array.isArray(v) && v.length && v.every(isWrapper))
    return `[${v.map(() => "null").join(",")}]`;
  if (!Predicate.isObject(v)) return undefined;
  const entries = Object.entries(v);
  return entries.length && entries.every(([, w]) => isWrapper(w))
    ? `{${entries.map(([k]) => `${Formatter.formatJson(k)}:null`).join(",")}}`
    : undefined;
};

// style(...): `{ "--color-primary": "red", color: "var(--color-primary)" }`, the custom properties first, then the
// declarations, whose values are checked like a class's.
const inlineOf = Effect.fnUntraced(function* ({
  __style: { sets, decls },
}: StyleNode): Effect.fn.Return<string, Invalid> {
  const registry = yield* Registry;
  return yield* Effect.try({
    try: () => {
      for (const d of decls) checkNow(d, registry, false);
      const entries = new Map([...sets, ...decls.map(([p, v]): [string, string] => [camel(p), v])]);
      return `{ ${[...entries].map(([k, v]) => `${k.startsWith("--") ? Formatter.formatJson(k) : k}: ${Formatter.formatJson(v)}`).join(", ")} }`;
    },
    catch: (e) => {
      if (isDeclarationError(e)) return e;
      throw e; // a bug, not a user error: a defect
    },
  });
});

// A definition site: `export const mdi = icons({...})` in a build-time module holds a plugin value, a function or a
// configured object. It has no replacement (nothing of it ships: its module is not in the client graph), and a client
// module that calls it (`mdi("home")`) has a site of its own.
const isPluginValue = Predicate.isObjectKeyword;

// A plugin value that ships as a JavaScript object (`ship()`: a site that returns more than a class string, with a style
// inside it): each style becomes its class string, an array or an object keeps its shape, anything else its JSON.
const isShip = (v: unknown): v is Ship => Predicate.hasProperty(v, "~ship");
const shippedOf = Effect.fnUntraced(function* (
  value: unknown,
  at: At,
): Effect.fn.Return<string, Invalid | MacroError | MemberError> {
  if (isNode(value)) return Formatter.formatJson(yield* classesOf(value, at));
  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (const v of value) parts.push(yield* shippedOf(v, at));
    return `[${parts.join(",")}]`;
  }
  if (Predicate.isObject(value) && !(value instanceof CSSStyleValue)) {
    const parts: string[] = [];
    for (const [k, v] of Object.entries(value))
      parts.push(`${Formatter.formatJson(k)}:${yield* shippedOf(v, at)}`);
    return `{${parts.join(",")}}`;
  }
  return Formatter.formatJson(value);
});

// The replacement expression of a site, undefined for a definition site: class strings, the cv() config, an inline style, or a Typed OM value's CSS text.
const replacementOf = Effect.fnUntraced(function* (
  at: At,
  value: unknown,
): Effect.fn.Return<string | undefined, Invalid | MacroError | MemberError> {
  if (isNode(value)) return Formatter.formatJson(yield* classesOf(value, at));
  if (isCv(value)) return `${CV_CALL}${yield* cvOf(value.__cv, at)})`;
  if (isScv(value)) return `${SCV_CALL}${yield* scvOf(value.__scv, at)})`;
  if (isGroup(value)) return yield* headOf(value, at);
  if (isShip(value)) return yield* shippedOf(value["~ship"], at);
  if (isStyle(value)) return yield* inlineOf(value);
  const tokens = tokensOf(value);
  if (tokens !== undefined) return tokens;
  if (isDone(value)) return "undefined";
  // A Typed OM value (CSS.rem(1), new CSSColorValue(...)) ships as its CSS text; the objects are eval-time only.
  // oxlint-disable-next-line typescript/no-base-to-string -- every CSSStyleValue subclass overrides toString
  if (value instanceof CSSStyleValue) return Formatter.formatJson(String(value));
  if (typeof value === "string") return Formatter.formatJson(value); // a value member that computes text
  const inert = inertOf(value);
  if (inert !== undefined) return inert;
  // a style of cssints/tui (tui.ts): an object literal of terminal props
  if (registry.tui && Predicate.hasProperty(value, "__tui"))
    return yield* Effect.try({
      try: () => registry.tui!(value),
      catch: (e) => {
        if (e instanceof MacroError) return e;
        throw e; // a bug, not a user error: a defect
      },
    });
  // a style of cssints/clay (clay.ts): an object literal shaped as Clay's structs
  if (registry.clay && Predicate.hasProperty(value, "__clay"))
    return yield* Effect.try({
      try: () => registry.clay!(value),
      catch: (e) => {
        if (e instanceof MacroError) return e;
        throw e; // a bug, not a user error: a defect
      },
    });
  if (isPluginValue(value)) return undefined;
  return yield* new MacroError({
    message: `cssints: site ${at.site} in ${at.file} did not produce a css.*, cv(), style(), condition or Typed OM value`,
  });
});

// Once per site: untraced, since a span here is ~4 µs a site (over the perf budget). The evaluation of the whole
// module, in evaluate.ts, is the traced boundary.
const recordSite = Effect.fnUntraced(function* (
  at: At,
  value: unknown,
): Effect.fn.Return<unknown, MacroError | MemberError> {
  const { sites } = yield* Registry;
  const replacement = yield* replacementOf(at, value).pipe(Effect.mapError(located(at)));
  if (replacement === undefined) return value;
  // the declarations of a style, for the cn() with runtime arguments around it (headOf)
  if (isNode(value)) {
    const { nodes } = yield* Registry;
    (nodes.get(at.file) ?? nodes.set(at.file, new Map()).get(at.file)!).set(
      at.site,
      value.__cssints,
    );
  }
  if (!sites.has(at.file)) sites.set(at.file, new Map());
  sites.get(at.file)!.set(at.site, replacement);
  return value;
});

// The call site the plugin is about to evaluate: builders that fail name it.
export function __at(file: string, site: number, offset: number): At {
  // The counter is reset when the site changes, not on every call: a call in a loop is one site that
  // registers several tokens (each `look()` its own theme), and they must not share a key.
  const key = `${file}#${site}`;
  if (registry.site !== key) {
    registry.site = key;
    registry.tokens = 0;
  }
  // The first site of a module in this evaluation: what it registered in an earlier one is stale (a helper module that
  // an edit changed would otherwise collide with its own old kernel).
  if (registry.seen.get(file) !== registry.gen) {
    registry.seen.set(file, registry.gen);
    forgetKernels(file);
  }
  return (registry.at = { file, site, offset });
}

// True while the load has not recorded the site: the hoisted pass evaluates it then.
export const __unseen = (file: string, site: number): boolean =>
  !registry.sites.get(file)?.has(site);

// Ends a site: its value is recorded, or the failure is thrown into the module that is being evaluated.
export function __site(at: At, value: unknown): unknown {
  registry.at = at; // the support warnings of its classes are said here (registry.ts `warn`)
  const exit = Effect.runSyncExit(recordSite(at, value));
  registry.at = undefined;
  if (Exit.isFailure(exit)) throw Cause.squash(exit.cause);
  return exit.value;
}
