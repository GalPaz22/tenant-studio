# Emanuel — For you (demo)

Personal FOR YOU page learned from ONE browser's own behaviour on emanuel.co.il (searches, product views, card
clicks, add to cart, purchases). Stored in localStorage only; nothing is sent anywhere. Not live on the site.

- Catalog: `node crawl-list.mjs` → `catalog.json` (1,711 products, 03.12.2026) from the category pages (clothes,
  shoes, bags, accessories). Each card on a listing page carries the store's data-layer entry: name, brand, url,
  image, price / old price, stock, category ("בגדים / מעילים") and colour ("צבע: קאמל"). curl works again; the old
  browser crawl (`raw.json`, 22.11, `receive.mjs`) is stale (many of its pages are 404 now) and only a fallback.
- `node build.mjs` keeps in-stock products with an image (1,638), adds attributes and writes `dist/foryou.js` +
  `extension/`.
- Attributes: colour family from the store's colour (`c`, ~99%), material from the Hebrew name (`m`, ~39%: עור, זמש,
  צמר, קשמיר, משי, ג'ינס, סריג, סאטן, תחרה, פרווה, קורדרוי…), cut for clothes only (`f`: מחויטת, בלון, קרופ, מיני/
  מידי/מקסי, אוברסייז, ישרה, רחבה…), style (`y`: ערב, ספורטיבי, קלאסי, בייסיק, לוגו). Item type = the store's
  sub-category (מגפונים, ג'ינסים…). Cuts are learned per item type; colour and material are weighted by rarity.
  Card labels: "זמש בשחור, כמו שאהבת", "גזרה בלון, כמו שאהבת"… Variety: 2 places per item type per 8 cards, at most
  3 per brand, first 4 cards from 4 brands.
- More cards + cross-sell (06.12): the homepage block shows 8 cards (5 own picks, 2 "משלים את הלוק", 1 discovery).
  The full page: 12 picks, "משלים את הלוק" (8 items from OTHER item types that complete the liked ones: jeans →
  shirts, knits, jackets, boots, bags, belts; spread over every liked item type, coloured to go with the visitor's
  colours), "אולי יעניין אותך" (8 discoveries outside the liked brands: a brand with a similar line and price, a colour
  that goes with theirs — burgundy/grey next to black — or a material next to theirs — leather/corduroy next to
  suede; a mix of the three), then 24 more picks and an "עוד המלצות" button (+12 each).
- Install the demo: chrome://extensions → Developer mode → Load unpacked → `extension/` (reload it after a rebuild),
  then open `https://www.emanuel.co.il/?emfy=on` once (`?emfy=off` to turn it off).
- Local harness without the extension: `node harness.mjs` → http://localhost:4399/?emfy=on (proxies the site and
  injects the script).
- Reset: `?emfy=reset` or the "איפוס" button. Console: `emfy.state()`, `emfy.rank()`.
- Verified 03.12 through the harness: product views and the attribute ranking. Not yet verified: ajax add-to-cart
  and the thank-you page URL (`/checkout/onepage/success` or `/checkout/index/success`).
