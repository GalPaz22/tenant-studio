# Semantix remote plugin updates

Our WooCommerce plugins update themselves from the Semantix dashboard
(`https://www.semantix.co.il/api/plugins`). A store that runs a build with
`semantix-updater.php` never needs another zip from us.

## Shipping a change to a store that is already on the updater

1. Change the plugin source (the folder of the store's current build).
2. Build a new version (higher than the one the store runs):
   ```
   node scripts/build-updater-plugin.mjs --src <plugin folder> --store <dbName> --version <new>
   ```
   It adds the updater + the store's token (`data/plugin-tokens.json`, git-ignored; never
   regenerate it, the site only accepts the token of the zip it runs) and writes
   `exports/plugin-channel/<store>/<slug>-<version>.zip` (git-ignored).
3. Upload and release:
   ```
   BRAIN_PATROL_SECRET=… node scripts/publish-plugin.mjs --zip <zip> --store <dbName> --release
   ```
   Without `--release` it is only uploaded; the brain's ops agent (or you) releases it later.
4. Within ~10 minutes the site installs it, checks its home page and pings itself
   through admin-ajax, and restores the old version if a check fails. The brain watches
   the release and points the store back to the previous version if the site failed or
   its home page breaks. Status: the brain's `plugin_status` tool, or
   `GET /api/plugins/releases?store=<dbName>` as admin.
5. Going back: release the older version again (downgrades work) or undo the action.

## Which stores are on the updater

| Store (dbName) | Plugin folder | First updater version (installed by hand once) |
|---|---|---|
| garmin | garmin-plugin | 1.5.0 |
| woo-beautics-shop-co-il | semantix-beautics | 1.21.0 |
| woo-beautics-shop-co-il | semantix-beautics-cards | 0.2.0 |
| shipi | semantix-search | 1.6.20261219 |
| yashas-wood | semantix-search | 1.3.20261219 |

A store is on the updater once `plugin_status` shows it checking in (`reachable`).
Until then that store still needs a manual install of its first updater version.
A new plugin for a store gets the updater the same way (build script), and is installed
by hand once.

Every zip must contain the updater (the upload refuses one without it), so a store can
never be cut off from remote updates. On a site, `define('SEMANTIX_UPDATES_OFF', true)`
in wp-config.php stops updates.
