'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const script = name => fs.readFileSync(path.join(__dirname, '../assets', name), 'utf8');

function commerceFixture(serverCartTracking = false) {
  const requests = [];
  const values = { semantix_visitor_id: 'sess-old', semantix_session_id: 'vis-valid123456' };
  const storage = { getItem: key => values[key] || null, setItem: (key, value) => { values[key] = value; } };
  const document = {
    readyState: 'complete', cookie: 'semantix_sid=vis-cookie123456',
    querySelector: () => null, querySelectorAll: () => [], addEventListener() {},
    body: { addEventListener() {}, classList: { contains: () => false } }
  };
  const window = {
    __doc: document,
    SemantixCommerceTracking: { apiBase: 'https://analytics.test', serverCartTracking, variationParents: { 777: '196465' } },
    localStorage: storage, sessionStorage: storage,
    location: { search: '?s=hard+base', origin: 'https://shop.test', href: 'https://shop.test/', pathname: '/' },
    fetch: (url, options) => { requests.push([url, options]); return Promise.resolve({ ok: true }); }
  };
  function XMLHttpRequest() {}
  XMLHttpRequest.prototype = { open() {}, send() {} };
  vm.runInNewContext(script('semantix-commerce-tracking.js'), {
    window, document, XMLHttpRequest, FormData, URLSearchParams, URL,
    fetch: (...args) => window.fetch(...args)
  });
  return { window, requests, values };
}

async function testCommerce() {
  for (const productId of ['196465', 'woo_product_196465', '777']) {
    const fixture = commerceFixture();
    await fixture.window.fetch('/?wc-ajax=add_to_cart', {
      method: 'POST', body: JSON.stringify({ product_id: productId })
    });
    const analytics = fixture.requests.find(([url]) => url.endsWith('/search-to-cart'));
    const document = JSON.parse(analytics[1].body).document;
    assert.equal(document.product_id, 'woo_product_196465');
    assert.equal(document.session_id, 'vis-valid123456');
    const original = fixture.requests.find(([url]) => url.includes('wc-ajax'));
    assert.equal(JSON.parse(original[1].body).product_id, productId, 'Never rewrite Woo request IDs');
  }
  const fixture = commerceFixture(true);
  await fixture.window.fetch('/?wc-ajax=add_to_cart', { method: 'POST', body: 'product_id=196465' });
  assert.equal(fixture.requests.length, 1, 'Only confirmed server carts should be counted');
  const attribution = JSON.parse(fixture.values.semantix_commerce_attribution);
  assert.equal(attribution.product_id, 'woo_product_196465');
  assert.equal(attribution.session_id, 'vis-valid123456');

  for (const storedSession of ['vis-other123456', 'vis-valid123456']) {
    const checkout = commerceFixture(true);
    checkout.values.semantix_commerce_attribution = JSON.stringify({
      session_id: storedSession, product_id: 'woo_product_999', search_query: 'stale query',
      ts: Date.now(), checkout_tracked: true, checkout_tracked_at: Date.now() - 10000
    });
    await checkout.window.fetch('/?wc-ajax=checkout', { method: 'POST', body: '' });
    const event = JSON.parse(checkout.requests.find(([url]) => url.endsWith('/search-to-cart'))[1].body).document;
    assert.equal(event.search_query, 'hard base', 'Current search takes priority over stored attribution');
    assert.equal(event.session_id, 'vis-valid123456');
    assert.equal(event.product_id, storedSession === 'vis-valid123456' ? 'woo_product_999' : '', 'Never inherit another visitor cart');
    assert.equal(event.event_type, 'checkout_initiated', 'Old checkout flag must not suppress future checkouts');
  }
}

function testNativeClicks() {
  for (const productId of ['196465', 'woo_product_196465']) {
    const handlers = {}, requests = [];
    const storage = { semantix_visitor_id: 'sess-old', semantix_session_id: 'user-old' };
    const jar = { 'semantix_sid': 'vis-cookie123456' };
    const document = {
      get cookie() { return Object.entries(jar).map(([k, v]) => k + '=' + v).join('; '); },
      set cookie(v) { const [pair] = v.split(';'); const i = pair.indexOf('='); jar[pair.slice(0, i)] = pair.slice(i + 1); },
      addEventListener: (name, handler) => { handlers[name] = handler; }
    };
    const window = {
      SemantixTracking: { apiBase: 'https://analytics.test', query: 'hard base' },
      localStorage: { getItem: key => storage[key], setItem: (key, value) => { storage[key] = value; } }
    };
    vm.runInNewContext(script('semantix-tracking.js'), {
      window, document,
      fetch: (url, options) => { requests.push([url, JSON.parse(options.body)]); return Promise.resolve({ ok: true }); }
    });
    const card = { getAttribute: () => productId, querySelector: () => ({ textContent: 'Hard Base' }) };
    const link = { href: 'https://shop.test/product', matches: () => false };
    handlers.click({ type: 'click', target: { closest: selector => selector === 'a[href]' ? link : card } });
    assert.equal(requests[1][1].product_id, 'woo_product_196465');
    assert.equal(requests[1][1].session_id, 'vis-cookie123456');
    assert.equal(storage.semantix_session_id, 'vis-cookie123456', 'Recover valid cookie despite legacy local IDs');
    assert.equal(jar.semantix_engine, 'native', 'Native results mark the last search engine');
  }
}

async function testDataLayer() {
  // Intent alone never reaches the dataLayer while the server owns carts.
  const intent = commerceFixture(true);
  await intent.window.fetch('/?wc-ajax=add_to_cart', { method: 'POST', body: 'product_id=196465' });
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal((intent.window.dataLayer || []).filter(e => e.event).length, 0, 'No dataLayer cart before Woo confirms it');

  // A confirmed add (cookie written by the PHP hook, rawurlencoded) is pushed once.
  const confirmed = commerceFixture(true);
  const queued = [{ event_id: 'abc123', product_id: '196465', product_name: 'בסיס קשיח', quantity: 2, price: 59.9, currency: 'ILS', search_query: 'hard base', session_id: 'vis-valid123456', search_engine: 'semantix', semantix_attributed: 1 }];
  const cookieJar = { value: 'semantix_sid=vis-cookie123456; semantix_bt_dl=' + encodeURIComponent(JSON.stringify(queued)) };
  Object.defineProperty(confirmed.window.__doc, 'cookie', {
    get: () => cookieJar.value,
    set: v => { if (/^semantix_bt_dl=;/.test(v)) cookieJar.value = cookieJar.value.replace(/; semantix_bt_dl=[^;]*/, ''); }
  });
  await confirmed.window.fetch('/?wc-ajax=add_to_cart', { method: 'POST', body: 'product_id=196465' });
  await new Promise(resolve => setTimeout(resolve, 5));
  const carts = confirmed.window.dataLayer.filter(e => e.event === 'semantix_add_to_cart');
  assert.equal(carts.length, 1);
  assert.equal(carts[0].semantix.product_id, '196465');
  assert.equal(carts[0].semantix.product_name, 'בסיס קשיח');
  assert.equal(carts[0].semantix.quantity, 2);
  assert.equal(carts[0].semantix.attribution_source, 'search');
  assert.equal(carts[0].semantix.search_engine, 'semantix');
  assert.equal(carts[0].semantix.semantix_attributed, true);
  assert.ok(!/semantix_bt_dl/.test(cookieJar.value), 'Queue cookie cleared after push');
  const index = confirmed.window.dataLayer.indexOf(carts[0]);
  assert.equal(JSON.stringify(confirmed.window.dataLayer[index - 1]), JSON.stringify({ semantix: null }), 'Reset push precedes each event');

  // Checkout is pushed as it is reported.
  const checkout = commerceFixture(true);
  await checkout.window.fetch('/?wc-ajax=checkout', { method: 'POST', body: '' });
  const pushed = checkout.window.dataLayer.filter(e => e.event === 'semantix_checkout');
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].semantix.search_query, 'hard base');
  assert.equal(pushed[0].semantix.search_engine, 'unknown', 'Search with no engine cookie');
  assert.equal(pushed[0].semantix.semantix_attributed, false);

  // Native search: query + click reach the dataLayer with the store's numeric id.
  const handlers = {};
  const window = {
    SemantixTracking: { apiBase: 'https://analytics.test', query: 'hard base' },
    localStorage: { getItem: () => null, setItem() {} }
  };
  vm.runInNewContext(script('semantix-tracking.js'), {
    window, document: { cookie: '', addEventListener: (n, h) => { handlers[n] = h; } },
    fetch: () => Promise.resolve({ ok: true })
  });
  const card = { getAttribute: () => 'woo_product_196465', querySelector: () => ({ textContent: 'Hard Base' }) };
  const link = { href: 'https://shop.test/product', matches: () => false };
  handlers.click({ type: 'click', target: { closest: selector => selector === 'a[href]' ? link : card } });
  const events = window.dataLayer.filter(e => e.event).map(e => e.event);
  assert.equal(events.join(','), 'semantix_search,semantix_product_click');
  assert.equal(window.dataLayer.find(e => e.event === 'semantix_product_click').semantix.product_id, '196465');
}

(async () => {
  await testCommerce();
  testNativeClicks();
  await testDataLayer();
  console.log('PASS analytics product IDs, variation mapping, unchanged Woo requests, session recovery, server-authoritative carts, dataLayer events');
})().catch(error => { console.error(error); process.exitCode = 1; });
