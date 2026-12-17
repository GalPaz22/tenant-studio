=== Semantix Beautics — Category Control ===
Stable tag: 0.2.0

Products → סידור קטגוריות (also "סדר מוצרים" on each row of Products → Categories).

Per category:
- Pinned products first, in the order she drags them. A product from another category can be pinned too; saving adds it to the category.
- Hidden products: left out of this category page only (still on the site, in search and in other categories).
- Sold-out products last (optional).
- How the rest are sorted: site default / best sellers / newest / on sale first / price.

Applies to the category page's main product query (all pages of pagination). When the shopper picks a sort
herself (?orderby=price etc.) only "hidden" still applies. Subcategory pages keep their own settings.
Saving clears WP Rocket / LiteSpeed cache for the category and its parent categories.
Rules are stored as term meta _semantix_btcat. Deactivating the plugin returns every category to the normal order.

"Just for you" row (0.2.0):
- A swipeable row of 4–12 of the category's products above the grid, picked for the visitor from her Semantix profile:
  products she carted/bought before first (re-orders), then the categories she clicks and carts, near her usual price.
  Sessions tied to the same customer e-mail (order or signed-in account) count together, so phone and computer agree.
- Page 1 of a category only. Visitors with no history see nothing. Sold-out products never appear. At most 3 of one kind.
- On per category ("מוצגת" / "לא מוצגת" / store default) and store-wide in the screen's general settings (title, count).
- Needs: the Semantix Beautics plugin's API key, the semantix-beautics-cards plugin (the cards are the theme's own),
  and Semantix server with POST /personalize/category.
- The page HTML is the same for everyone (cache-safe); the row is filled in the browser.
- dataLayer: semantix_foryou_shown {category, product_ids}, semantix_foryou_click {category, product_id, position}.
- "View as customer": search by name / e-mail / phone (accounts + order billing on this site) and see that customer's
  row for the category. Needs the store secret from Semantix (server-to-server, never in the page).
