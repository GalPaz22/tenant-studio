# Analytics staging acceptance

Local regression commands: `node tests/tracking.test.cjs` and
`php tests/server-attribution.php`. These use mocked browser/network and
WooCommerce objects; they do not replace staging integration testing.

Use a staging WooCommerce store and staging analytics key. No live purchases or
production analytics events are required for this check.

1. Search for `hard base`. Record the `session_id` on `/search` (or `/log-query`
   for native results). It must be a `vis-*` value and match both browser storage
   keys `semantix_visitor_id`, `semantix_session_id` and the `semantix_sid` cookie.
2. Click product 196465. `/product-click` must contain
   `product_id: "woo_product_196465"` and the same session. The link and WooCommerce
   `data-product_id` must still use the native numeric ID where required.
3. Add that product through the normal product form, AJAX grid button and Quick
   Buy. Verify a successful server `/search-to-cart` event uses the same indexed
   product ID and session. For a variation, `product_id` must identify its parent
   product, as catalog sync indexes parent products.
4. Repeat with classic checkout and WooCommerce Checkout Blocks. Inspect the
   order's `_semantix_bt_session_id` and `_semantix_bt_search_query` metadata before
   payment. Both must match the search. Remove only `semantix_sid` after adding to
   cart and repeat checkout to test recovery from the WooCommerce session.
5. Complete a sandbox payment with a redirect and asynchronous payment callback.
   Verify `checkout_completed` contains the stored order session and indexed IDs
   in `items`. Repeat the completion callback and thank-you page: a successful
   delivery must not create a second purchase. A failed/pending payment must not
   be reported as completed. Callback cookies from another visitor must never
   replace the order's attribution.
6. Repeat ID resolution with an invalid legacy `semantix_visitor_id` but a valid
   `semantix_session_id`, and with local storage blocked but cookies available.
7. Check concierge with 1, 5 and 10 recommended products at desktop and mobile
   widths. Cards appear after the answer; image, full title, price and controls
   must remain reachable within the chat scroller, without overlapping composer.

Compare new events in a post-deployment time window. Historical numeric-ID rows
and unattributed orders are not migrated by this plugin change. Attribution
coverage also depends on consent, storage availability, payment plugins and the
backend report logic; 80–100% is a target, not a verified result.

For rollback, restore the complete previously installed plugin directory from
the deployment backup and clear asset/page caches. Keep existing order metadata;
the changes do not require a destructive database migration.
