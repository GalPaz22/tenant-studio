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

  // ================= TRAFFIC SOURCE =================
  // Where the visitor came from (campaign link, Instagram, ChatGPT, Google...), read on landing and sent with every
  // checkout, so each order carries its source. Field names follow WooCommerce order attribution (source_type,
  // utm_source, utm_medium, utm_campaign, landing_page, device_type), which the store brain already reads.
  // Kept: the first touch ever seen in this browser, and the last non-direct touch (30 days; a direct visit
  // does not erase it, like Woo/sourcebuster). Internal pages and the payment round trip never count as a touch.
  const Source = {
    LAST_TTL_MS: 30 * 24 * 60 * 60 * 1000,
    SKIP_PATH: /^\/0\/(checkout|payment|approveorder|paypal|thanks)/i,
    PAYMENT_HOST: /(paypal|tranzila|creditguard|cardcom|meshulam|grow\.|payplus|pelecard|isracard|yaad|hyp\.co|zcredit|icredit|bitpay|bit\.co|getmood)/i,
    // Order matters: e-mail and AI before search (mail.google.com, gemini.google.com are google hosts).
    HOSTS: [
      ['email', 'email', /^(mail\.google\.com|outlook\.(live|office|office365)\.com|mail\.yahoo\.com|webmail\.|mail\.walla\.co\.il|mail\.)/],
      ['ai', 'chatgpt', /(^|\.)(chatgpt\.com|openai\.com)$/],
      ['ai', 'perplexity', /(^|\.)perplexity\.ai$/],
      ['ai', 'gemini', /^(gemini|bard)\.google\.com$/],
      ['ai', 'copilot', /^copilot\.(microsoft|cloud\.microsoft)\.com$|^copilot\.microsoft\.com$/],
      ['ai', 'claude', /(^|\.)claude\.ai$/],
      ['ai', 'deepseek', /(^|\.)deepseek\.com$/],
      ['ai', 'grok', /(^|\.)(grok\.com|x\.ai)$/],
      ['ai', 'meta_ai', /(^|\.)meta\.ai$/],
      ['social', 'instagram', /(^|\.)instagram\.com$/],
      ['social', 'facebook', /(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/],
      ['social', 'tiktok', /(^|\.)tiktok\.com$/],
      ['social', 'x', /(^|\.)(t\.co|x\.com|twitter\.com)$/],
      ['social', 'youtube', /(^|\.)(youtube\.com|youtu\.be)$/],
      ['social', 'linkedin', /(^|\.)(linkedin\.com|lnkd\.in)$/],
      ['social', 'pinterest', /(^|\.)pinterest\./],
      ['social', 'whatsapp', /(^|\.)(whatsapp\.com|wa\.me)$/],
      ['social', 'telegram', /(^|\.)(t\.me|telegram\.org)$/],
      ['social', 'reddit', /(^|\.)reddit\.com$/],
      ['organic', 'google', /(^|\.)google\.[a-z.]+$/],
      ['organic', 'bing', /(^|\.)bing\.com$/],
      ['organic', 'yahoo', /(^|\.)yahoo\.[a-z.]+$/],
      ['organic', 'duckduckgo', /(^|\.)duckduckgo\.com$/],
      ['organic', 'yandex', /(^|\.)yandex\.[a-z.]+$/],
      ['organic', 'ecosia', /(^|\.)ecosia\.org$/],
      ['organic', 'baidu', /(^|\.)baidu\.com$/]
    ],
    // utm_source spellings that mean the same place (ChatGPT tags its links utm_source=chatgpt.com).
    ALIASES: {
      'chatgpt.com': 'chatgpt', 'chat.openai.com': 'chatgpt', openai: 'chatgpt', 'perplexity.ai': 'perplexity',
      'gemini.google.com': 'gemini', 'copilot.microsoft.com': 'copilot', 'claude.ai': 'claude',
      ig: 'instagram', 'instagram.com': 'instagram', 'l.instagram.com': 'instagram',
      fb: 'facebook', 'facebook.com': 'facebook', 'm.facebook.com': 'facebook', 'l.facebook.com': 'facebook',
      'tiktok.com': 'tiktok', 'google.com': 'google', 'youtube.com': 'youtube', 'wa': 'whatsapp'
    },

    clip(v, n) { return v == null || v === '' ? null : String(v).slice(0, n || 150); },

    deviceType() {
      const ua = navigator.userAgent || '';
      if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'Tablet';
      return /Mobi|iPhone|iPod|Android/i.test(ua) ? 'Mobile' : 'Desktop';
    },

    // The in-app browsers of Instagram / Facebook / TikTok often send no referrer; their user agent still says so.
    inApp() {
      const ua = navigator.userAgent || '';
      if (/Instagram/i.test(ua)) return 'instagram';
      if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)) return 'facebook';
      if (/TikTok|musical_ly|Bytedance/i.test(ua)) return 'tiktok';
      return null;
    },

    byHost(host) {
      for (let i = 0; i < this.HOSTS.length; i++) if (this.HOSTS[i][2].test(host)) return { group: this.HOSTS[i][0], name: this.HOSTS[i][1] };
      return null;
    },

    groupOf(source) {
      for (let i = 0; i < this.HOSTS.length; i++) if (this.HOSTS[i][1] === source) return this.HOSTS[i][0];
      return null;
    },

    // A touch for this page load, or null when the page is internal navigation / the payment round trip.
    detect() {
      if (this.SKIP_PATH.test(location.pathname)) return null;
      const p = new URLSearchParams(location.search);
      let refHost = null;
      try { if (document.referrer) refHost = new URL(document.referrer).hostname.toLowerCase(); } catch (e) {}
      const self = location.hostname.replace(/^www\./, '');
      // Coming from the store's own pages or back from a payment page is not a new visit.
      if (refHost && (refHost.replace(/^www\./, '') === self || refHost.endsWith('.' + self) || this.PAYMENT_HOST.test(refHost))) return null;

      const click = p.get('gclid') ? 'gclid' : p.get('gbraid') ? 'gbraid' : p.get('wbraid') ? 'wbraid' : p.get('fbclid') ? 'fbclid'
        : p.get('ttclid') ? 'ttclid' : p.get('msclkid') ? 'msclkid' : p.get('igshid') ? 'igshid' : null;
      const hostHit = refHost ? this.byHost(refHost) : null;
      const app = this.inApp();
      const rawSource = (p.get('utm_source') || '').trim().toLowerCase();
      const touch = {
        source_type: null, utm_source: null, utm_medium: this.clip((p.get('utm_medium') || '').trim().toLowerCase(), 80),
        utm_campaign: this.clip(p.get('utm_campaign')), utm_content: this.clip(p.get('utm_content')), utm_term: this.clip(p.get('utm_term')),
        utm_id: this.clip(p.get('utm_id'), 60), click_id: click, referrer: refHost, in_app: app, channel: null,
        landing_page: this.clip(location.origin + location.pathname, 300), device_type: this.deviceType(), ts: Date.now()
      };

      if (rawSource || click) {
        touch.source_type = 'utm';
        let src = rawSource ? (this.ALIASES[rawSource] || rawSource) : null;
        if (!src) {
          src = click === 'gclid' || click === 'gbraid' || click === 'wbraid' ? 'google'
            : click === 'ttclid' ? 'tiktok' : click === 'msclkid' ? 'bing'
            : click === 'igshid' ? 'instagram'
            : (hostHit && hostHit.group === 'social' ? hostHit.name : app || 'facebook');
        }
        touch.utm_source = this.clip(src, 80);
        if (rawSource && touch.utm_source !== rawSource) touch.utm_source_raw = this.clip(rawSource, 80);
        if (!touch.utm_medium) touch.utm_medium = /^(gclid|gbraid|wbraid|msclkid|ttclid)$/.test(click || '') ? 'cpc' : (this.groupOf(src) || 'referral');
        const m = touch.utm_medium || '';
        const g = this.groupOf(src);
        touch.channel = /cpc|ppc|paid|ads?$|cpm|sponsored/.test(m) || /^(gclid|gbraid|wbraid|msclkid|ttclid)$/.test(click || '')
          ? (g === 'social' || /social|meta/.test(m) ? 'paid_social' : 'paid_search')
          : /e-?mail|newsletter|sms|flashy|whatsapp_msg/.test(m + ' ' + src) ? 'messaging' : g === 'ai' || m === 'ai' ? 'ai'
          : g === 'social' || /social/.test(m) ? 'social' : g === 'organic' ? 'organic_search' : 'campaign';
        return touch;
      }
      if (hostHit) {
        touch.source_type = hostHit.group === 'organic' ? 'organic' : 'referral';
        touch.utm_source = hostHit.name;
        touch.utm_medium = hostHit.group === 'organic' ? 'organic' : hostHit.group;
        touch.channel = hostHit.group === 'organic' ? 'organic_search' : hostHit.group === 'email' ? 'messaging' : hostHit.group;
        return touch;
      }
      if (refHost) {
        touch.source_type = 'referral'; touch.utm_source = this.clip(refHost.replace(/^(www|m|l|lm)\./, ''), 80);
        touch.utm_medium = 'referral'; touch.channel = 'referral';
        return touch;
      }
      if (app) {
        touch.source_type = 'referral'; touch.utm_source = app; touch.utm_medium = 'social'; touch.channel = 'social';
        return touch;
      }
      // No referrer: typed in, a bookmark, or an app that strips it.
      touch.source_type = 'typein'; touch.utm_source = '(direct)'; touch.utm_medium = '(none)'; touch.channel = 'direct';
      return touch;
    },

    key(t) { return [t.source_type, t.utm_source, t.utm_medium, t.utm_campaign, t.utm_content].join('|'); },

    // Runs once per page load. Sends one traffic_source event per new non-direct touch (visits by source).
    record() {
      try {
        const t = this.detect();
        if (!t) return;
        if (!Storage.get('first_touch')) Storage.set('first_touch', t);
        if (t.source_type === 'typein') {
          // A direct visit is only remembered when nothing better is on file.
          const last = Storage.get('last_touch');
          if (!last || Date.now() - last.ts > this.LAST_TTL_MS) Storage.set('last_touch', t);
          return;
        }
        const last = Storage.get('last_touch');
        const same = last && this.key(last) === this.key(t) && Date.now() - last.ts < 30 * 60 * 1000;
        if (same) return;
        Storage.set('last_touch', t);
        this.isNew = true;
        const path = (Storage.get('touch_path') || []).concat({ s: t.utm_source, m: t.utm_medium, c: t.utm_campaign, ch: t.channel, ts: t.ts }).slice(-6);
        Storage.set('touch_path', path);
        Tracking.send('/search-to-cart', {
          document: { event_type: 'traffic_source', session_id: Visitor.get(), attribution: t, product_url: location.href.slice(0, 500) }
        });
      } catch (e) {}
    },

    // What goes on checkout_initiated / checkout_completed.
    forOrder() {
      const last = Storage.get('last_touch');
      const first = Storage.get('first_touch');
      const fresh = last && Date.now() - last.ts <= this.LAST_TTL_MS ? last : null;
      const out = {};
      if (fresh) {
        const a = Object.assign({}, fresh);
        a.touch_at = new Date(fresh.ts).toISOString(); delete a.ts;
        a.device_type = this.deviceType();
        out.attribution = a;
      } else {
        out.attribution = { source_type: 'typein', utm_source: '(direct)', utm_medium: '(none)', channel: 'direct', device_type: this.deviceType() };
      }
      if (first) { const f = Object.assign({}, first); f.touch_at = new Date(first.ts).toISOString(); delete f.ts; out.first_touch = f; }
      const path = Storage.get('touch_path');
      if (path && path.length) out.touch_path = path.map(x => ({ source: x.s, medium: x.m, campaign: x.c, channel: x.ch, at: new Date(x.ts).toISOString() }));
      return out;
    }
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
          product_url: location.href,
          ...Source.forOrder()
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
          // Where the buyer came from (campaign / Instagram / ChatGPT / Google...), see Source.
          ...Source.forOrder(),
          // The e-mail / SMS the shopper came back from (messaging cart link), for the recovered-orders report.
          ...((function () { const m = Storage.get('message'); return m && Date.now() - m.ts <= 7 * 864e5 ? { message_id: m.id } : {}; })()),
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

  // ================= PAGE VIEWS =================
  // One small beacon per page view, sent when the page is left (and again if the tab comes back and is left once more,
  // adding time to the same view). It feeds the visitor's browsing profile (POST /profile/beacon, visitor_profiles):
  // page type, the product or category seen, time on page, scroll depth and a few kinds of clicks. This is what lets the
  // customer journey show the pages between the tracked steps (search, click, cart, checkout, order).
  const PageViews = {
    VISIT_GAP_MS: 30 * 60 * 1000,
    pv: null, sent: false, visibleSince: 0, activeMs: 0, scroll: 0, clicks: [], visit: null, page: null,

    isBot() {
      const ua = navigator.userAgent || '';
      return !!navigator.webdriver || /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|pingdom|monitor/i.test(ua);
    },

    productFromLd() {
      const nodes = document.querySelectorAll('script[type="application/ld+json"]');
      for (let i = 0; i < nodes.length; i++) {
        try {
          const data = JSON.parse(nodes[i].textContent || 'null');
          const list = Array.isArray(data) ? data : data && data['@graph'] ? data['@graph'] : [data];
          for (let j = 0; j < list.length; j++) {
            const d = list[j];
            if (!d || d['@type'] !== 'Product') continue;
            const offer = Array.isArray(d.offers) ? d.offers[0] : d.offers || {};
            return { name: d.name || '', price: Number(offer.price) || null, sku: d.sku ? String(d.sku) : '', in_stock: offer.availability ? /InStock/i.test(offer.availability) : null };
          }
        } catch (e) {}
      }
      return null;
    },

    // getmood pages: home (body.home-page), product (?ItemID= / body.CatalogItemPage), category (body.catalog-page),
    // search (/AISearch), cart and checkout steps under /0/.
    describe() {
      const path = location.pathname;
      const low = path.toLowerCase();
      const body = document.body ? document.body.className || '' : '';
      const params = new URLSearchParams(location.search);
      const itemId = params.get('ItemID') || params.get('itemid');
      const title = (document.title || '').split('|')[0].trim();
      const page = { type: 'page', path: (path + (itemId ? '?ItemID=' + itemId : '')).slice(0, 160), title: title.slice(0, 120) };
      if (low === '/' || /\bhome-page\b/.test(body)) page.type = 'home';
      else if (/^\/aisearch/.test(low)) { page.type = 'search'; page.query = (params.get('q') || '').slice(0, 100); }
      else if (/^\/0\/(cart|basket)/.test(low)) page.type = 'cart';
      else if (/^\/0\/(checkout|payment|approveorder|paypal)/.test(low)) page.type = 'checkout';
      else if (/^\/0\/thanks/.test(low)) page.type = 'thankyou';
      else if (/^\/0\/(register|login|myaccount|account|orders|profile)/.test(low)) page.type = 'account';
      else if (itemId || /\bCatalogItemPage\b/.test(body)) {
        page.type = 'product';
        const ld = this.productFromLd() || {};
        if (itemId && /^\d{1,12}$/.test(itemId)) page.product = { id: itemId, name: (ld.name || title).slice(0, 120), price: ld.price, sku: ld.sku || '', in_stock: ld.in_stock };
      } else if (/\bcatalog-page\b/.test(body) || /^\/shop(\/|$)/.test(low)) page.type = 'category';
      // The category path of a catalog or product page: /shop/wines/israel → wines, wines/israel.
      const segs = low.replace(/^\/shop\/?/, '').split('/').filter(Boolean);
      if (/^\/shop\//.test(low) && segs.length) {
        const heading = document.querySelector('h1');
        page.categories = segs.slice(0, 4).map((s, i) => ({ slug: segs.slice(0, i + 1).join('/').replace(/[^a-z0-9/_-]/g, '').slice(0, 60), name: i === segs.length - 1 && page.type === 'category' && heading ? heading.textContent.trim().slice(0, 60) : s }));
      }
      return page;
    },

    // A visit starts after 30 minutes without a page, or when a new traffic source arrived on this page.
    visitFor(newTouch) {
      const now = Date.now();
      const v = Storage.get('visit');
      if (v && !newTouch && now - v.last < this.VISIT_GAP_MS) { v.last = now; Storage.set('visit', v); return null; }
      const t = Storage.get('last_touch') || {};
      const fresh = t.ts && now - t.ts < 5000;
      const next = { id: 'v' + now.toString(36) + Math.random().toString(36).slice(2, 6), last: now };
      Storage.set('visit', next);
      const dev = Source.deviceType().toLowerCase();
      return {
        id: next.id,
        ref: fresh ? (t.referrer || '') : '',
        src: fresh ? [t.utm_source, t.utm_medium].filter(Boolean).join(' / ') : '(direct) / (none)',
        campaign: fresh ? (t.utm_campaign || '') : '',
        landing: (location.pathname + location.search).slice(0, 160),
        device: dev
      };
    },

    clickKind(el) {
      const a = el.closest('a,button,[onclick]');
      if (!a) return null;
      const href = a.getAttribute('href') || '';
      const onclick = a.getAttribute('onclick') || '';
      const text = (a.textContent || a.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      const box = a.closest('[item-id]');
      const boxId = box ? box.getAttribute('item-id') : null;
      if (/addToCart|AddToCart|add-to-cart/i.test(onclick + ' ' + a.className)) return { k: 'add_to_cart', id: boxId || (this.page.product && this.page.product.id) || undefined, t: text };
      if (/^(tel:|mailto:)|wa\.me|whatsapp/i.test(href)) return { k: 'contact', t: href.split(':')[0] };
      if (/ItemID=\d+/i.test(href)) return { k: 'product', id: (href.match(/ItemID=(\d+)/i) || [])[1], t: text };
      if (a.closest('[class*="filter" i],[id*="filter" i]')) return { k: 'filter', t: text };
      if (a.closest('[class*="sort" i],[id*="sort" i]')) return { k: 'sort', t: text };
      if (/^https?:/i.test(href)) {
        try { if (new URL(href).hostname.replace(/^www\./, '') !== location.hostname.replace(/^www\./, '')) return { k: 'outbound', t: new URL(href).hostname }; } catch (e) {}
      }
      if (a.closest('header,nav,.menu,[class*="menu" i]') && href && href !== '#' && !/^javascript/i.test(href)) return { k: 'nav', t: text };
      return null;
    },

    send() {
      try {
        if (document.visibilityState === 'visible' && this.visibleSince) { this.activeMs += Date.now() - this.visibleSince; this.visibleSince = Date.now(); }
        const body = {
          key: CONFIG.TRACKING_KEY, session_id: Visitor.get(), pv: this.pv, first: !this.sent,
          page: this.page, ms: Math.round(this.activeMs), scroll: Math.round(this.scroll), clicks: this.clicks.slice(0, 30)
        };
        if (!this.sent && this.visit) body.visit = this.visit;
        const data = JSON.stringify(body);
        const url = CONFIG.API + '/profile/beacon';
        let ok = false;
        try { ok = navigator.sendBeacon && navigator.sendBeacon(url, new Blob([data], { type: 'text/plain;charset=UTF-8' })); } catch (e) {}
        if (!ok) fetch(url, { method: 'POST', body: data, keepalive: true, headers: { 'Content-Type': 'text/plain;charset=UTF-8' } }).catch(() => {});
        this.sent = true; this.activeMs = 0; this.clicks = [];
      } catch (e) {}
    },

    start(newTouch) {
      try {
        if (this.isBot() || this.pv) return;
        this.pv = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        this.page = this.describe();
        this.visit = this.visitFor(newTouch);
        this.visibleSince = document.visibilityState === 'visible' ? Date.now() : 0;
        const measure = () => {
          const h = document.documentElement.scrollHeight - window.innerHeight;
          const pct = h > 0 ? (window.scrollY / h) * 100 : 100;
          if (pct > this.scroll) this.scroll = Math.min(100, pct);
        };
        window.addEventListener('scroll', measure, { passive: true });
        document.addEventListener('click', (e) => {
          const c = e.target && e.target.closest ? this.clickKind(e.target) : null;
          if (c && this.clicks.length < 30) { if (!c.id) delete c.id; this.clicks.push(c); }
        }, true);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') {
            if (this.visibleSince) this.activeMs += Date.now() - this.visibleSince;
            this.visibleSince = 0;
            this.send();
          } else {
            this.visibleSince = Date.now();
          }
        });
        // Safari can skip visibilitychange on navigation; pagehide always fires. Nothing is sent twice: send() resets.
        window.addEventListener('pagehide', () => { if (this.visibleSince || this.clicks.length || !this.sent) { if (this.visibleSince) { this.activeMs += Date.now() - this.visibleSince; this.visibleSince = 0; } this.send(); } });
      } catch (e) {}
    }
  };

  // ================= INIT =================
  function init() {
    Visitor.get();
    Source.record();
    PageViews.start(!!Source.isNew);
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

// The concierge (separate bundle) loads on every page except the cart and checkout steps (/0/…): the black "הסומלייה"
// button everywhere, and on the search results it also opens by itself when the server's switch (users.conciergeRollout) says so.
(function () {
  try {
    if (/^\/0\//.test(location.pathname) || document.querySelector('script[data-semantix-concierge]')) return;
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

// Spelling: the store's catalog writes "סוביניון"; the site shows "סובניון". Rewrites visible text (names, titles, alt/title
// attributes, the page title) on every page, and again for whatever the site draws later (search results, cart, popups).
(function () {
  try {
    const BAD = /סוביניון/g, GOOD = 'סובניון';
    const SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, INPUT: 1 };
    const fixNode = function (n) {
      if (n.nodeType === 3) { if (n.nodeValue.indexOf('סוביניון') >= 0) n.nodeValue = n.nodeValue.replace(BAD, GOOD); return; }
      if (n.nodeType !== 1 || SKIP[n.tagName]) return;
      ['alt', 'title', 'aria-label', 'placeholder'].forEach(function (a) { const v = n.getAttribute(a); if (v && v.indexOf('סוביניון') >= 0) n.setAttribute(a, v.replace(BAD, GOOD)); });
      for (let c = n.firstChild; c; c = c.nextSibling) fixNode(c);
    };
    const run = function () { if (document.title.indexOf('סוביניון') >= 0) document.title = document.title.replace(BAD, GOOD); fixNode(document.body); };
    // The site's own search matches letter for letter and its catalog says "סוביניון": a search typed with the
    // right spelling is sent on with the catalog's spelling (once), and the search box shows the right one again.
    try {
      if (/^\/aisearch/i.test(location.pathname)) {
        const q = new URLSearchParams(location.search).get('q');
        if (q && q.indexOf('סובניון') >= 0) {
          const u = new URL(location.href); u.searchParams.set('q', q.replace(/סובניון/g, 'סוביניון'));
          location.replace(u.toString()); return;
        }
      }
    } catch (e) {}
    const fixInputs = function () {
      document.querySelectorAll('input[type="text"],input[type="search"],input:not([type])').forEach(function (i) { if (i.value && i.value.indexOf('סוביניון') >= 0) i.value = i.value.replace(BAD, GOOD); });
    };
    const start = function () {
      run(); fixInputs();
      new MutationObserver(function (list) {
        for (let i = 0; i < list.length; i++) {
          const m = list[i];
          if (m.type === 'characterData') { fixNode(m.target); continue; }
          for (let j = 0; j < m.addedNodes.length; j++) fixNode(m.addedNodes[j]);
        }
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  } catch (e) {}
})();

// Messaging cart link (/m/c/... on the Semantix server) lands here with ?smx_cart=<ItemID>x<qty>,...: whatever of it
// is not in this browser's cart is added (another device, an emptied cart), then the checkout opens. smx_m (the message id) is kept for the order event.
(function () {
  try {
    const url = new URL(location.href);
    const message = url.searchParams.get('smx_m');
    if (/^[0-9a-f]{24}$/.test(message || '')) {
      try { localStorage.setItem('manovino_message', JSON.stringify({ id: message, ts: Date.now() })); } catch (e) {}
    }
    const raw = url.searchParams.get('smx_cart');
    if (!raw) return;
    url.searchParams.delete('smx_cart');
    const clean = url.toString();
    const lines = raw.split(',').map(function (s) { return /^(\d{1,9})x(\d{1,2})$/.exec(s.trim()); }).filter(Boolean).slice(0, 12);
    const done = 'semantix_cart_restored:' + raw;
    let seen = null;
    try { seen = sessionStorage.getItem(done); sessionStorage.setItem(done, '1'); } catch (e) {}
    if (!lines.length || seen) { history.replaceState(null, '', clean); return; }
    const post = function (path, fields) {
      return fetch(path, { method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' },
        body: new URLSearchParams(fields || {}).toString() });
    };
    post('/GetItemsSubtotalCart').then(function (r) { return r.text(); }).catch(function () { return ''; }).then(function (data) {
      const have = String(data || '').split('%')[0].split(',').map(function (s) { return s.trim(); });
      const missing = lines.filter(function (m) { return have.indexOf(m[1]) === -1; });
      // One at a time: the site keeps the cart in the session and parallel adds can overwrite each other.
      return missing.reduce(function (chain, m) {
        return chain.then(function () {
          // Without Properties / Ingredients the site answers empty and adds nothing.
          return post('/AddToCart', { CatalogItemID: m[1], CatalogID: '166', Quantity: m[2], Properties: '{}', Ingredients: '{}',
            VariationsQuantities: '', TempCart: 'false' }).catch(function () {});
        });
      }, Promise.resolve()).then(function () { return missing.length; });
    }).then(function () {
      // The link lands on the home page (the checkout sends an empty cart there and the parameter would be lost);
      // with the cart filled, on to the checkout.
      const checkout = new URL('/0/Checkout', location.origin);
      url.searchParams.forEach(function (v, k) { checkout.searchParams.set(k, v); });
      location.replace(checkout.toString());
    });
  } catch (e) {}
})();

// Bottle scan (separate bundle): a camera button beside the search icon, for every visitor on a phone. ?semantix_scan=0 turns it
// off in that browser (kept in localStorage), ?semantix_scan=1 turns it back on. Desktop and tablets load nothing.
(function () {
  try {
    const m = location.search.match(/[?&]semantix_scan=([01])/);
    if (m) { try { localStorage.setItem('semantix_scan', m[1]); } catch (e) {} }
    let on = true;
    try { on = localStorage.getItem('semantix_scan') !== '0'; } catch (e) {}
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
