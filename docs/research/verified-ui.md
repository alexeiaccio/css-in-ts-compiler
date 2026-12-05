# Formally verified UI: three answers, measured

Three projects asked the same question in the same week — how do you know the code does
what you decided it should do, when agents write more of it than anyone reviews — and each
answered with a different amount of proof and a different amount of honesty. We already
have an answer of our own: 54 Quint specs (`packages/apg-specs/specs`), 87 scenario files,
the replay in `packages/apg-specs/src/scenario.ts`, and the seeded differential walks of
`@cssints/graph-layout`. The point of this note is to place that answer among theirs, and to
name the one thing theirs has that ours does not.

Nothing here is taken from their READMEs alone: LeanUI was cloned, built, installed and
tested on this machine, and its Lean project was compiled with the real kernel.

## LeanUI: a second implementation, with a theorem about it

<https://github.com/wieslawsoltes/LeanUI>, `main` at `f276569`.

|                            | measured                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| shape                      | 16 packages + `apps/studio`, 238 TS files, 177 918 lines, 48 presets, 9 committed Lean examples                          |
| `npm ci` + `npm run build` | 2 s + **2 m 30 s** (no native deps, no wasm needed to build)                                                             |
| tests (12 workspaces)      | **204 pass, 4 fail** — core 105, verifier 47, codegen 32, cli 6, mcp 9/1, agent-harness 8/3                              |
| `lake build` in `lean/`    | 12 s wall, 38 modules, Lean 4.14.0                                                                                       |
| `npm run verify:lean`      | replays 9 examples through the kernel, all check                                                                         |
| lean-server suite          | 3 pass, **1 fail** (61 s): `Canvas2DStudio` — `omega could not prove`, `declaration has metavariables`                   |
| CI                         | `.github/workflows/pages.yml` only: core, verifier, codegen and cli unit tests, then deploy. No Lean, no mcp, no harness |

The four reds are informative, not fatal. One is stale (`67` tools where the test expects
`59`); one is an unbuilt Lean project (`mcp`'s `prove_lean` fails until `lake build` has
run, then 10/10); the interesting one is `Canvas2DStudio`, a preset the repository never
commits, and the only place the "15 presets verify with 0 warnings" claim is exercised.

### The Lean-in-the-browser path, precisely

They did not write a Lean compiler. `packages/lean-wasm/vendor` is 12 files and 124 KB of
`@live-codes/lean-wasm`, which is **not on npm** (the registry answers 404), so it is
vendored with a `THIRD-PARTY-NOTICES.md` that names what it really is: `cauli/lean4`, a
fork of Lean with wasm entry points, and `cauli/lean4-wasm-in-browser` for the prebuilt
libraries.

What that runtime pulls at load time, from `cauli`'s host:

- `lean.wasm`, 96.2 MiB raw and 16.5 MiB gzipped, plus `lean.js` (148 KB of text)
- the core layer as gzip packs, and a per-file tree of `Std`, `Lean`, `Batteries`
  (`.olean` + `.ir` + `.ir.sig` each, 5 598 files upstream)
- an optional Mathlib layer of 316 MiB

The repository fetches only `--only wasm` into `apps/studio/public`, serves it from a
GitHub Release mirror, and boots it in a worker; `SharedArrayBuffer` is arranged by a
service worker that injects COOP/COEP on a host where headers cannot be set. The code is
careful — `fetch-assets.mjs` validates magic numbers because the upstream host answers `200`
with its SPA shell for every path it lacks — and the cost of that care is a runtime whose
correctness depends on four hundred megabytes of third-party bytes matching a commit hash.

The verifier's own interface is thinner than the infrastructure under it.
`LeanWasmVerifier.verify` strips `#eval` lines, runs the compiler, and recovers diagnostics
by regex from Lean's **text** output (`(line 12, col 3)`), because there is no structured
protocol in this build. Fine for a proof panel; not a compiler API.

### What the emitted theorems say

Three kinds of theorem, with very different content.

**The generic ones are correct and almost free.** `UISpec S A` carries `init_ok` and
`step_ok` _as fields_, so `runActions_preserves_inv` is a five-line induction over a list
of actions. It is a real proof; it is a proof that the consequences follow from the
assumptions you supplied.

**The state-machine ones are the actual content**, and they are a tactic search:

```lean
theorem step_preserves_inv (s : ViewModel) (a : Action) (h : Invariant s) :
    Invariant (update s a) := by
  cases a <;> simp [update, Invariant, …] at h ⊢
  all_goals first | simp_all | omega | ((repeat' split) <;> omega)
```

`all_goals first | …` is a fixed battery, tried in order. When none of the tactics closes
the goal the theorem fails, and nothing repairs it — which is exactly what happens to
`Canvas2DStudio` above: `omega` cannot see that a radius bounded by 111..120 is still
inside its bound. So "Lean proves your invariants" means "Lean proves them when one of five
tactic lines happens to work".

**The domain theorems are precomputed facts, checked by `decide`.** For WCAG:

```lean
theorem styles_wcag_aa : StyleBindingsValid styleSheet usedStyleTokens := by decide
```

where `styleSheet` was built in TypeScript, contrast ratio included
(`computeWcagContrastX10`). Lean confirms the arithmetic of constants a TypeScript
function produced. That is a useful kernel-checked data validator; it is not a proof about
the colour pipeline, and the same shape covers foreign keys, resource completeness and
schema checks.

### The one thing that is not proven

`update` exists twice. Once in Lean, emitted by `packages/codegen-lean/src/lean-generator.ts`
(2 228 lines), and once per target in JavaScript, emitted by a separate transpiler with its
own runtime shims (`__leanDiv`, `__leanMod`). Both read the same graph expression, through
two hand-written translations, and **nothing compares them** — no differential test, no
certificate, no round trip.

Measured on `BoundedCounter`, the two agree:

```
Lean:  | .Increment => { s with count := Nat.min s.maxLimit (s.count + 1) }
JS:    state.count = Math.max(0, Math.floor(Number(Math.min(env.maxLimit, (env.count + 1))) || 0));
```

They agree here because someone wrote both lines correctly. Nothing in the repository makes
that true for the other 47 presets, and `Nat.sub` truncation, `Int.emod` versus JavaScript's
truncated `%`, and floating-point division are all places where the two translations can
part company while every theorem still checks. A proof about the model is a proof about
the model; the distance to the code that ships is a translation nobody verified.

## Falkara: the same idea, with the bridge proved

<https://github.com/falkara/workspace>, `main` at the time of reading: 395 commits, 22 stars.

|             |                                                                                                                                                                             |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| theory      | 221 `.lean` files, ~44 000 lines, Mathlib `v4.36.0`, 9 CI workflows                                                                                                         |
| layers      | `Core` (IR) → `Translation` (rules, vectors) → `TypeScript` (printer) → `Translator` → `Binding` (Effect)                                                                   |
| enforcement | Mathlib's `linter.directoryDependency` over `scripts/forbiddenDirs.json`: a module importing the wrong layer fails the build                                                |
| axioms      | `FalkaraTest/Axioms` fails on anything beyond `propext`, `Classical.choice`, `Quot.sound` — `sorry` and `native_decide` cannot hide                                         |
| sources     | the `sourced` linter requires the last paragraph of every definition to cite a `docs/references.bib` item or a Mathlib name; the build checks the work exists               |
| the bridge  | `Certificate/`: `computes_of_lowerBody` (the lowering keeps meaning) and `represents_of_implementationOf`, with `Certificate/Assumption` naming what each primitive assumes |

That last row is the whole difference from LeanUI. Falkara's claim is not "the state
machine satisfies the invariant"; it is "the TypeScript the translator writes computes what
the Lean definition says", with the remaining assumptions written down per primitive and
tested by vectors — "an assumption only where a vector checks it". Their README is also
plain about the price: a design elaborates in Lean, so the editor is slow, and the fragment
the translator writes is deliberately narrow.

For us the transferable part is not Mathlib. It is the shape: a small core, named rules, a
printer, a certificate that the printer means what the core means, and a build that fails
when a layer is crossed. We have the first three in places (`cssints/clay`, the C emitter;
the twin's grammar; `projection.ts` in `@cssints/devtools`) and none of the fourth.

## Quint in Lean: our own specs can now be proven

<https://quint.sh/posts/quint-and-lean>, 2026-11-27, Quint 0.35.0.

This one changes the arithmetic for us, because our oracle is written in Quint. Quint now
**embeds** its specs in Lean through Veil — `quint_module "spec.qnt"` reads the spec every
time the Lean file is checked, so there is no second copy to drift — and the CLI drives it:

- `quint verify --backend veil` model-checks the spec with Veil's compiled checker (verified
  in Lean, as TLC is not);
- `--proofs` checks a Lean file's theorem for each invariant, and **refuses a proof whose
  statement differs from the one the spec states**, or that rests on `sorry` or an axiom
  beyond `propext`, `Classical.choice`, `Quot.sound`;
- `--synthesize-invariant` searches for the clauses that make an invariant inductive;
- `--symbolic` runs the SMT encoding for bounded executions, and `--trust-smt` is an explicit
  opt-in because Lean's kernel does not check the solver's answers.

For a spec, this is the step from "400 seeded traces agree" to "holds in every reachable
state". It is not the step we need for a widget: the theorem is about the Quint model, and
the model ↔ Chromium bridge is still our replay. But it removes the weakest part of our
current story — that the specs themselves are only ever _executed_.

Nothing here has been run in this repository yet: we pin `@informalsystems/quint` 0.32.0,
the backend arrives in 0.35, and `quint veil status` reports Veil not installed (it builds
Lean plus Veil on first use). It is a measured decision, not a switch.

## TanStack Oracles: the cheap 80 %

<https://tanstack.com/blog/introducing-tanstack-oracles>, 2026-12-03.

Oracles has no kernel. It has a vocabulary — **law**, **model**, **history**, **driver**,
**check** — and two things we do not do:

- **calibration.** Feed the checker a deliberately wrong observation and require the law to
  reject it. If the wrong answer passes, the checker is blind and the test that "passes" says
  nothing.
- **gap investigation.** Mutate production, run every law, and report the mutants that
  survive. "A surviving mutant might be a valid alternative implementation, but the agent has
  to establish that rather than dismiss it as harmless."

Their best story is the second-order one: strengthening one check — an update must refer to a
row the subscriber already has — turned **26 of 378 already-passing histories red without
generating a single new one**. The histories had walked into the bug; the checker could not
see it. Which reframes every passing suite: the interesting question is not why production
was wrong, it is why the oracle did not notice.

That maps onto our tree almost line for line. `scenario.ts` is the driver, the Quint specs
are the model and the law, `scenarios/*.json` are the histories, and the 400 + 120 + 120
seeded graphs are the generator. What we have never done is ask whether our checks would
notice. Concretely: break `packages/headless/src/tabs.ts` so End wraps to the first tab, run
`@cssints/headless`'s suite, and see whether anything goes red. Then break
`minimizeCrossings` to stop after one sweep and run `graph-layout`'s properties. A survivor
is a hole in the spec, and it is cheaper to find than the bug it would have let through.

## What we take

1. **An oracle-gaps pass for the two suites we trust.** Built: `scripts/oracle-gaps.mjs`
   (`bun run oracle:gaps`) — a table of `{file, find, replace, suite, expected, why}`, a
   calibration run of each suite on the clean tree, one textual mutant at a time, the file
   restored in a `finally`, and the survivors reported. The first run found the hole this
   note argues for: replacing `roving()` with `selected()` in
   `packages/headless/src/tabs.ts` — so a _controlled_ selection pointing at a disabled tab
   takes the tab stop — left all 45 tests in `tabs.browser.test.tsx` green. One test now
   covers it. Three mutants died; two survive for stated reasons: the sweep's depth is a
   quality choice the contract does not pin (four rounds 23 681 crossings, one round
   26 367, over 1000 graphs), and the stable sort makes the position tie-break equivalent.
2. **A rule for any future "verified" claim:** name the bridge. Model ↔ implementation is
   checked by replay (we do that) or by a certificate (we do not have one); a proof about the
   model alone is a statement about the model alone. LeanUI is what that costs at scale:
   2 228 lines of translator that no theorem covers, and a preset outside the committed set
   whose invariant `omega` cannot close.
3. **Nothing else.** Lean plus Mathlib buys us no confidence our replay does not: our unit of
   correctness is a widget's behaviour in Chromium, and a kernel cannot see Chromium. The
   proof-shaped work we already have — Quint as the oracle, the scenario replay, the
   differential walks — is the right size for the question. The one Lean path worth measuring
   is Quint's own backend, because it proves the spec we already write rather than a second
   copy of it; it is a bean, not a dependency.

## Sources

- LeanUI: <https://github.com/wieslawsoltes/LeanUI> — README, `STATUS.md`,
  `docs/how-it-works/04-formal-verification-and-lean4-pipeline.md`,
  `packages/lean-wasm/{src/index.ts,bin/fetch-assets.mjs,THIRD-PARTY-NOTICES.md}`,
  `packages/codegen-lean/src/lean-generator.ts`,
  `packages/codegen-html/src/html-generator.ts`, `.github/workflows/pages.yml`.
  Measured by `npm ci && npm run build`, `npm test` per workspace, `lake build` and
  `npm run verify:lean` in `lean/`.
- Falkara: <https://github.com/falkara/workspace> — `README.md`, `theory/README.md`,
  `theory/lakefile.toml`, `theory/Certificate/`, `theory/FalkaraTest/Axioms.lean`.
- Oracles: <https://tanstack.com/blog/introducing-tanstack-oracles>.
- Quint in Lean: <https://quint.sh/posts/quint-and-lean>, `quint-co/quint`'s `lean/` and
  `CHANGELOG.md` (v0.35.0); `quint veil status` on this machine: not installed.
