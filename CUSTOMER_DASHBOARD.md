# Customer dashboard

The customer frontend connects directly to this Studio service using
`STUDIO_SERVICE_URL` and the private `STUDIO_CUSTOMER_API_TOKEN`. Set the same
token in Vercel and Studio, then redeploy both. The four customer panels do not
require a separately deployed optimizer or OPS password.

`/api/customer-dashboard/*` exposes measured analytics, catalog visibility/boosts,
saved concierge history/settings, management chat history/progress and explicit
proposal approval/rejection. The frontend's existing NextAuth session resolves
the user's stored `dbName` server-side, without requiring a user API key. Studio independently authenticates
`X-Studio-Customer-Token`, resolves the store in Mongo and verifies resource
ownership before reading or writing. Unknown customer endpoints stay inside
this boundary and cannot fall through to operator APIs.

Deploy Studio before the frontend when adopting `dbName` requests. Studio retains
legacy `tenant` key requests during rollout. An explicit `dbName` takes precedence
over legacy query keys, and unknown/invalid scopes fail closed. Search publication
still uses existing store integration keys internally where needed; those keys
do not determine whether the customer can open the dashboard.

`core/dashboard/` contains the dashboard domain services migrated from the
previous optimizer service. The existing measured analytics/merchandising
semantics and Mongo collections are retained. These are standalone ESM modules;
no optimizer server, Claude SDK, cron-based model work, or loopback HTTP dependency
is started. The Studio runner executes the existing customer-chat operations
in process, using the real `studioAgent` and customer project. The original
`/api/customer-chat/turn` and `/approve` bridge remains available for older callers.

Use `STUDIO_DASHBOARD_MONGODB_URI` or `MONGODB_URI` for the shared production data.
Analytics and saved conversations work without a local Studio project. Management
chat restores a scoped checkpoint from `<tenant>.studio_customer_project` when its
local project is missing. If no checkpoint exists, it opens the real saved customer
catalog automatically (bounded to 50,000 products / 24 MiB of source data). This
connection does not publish changes. Approved customer revisions are checkpointed
before saving locally. Checkpoints exclude private operator chats and plugin/crawl
workspaces. Persistent `STUDIO_DATA_DIR` is still recommended for operator projects
and pending chat drafts.
When multiple projects share a store, configure `STUDIO_CUSTOMER_PROJECTS` with
an explicit mapping; the project's actual database ownership is still checked.
Use the live search engine's shared `REDIS_URL` for immediate cache clearing and
publication of saved exact-query rules. Its absence does not block analytics.

Questions do not save or publish projects. Product promotion, visibility and
pins are pending proposals. Studio edits remain private drafts; approval checks
the original project fingerprint and refuses stale/foreign drafts. Customer
history excludes operator messages. Mongo retains runs, history, proposals,
per-store leases and cancellation flags across instances. Publication is reported
separately from persistence; interrupted turns cannot save Studio drafts.

Run `npm test`. Coverage includes the existing Studio tests, migrated analytics
and product tests, independent customer authentication/ownership, in-process
streaming, stale drafts and management requests that remain pending approval.

## Full WooCommerce catalog synchronization

The Products panel exposes `GET/PUT /dashboard/catalog-sync` and
`POST /dashboard/catalog-sync/run` through the same authenticated customer
bridge. A manual request returns 202 immediately. The cloud Studio service
executes the work even after the dashboard closes. Settings, progress, the last
successful counts and restart-safe two-minute leases live in
`control_plane.catalog_sync`, keyed by the authenticated store's dbName. Enable
automatic synchronization in the panel; the default interval is 15 minutes
(configurable from 5 minutes to a week). A failed automatic run retries after
five minutes. No local project, open browser, WordPress cron or model is needed.

The reader prefers the store's saved WooCommerce read credentials. If none are
available, it reads the complete Store API inventory and independently compares
every ID with the published WordPress product inventory. A filtered public feed
fails with an instruction to connect read credentials. Every page must succeed,
counts and IDs must match, and unexpectedly losing over half a populated catalog
stops the run before writes. Scope is every **published parent product**,
including out-of-stock and backorder products; draft/private products are not
made searchable. Variation references are retained; this does not fetch each
variation's separate inventory record.

Writes are bounded bulk updates of changed source fields, preserving Mongo/native
IDs, manual hiding/boosts, AI descriptions and embeddings. Missing products are
marked `notInStore`, not deleted. There is no automatic AI reclassification or
embedding regeneration. New products use the published tenant's deterministic
rules at runtime. Source names/descriptions/specifications follow the feed.

After all writes succeed, the service changes `<tenant>.semantix_module`'s
`catalog:head` version and clears the available search cache. Updated tenant
modules check this tiny marker every 15 seconds **on search/autocomplete
requests**, reload only when it changes, and rebuild in the background. A
completed dashboard run confirms database writes and invalidation publication;
it does not assert that a live search instance has acknowledged the version.
The old 12-hour fallback remains for writers that do not publish this marker.

Release Studio, the frontend and the updated `shipi` / `tenant-b553bbf7` search
loaders together. The frontend changes are in `semantix-front-hebrew`; live
module copies are in `dashboard-server`. This does not disable existing legacy
sync/plugin writers: they may still update the same catalog or perform AI work.
The new runner detects source-field drift on its next full reconciliation.

For deployment verification, the operator can inspect state using
`node scripts/catalog-sync.mjs <dbName>` (read only). After all three services
are released, `node scripts/catalog-sync.mjs <dbName> --enable --run` enables
15-minute scheduling and executes the first complete run. The two stores are
`shipi` and `woo-beautics-shop-co-il`. Settings can then be edited from the
dashboard. This command does not deploy code or install a local timer.
