# Factory54 — For you (demo)

Same idea as `exports/emanuel-foryou`: a personal FOR YOU page learned from ONE browser's own behaviour on
factory54.co.il (searches, product views, card clicks, designer pages, add to cart, purchases). Stored in
localStorage only; nothing is sent anywhere. Not live on the site.

- Shopify store (Prestige theme). Catalog from the public `/products.json`: `node crawl.mjs` → `full.json`
  (17,420 products, 01.12.2026); `node crawl-gender.mjs` → `dept.json` (women / men / beauty from the department
  collections; uses curl because the store answers Node's fetch with 429).
- `node build.mjs` keeps in-stock products with an image (13,691), derives the English card name from the handle
  (the site shows English names that the feed lacks), the item noun from the Hebrew title, and writes
  `dist/foryou.js` + `extension/`.
- Install the demo: chrome://extensions → Developer mode → Load unpacked → `extension/`, then open
  `https://factory54.co.il/?f54fy=on` once (`?f54fy=off` to turn it off).
- Where it shows: a FOR YOU block under "Just Arrived" on the homepage, a black FOR YOU button bottom-left on every
  page, and the full page at `#foryou`. `?f54fy_intro=1` on the homepage shows the full-screen intro.
- Ranking: designer, department (women/men are never mixed once the visitor leans one way), item type, searches,
  price band, sale, cart; cold start = the store's BEST SELLERS in women's fashion.
- Attributes (fashion only, built in build.mjs): colour family from the Color option (`c`, 99%), material (`m`,
  ~48%: leather, suede, wool, cashmere, silk, denim…), cut (`f`, clothes only, ~28%: slim, relaxed, oversized,
  straight, wide, cropped, flare, high waist, mini/midi/maxi), style from the store's tags (`y`, ~29%: evening,
  wedding, work, street, sport, ski, vacation). Material and cut come from the product name; the description's
  first clause is used for material only when the name has none (the rest of the description is styling advice).
  Cuts are learned per item type (wide jeans say nothing about dresses); colour and material are weighted by
  rarity (suede says more than cotton or black). Card labels: "זמש בשחור, כמו שאהבת", "גזרה רחבה, כמו שאהבת"…
  Variety: each item type gets 2 places per 8 cards.
- Reset: `?f54fy=reset` or the "איפוס" button. Console: `f54fy.state()`, `f54fy.rank()`, `f54fy.profile()`.
- Local harness without the extension: `node harness.mjs` → http://localhost:4398/?f54fy=on (proxies the site and
  injects the script; the cart works through it).
- Verified 01.12 through the harness: search, designer page, card click, product view, add to cart
  (`/cart/add.js` answer names the product). Not verified: the thank-you page (purchase) — check on a real order.
