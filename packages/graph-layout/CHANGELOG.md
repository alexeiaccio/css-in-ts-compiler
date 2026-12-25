# @cssints/graph-layout

## 0.55.0

No changes in this release.

## 0.54.0

### Patch Changes

- 7afd7c7: `@cssints/graph-layout`: the sweep and the channel router catch up with ELK-grade drawings, with no API change.
  
  - `minimizeCrossings` runs two structured sweeps plus eight seeded restarts (a block-shuffled end layer, 0.07 noise on the
    barycentres), counts crossings with a Fenwick tree per boundary instead of pairwise inversions, then polishes with
    two-sided adjacent swaps and single-slot sifting, taking only strict improvements and keeping cluster blocks. Over the
    1 000-graph bench corpus it leaves **18 003** crossings against 23 681 before (85 388 at the model order), 590 graphs
    improved; on a 150-node random graph 2 543 → 1 786 and 19.9 → 9.0 ms, on 300 nodes 9 151 → 7 309 and 83.7 → 22.8 ms.
  - `route` orders every channel's tracks by the constraint a pair of vertical spans puts on them (topological sort, cycle
    falls back to the least-crossing order) instead of by the height each edge leaves with, so the drawing adds no crossing
    to the layout's. Drawn crossings over the 120-graph routing corpus: 168 → 20 (bundled corridor pairs 5 → 1); over
    150-node / 300-node random graphs 2 604 → 1 777 and 13 687 → 7 330. `crossings` itself is O(E log E) now.

## 0.53.0

No changes in this release.

## 0.52.0

No changes in this release.

## 0.51.0

No changes in this release.

## 0.50.0

No changes in this release.

## 0.49.0

### Minor Changes

- 8dbe356: A second placement behind the same `place`: `place(graph, layout, spacing, { placement: "brandes-kopf" })` runs Brandes and
  Köpf's horizontal coordinate assignment on the y coordinate — four vertical alignments (layers down and up, each resolved
  leftmost and rightmost) with type-1 conflict marking, a block-graph longest path per alignment, and the balancing step that
  anchors the narrowest assignment and takes the mean of the middle two coordinates — while `"median"` stays the default and
  byte-identical. Dummies are put on the straight line between their edge's ends and clamped into their slot's gap exactly as
  before. The option lowers the edge deviation over the 120-graph corpus from 15 805 px to 13 772.5 (−12.9%, better on 14
  graphs, worse on 16) and raises it on the specs' six graphs from 80 to 140, at 120.46 µs a graph against 33.68; elk-rs with
  `nodePlacement.strategy: BRANDES_KOEPF` totals 113.3 on the six and 2 726.5 over 60 seeded graphs against 3 192.5 here, on
  its own slot order. `test/brandes-kopf.mjs` holds both strategies to the placement invariants and prints the comparison;
  `test/bench.mjs` has the row. Since the change only adds an option and leaves the default untouched, the change is a minor.
- db5ef42: A graph can name clusters: `graph.clusters` is `{ id, members }`, one level deep, and the layering stays hierarchy-agnostic —
  every node keeps the longest-path layer it had without the clusters (ELK's `INCLUDE_CHILDREN` reading, not a cluster as a node
  of its own layer). A cluster buys four things: its members sit in one contiguous block of every layer's slots (the sweep orders
  blocks by the mean barycentre and never swaps across a block), `clusterBoxes` reports a box that holds its members and no
  stranger (`place` pushes one away until it finds none, or throws), and an edge with one end inside crosses the border once, at a
  port of its own that `route` reports as `borders`. Two new suites hold it: `test/clusters.mjs` over 5 shapes and 120 random
  two-level graphs, and `test/elk-compound.mjs` against elk-rs with `INCLUDE_CHILDREN`. A graph with no clusters lays out,
  places and routes byte-identically to before.
- 0351ca3: Edge labels as slots. `label(graph, layout, boxes, routes, requests, spacing)` gives every requested route one box: the x band
  is the channel of the layer boundary the label sits at (a wider request is clamped to it, so a label cannot reach a node's box),
  the boundary is the middle of the ones the edge crosses, and the ideal y is the middle of the route's own segment in that
  channel. At one boundary the labels are ordered by that y, ties by route id, and stacked top-down — a label is only ever pushed
  down, so one pass places them with no search and no two overlap. A loop gets `boundary: -1` and a column beside its bracket.

  `route`'s channel arithmetic moved into `channels(graph, layout, boxes)`, which both phases read; the router's output is
  byte-identical. Over 120 random graphs at the swept layouts all 379 labels are placed, 351 at their ideal band, 0.68 px mean and
  19.50 px worst drift, 79 of 119 boundaries carrying two or more labels and the deepest stack 12; a greedy first-fit places all
  379 too but only 342 at the ideal band (1.94 px mean, 48.00 px worst), so the search is not worth its cost. The phase costs
  10.36 µs a graph against `route`'s 30.58 and `place`'s 32.74 over 1 000 graphs.

- 34dac1a: A second router behind the same `route`: `route(graph, layout, boxes, { router: "lattice" })`, with `"channels"` the default
  and byte-identical. The lattice is the channel of one layer boundary — columns at a 6 px pitch with the strip's edges kept, rows
  the height of every slot on both sides plus a uniform grid the drawing shares — and an A\* minimises
  `length + bends·wBend + reused·wReuse + crossings·wCross` over right, up, down and (with `directions: 8`) the two 45° diagonals,
  never left, with the edges routed shortest port-to-port first. Ends are the same ports and band heights as today, cluster edges
  keep the channel path, loops are unchanged, and the weights are exposed as `RouteOptions.lattice`. Over the 120-graph corpus the
  four-direction lattice draws 2 crossings, 170 bundled corridor pairs and 624 bends in the same 37 682 px where the channel router
  draws 168, 5 and 730; eight directions draw 16 crossings and 654 bends in 35 599 px (−5.5%), and the six spec graphs go from 8
  bends to 4, 5 and 5 on picks 2, 4 and 6. The weight sweep (`wReuse` 0, 2, 5, 10 against `wCross` 0, 5, 20) shows the per-line
  inflation separates lines rather than bundling them — 2 crossings at 0, 97 at 2, 114 at 10 — so the pair (0, 20) is the default
  and the bundles are the shortest-first order's. It costs `route` 506 µs a graph against 9.2 and the whole pipeline 546 against
  58: an option, not the default. `test/lattice.mjs` holds the invariants over 8 shapes, 120 seeded graphs and 120 two-level graphs,
  the label case, the sweep and the comparison; `test/geometry.mjs` is the shared drawing geometry the suites now read.
- f482383: A second layering strategy. `assignLayers(graph, "minimize-length")` and `layout(graph, { layering: "minimize-length" })`
  run the same phases over layers chosen for the total length of the edges — `Σ (layer(target) − layer(source))` over the
  dummy-expanded graph — instead of the earliest layer every node can take; the default is `longest-path` and byte-identical.
  Longest path is not always the shortest drawing: `a→b` beside `x1→x2→b`, in the model order `a, x1, x2, b`, spans 4 at
  `a=0` and 3 at `a=1`.

  The solver is a relaxation, not the exact min-cost flow: from the longest path it raises a node with more out-edges than
  in-edges into the highest layer its successors leave free, in reverse model order, until no single node can move. Each move
  shortens the sum by at least one and keeps every edge forward, so it terminates at a fixpoint — not necessarily the optimum.
  Brute force over every feasible layering of 411 graphs of up to 7 nodes finds it optimal on all 411; elk-rs with
  `elk.layered.layering.strategy: NETWORK_SIMPLEX` agrees on the specs' six graphs in layers and span, and over 60 seeded
  graphs of up to 40 nodes agrees in layers with a span of 153 against 149 (two graphs are 2 longer).

  Over the 120-graph corpus the layer count stays 239, while dummies fall from 80 to 59, span from 459 to 438 and crossings
  from 65 to 55 after the sweep, with 12 graphs laid out shorter than the default. `assignLayers` costs 11.98 µs a graph
  against 2.11 and `layout` 19.57 against 8.75, while the whole pipeline is 375.34 µs against 432.25 against the sweep's fewer
  dummies. `test/layering.mjs` holds the invariants for both strategies and both oracles.

- 00c33bc: Octilinear routing as an option: `route(graph, layout, boxes, { directions: 8 })` turns a channel's vertical jog into one 45°
  segment when the height it changes fits before the next layer's boxes. The bands stay horizontal at the slots' heights (a long
  edge still passes through its dummy), the ports and stems are the orthogonal router's, and `directions: 4` — the default — is
  byte-identical to the previous drawing. Over 120 random graphs 96 of 365 jogs become diagonals with no bend removed: length
  falls 1.3% and drawn crossings move from 168 to 174, which is the measured reason the A\* over a lattice with per-line weights
  is a separate slice.
- 7f13c7a: A layered graph layout engine: `@cssints/graph-layout`, a new package of three pure functions named after the spec's
  actions — `breakCycles` (reverse every edge that points backwards in model order), `assignLayers` (the longest path from a
  source over the broken graph) and `orderNodes` (group by layer, rank by model order) — plus `layout`, which composes them
  and returns `{ layers, ranks }` for a graph of `{ nodes, edges }` whose node array order is the model order.

  The contract is `specs/patterns/graph-layout.qnt` of `@cssints/apg-specs`, and the package tests itself against it: the
  spec's eight scenarios replay against the engine, and a seeded differential walk drives the engine and the generated
  reference model with the same random steps, comparing the layers after every one. `@cssints/apg-specs` is a dev
  dependency and no published code imports it. No DOM, no reactivity, no dependencies.

- 7027333: Placement: `place(graph, layout, spacing?)` turns a layout into boxes. A layer is a column at its own x, its slots stack with
  `spacing.nodes`, the columns are `spacing.layers` apart, and the sizes come from `graph.sizes` — a node without one is a point,
  and so is every dummy. The boxes then move toward the median of their neighbours' centres and each layer settles onto its
  neighbours as one piece; a dummy is put on the straight line between the two nodes its edge joins and clamped into the gap of
  the layer it crosses, which is where the router will pass.

  Over the specs' six graphs the placement is at least as straight as elk-rs with `nodePlacement.strategy: SIMPLE` — 80 px of
  total edge deviation against 102, five of the six graphs perfectly straight — with the same columns and no overlapping boxes.
  `test/placement.mjs` checks the invariants over 7 shapes and 120 seeded graphs, and `test/elk-placement.mjs` is the
  comparison, which fails if the columns differ, a box overlaps, or the placement is less straight than ELK's. A placement over
  the 1000-graph corpus costs 31 µs.

- 4fa046f: Ports on the border, one per edge: `route` no longer starts every edge at its source's midpoint. A node's outgoing edges get
  evenly spaced anchors along its right border, ordered by the height each leaves with; its incoming edges the same along the
  left, ordered by the height each arrives with. Two edges from one node therefore never share their stem, and the smallest graph
  shows it: the diamond's `a>b` leaves at a third of the border and `a>c` at two thirds.

  Over 120 random graphs the shared corridors fell from 262 bundled segment pairs to 5 — only the ones inside a channel remain,
  which is the bundling a subway map draws once — and the routes still cut the drawn crossings to 168 against 539 at the model
  order. Against elk-rs with `elk.portConstraints: FIXED_SIDE` every route leaves and arrives on the modelled side; the port order
  agrees on 13 of 24 outgoing lists and 10 of 24 incoming, because ELK orders a target's ports by the edge order and this engine
  orders them by the height each arrives with.

- f7f439a: Orthogonal routing: `route(graph, layout, boxes)` returns one polyline per edge, from the source's right border to the
  target's left. Every layer boundary is a channel; each edge crossing it gets a track of its own there, ordered by the height it
  leaves with, so two verticals never run on one line. The horizontals run at the slots' heights — which is how a long edge
  passes through its dummy — and a node's ports are the midpoints of its borders. The routes are monotone in x, touch each
  boundary between their ends once, and never enter a box.

  Two routes can share a line only at a port they share or inside a channel, where lines bundling is what a subway map does: over
  120 random graphs that is 262 bundled corridor pairs, and per-edge lanes inside a channel are the next refinement. Drawn over
  the swept layouts the routes cut the crossings to 140 against 481 at the model order (71% fewer), which is the sweep's win
  surviving the drawing. A route costs 21 µs over the 1000-graph corpus, and the browser test draws one as an SVG path and lets
  the DOM measure it.

- c78921f: Slots, long edges as dummies, and crossing minimization. `orderSlots` (the renamed `orderNodes`) makes phase 3 the spec's:
  per layer, its nodes in model order and a dummy for each long edge crossing it, named `a>d@1`; `layout` now returns `slots`
  beside `layers` and `ranks`, and parallel edges are one line. `minimizeCrossings` runs barycentre sweeps and a greedy switch
  over those slots and returns the result only if it has fewer crossings, so composing it never costs one; `crossings` counts
  crossing pairs per layer boundary.

  Over 1000 random graphs of up to 80 nodes the model order crosses 85 388 times and the sweep leaves 23 681 (72% fewer, 585
  graphs improved); a layout costs 7.6 µs and the sweep 329 µs on average, 6 ms at p99. The engine also replays the slots spec's
  scenarios and walks its generated model in Chromium, which is where the dummies are compared against elk-rs' own drawing.

- 802a946: `route(graph, layout, boxes, { shape: "spline" })` adds `Route.curve`, the same route as an SVG path with every bend rounded
  by a cubic whose tangent reach is capped at half of each adjacent segment and whose radius at 8 px; `points`, ports and
  `borders` stay the polyline's and the default drawing is byte-identical. Over the 8 shapes and 120 seeded graphs the drawing
  is 3.70% shorter (71 229 to 68 591 px), at most 2.34 px from the polyline, and drawn crossings fall from 249 to 237; against
  elk-rs with `elk.edgeRouting: "SPLINES"` on the six spec graphs, 24 fillets and 0 crossings against ELK's 25 cubics and 3.

### Patch Changes

- d4e4a5d: Self loops are laid out and drawn. A loop is not a way to another layer: `assignLayers` no longer counts it as an edge into its
  own node (before, a graph with a loop on a source put that node on layer 1 and left layer 0 empty), and the slots and crossings
  never see it. `layout` of a graph with loops now equals the layout of the same graph without them, and `route` draws each loop
  as a bracket on its node's right border.
