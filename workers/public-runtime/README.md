# Public platform runtime assets

Four fixed public platform resources share the existing assets-only `gemigo-docs` deployment. The account refused a new Worker at the free Worker-count limit, so no new Worker, public R2 bucket, data binding or secret is needed. [Cloudflare static asset requests are free and unlimited](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/).

`../r2-gateway/runtime-assets.json` remains the authority for the pinned Tailwind runtime and license; their existing public bytes are verified by SHA256. Font and favicon runtime bytes come directly from the existing TypeScript owners. `.assets/` is a generated, ignored staging directory with a strict four-file allowlist, not a second deployment. `pnpm build:docs` builds the original curated docs and copies these four files plus their exact-path headers into that output.

The only deployment config is [the existing docs config](../docs/wrangler.jsonc). It retains `docs.gemigo.io` and adds only the central `/runtime/*`, central font runtime, and the favicon path already owned globally by the gateway. App files, thumbnails, font proxy requests and analytics remain on the R2 gateway. A Tailwind runtime URL on another tenant host must still return 404. The original SDK/archive/docs build remains authoritative.

Validate with `pnpm test:public-runtime`. For a real local asset runtime, run `pnpm exec wrangler dev --config workers/docs/wrangler.jsonc --local` after `pnpm build:docs`, then pass its URL to `scripts/test-public-runtime-assets.ts`. Tests cover exact bytes, GET/HEAD/ETag/304, CORS/nosniff/cache headers, unknown/private-path 404, and publishing rejection of an unapproved staging file.

Deploy from the repository root with `pnpm deploy:public-runtime` (an alias for `pnpm deploy:docs`). Rebuild and deploy alongside affected gateway runtime changes. Do not copy app uploads or private configuration into either public build directory.

Rollback removes the three extra routes from the existing docs config and redeploys docs, restoring the R2 gateway wildcard routing. The gateway still implements all four endpoints. No user app or database data is deleted.
