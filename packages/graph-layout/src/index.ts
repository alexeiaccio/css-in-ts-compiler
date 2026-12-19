/**
 * Layered (Sugiyama) graph layout: the discrete half of the pipeline Eclipse Layout Kernel runs — cycle breaking, layer
 * assignment, ordering, and crossing minimization over the result — as pure functions. Coordinates, spacing and edge routing
 * are not here; the dummy nodes a long edge becomes are, because ordering and crossings are about slots, not nodes.
 *
 * The node order of the input is the model order: an edge whose target precedes its source is backwards, and reversing it is
 * what makes the graph acyclic (every effective edge runs from a lower index to a higher one).
 *
 * A slot is a position in a layer: a node id, or `a>d@1` — the dummy of the edge `a>d` passing through layer 1. Parallel
 * edges are one line, because two lines between the same two nodes would be drawn as one (bundling is the point, not a
 * special case).
 */

/** One edge of the input graph, directed from `source` to `target`. */
export interface Edge {
  readonly source: string;
  readonly target: string;
}

/** A graph in model order: the array order of `nodes` is the order every phase reads. */
export interface Graph {
  readonly nodes: ReadonlyArray<string>;
  readonly edges: ReadonlyArray<Edge>;
  /** What a node's box reserves; a node without an entry is a point (see {@link place}). */
  readonly sizes?: Readonly<Record<string, Size>>;
  /** Groups of nodes drawn inside one box. One level: a cluster holds nodes, not clusters. */
  readonly clusters?: ReadonlyArray<Cluster>;
}

/**
 * A named group of nodes, one level deep. The layering stays hierarchy-agnostic — every node takes its longest-path layer,
 * members or not — and the cluster buys three things: its members sit in one contiguous block of every layer's slots, its box
 * (the members, and the dummies of the long edges between them, grown by the padding) contains no node that is not a member, and
 * every edge with one end inside crosses its border once, at a port of its own.
 */
export interface Cluster {
  readonly id: string;
  readonly members: ReadonlyArray<string>;
}

/**
 * The layout: `slots` is the drawing order per layer — node ids and dummies together — and `layers` and `ranks` are the
 * nodes alone, in the order they occupy among those slots.
 */
export interface Layout {
  readonly layers: ReadonlyArray<ReadonlyArray<string>>;
  readonly ranks: Readonly<Record<string, number>>;
  readonly slots: ReadonlyArray<ReadonlyArray<string>>;
}

import { blocksOf, clusterIndexOf, contiguous } from "./cluster.ts";
import { dummyId } from "./dummy.ts";
import { relaxLayers } from "./minimize-length.ts";
import type { Size } from "./place.ts";

const positionOf = (nodes: ReadonlyArray<string>): ReadonlyMap<string, number> =>
  new Map(nodes.map((id, position) => [id, position]));

const unique = (edges: ReadonlyArray<Edge>): ReadonlyArray<Edge> => {
  const seen = new Set<string>();
  return edges.filter((edge) => {
    const key = `${edge.source}>${edge.target}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const slotsOf = (graph: Graph, layerOf: ReadonlyMap<string, number>): ReadonlyArray<string[]> => {
  const count = Math.max(0, ...graph.nodes.map((id) => (layerOf.get(id) ?? 0) + 1));
  const slots: string[][] = Array.from({ length: count }, () => []);
  for (const id of graph.nodes) {
    slots[layerOf.get(id) ?? 0]?.push(id);
  }
  for (const edge of unique(graph.edges)) {
    const from = layerOf.get(edge.source) ?? 0;
    const to = layerOf.get(edge.target) ?? 0;
    for (let layer = from + 1; layer < to; layer += 1) {
      slots[layer]?.push(dummyId(edge, layer));
    }
  }
  const { owner } = clusterIndexOf(graph);
  return owner.size === 0 ? slots : slots.map((ids) => [...contiguous(ids, owner)]);
};

const build = (graph: Graph, slots: ReadonlyArray<ReadonlyArray<string>>): Layout => {
  const nodes = new Set(graph.nodes);
  const layers = slots.map((ids) => ids.filter((id) => nodes.has(id)));
  const ranks: Record<string, number> = {};
  for (const ids of layers) {
    ids.forEach((id, rank) => {
      ranks[id] = rank;
    });
  }
  return { layers, ranks, slots };
};

/**
 * Phase 1: reverse every edge that points backwards in model order.
 *
 * @param {Graph} graph the graph in model order
 * @returns {Graph} the same nodes, every edge pointing forward in model order
 */
export const breakCycles = (graph: Graph): Graph => {
  const position = positionOf(graph.nodes);
  const edges = graph.edges.map((edge) => {
    const source = position.get(edge.source);
    const target = position.get(edge.target);
    if (source === undefined || target === undefined) {
      throw new RangeError(`edge ${edge.source} -> ${edge.target} is not in the graph's nodes`);
    }
    return target < source ? { source: edge.target, target: edge.source } : edge;
  });
  return { ...graph, edges };
};

/**
 * Which layering phase 2 runs: `longest-path` is the earliest layer every node can take, `minimize-length` raises the nodes
 * that shorten more edges than they lengthen until no single node can move (see {@link relaxLayers}).
 */
export type LayeringStrategy = "longest-path" | "minimize-length";

/**
 * Phase 2: the longest path from a source over a graph whose edges point forward in model order, or that layering with its
 * total edge length lowered.
 *
 * @param {Graph} graph a graph as {@link breakCycles} returns it
 * @param {LayeringStrategy} strategy which layering, `longest-path` when absent
 * @returns {ReadonlyMap<string, number>} each node's layer, a source at 0
 */
export const assignLayers = (
  graph: Graph,
  strategy: LayeringStrategy = "longest-path",
): ReadonlyMap<string, number> => {
  const outgoing = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (edge.source === edge.target) continue;
    outgoing.set(edge.source, [...(outgoing.get(edge.source) ?? []), edge.target]);
  }
  const layer = new Map(graph.nodes.map((id) => [id, 0]));
  for (const id of graph.nodes) {
    const below = (layer.get(id) ?? 0) + 1;
    for (const target of outgoing.get(id) ?? []) {
      if (below > (layer.get(target) ?? 0)) {
        layer.set(target, below);
      }
    }
  }
  return strategy === "minimize-length" ? relaxLayers(graph, layer) : layer;
};

/**
 * Phase 3: the slots of every layer — its nodes in model order, then the dummies of the edges that pass through it.
 *
 * @param {Graph} graph a graph as {@link breakCycles} returns it
 * @param {ReadonlyMap<string, number>} layerOf each node's layer
 * @returns {Layout} the baseline order, before any crossing minimization
 */
export const orderSlots = (graph: Graph, layerOf: ReadonlyMap<string, number>): Layout =>
  build(graph, slotsOf(graph, layerOf));

/**
 * All three phases, in the order the spec runs them.
 *
 * @param {Graph} graph the graph in model order
 * @param {{ readonly layering?: LayeringStrategy }} options the layering strategy, `longest-path` when absent
 * @returns {Layout} the layers, the ranks and the slots
 */
export const layout = (
  graph: Graph,
  options: { readonly layering?: LayeringStrategy } = {},
): Layout => {
  const oriented = breakCycles(graph);
  return orderSlots(oriented, assignLayers(oriented, options.layering));
};

const boundaryPairs = (
  graph: Graph,
  slots: ReadonlyArray<ReadonlyArray<string>>,
): ReadonlyArray<string[][]> => {
  const layerOf = new Map<string, number>();
  slots.forEach((ids, layer) => ids.forEach((id) => layerOf.set(id, layer)));
  const pairs: string[][][] = Array.from({ length: Math.max(0, slots.length - 1) }, () => []);
  for (const edge of unique(graph.edges)) {
    const from = layerOf.get(edge.source);
    const to = layerOf.get(edge.target);
    if (from === undefined || to === undefined) continue;
    let left = edge.source;
    for (let layer = from; layer < to; layer += 1) {
      const right = layer + 1 === to ? edge.target : dummyId(edge, layer + 1);
      pairs[layer]?.push([left, right]);
      left = right;
    }
  }
  return pairs;
};

/**
 * Barycentre sweeps with a deterministic seeded restart, then adjacent swaps and single-slot moves over the layers:
 * forward and backward sweeps order a layer by the average position of its neighbours in the adjacent one, a
 * fixed-seed shuffle of one end layer starts extra trials, and the best ordering found is polished by swaps and moves
 * that strictly lower the crossings at a layer's two boundaries. A layout is returned only if it is better, so the
 * composition never costs a crossing.
 *
 * @param {Graph} graph the graph in model order
 * @param {Layout} layout a layout of that graph, typically {@link layout}'s
 * @returns {Layout} the same slots, reordered
 */
export const minimizeCrossings = (graph: Graph, layout: Layout): Layout => {
  const oriented = breakCycles(graph);
  const { owner } = clusterIndexOf(oriented);
  const pairs = boundaryPairs(oriented, layout.slots);
  const start = layout.slots.map((ids) => [...ids]);
  const initial = totalCrossings(pairs, slotsPositions(start));
  if (initial === 0 || start.length < 2) return layout;
  let best: { slots: string[][]; count: number } = {
    slots: start.map((ids) => [...ids]),
    count: initial,
  };
  const random = seeded(0x5eed);
  const layers = start.length;

  const sweep = (forward: boolean, noise: number, shuffle: number | undefined): void => {
    const slots = start.map((ids) => [...ids]);
    if (shuffle !== undefined) shuffleLayer(slots, shuffle, owner, random);
    const spots = slotsPositions(slots);
    let previous = Number.POSITIVE_INFINITY;
    for (let step = 0; step < 14; step += 1) {
      const goingForward = step % 2 === 0 ? forward : !forward;
      if (goingForward) {
        for (let layer = 1; layer < layers; layer += 1) {
          const before = spots[layer - 1];
          const neighbours =
            before === undefined
              ? new Map<string, number[]>()
              : neighboursOf(pairs[layer - 1] ?? [], before, "left");
          reorderLayer(slots, spots, layer, neighbours, owner, noise, random);
        }
      } else {
        for (let layer = layers - 2; layer >= 0; layer -= 1) {
          const after = spots[layer + 1];
          const neighbours =
            after === undefined
              ? new Map<string, number[]>()
              : neighboursOf(pairs[layer] ?? [], after, "right");
          reorderLayer(slots, spots, layer, neighbours, owner, noise, random);
        }
      }
      const count = totalCrossings(pairs, spots);
      if (count < best.count) best = { slots: slots.map((ids) => [...ids]), count };
      if (count >= previous) break;
      previous = count;
    }
  };

  sweep(true, 0, undefined);
  sweep(false, 0, undefined);
  const trials = 8;
  for (let trial = 0; trial < trials; trial += 1) {
    const forward = trial % 2 === 0;
    sweep(forward, 0.07, forward ? 0 : layers - 1);
  }

  const polished = best.slots.map((ids) => [...ids]);
  const spots = slotsPositions(polished);
  polishSwaps(polished, spots, pairs, owner);
  let count = totalCrossings(pairs, spots);
  if (count < best.count) best = { slots: polished.map((ids) => [...ids]), count };
  siftSlots(polished, spots, pairs, owner, 2);
  count = totalCrossings(pairs, spots);
  if (count < best.count) best = { slots: polished, count };
  return best.count < initial ? build(oriented, best.slots) : layout;
};

const seeded = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
};

const slotsPositions = (slots: ReadonlyArray<ReadonlyArray<string>>): Array<Map<string, number>> =>
  slots.map((ids) => new Map(ids.map((id, index) => [id, index])));

const boundaryCrossings = (
  boundary: ReadonlyArray<ReadonlyArray<string>>,
  left: ReadonlyMap<string, number> | undefined,
  right: ReadonlyMap<string, number> | undefined,
  rightSize: number,
): number => {
  if (left === undefined || right === undefined) return 0;
  const points: Array<readonly [number, number]> = [];
  for (const pair of boundary) {
    const from = left.get(pair[0] ?? "");
    const to = right.get(pair[1] ?? "");
    if (from !== undefined && to !== undefined) points.push([from, to]);
  }
  points.sort((one, two) => one[0] - two[0] || one[1] - two[1]);
  const tree = new Int32Array(rightSize + 2);
  let count = 0;
  for (const [seen, point] of points.entries()) {
    const to = point[1];
    let below = 0;
    for (let at = to + 1; at > 0; at -= at & -at) below += tree[at] ?? 0;
    count += seen - below;
    for (let at = to + 1; at < tree.length; at += at & -at) {
      tree[at] = (tree[at] ?? 0) + 1;
    }
  }
  return count;
};

const totalCrossings = (
  pairs: ReadonlyArray<ReadonlyArray<ReadonlyArray<string>>>,
  spots: ReadonlyArray<ReadonlyMap<string, number>>,
): number => {
  let total = 0;
  for (const [layer, boundary] of pairs.entries()) {
    const right = spots[layer + 1];
    total += boundaryCrossings(boundary, spots[layer], right, right?.size ?? 0);
  }
  return total;
};

const neighboursOf = (
  boundary: ReadonlyArray<ReadonlyArray<string>>,
  from: ReadonlyMap<string, number>,
  side: "left" | "right",
): Map<string, number[]> => {
  const result = new Map<string, number[]>();
  for (const pair of boundary) {
    const [left, right] = pair;
    if (left === undefined || right === undefined) continue;
    const id = side === "left" ? right : left;
    const at = from.get(side === "left" ? left : right);
    if (at === undefined) continue;
    const list = result.get(id);
    if (list === undefined) result.set(id, [at]);
    else list.push(at);
  }
  return result;
};

const reorderLayer = (
  slots: string[][],
  spots: Array<Map<string, number>>,
  layer: number,
  neighbours: ReadonlyMap<string, number[]>,
  owner: ReadonlyMap<string, string>,
  noise: number,
  next: () => number,
): void => {
  const ids = slots[layer];
  const spotsAt = spots[layer];
  if (ids === undefined || spotsAt === undefined) return;
  const keys = new Map<string, number>();
  for (const id of ids) {
    const list = neighbours.get(id);
    const base =
      list === undefined || list.length === 0
        ? (spotsAt.get(id) ?? 0)
        : list.reduce((sum, position) => sum + position, 0) / list.length;
    keys.set(id, base + (noise > 0 ? (next() - 0.5) * noise : 0));
  }
  const key = (id: string): number => keys.get(id) ?? 0;
  const blocks = [...blocksOf(ids, owner)];
  const blockScore = (block: ReadonlyArray<string>): number =>
    block.reduce((sum, id) => sum + key(id), 0) / block.length;
  const blockAt = (block: ReadonlyArray<string>): number => spotsAt.get(block[0] ?? "") ?? 0;
  blocks.sort((one, two) => blockScore(one) - blockScore(two) || blockAt(one) - blockAt(two));
  const ordered = blocks.flatMap((block) =>
    [...block].sort(
      (one, two) => key(one) - key(two) || (spotsAt.get(one) ?? 0) - (spotsAt.get(two) ?? 0),
    ),
  );
  slots[layer] = ordered;
  spots[layer] = new Map(ordered.map((id, index) => [id, index]));
};

const shuffleLayer = (
  slots: string[][],
  layer: number,
  owner: ReadonlyMap<string, string>,
  next: () => number,
): void => {
  const ids = slots[layer];
  if (ids === undefined) return;
  const blocks = blocksOf(ids, owner).map((block) => [...block]);
  for (let index = blocks.length - 1; index > 0; index -= 1) {
    const at = Math.floor(next() * (index + 1));
    const picked = blocks[at];
    const current = blocks[index];
    if (picked === undefined || current === undefined) continue;
    blocks[at] = current;
    blocks[index] = picked;
  }
  slots[layer] = blocks.flat();
};

const change = (
  first: ReadonlyArray<number> | undefined,
  second: ReadonlyArray<number> | undefined,
): number => {
  if (first === undefined || second === undefined) return 0;
  let delta = 0;
  for (const one of first) {
    for (const two of second) {
      if (one < two) delta += 1;
      else if (one > two) delta -= 1;
    }
  }
  return delta;
};

const swapDelta = (
  one: string,
  two: string,
  left: ReadonlyMap<string, ReadonlyArray<number>>,
  right: ReadonlyMap<string, ReadonlyArray<number>>,
): number => change(left.get(one), left.get(two)) + change(right.get(one), right.get(two));

const polishSwaps = (
  slots: string[][],
  spots: Array<Map<string, number>>,
  pairs: ReadonlyArray<ReadonlyArray<ReadonlyArray<string>>>,
  owner: ReadonlyMap<string, string>,
): void => {
  const empty = new Map<string, number[]>();
  for (let pass = 0; pass < 8; pass += 1) {
    let improved = false;
    for (const forward of [true, false]) {
      const order = [...slots.keys()];
      if (!forward) order.reverse();
      for (const layer of order) {
        const ids = slots[layer];
        const spotsAt = spots[layer];
        if (ids === undefined || spotsAt === undefined) continue;
        const previous = layer > 0 ? spots[layer - 1] : undefined;
        const following = spots[layer + 1];
        const left =
          previous === undefined ? empty : neighboursOf(pairs[layer - 1] ?? [], previous, "left");
        const right =
          following === undefined ? empty : neighboursOf(pairs[layer] ?? [], following, "right");
        for (let index = 0; index + 1 < ids.length; index += 1) {
          const one = ids[index];
          const two = ids[index + 1];
          if (one === undefined || two === undefined) continue;
          if ((owner.get(one) ?? "") !== (owner.get(two) ?? "")) continue;
          if (swapDelta(one, two, left, right) >= 0) continue;
          ids[index] = two;
          ids[index + 1] = one;
          spotsAt.set(two, index);
          spotsAt.set(one, index + 1);
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
};

const groupSlots = (
  ids: ReadonlyArray<string>,
  owner: ReadonlyMap<string, string>,
): { blockAt: number[]; blockStart: number[]; blockEnd: number[] } => {
  const blocks = blocksOf(ids, owner);
  const blockAt: number[] = [];
  const blockStart: number[] = [];
  const blockEnd: number[] = [];
  let at = 0;
  for (const [index, block] of blocks.entries()) {
    blockStart.push(at);
    blockEnd.push(at + block.length - 1);
    for (let offset = 0; offset < block.length; offset += 1) blockAt.push(index);
    at += block.length;
  }
  return { blockAt, blockStart, blockEnd };
};

const siftSlots = (
  slots: string[][],
  spots: Array<Map<string, number>>,
  pairs: ReadonlyArray<ReadonlyArray<ReadonlyArray<string>>>,
  owner: ReadonlyMap<string, string>,
  passes: number,
): void => {
  const empty = new Map<string, number[]>();
  for (let pass = 0; pass < passes; pass += 1) {
    let moved = false;
    for (let layer = 0; layer < slots.length; layer += 1) {
      const ids = slots[layer];
      const spotsAt = spots[layer];
      if (ids === undefined || spotsAt === undefined || ids.length < 2) continue;
      const previous = layer > 0 ? spots[layer - 1] : undefined;
      const following = spots[layer + 1];
      const left =
        previous === undefined ? empty : neighboursOf(pairs[layer - 1] ?? [], previous, "left");
      const right =
        following === undefined ? empty : neighboursOf(pairs[layer] ?? [], following, "right");
      const delta = (one: string, two: string): number => swapDelta(one, two, left, right);
      let groups = groupSlots(ids, owner);
      for (let position = 0; position < ids.length; position += 1) {
        const id = ids[position];
        if (id === undefined) continue;
        const block = groups.blockAt[position] ?? 0;
        const clustered = owner.has(id);
        const low = clustered ? (groups.blockStart[block] ?? 0) : 0;
        const high = clustered ? (groups.blockEnd[block] ?? ids.length - 1) : ids.length - 1;
        let best = 0;
        let bestPosition = position;
        let total = 0;
        for (let next = position + 1; next <= high; next += 1) {
          const other = ids[next];
          if (other === undefined) continue;
          total += delta(id, other);
          const allowed = clustered || groups.blockEnd[groups.blockAt[next] ?? 0] === next;
          if (allowed && total < best) {
            best = total;
            bestPosition = next;
          }
        }
        total = 0;
        for (let next = position - 1; next >= low; next -= 1) {
          const other = ids[next];
          if (other === undefined) continue;
          total -= delta(id, other);
          const allowed = clustered || groups.blockStart[groups.blockAt[next] ?? 0] === next;
          if (allowed && total < best) {
            best = total;
            bestPosition = next;
          }
        }
        if (best < 0) {
          ids.splice(position, 1);
          ids.splice(bestPosition, 0, id);
          ids.forEach((slot, index) => spotsAt.set(slot, index));
          groups = groupSlots(ids, owner);
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
};

/**
 * The crossings of a layout, counted per layer boundary: two edges cross when their slots at the boundary are in the opposite
 * order on its two sides. Dummies make a long edge a chain of one-boundary segments, so no boundary is counted twice.
 *
 * @param {Graph} graph the graph the layout belongs to
 * @param {Layout} layout the layout
 * @returns {number} the number of crossing pairs
 */
export const crossings = (graph: Graph, layout: Layout): number => {
  const pairs = boundaryPairs(breakCycles(graph), layout.slots);
  return totalCrossings(pairs, slotsPositions(layout.slots));
};

export { dummyId } from "./dummy.ts";
export { clusterIndexOf } from "./cluster.ts";
export * from "./place.ts";
export * from "./route.ts";
export * from "./label.ts";
