# Full catalog synchronization — implementation and validation

Implemented locally across Tenant Studio, `semantix-front-hebrew` and
`dashboard-server`. No release, production catalog write or schedule activation
has been performed as part of this change.

- Cloud-owned Mongo queue and expiring per-store leases, shared by manual and
  scheduled runs; restart recovery and bounded cross-store/page concurrency.
- Configurable 5-minute to weekly schedule; default 15 minutes when enabled.
  Customer dashboard offers scheduling, run-now, progress, last results/errors
  and optional private WooCommerce read credentials.
- Full traversal of all published parent products, including sold-out and
  backorder products. Public reads require an independent exact WordPress ID
  comparison. Incomplete/duplicated/unstable inventories fail before writes.
- Changed-only bulk writes preserve native/Mongo IDs, manual hidden/boost
  settings and AI fields. Missing products are retired without deletion. Product
  list totals exclude retired rows and new rows show their source categories.
- Completed writes publish a tiny catalog version marker. Both live tenant
  loader copies and the shared generator check it every 15 seconds on requests,
  then reload/rebuild in the background. Existing 12-hour fallback is retained
  for legacy writers. Completion means invalidation was published, not an
  acknowledgement from every live search instance.

## Live read-only verification

| Store | Complete published products | Source | Read duration |
| --- | ---: | --- | ---: |
| Shipi | 16,902 | Authenticated WooCommerce REST API | 113.8 seconds |
| Beautics | 3,343 | Store API, exact ID verification against WordPress | 63.4 seconds |

Beautics included 2,511 in-stock, 824 out-of-stock and 8 backorder products.
Existing Mongo catalogs had no duplicate canonical WooCommerce product IDs.
These durations measure catalog reading/normalization, not a full production
database write or search rebuild.

## Validation

- 53 relevant backend tests passed: complete pagination, filtered-source refusal,
  unchanged writes, drift correction, ownership, duplicate run exclusion,
  abandoned lease recovery, crash invalidation recovery, refresh of names,
  prices/new/retired products without publishing a rule revision, and dashboard
  catalog behavior.
- 71 frontend tests passed; production Next.js build passed.
- Browser fixture checked scheduling, exactly one run request, progress/success
  display, and desktop/mobile widths. Fixture APIs/session were intercepted;
  this was not a production sync. Reproduce with
  `node scripts/verify-catalog-sync-ui.mjs` in the frontend repo against a local
  build on port 3109.
- Both edited existing tenant search loaders import successfully. Whitespace
  checks passed in all three repositories.
- The full backend suite did not finish: existing server-based tests remained
  open. The task's suite process and its children were stopped; unrelated
  previously running tests were left alone. Relevant tests were run separately.

## Release

Deploy Studio's service/reader/routes plus the frontend and both updated tenant
loaders together. Repository work already present before this task remains in
the Studio checkout and must be separated/reviewed when preparing a release.
After release, enable scheduling and perform a first run through Products →
catalog sync, or run:

```sh
node scripts/catalog-sync.mjs shipi --enable --run
node scripts/catalog-sync.mjs woo-beautics-shop-co-il --enable --run
```

The commands write live catalog data and enable cloud scheduling; they do not
deploy code or install a local timer. Existing plugin/onboarding sync writers
are not disabled by this implementation and may still perform AI work. This
runner repairs source-field drift on the next reconciliation. Variation
references are retained, but individual variation inventory records are not
fetched by this parent-product synchronization.
