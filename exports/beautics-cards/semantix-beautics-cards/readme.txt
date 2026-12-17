=== Semantix Beautics — Store Cards ===
Stable tag: 0.1.2

Returns the store's own product card (the theme's content-product template) by product id.

GET /?wc-ajax=semantix_cards&ids=101,102,103
  {"cards":{"101":"<li class=\"product ...\">…</li>", …}, "order":[101,102], "missing":[103], "version":"0.1.2"}

GET /?wc-ajax=semantix_cards&id=101&format=html
  The card HTML (404 when the product is not published or is hidden from the catalog).

- &offset=N: cards already in the grid (load more), so first/last column classes continue.
- Up to 60 ids per request, order kept. A variation id returns its parent's card.
- Rendered in the visitor's own session (prices, sale, stock, wishlist as the store shows them).
- Never cached (DONOTCACHEPAGE, LiteSpeed no-cache, no-cache headers).
- Filter semantix_btc_card_html( $html, $product ) to adjust a card.
