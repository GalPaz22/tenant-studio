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
    const document = {
      cookie: 'semantix_sid=vis-cookie123456',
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
  }
}

(async () => {
  await testCommerce();
  testNativeClicks();
  console.log('PASS analytics product IDs, variation mapping, unchanged Woo requests, session recovery, server-authoritative carts');
})().catch(error => { console.error(error); process.exitCode = 1; });
