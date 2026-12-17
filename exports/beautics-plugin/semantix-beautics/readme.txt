=== Semantix Search — Beautics ===
Contributors: semantix
Tags: woocommerce, search, autocomplete, ai
Requires at least: 5.0
Tested up to: 6.6
Stable tag: 1.20.0
License: GPLv2 or later

AI autocomplete under the header search field (in place of the theme's own suggestions), zero-results rescue and an inline AI concierge, preconfigured for beautics-shop.co.il.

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

= 1.20.0 =
* Page views for the customer journey: one small beacon per page (semantix-profile.js → /profile/beacon) with the page type, product or category (from WordPress), active time, scroll depth and meaningful clicks (add to cart, wishlist, WhatsApp, filters, product links), under the same vis-… id as the search, cart and order events. Settings → Tracking → Page views (on by default; optional Google Consent Mode gate, off by default).

= 1.19.0 =
* Abandoned cart, for Semantix messaging: while the shopper fills in the checkout, `checkout_contact` (e-mail, phone, first name, the cart with variation ids) is sent server-side once per change. Classic checkout via update_order_review, block checkout via the Store API customer update.
* Optional marketing checkbox at the checkout (Settings → Tracking, off by default while Flashy shows its own). Unticked by default; when ticked, its words and time ride on `checkout_contact` and on the completed order as `marketing_consent`.
* Message links: `?smx_cart=196125x1,501x2` puts back what is missing from the cart (variations included) and opens the checkout, keeping utm_* and smx_m.

= 1.18.0 =
* Order source and buyer city: completed orders carry `attribution` from WooCommerce Order Attribution (source type, utm source/medium/campaign/content/term, device, pages and visits, landing page and referrer cut to path + utm, ad click ids by name only, never their values) and `buyer_location` (billing/shipping city and country). Nothing new runs in the browser.
* Backfill: an hourly sweep sends orders of the last 90 days once each as event `order_attribution` (event_id attr-<order>), 60 per run, newest first, never past 20 s (cursor option semantix_bt_attr_backfill_cursor, -1 when done). It also catches recent orders that were never reported as paid.

= 1.17.0 =
* No more flash of the theme's own results: on a search page Semantix takes over, the products area is hidden from the first paint (CSS from <head>, shown again after 8 s if anything fails, never hidden without JavaScript) and the /search request starts in <head> in parallel with the page load. The results area is taken over as soon as the plugin script runs instead of after DOMContentLoaded.

= 1.16.1 =
* Built-in card (used when the store's own card is not available): the theme's mobile shopping-bag add-to-cart button, as on the store's own cards. On phones the card had no add-to-cart, because the other button only shows from tablet width.

= 1.16.0 =
* Store's own cards: search results and concierge recommendations are rendered by the store itself (theme content-product template) through one ajax request with the product ids (plugin semantix-beautics-cards, /?wc-ajax=semantix_cards). Labels, prices, stock and wishlist come live from the store. A product the store does not return, or a failed or slow (3 s) request, falls back to the template card. Without semantix-beautics-cards active nothing changes.

= 1.15.0 =
* Customer profiles: a signed-in shopper's email, first name and phone are linked to their browser session (server-side, once per session), and completed orders carry the billing details, so searches and concierge conversations show who the customer was.

= 1.14.0 =
* Google Tag Manager: the cart, checkout and purchase events say which engine ran the shopper's last search and whether the product itself came from Semantix. New fields: search_engine ("semantix", "native", "unknown" or null with no search) on semantix_add_to_cart / semantix_checkout / semantix_purchase and semantix_product_click; semantix_attributed (true when the product was opened from Semantix results or a Semantix autocomplete suggestion); on semantix_purchase also attributed_item_ids and per-item from_semantix. The events still fire on every add and order, so the site-wide baseline stays available; filter on semantix_attributed = true for what Semantix drove. Uses two cookies, semantix_engine and semantix_attr_ids (30 days).

= 1.13.0 =
* The concierge opens beside the results instead of in their place: a panel slides in from the right edge (a bottom sheet on phones), and the results grid stays on the page as it is. Its recommendations are the store's own cards, two to a row.
* A close button (✕, or Escape) hides it; a "✦ היועצת שלך" button at the bottom left brings it back. The store's WhatsApp chat keeps the bottom right. A shopper who closed it is not interrupted again in that tab: a later concierge moment waits behind that button until she opens it.

= 1.12.0 =
* Google Tag Manager: every event the plugin reports is also pushed to window.dataLayer, as { event: "semantix_<name>", semantix: { … } } (a { semantix: null } push before each one clears the previous event's fields). Events: semantix_search (search_type "semantix" or "native", results_count, zero_results), semantix_zero_search, semantix_product_click (source ai_search / native_search / autocomplete), semantix_concierge_message (role, conversation_id, products_count — never the message text), semantix_add_to_cart (only adds WooCommerce confirmed: the add hook leaves them in a 10-minute semantix_bt_dl cookie that the page pushes after the add response or on the next page), semantix_checkout and semantix_purchase (order-received page, once per order, with order_id, order_total, currency, paid and items). product_id is the WooCommerce id; search_query and session_id ride on every event. Filter for the purchase fields: semantix_bt_datalayer_purchase.

= 1.11.0 =
* Store labels on result and concierge cards: the theme's bundle / VIP strips ("2 ב100 ש\"ח", "10 ב299 ש\"ח", "1+1", "779 ש״ח לחברי vip") are drawn in its own .custom-label markup, before the sale badge as on the shop grid. The text comes from the search API (each result's merchant `badges`), which Tenant Studio fills by scanning the store's listing pages, so a renamed or new label reaches the cards with the next scan and no plugin update. New card placeholder {{storeLabels}} (and {{#storeLabels}}…{{/storeLabels}}); a saved template without it still gets the labels. Markup filter: semantix_bt_store_label_template.
* Replaces the unreleased 1.10.0, which rendered the theme's card per result through a REST endpoint.

= 1.9.0 =
* Out of stock: a result or concierge card whose product the search index marks "outofstock" shows the theme's sold-out pill ("אזל מהמלאי", in place of the sale badge), gets the theme's .outofstock card class, and offers "קרא עוד" (the product page) instead of add-to-cart. "Out of stock badge text" in settings; blank hides the pill. New card placeholders {{stockBadge}} and {{#outOfStock}}…{{/outOfStock}}; a saved template without {{stockBadge}} still gets the pill.

= 1.8.2 =
* Sale cards no longer print the "המחיר המקורי היה: / המחיר הנוכחי הוא:" texts — the theme does not hide them, so they showed on the card. The struck-through and sale prices are read by screen readers directly.

= 1.8.1 =
* Result and concierge cards show the sale badge only. The built-in card no longer prints the promo pill ({{specialLabel}}, e.g. "10 ב399 ש״ח"); a custom card template can still include it.

= 1.8.0 =
* Autocomplete is back on: Semantix product suggestions open under the header search field as the shopper types, and clicking one opens its product page. The Vibes theme's own suggestion panel (.header-search-drop, filled by matat_autocomplete_search) is silenced and hidden while the dropdown is enabled; unticking "Dropdown enabled" in settings brings it back. Enter still submits the theme's own search form.
* Sales: a product whose regular price is above its current price shows the theme's "מבצע" badge and the regular price struck through next to the sale price — on result cards, concierge cards and suggestions. New card placeholders {{saleBadge}}, {{salePrice}} and {{#onSale}}…{{/onSale}}; a card template saved before this version gets the badge and the struck-through price added automatically. "Sale badge text" in settings; blank hides the badge.
* Suggestions request /autocomplete?query=…&prices=1, which returns each product's regular price and store id. Until the search server answers that parameter, suggestions show the current price only (no badge), and a suggestion click is reported under the product URL.
* Suggestion clicks are reported to /product-click with the same vis-* visitor id as the results page, and the typed query is kept for add-to-cart attribution.
* Prices print with a thousands separator (₪1,290.00), as the theme does.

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
