// ===============================================================
// MANOVINO SEARCH & TRACKING - FIXED & HARDENED VERSION (v3.3.0)
// ===============================================================

(function () {
  'use strict';

  if (window.ManoVinoSearch) return;

  // ================= CONFIG =================
  const CONFIG = {
    API: 'https://api.semantix-ai.com',
    SEARCH_KEY: 'semantix_688736e523c0352ad78525fe_1753691812345',
    TRACKING_KEY: '16d045a947580156564aaaa46e127d8b',
    PREFIX: 'manovino_',
    // The visitor id itself never expires in localStorage. This only bounds the
    // mirrored cookie, which browsers cap at ~400 days anyway.
    COOKIE_TTL: 365 * 24 * 60 * 60 * 1000,
    // How long a captured search stays "active" for attribution. Matches the
    // 30-minute window the backend already uses to dedupe cart events, so a
    // search from last week can't get credit for an unrelated add-to-cart today.
    QUERY_WINDOW_MS: 30 * 60 * 1000,
    // manovino.co.il's own search box (#search-query, mirrored into the hidden
    // #searchFormInput it submits to /AISearch/) is a native site feature that
    // never called into this widget. We watch it directly instead of requiring
    // the site to call window.ManoVinoSearch.search().
    NATIVE_SEARCH_INPUT_SELECTOR: '#search-query',
    NATIVE_SEARCH_DEBOUNCE_MS: 400,
    // A bottle added from a search can sit in the cart for days before the
    // shopper checks out, long past QUERY_WINDOW_MS. Each add-to-cart remembers
    // its own query for this long so the checkout can still be credited to it.
    CART_ATTRIBUTION_TTL_MS: 7 * 24 * 60 * 60 * 1000,
    // manovino.co.il (getmood platform) checkout flow:
    //   /0/Checkout -> POST /CheckOutUser -> /0/Payment | /0/ApproveOrder | /0/Paypal -> /0/Thanks
    // The platform fires gtag('event', 'begin_checkout', {value, items}) on the
    // checkout page; the thank-you page is where the order is confirmed.
    CHECKOUT_SUBMIT_PATH: '/CheckOutUser',
    THANKS_PATH: '/0/Thanks',
    // A checkout snapshot older than this is not trusted to describe an order
    // that lands on the thank-you page (covers slow payment pages / 3DS).
    PENDING_ORDER_TTL_MS: 3 * 60 * 60 * 1000,
    // Waiting on /0/Thanks for a native gtag('event', 'purchase') before
    // falling back to the checkout snapshot.
    THANKS_FALLBACK_DELAY_MS: 2500
  };

  // ================= STORAGE =================
  const Storage = {
    get: k => {
      try {
        const v = localStorage.getItem(CONFIG.PREFIX + k);
        return v ? JSON.parse(v) : null;
      } catch {
        return null;
      }
    },
    set: (k, v) => {
      try {
        localStorage.setItem(CONFIG.PREFIX + k, JSON.stringify(v));
      } catch {}
    },
    remove: k => localStorage.removeItem(CONFIG.PREFIX + k)
  };

  // ================= VISITOR =================
  // Identifies a browser rather than a single sitting: the id is persisted in
  // localStorage with no expiry, so it spans visits. It is still sent on the
  // wire as session_id, because the backend and its stored events are keyed by
  // that field name.
  const Visitor = {
    get() {
      let id = Storage.get('visitor_id');

      // Adopt the id from the pre-rename { id, expiry } record so returning
      // visitors keep the id their server-side profile is stored under. The old
      // expiry is deliberately ignored — a visitor id outlives it.
      if (!id) {
        const legacy = Storage.get('session');
        if (legacy && legacy.id) id = legacy.id;
      }

      if (!id) {
        id = 'vis_' + Date.now() + '_' + Math.random().toString(36).slice(2);
      }

      Storage.set('visitor_id', id);
      this.syncCookie(id);
      return id;
    },

    // First-party cookie so the platform's server-side search call can read the
    // id from the page request and forward it as session_id. The cookie name is
    // the platform's contract — it stays semantix_sid.
    syncCookie(id) {
      try {
        document.cookie =
          'semantix_sid=' + encodeURIComponent(id) +
          '; path=/; max-age=' + Math.floor(CONFIG.COOKIE_TTL / 1000) +
          '; SameSite=Lax';
      } catch {}
    }
  };

  // ================= QUERY CONTEXT =================
  const QueryContext = {
    set(query, source) {
      if (!query || !query.trim()) return;

      // Stored as one timestamped record (not two separate un-expiring keys)
      // so resolve() can tell a live search from a stale one.
      Storage.set('active_query', { query: query.trim(), source, ts: Date.now() });
    },

    resolve() {
      const rec = Storage.get('active_query');
      if (rec && rec.query && (Date.now() - rec.ts) <= CONFIG.QUERY_WINDOW_MS) {
        return { query: rec.query, source: rec.source || 'search' };
      }

      return { query: 'direct', source: 'direct' };
    }
  };

  // ================= SEARCH =================
  const Search = {
    async run(query) {
      if (!query || !query.trim()) return null;

      const res = await fetch(CONFIG.API + '/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': CONFIG.SEARCH_KEY
        },
        body: JSON.stringify({
          query,
          context: 'wine store',
          modern: true,
          session_id: Visitor.get()
        })
      });

      if (!res.ok) return null;

      const data = await res.json();
      QueryContext.set(query, 'search');
      Storage.set('last_results', data.products || []);
      return data;
    }
  };

  // ================= CART ATTRIBUTION =================
  // product_id -> the query that was active when it was added to the cart.
  const CartAttribution = {
    load() {
      const map = Storage.get('cart_attribution') || {};
      const now = Date.now();
      for (const id of Object.keys(map)) {
        if (!map[id] || now - map[id].ts > CONFIG.CART_ATTRIBUTION_TTL_MS) delete map[id];
      }
      return map;
    },

    record(productId, ctx) {
      const map = this.load();
      if (ctx.query === 'direct') {
        // Re-adding the product without a search must not keep stale credit.
        delete map[String(productId)];
      } else {
        map[String(productId)] = { query: ctx.query, source: ctx.source, ts: Date.now() };
      }
      Storage.set('cart_attribution', map);
    },

    get(productId) {
      return this.load()[String(productId)] || null;
    },

    // The order is credited to the most recent search behind any of its
    // items; if none of them came from a search, to whatever search is
    // still active right now (or "direct").
    forProducts(products) {
      let best = null;
      for (const p of products) {
        const rec = this.get(p.product_id);
        if (rec && (!best || rec.ts > best.ts)) best = rec;
      }
      return best ? { query: best.query, source: best.source } : QueryContext.resolve();
    },

    clear() {
      Storage.remove('cart_attribution');
    }
  };

  // ================= TRACKING =================
  const Tracking = {
    async send(endpoint, payload) {
      try {
        await fetch(CONFIG.API + endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-API-Key': CONFIG.TRACKING_KEY
          },
          body: JSON.stringify(payload),
          // Checkout events fire right before the platform navigates to the
          // payment/thank-you page; without keepalive the request is cancelled.
          keepalive: true
        });
      } catch {}
    },

    click(productId, productName) {
      const ctx = QueryContext.resolve();

      this.send('/product-click', {
        product_id: String(productId),
        product_name: productName,
        search_query: ctx.query,
        search_source: ctx.source,
        session_id: Visitor.get()
      });
    },

    addToCart(productId, productName) {
      const ctx = QueryContext.resolve();
      CartAttribution.record(productId, ctx);

      this.send('/search-to-cart', {
        document: {
          product_id: String(productId),
          product_name: productName,
          search_query: ctx.query,
          search_source: ctx.source,
          session_id: Visitor.get(),
          event_type: 'add_to_cart'
        }
      });
    }
  };

  // ================= CHECKOUT =================
  // Session-level events (no single product_id) sent through /search-to-cart,
  // which stores checkout_initiated / checkout_completed in checkout_events.
  const Checkout = {
    normalizeProducts(items) {
      return (Array.isArray(items) ? items : [])
        .filter(it => it && it.item_id != null)
        .map(it => {
          const rec = CartAttribution.get(it.item_id);
          return {
            product_id: String(it.item_id),
            product_name: it.item_name || null,
            quantity: Number(it.quantity) || 1,
            price: Number(it.price) || 0,
            search_query: rec ? rec.query : null
          };
        });
    },

    valueOf(params, products) {
      const v = Number(params && params.value);
      if (v > 0) return v;
      return products.reduce((sum, p) => sum + p.price * p.quantity, 0);
    },

    initiated(params) {
      const products = this.normalizeProducts(params && params.items);
      if (!products.length) return;

      const value = this.valueOf(params, products);
      const ctx = CartAttribution.forProducts(products);
      const signature = products.map(p => p.product_id + 'x' + p.quantity).sort().join(',') + '|' + value;

      // begin_checkout fires on every load of /0/Checkout (login step, guest
      // step, validation reloads) — report one initiation per distinct cart.
      const prev = Storage.get('pending_order');
      const isRepeat = prev && prev.signature === signature &&
        (Date.now() - prev.ts) <= CONFIG.QUERY_WINDOW_MS;

      Storage.set('pending_order', {
        id: isRepeat ? prev.id : 'mv_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
        signature,
        products,
        value,
        currency: (params && params.currency) || 'ILS',
        coupon: (params && params.coupon) || null,
        search_query: ctx.query,
        search_source: ctx.source,
        submitted: isRepeat ? !!prev.submitted : false,
        ts: Date.now()
      });

      if (isRepeat) return;

      Tracking.send('/search-to-cart', {
        document: {
          event_type: 'checkout_initiated',
          session_id: Visitor.get(),
          search_query: ctx.query,
          search_source: ctx.source,
          // Deliberately not total_price/total: the optimizer sums those as
          // order revenue, and an initiated checkout is not an order.
          cart_value: value,
          currency: (params && params.currency) || 'ILS',
          products,
          product_url: location.href
        }
      });
    },

    // {email, first_name, phone} from the checkout post (urlencoded, FormData or JSON), or null. Field names are
    // matched loosely because the platform's form is not ours.
    customerFromBody(body) {
      try {
        const pairs = [];
        if (typeof body === 'string') {
          const t = body.trim();
          if (t.charAt(0) === '{') { const o = JSON.parse(t); Object.keys(o).forEach(k => pairs.push([k, o[k]])); }
          else new URLSearchParams(t).forEach((v, k) => pairs.push([k, v]));
        } else if (body && typeof body.forEach === 'function') {
          body.forEach((v, k) => pairs.push([k, v]));
        }
        const out = {};
        pairs.forEach(([k, raw]) => {
          const key = String(k), v = String(raw == null ? '' : raw).trim();
          if (!v || v.length > 120) return;
          if (!out.email && /mail/i.test(key) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) out.email = v.toLowerCase();
          else if (!out.phone && /phone|mobile|cell|tel/i.test(key) && v.replace(/\D/g, '').length >= 9) out.phone = v;
          else if (!out.first_name && /first.?name|fname|full.?name|^(user)?name$/i.test(key)) out.first_name = v.split(/\s+/)[0];
        });
        return out.email || out.phone ? out : null;
      } catch { return null; }
    },

    // The checkout form as it stands right now: {email, first_name, phone} read from its fields, or null.
    customerFromForm() {
      const pairs = [];
      document.querySelectorAll('input, textarea').forEach(el => {
        const type = (el.getAttribute('type') || '').toLowerCase();
        if (['password', 'hidden', 'checkbox', 'radio', 'submit', 'button'].indexOf(type) !== -1) return;
        const v = el.value;
        [el.getAttribute('name'), el.id, el.getAttribute('autocomplete'), el.getAttribute('placeholder'), type === 'email' ? 'email' : type === 'tel' ? 'phone' : '']
          .forEach(k => { if (k) pairs.push([k, v]); });
      });
      return this.customerFromBody({ forEach: cb => pairs.forEach(([k, v]) => cb(v, k)) });
    },

    // Who is at the checkout and what is in their cart, reported while they type, so a cart left before paying can
    // still be traced to a person. Sent again only when the details or the cart change.
    contact(customer) {
      if (!customer) return;
      const pending = Storage.get('pending_order');
      const fresh = pending && (Date.now() - pending.ts) <= CONFIG.PENDING_ORDER_TTL_MS;
      const products = fresh ? pending.products : [];
      const signature = JSON.stringify([customer, fresh ? pending.signature : '']);
      if (Storage.get('contact_sent') === signature) return;
      Storage.set('contact_sent', signature);
      Storage.set('pending_customer', customer);
      Tracking.send('/search-to-cart', {
        document: {
          event_type: 'checkout_contact',
          session_id: Visitor.get(),
          customer,
          cart_value: fresh ? pending.value : 0,
          currency: (fresh && pending.currency) || 'ILS',
          products,
          product_url: location.href
        }
      });
    },

    markSubmitted() {
      const pending = Storage.get('pending_order');
      if (!pending) return;
      pending.submitted = true;
      pending.submitted_at = Date.now();
      Storage.set('pending_order', pending);
    },

    // purchaseParams: a native gtag purchase payload, or null to fall back to
    // the snapshot taken at begin_checkout.
    completed(purchaseParams) {
      const pending = Storage.get('pending_order');
      const pendingFresh = pending && (Date.now() - pending.ts) <= CONFIG.PENDING_ORDER_TTL_MS;
      if (!purchaseParams && !pendingFresh) return;

      const urlParams = new URLSearchParams(location.search);
      const orderId = String(
        (purchaseParams && purchaseParams.transaction_id) ||
        urlParams.get('OrderID') || urlParams.get('orderId') || urlParams.get('order_id') ||
        (pendingFresh ? pending.id : '')
      ) || null;

      // The thank-you page can be reloaded, or rendered inside the payment
      // iframe and then again at the top level.
      const done = Storage.get('completed_orders') || [];
      if (!orderId || done.includes(orderId)) return;
      Storage.set('completed_orders', done.concat(orderId).slice(-20));

      const customer = Storage.get('pending_customer') || null;
      const purchaseProducts = purchaseParams ? this.normalizeProducts(purchaseParams.items) : [];
      const products = purchaseProducts.length ? purchaseProducts : (pendingFresh ? pending.products : []);
      const total = purchaseParams
        ? this.valueOf(purchaseParams, products)
        : pending.value;
      const ctx = pendingFresh
        ? { query: pending.search_query, source: pending.search_source }
        : CartAttribution.forProducts(products);

      Tracking.send('/search-to-cart', {
        document: {
          event_type: 'checkout_completed',
          session_id: Visitor.get(),
          search_query: ctx.query,
          search_source: ctx.source,
          order_id: orderId,
          total_price: total,
          total,
          currency: (purchaseParams && purchaseParams.currency) || (pendingFresh && pending.currency) || 'ILS',
          products,
          order_submitted: !!(pendingFresh && pending.submitted),
          completion_source: purchaseParams ? 'gtag_purchase' : 'thanks_page',
          // The customer who placed it, for the store's own profiles page (never shown to shoppers).
          ...(customer ? { customer } : {})
        }
      });

      Storage.remove('pending_order');
      Storage.remove('pending_customer');
      CartAttribution.clear();
    }
  };

  // ================= ECOMMERCE EVENT BRIDGE =================
  // The platform reports checkout steps through gtag(), which pushes an
  // Arguments object ['event', name, params] onto window.dataLayer. Reading
  // them there avoids depending on checkout-page markup.
  function bindEcommerceEvents() {
    const dl = (window.dataLayer = window.dataLayer || []);
    const seen = new WeakSet();

    function handle(entry) {
      if (!entry || typeof entry !== 'object' || seen.has(entry)) return;
      seen.add(entry);

      let name = null;
      let params = null;
      if (entry[0] === 'event' && typeof entry[1] === 'string') {
        name = entry[1];
        params = entry[2] || {};
      } else if (typeof entry.event === 'string' && entry.ecommerce) {
        // GTM-style push: { event, ecommerce: { value, items, transaction_id } }
        name = entry.event;
        params = entry.ecommerce;
      }

      try {
        if (name === 'begin_checkout') Checkout.initiated(params);
        else if (name === 'purchase') Checkout.completed(params);
      } catch {}
    }

    dl.forEach(handle);

    // GTM replaces dataLayer.push with its own wrapper that chains to the
    // previous one, so wrapping before or after it both keep GTM working.
    const originalPush = dl.push;
    dl.push = function () {
      const result = originalPush.apply(this, arguments);
      for (let i = 0; i < arguments.length; i++) handle(arguments[i]);
      return result;
    };
  }

  // ================= CHECKOUT CONTACT CAPTURE =================
  function bindCheckoutContact() {
    if (location.pathname.toLowerCase().indexOf('/checkout') === -1) return;
    let timer = null;
    const flush = () => {
      clearTimeout(timer);
      try { Checkout.contact(Checkout.customerFromForm()); } catch {}
    };
    const later = () => { clearTimeout(timer); timer = setTimeout(flush, 600); };
    document.addEventListener('change', later, true);
    document.addEventListener('blur', later, true);
    window.addEventListener('pagehide', flush);
    // The cart snapshot arrives with begin_checkout, usually after the fields exist (autofill): check again.
    setTimeout(flush, 2500);
  }

  // ================= CHECKOUT SUBMIT & THANK-YOU =================
  function bindCheckoutFlow() {
    // The checkout form is posted with jQuery ($.post -> XHR) to /CheckOutUser.
    // Any of these replies means the order was accepted and the shopper is
    // being sent on to payment / confirmation.
    const ACCEPTED = ['goToIframe', 'goToApproveOrder', 'goToPaypal', 'thanks'];
    const proto = XMLHttpRequest.prototype;
    const origOpen = proto.open;
    const origSend = proto.send;

    proto.open = function (method, url) {
      this.__mvUrl = String(url || '');
      return origOpen.apply(this, arguments);
    };
    proto.send = function (body) {
      if (this.__mvUrl && this.__mvUrl.indexOf(CONFIG.CHECKOUT_SUBMIT_PATH) !== -1) {
        // Who is ordering: the details typed into the checkout form travel in this post.
        const customer = Checkout.customerFromBody(body);
        Checkout.contact(customer);
        this.addEventListener('load', () => {
          try {
            const reply = String(this.responseText || '').trim().replace(/^"|"$/g, '');
            if (ACCEPTED.includes(reply)) {
              Checkout.markSubmitted();
              if (customer) Storage.set('pending_customer', customer);
            }
          } catch {}
        });
      }
      return origSend.apply(this, arguments);
    };

    if (location.pathname.toLowerCase().indexOf(CONFIG.THANKS_PATH.toLowerCase()) === 0) {
      // Give a native gtag purchase event (richer: real total, transaction id)
      // the chance to arrive first; completed() dedupes whichever comes second.
      const fallback = () => setTimeout(() => {
        try { Checkout.completed(null); } catch {}
      }, CONFIG.THANKS_FALLBACK_DELAY_MS);
      document.readyState === 'complete' ? fallback() : window.addEventListener('load', fallback);
    }
  }

  // ================= URL QUERY BOOTSTRAP =================
  function loadQueryFromURL() {
    const params = new URLSearchParams(location.search);
    const q =
      params.get('q') ||
      params.get('s') ||
      params.get('search') ||
      params.get('query');

    if (q) {
      QueryContext.set(q, 'url');
    }
  }

  // ================= NATIVE SEARCH BOOTSTRAP =================
  // manovino.co.il's search icon opens its own autocomplete (native /AISearch
  // endpoint) that this widget has no hook into. Watching the input directly —
  // rather than the site calling window.ManoVinoSearch.search() — means real
  // shopper searches actually populate QueryContext instead of resolve()
  // always falling back to "direct".
  function bindNativeSearchInput() {
    let debounceTimer = null;

    function attach(el) {
      if (!el || el.dataset.manoVinoBound) return;
      el.dataset.manoVinoBound = '1';

      el.addEventListener('input', () => {
        const value = el.value;
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          if (value && value.trim().length >= 2) {
            QueryContext.set(value, 'search');
          }
        }, CONFIG.NATIVE_SEARCH_DEBOUNCE_MS);
      });
    }

    attach(document.querySelector(CONFIG.NATIVE_SEARCH_INPUT_SELECTOR));

    // The search box is injected/re-rendered when the search icon is opened,
    // so it usually doesn't exist yet at init() time — watch for it to appear.
    new MutationObserver(() => {
      attach(document.querySelector(CONFIG.NATIVE_SEARCH_INPUT_SELECTOR));
    }).observe(document.body, { childList: true, subtree: true });
  }

  // ================= PRODUCT RESOLUTION =================
  // Listing/search-result grids wrap each card in .catalogItemBox, but the
  // single product page (where the real "search -> open product -> add to
  // cart" flow actually ends) renders #addToCartBtn under a plain
  // .itemContent[item-id] block with no .catalogItemBox around it at all.
  // Without this fallback chain, that page's add-to-cart button never
  // resolved a product and Tracking.addToCart() silently never ran.
  function resolveProductFromElement(el) {
    const box = el.closest('.catalogItemBox');
    if (box) {
      const id = box.getAttribute('item-id');
      const name = box.querySelector('.itemTitle')?.textContent?.trim();
      if (id && name) return { id, name };
    }

    const detail = el.closest('.itemContent[item-id]');
    if (detail) {
      const id = detail.getAttribute('item-id');
      const name =
        document.getElementById('CatalogItemView')?.querySelector('h1')?.textContent?.trim() ||
        document.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim();
      if (id && name) return { id, name };
    }

    // Last resort for any other layout using the same #addToCartBtn id.
    const urlId = new URLSearchParams(location.search).get('ItemID');
    const ogName = document.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim();
    if (urlId && ogName) return { id: urlId, name: ogName };

    return null;
  }

  // ================= EVENTS =================
  function bindEvents() {
    document.addEventListener(
      'click',
      e => {
        const item = e.target.closest('.catalogItemBox');
        if (!item) return;

        const id = item.getAttribute('item-id');
        const name = item.querySelector('.itemTitle')?.textContent?.trim();
        if (id && name) Tracking.click(id, name);
      },
      true
    );

    document.addEventListener(
      'click',
      e => {
        const btn = e.target.closest('#addToCartBtn');
        if (!btn) return;

        const info = resolveProductFromElement(btn);
        if (info) Tracking.addToCart(info.id, info.name);
      },
      true
    );
  }

  // ================= INIT =================
  function init() {
    Visitor.get();
    loadQueryFromURL();
    bindNativeSearchInput();
    bindEvents();
    bindEcommerceEvents();
    bindCheckoutFlow();
    bindCheckoutContact();

    console.log('✅ ManoVino v3.3.0 loaded');
    console.log('🔍 Query context:', QueryContext.resolve());
  }

  document.readyState === 'loading'
    ? document.addEventListener('DOMContentLoaded', init)
    : init();

  // ================= API =================
  window.ManoVinoSearch = {
    search: q => Search.run(q),
    getQueryContext: () => QueryContext.resolve(),
    clear: () => localStorage.clear()
  };
})();

// The concierge panel (separate bundle) loads on the search results page only. Who sees it is the server's switch
// (users.conciergeRollout); everyone else gets {open:false} and nothing is drawn.
(function () {
  try {
    if (!/^\/aisearch/i.test(location.pathname) || document.querySelector('script[data-semantix-concierge]')) return;
    const s = document.createElement('script');
    s.async = true;
    s.setAttribute('data-semantix-concierge', '1');
    s.src = 'https://rough-lab-9118.galpaz2210.workers.dev/semantix-manovino.js';
    document.head.appendChild(s);
  } catch (e) {}
})();

// The sale popup (separate bundle, every page except cart/checkout). Shown only to the visitors listed here while it is
// being tested; to open it to everyone, set FORYOU_ALL to true. A browser can adopt a listed id with ?semantix_vid=vis_… once.
(function () {
  try {
    const FORYOU_VISITORS = ['vis_1791097501952_t96wm8l1x', 'vis_1795001362618_qa4'];
    const FORYOU_ALL = false;
    const q = (location.search.match(/[?&]semantix_vid=(vis_[\w-]{4,80})/) || [])[1];
    let id = q || null;
    if (q) { try { localStorage.setItem('manovino_visitor_id', JSON.stringify(q)); } catch (e) {} }
    if (!id) { try { id = JSON.parse(localStorage.getItem('manovino_visitor_id') || 'null'); } catch (e) {} }
    if (!id || typeof id !== 'string') { try { id = localStorage.getItem('manovino_visitor_id'); } catch (e) {} }
    if (!(FORYOU_ALL || FORYOU_VISITORS.indexOf(id) >= 0) || document.querySelector('script[data-semantix-foryou]')) return;
    const s = document.createElement('script');
    s.async = true;
    s.setAttribute('data-semantix-foryou', '1');
    s.src = 'https://rough-lab-9118.galpaz2210.workers.dev/semantix-manovino-foryou.js';
    document.head.appendChild(s);
  } catch (e) {}
})();

// Bottle scan (pilot, separate bundle): a camera button beside the search icon, on phones only. Loaded only in a browser that opened
// the site with ?semantix_scan=1 (kept in localStorage; ?semantix_scan=0 turns it off). Everyone else loads nothing.
(function () {
  try {
    const m = location.search.match(/[?&]semantix_scan=([01])/);
    if (m) { try { if (m[1] === '1') localStorage.setItem('semantix_scan', '1'); else localStorage.removeItem('semantix_scan'); } catch (e) {} }
    let on = false;
    try { on = localStorage.getItem('semantix_scan') === '1'; } catch (e) {}
    // Phones only: the browser says it is one, or a touch-only screen no wider than a small tablet.
    let phone = false;
    try { phone = /iPhone|iPod|Android.+Mobile|Mobi/i.test(navigator.userAgent) || (matchMedia('(hover: none) and (pointer: coarse)').matches && Math.min(screen.width, screen.height) <= 600); } catch (e) {}
    if (!phone) return;
    if (!on || document.querySelector('script[data-semantix-scan]')) return;
    const s = document.createElement('script');
    s.async = true;
    s.setAttribute('data-semantix-scan', '1');
    s.src = 'https://rough-lab-9118.galpaz2210.workers.dev/semantix-manovino-scan.js';
    document.head.appendChild(s);
  } catch (e) {}
})();
