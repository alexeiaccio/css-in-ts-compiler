---
"cssints": minor
---

Astro: `cssints({ astro: true })` renders the classes in the pages Astro renders on the server, and compiles a page's
frontmatter as well.

`astro: true` turns on `evaluation.own`: in dev, the ssr environment is transformed as a client and sites are evaluated in a
server of the plugin's own, so the HTML has classes instead of `[object Object]`, and the sheet is reloaded in the ssr
environment that loaded it too. A page's frontmatter, the block between the fenced `---` lines, is parsed as TypeScript,
instrumented and evaluated like a module, and its sites are replaced in place; an `.astro` component the frontmatter imports
is a stub during the evaluation, because only the page's top level runs. A call in the template itself (outside the fences)
is not a site: a name imported with the attribute and used in the template is a build error at that name, not a
`ReferenceError` at render.

A build no longer evaluates in a server the app made: `astro build` creates a dev server first to render the pages, and the
plugin would take it; it starts its own instead. The sheet goes through the `vite:css` and `vite:css-post` of the environment
that builds it, not the pair of another config, whose CSS module cache was never filled. A dev server's `hotUpdate`
invalidates the modules the plugin's own server evaluated for the changed file, so an edit of a style module reaches the page
without a restart.

Tested by `packages/cssints/test/astro/astro.mjs` (`bun run test:astro`): a real Astro app on the tarballs, `astro build` and
`astro dev`, a module's sites and a page's frontmatter, and an edit of a style module.
