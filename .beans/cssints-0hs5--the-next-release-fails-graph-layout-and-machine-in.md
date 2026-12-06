---
# cssints-0hs5
title: 'The next release fails: graph-layout and machine-inspector have no trusted publisher'
status: todo
type: bug
priority: high
created_at: 2026-12-06T11:58:09Z
updated_at: 2026-12-06T11:58:09Z
---

0.50.0 was published by hand because CI stops at the first package without a trusted publisher: `@cssints/graph-layout` answered `E404` on `PUT`, and after it was published by hand, `@cssints/machine-inspector` answered the same. Both were published with the laptop's publish token, which cannot manage trust (`npm org ls`, `npm trust list` answer 403), so the connections were never created.

Consequence: the next release run fails on whichever of the two comes first, publishes nothing else (changesets stops at the first failure), and the group is published by hand again.

Fix, from a terminal logged in as a maintainer (a session token, not the publish token; `npm login`):

```bash
npx -y npm@12.2.3 trust list @cssints/graph-layout      # empty: no connection
npx -y npm@12.2.3 trust list @cssints/machine-inspector # empty
sh scripts/trust.sh --recreate @cssints/graph-layout @cssints/machine-inspector
```

`--recreate` revokes what is there (nothing, for these two) and creates the connection with `npm publish` allowed. While logged in, check the rest of the group the same way: a connection created after 2026-09-03 allows `npm stage publish` only, and `@cssints/headless` and `@cssints/reset` reached 0.50.0 as staged publishes, which is the symptom.

Then verify with the next release: CI publishes it, and `npm view <pkg> dist.integrity` shows a provenance attestation.

Note: `npm trust` needs npm 12 (11.5.1 has no such command), and the local npm is 10.9.2.
