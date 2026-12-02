# @cssints/machine-inspector

A `@cssints/machine` definition as an inspector sees it: the states and transitions as a graph laid out by
`@cssints/graph-layout`, and the live state, the step log and the events a state accepts. No elements and no styling,
as `@cssints/headless`: a kit draws it.

```ts
import { inspect } from "@cssints/machine-inspector";

const inspector = inspect(machine);
inspector.frame(); // nodes with boxes, edges with routes, current, last, log, canSend
inspector.send("FETCH");
```

`diagram(machine)` is the static half: the graph alone, with no machine running. `transitionsOf(machine)` is the list
the two are built from — `on` entries and `after` timers, with the guard flag.

A line is one unordered pair of states, whatever the number of events between them: `edges[].events` lists them in
declaration order and `edges[].transitions` carries the transitions themselves, each with the state it really leaves and
enters. The line's `source`/`target` are the ends the layered layout draws it between, which for a backwards transition
is the model's order and not the arrow's — a kit reads the direction from `transitions`, not from `source`.
