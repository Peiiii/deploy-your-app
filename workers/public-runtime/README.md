# Public platform runtime assets

This assets-only Worker serves four fixed public platform resources at their existing URLs. Static asset requests are free and unlimited under [Cloudflare's static asset pricing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/). There is no Worker script, R2 binding, authentication state or tenant content in this deployment.

`../r2-gateway/runtime-assets.json` remains the authority for the pinned Tailwind runtime and license; their existing public bytes are verified by SHA256. The font and favicon runtime bytes come directly from the existing TypeScript owners. `.assets/` is generated and ignored.

The route whitelist keeps `assets.gemigo.app/runtime/*` and the central font runtime on this asset deployment, plus the favicon path already owned globally by the gateway. The apex redirect, all tenant app files, thumbnails, font proxy requests, and analytics kill switch remain on the existing gateway. In particular, a Tailwind runtime URL on another tenant host must still return 404.

Validate source digests, the publishing allowlist and types with `pnpm test:public-runtime`. For a real local asset runtime, run Wrangler dev and pass its URL to `scripts/test-public-runtime-assets.ts`; this checks GET/HEAD/ETag/304, headers and unknown/private-path 404.

Deploy with `pnpm deploy:public-runtime` from the repository root. Wrangler runs the deterministic build first. Rebuild whenever either runtime owner changes; publish this assets deployment alongside affected gateway changes. Do not add app uploads or private configuration to the generated directory.

Rollback restores those three routes to the gateway's existing wildcard route; the gateway still implements all four endpoints. No public R2 bucket is needed.
