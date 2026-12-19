---
"@cssints/graph-layout": patch
---

`@cssints/graph-layout`: the sweep and the channel router catch up with ELK-grade drawings, with no API change.

- `minimizeCrossings` runs two structured sweeps plus eight seeded restarts (a block-shuffled end layer, 0.07 noise on the
  barycentres), counts crossings with a Fenwick tree per boundary instead of pairwise inversions, then polishes with
  two-sided adjacent swaps and single-slot sifting, taking only strict improvements and keeping cluster blocks. Over the
  1 000-graph bench corpus it leaves **18 003** crossings against 23 681 before (85 388 at the model order), 590 graphs
  improved; on a 150-node random graph 2 543 → 1 786 and 19.9 → 9.0 ms, on 300 nodes 9 151 → 7 309 and 83.7 → 22.8 ms.
- `route` orders every channel's tracks by the constraint a pair of vertical spans puts on them (topological sort, cycle
  falls back to the least-crossing order) instead of by the height each edge leaves with, so the drawing adds no crossing
  to the layout's. Drawn crossings over the 120-graph routing corpus: 168 → 20 (bundled corridor pairs 5 → 1); over
  150-node / 300-node random graphs 2 604 → 1 777 and 13 687 → 7 330. `crossings` itself is O(E log E) now.
