// Tokens (docs/API.md "Tokens"): the types `token.<type>` exists for, and the type-level check of an initial value.
// `TOKEN_TYPES` is also what the build-time check reads (cssints token.ts). Types only, apart from that table.
import type { Consume, Matches, Parse, Stuck, Unexpected } from "./css";
import type { CSSStyleValue } from "./values";

/**
 * Per token type, by the name of `token.<name>`:
 * - `syntax`: the `@property` syntax, `<syntax>`, checked by the twin and by `ValidSyntax`;
 * - `sentinels`: the typed-value types the token stands for in a property value (`⟨length⟩`, api-typed.ts);
 * - `probes`: literals of the type that a build-time check puts in place of the token (one per sentinel), since the
 *   recognizer reads text and a token is `var(--name)`;
 * - `grammar`: the grammar of a value when it is not `<syntax>` (a list of shadows);
 * - `property`: the `@property` syntax when `<syntax>` is not one `@property` takes: `*`, any value, which a browser
 *   does not check or animate (an easing function, a shadow).
 *
 * A composite token (a font family, a border, a transition) has no position of its own in a property value, so its
 * `sentinels` are all of them: the typed value is `⟨*⟩`, which fits anywhere, and its value is checked against its
 * `grammar` at build time.
 */
const SENTINELS = [
  "color",
  "length",
  "percentage",
  "number",
  "integer",
  "angle",
  "time",
  "custom-ident",
  "resolution",
  "url",
  "image",
  "transform-list",
  "easing-function",
  "shadow",
] as const;

export const TOKEN_TYPES = {
  color: { syntax: "color", sentinels: ["color"], probes: ["red"] },
  length: { syntax: "length", sentinels: ["length"], probes: ["1px"] },
  percentage: { syntax: "percentage", sentinels: ["percentage"], probes: ["1%"] },
  lengthPercentage: {
    syntax: "length-percentage",
    sentinels: ["length", "percentage"],
    probes: ["1px", "1%"],
  },
  number: { syntax: "number", sentinels: ["number"], probes: ["1"] },
  integer: { syntax: "integer", sentinels: ["integer"], probes: ["1"] },
  angle: { syntax: "angle", sentinels: ["angle"], probes: ["1deg"] },
  time: { syntax: "time", sentinels: ["time"], probes: ["1s"] },
  customIdent: { syntax: "custom-ident", sentinels: ["custom-ident"], probes: ["x"] },
  resolution: { syntax: "resolution", sentinels: ["resolution"], probes: ["1dppx"] },
  url: { syntax: "url", sentinels: ["url"], probes: ["url(x)"] },
  // a gradient, not `url(x)`: an image token does not fit a `<url>` position at build time either
  image: { syntax: "image", sentinels: ["image"], probes: ["linear-gradient(red, blue)"] },
  transformList: {
    syntax: "transform-list",
    sentinels: ["transform-list"],
    probes: ["translateX(1px)"],
  },
  easingFunction: {
    syntax: "easing-function",
    sentinels: ["easing-function"],
    probes: ["ease"],
    property: "*",
  },
  shadow: {
    syntax: "shadow",
    sentinels: ["shadow"],
    probes: ["0 0 red"],
    grammar: "<shadow>#",
    property: "*",
  },
  fontFamily: {
    syntax: "font-family",
    sentinels: SENTINELS,
    probes: ['"Inter", sans-serif'],
    grammar: "<family-name>#",
    property: "*",
  },
  border: {
    syntax: "border",
    sentinels: SENTINELS,
    probes: ["1px solid red"],
    grammar: "<line-width> || <line-style> || <color>",
    property: "*",
  },
  transition: {
    syntax: "transition",
    sentinels: SENTINELS,
    probes: ["100ms ease"],
    grammar: "[ <time> || <easing-function> ]+",
    property: "*",
  },
} as const;
export type TokenType = keyof typeof TOKEN_TYPES;

/**
 * The grammar of a value of a token type.
 * @param {string} syntax the `syntax` of the token type
 * @returns {string} `<syntax>`, or the type's `grammar`
 */
export const grammarOf = (syntax: string): string =>
  (Object.values(TOKEN_TYPES) as { syntax: string; grammar?: string }[]).find(
    (t) => t.syntax === syntax,
  )?.grammar ?? `<${syntax}>`;

/**
 * DTCG `$type` to token type (createTokens, docs/API.md "Themes"). `fontWeight` is a number: its keywords become numbers.
 * `gradient` is an image, and `fontFamily`, `border` and `transition` are composite tokens of their own. `strokeStyle`
 * and `typography` have no CSS value to be one (`typography` is its parts) and are an error.
 */
export const DTCG_TYPES = {
  color: "color",
  dimension: "length",
  number: "number",
  duration: "time",
  fontWeight: "number",
  cubicBezier: "easingFunction",
  shadow: "shadow",
  gradient: "image",
  fontFamily: "fontFamily",
  border: "border",
  transition: "transition",
} as const satisfies Record<string, TokenType>;
export type DtcgType = keyof typeof DTCG_TYPES;
export type Syntax<K extends TokenType> = (typeof TOKEN_TYPES)[K]["syntax"];
/** The grammar of a value of the token type `K` (`grammarOf`). */
export type Grammar<K extends TokenType> = (typeof TOKEN_TYPES)[K] extends {
  readonly grammar: infer G extends string;
}
  ? G
  : `<${Syntax<K>}>`;

type Trim<S extends string> = S extends ` ${infer R}` ? Trim<R> : S;
/** The value, or a message naming the bad token, like `Valid` for a property. */
export type ValidSyntax<K extends string, S extends string, G extends string = `<${K}>`> =
  Matches<G, S> extends true
    ? S
    : S extends string
      ? `${K}: ${Unexpected<Stuck<Trim<S> | Consume<Parse<G>, Trim<S>>>>} in "${S}", grammar ${G}`
      : never;
/** `ValidSyntax` for a value of the token type `K`. */
export type ValidToken<K extends TokenType, S extends string> = ValidSyntax<
  Syntax<K>,
  S,
  Grammar<K>
>;

/**
 * A token: a Typed OM value of its type whose text is `var(--name)`. `Settable` is whether it has a name. `V` is the value of
 * the definition as text, inferred by `createTokens` (`"#545434"`, `"{color.base}"` for an alias), `string` where nothing
 * says; a covariant phantom, so a token of any `V` is a `Token<K, S>`.
 */
export interface Token<
  K extends TokenType = TokenType,
  Settable extends boolean = boolean,
  V extends string = string,
> extends CSSStyleValue<(typeof TOKEN_TYPES)[K]["sentinels"][number]> {
  readonly "~token": K;
  readonly "~settable": Settable;
  readonly "~value": V;
}
/** `--name`, and whether the variable inherits (default true). */
export interface TokenName {
  var: string;
  inherit?: boolean;
}
/** An inline style: what `style()` and `token.set()` give, for a `style` prop. */
export type StyleObject = Record<string, string>;
/** `token.<type>(initial, name?)`: with a name the token can be set, without one it is private. */
export type TokenFn<K extends TokenType> = <
  const I extends string,
  const N extends string | TokenName | undefined = undefined,
>(
  initial: ValidToken<K, I>,
  name?: N,
) => Token<K, [N] extends [undefined] ? false : true>;
/** `token.set(token, value)`: a style object with one custom property. A private token cannot be set. */
export type TokenSetFn = <const K extends TokenType, const V extends string>(
  token: Token<K, true>,
  value: ValidToken<K, V>,
) => StyleObject;
