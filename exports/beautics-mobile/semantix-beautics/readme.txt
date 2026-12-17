=== Semantix Search — Beautics ===
Contributors: semantix
Tags: woocommerce, search, autocomplete, ai
Requires at least: 5.0
Tested up to: 6.6
Stable tag: 1.7.2
License: GPLv2 or later

AI zero-results rescue and an inline AI concierge, preconfigured for beautics-shop.co.il. Autocomplete is disabled in this build.

== What this is ==

The generic Semantix Autocomplete plugin with this merchant's configuration baked
in as defaults. The engine files under assets/ are byte-for-byte copies of the
generic plugin's; only semantix-beautics.php (defaults + settings screen) and
assets/semantix-beautics.css are merchant-specific.

To pick up an engine fix from the generic plugin:

  cp ../semantix-autocomplete/assets/semantix-search.js \
     ../semantix-autocomplete/assets/semantix-search.css \
     ../semantix-autocomplete/assets/semantix-autocomplete.js \
     ../semantix-autocomplete/assets/semantix-autocomplete.css \
     assets/

Option key, slug, function prefixes and text domain all differ from the generic
plugin, so both can be active on one site without colliding.

== Installation ==

1. Copy the `semantix-beautics` folder into wp-content/plugins/
   (or zip it and upload via Plugins > Add New > Upload).
2. Activate "Semantix Search — Beautics".
3. Settings > Semantix Beautics — paste the API key.

Nothing else needs setting; every other default is already tuned for this store.

== What was cloned from the theme ==

Store theme: `vibes` + `vibes-child`, WooCommerce 10.6, RTL.

* Products wrapper — `.shop-products-holder`. Only this is replaced, so the
  breadcrumb, filter bar and sidebar keep working. The theme's own pagination
  lives inside this wrapper and is replaced by the load-more button.
  Auto-detect is NOT safe on this theme: it would match `<main>` and take the
  filters down with it.
* Grid — `.shop-products-row product_col_count_4`. The theme's row is a CSS grid
  (`repeat(4, minmax(0,1fr))` at desktop, 3 at tablet, 2 at mobile), so reusing
  its classes gives the cloned cards the theme's real columns and breakpoints.
* Card — a clone of the theme's `.product-col` markup: wishlist button,
  `.product-img` with the promo label slot, the hover add-to-cart bar
  (`.product-vars`), `.product-detail` with the bag icon, `h2.product-title` and
  the WooCommerce `.price` markup, plus the bottom add-to-cart button.
* Prices render with 2 decimals (₪49.00), like the ones the theme prints.
* Chrome (results count, loader, load-more) restyled to the store's `#ffbacc`
  primary button in assets/semantix-beautics.css.

== No add-to-cart on the cards ==

The cards carry no cart control. Clicking anywhere on a card goes to the product
page, where the theme renders the real controls against the real product data.

The reason is that /search returns only name, price, image and url — no product
type and no variations. A cart button on a search card could therefore only be
correct by accident: a variable product would be POSTed with no `variation_id`,
WooCommerce would answer with an error plus a `product_url`, and the shopper would
be bounced to the product page anyway. Linking there directly is the same
destination without the failed request.

This is also why the card no longer carries `product-type-simple`: with nothing
acting on the type, claiming one for every result was just wrong. The class has no
styling in this theme, so dropping it changes nothing visually.

Removed relative to the theme's own card: `.product-vars` (the hover cart bar),
`.btn-icon-var.trigger_add_to_cart_without_sizes` (the bag icon) and the bottom
`a.button.add_to_cart_button`. Neither removal leaves a gap — `.product-vars` is a
positioned overlay on the image, and `.product-detail` is a flex column, so the
bag icon simply stops taking a row. The wishlist button is kept; it is not a cart
control and its handler is delegated on document, so injected cards work.

If the feed ever carries product type and variations, the cart controls can come
back behind a `{{#isVariable}}` branch — the engine already supports conditional
blocks.

Use `{{productId}}` for anything the storefront acts on: it is the WooCommerce
post id. `{{id}}` is the search index's internal key (usually the Mongo _id).

== Missing images ==

Products with no image fall back to the store's WooCommerce placeholder. The
default is read from `wc_placeholder_img_src()` rather than hardcoded, so it
follows whatever placeholder the merchant has configured (currently
wp-content/uploads/woocommerce-placeholder.png).

This covers a missing `image` field, an empty string and null. A product whose
image URL is present but dead is handled too: the engine listens for image load
errors on the grid and swaps in the same placeholder, guarded so a failing
placeholder cannot loop.

Clearing the field on the settings screen restores the default rather than leaving
results with no image — WordPress only fills in defaults for missing keys, not
empty ones.

== Deliberately not cloned ==

The search API returns name, price, image and url per product — nothing else. The
following parts of the theme's card were dropped rather than faked:

* Hover image (`.hover-image`, `has_hover_image`) — needs a second image.
* Sale badge and the struck-through `<del>` price — needs a regular vs. sale
  price. With one price, every card would claim a discount that isn't real.
* `.gtm4wp_productdata` — that hidden payload feeds GA4. Emitting invented stock
  levels and categories would corrupt the merchant's analytics.

Also dropped, after checking they carry no styling in this theme: the
`product_cat-*` / `product_tag-*` taxonomy classes, `has-post-thumbnail`, `first`
and `sale` on the card root.

Cards are always marked `instock`. The theme styles `.product-item.outofstock`
(greyed image, hidden add-to-cart, hidden wishlist), but the search API returns no
stock field, so there is nothing to drive it from. This only matters if the store
turns on "show out of stock" in its Semantix config — those results would render
as in stock.

If the feed is extended with any of these fields, add them to the card template
and to the placeholder map in assets/semantix-search.js.

== Known limitation ==

The theme's filter bar (category, price range) submits its own query-string
filters. The takeover reads only `s` and sends it to the AI search, so those
filters are not applied to AI-ranked results — a filtered search returns the
unfiltered AI ranking for the same term. Either hide the filter bar on search
results, or extend the /search request with the filter values.

== Click tracking ==

On by default. Clicking any result card posts to {API Base}/product-click with the
WooCommerce product id, the query, and the visitor session id. See the generic
plugin's readme for the session model (localStorage `semantix_session_id`,
mirrored to the `semantix_sid` cookie, shared with the other Semantix surfaces).

== Cart and checkout tracking ==

The plugin loads a lightweight commerce tracker on every storefront page and
reports the full store funnel, including visitors who never searched. It covers
classic WooCommerce and Cart/Checkout Blocks: add-to-cart links, product forms,
AJAX and Store API cart requests, checkout initiation, and completed orders.
Search context is attached when present; otherwise `search_query` is null and
`attribution_source` is `sitewide`. Completed purchases are also sent server-side
from thank-you, payment and order-status hooks and deduplicated with HPOS-safe
order metadata.

== Concierge ==

When `/search` returns a `metadata.concierge` trigger, the plugin replaces the
product grid in-place with a streamed assistant conversation. It does not open a
modal or overlay. Recommended products are rendered inside the conversation,
and “לכל התוצאות” reveals the already-loaded regular grid without another API
request. “חזרה ליועצת” returns to the same conversation.

The store must have top-level `concierge: true` in its dashboard-server user
document. The search request uses modern mode so trigger metadata and pagination
can coexist in the same response.

== Changelog ==

= 1.7.1 =
* Compact concierge recommendation cards: 180px desktop columns, 140px images, and two mobile columns with 112px images. Ordinary search result cards keep their theme styling.

= 1.7.0 =
* specialLabel is now an array of keys (e.g. ["combo10","clubmember"]) instead of a boolean, so multiple distinct promo pills can render on one product. "Promo label HTML" in settings is now a repeater of (key, HTML) rows — every key a product's specialLabel array shares with a configured row has that row's HTML rendered where the theme puts .custom-label. `true` is still accepted as a legacy alias for ["default"].

= 1.6.1 =
* Fix the add-to-cart button redirecting to the homepage: {{productId}} was carrying the search feed's composite store id (e.g. "woo_product_195693") straight into data-product_id, which WooCommerce's absint() silently turns into 0. Extract the real numeric post id before it reaches any storefront-action attribute; click tracking keeps using the composite id unchanged.

= 1.6.0 =
* Render a working "הוספה לסל" add-to-cart button on every AI result card, wired to WooCommerce's own site-wide ajax_add_to_cart handler. Assumes a purchasable, simple, in-stock product, since /search doesn't report type or stock; a variable or out-of-stock product falls back to WooCommerce's own inline notice instead of adding the wrong thing.

= 1.5.0 =
* Track add-to-cart and checkout activity for every visitor, without requiring a search query.
* Add a server-side WooCommerce add-to-cart safety net for browser and Store API flows.
* Report completed orders from server-side payment and status hooks, including orders without search attribution.
* Mark events as `search` or `sitewide` attribution for full-funnel conversion reporting.

= 1.4.0 =
* Restore site-wide, search-attributed add-to-cart and checkout tracking.
* Support classic WooCommerce, Cart/Checkout Blocks, Store API batches and HPOS.
* Report completed orders server-side with persistent deduplication.

= 1.3.3 =
* Render every Concierge recommendation set with the full theme product grid,
  including the initial turn when it contains five or fewer products.

= 1.2.4 =
* Log native WooCommerce searches with results through `/log-query`.
* Track clicks on native search-result product cards through `/product-click`.
* Report rescued native zero-result searches through `/zero-search`, including the recovered product count.

= 1.2.3 =
* Disable the autocomplete dropdown while retaining the zero-results rescue and concierge.

= 1.2.2 =
* Make the concierge conversation and recommended-product layouts fully scrollable and responsive on mobile screens.

= 1.2.1 =
* Run the AI results takeover only when a WooCommerce product search has zero native results.

= 1.2.0 =
* Concierge selections above five products now render as the theme's full product grid instead of a horizontal chat rail.
* Streamed summaries stay compact above broad result sets; optional exceptional-match notes render on the relevant card.
* Handle streamed text resets so a corrected agent round never leaves duplicate draft text behind.

= 1.1.2 =
* Show only products explicitly selected by the agent's `present_products`
  step; exploratory semantic search candidates are no longer rendered.

= 1.1.1 =
* Product cards now render directly after the recommendation they support.
* Replaced theme-dependent arrow glyphs with JavaScript-built inline SVG and
  hardened the composer controls against theme overrides.

= 1.1.0 =
* Added inline Concierge with streamed responses, product recommendations and a
  reversible transition to the regular results grid.

= 1.0.0 =
* Initial merchant build: cloned Vibes product card and grid, click tracking.
