---
# cssints-0hs5
title: 'The next release fails: graph-layout and machine-inspector have no trusted publisher'
status: completed
type: bug
priority: high
created_at: 2026-12-06T11:58:09Z
updated_at: 2026-12-11T09:10:00Z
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

## Resolution (2026-12-11)

Checked with a maintainer's session token (`npm trust list` answers 403 on the laptop's publish token): every one of
the 35 released packages has a connection to `release.yml` of `alexeiaccio/css-in-ts-compiler` with
`permissions: publish, stage publish`, `@cssints/graph-layout` and `@cssints/machine-inspector` included. Nothing
needed recreating, so `sh scripts/trust.sh --recreate` was not run (it revokes and creates again).

The 0.51.0 release (the merged Version Packages PR #237, `81bf4cad`) publishes from CI with no token: the run reaches
npm for every package, and what stops it is Sigstore's transparency log answering 500, not the trust connection.

## Reopened (2026-12-11): @cssints/forms answered E404 on the 0.51.0 publish

The trust *listing* says every package is connected, yet `npm publish` of `@cssints/forms@0.51.0` answers
`E404: Not Found - PUT https://registry.npmjs.org/@cssints%2fforms` (the same answer a package with no trusted
publisher gives), twice, while the other 34 publish through the same run. The laptop's npm session needs a fresh
one-time password for `npm trust`, so the config cannot be read from here; the fix is the one this bean already
names, from a terminal that can answer the OTP link:

    npm login
    npx -y npm@12.2.3 trust list @cssints/forms
    sh scripts/trust.sh --recreate @cssints/forms

Then rerun the release: `gh run rerun <id> --failed`.

## Resolved (2026-12-11)

`@cssints/forms` was recreated by hand and `@cssints/forms@0.51.0` went out with its provenance attestation; all 35
are on 0.51.0 and then on 0.52.0, and every tag exists. Two things this bean did not name:

- The publish of forms reported "Successfully published" while the registry still answered 404 for a while; the
  registry check after a run is the authority, not changesets' line.
- The tag for `@cssints/forms@0.51.0` was refused to the bot (`csssky.yml` changed in the same release, and a tag
  whose commit predates a workflow change needs the `workflows` permission); pushed by hand. RELEASING.md says so
  now, under "A tag the bot cannot push is pushed by hand".
