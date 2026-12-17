import {register} from '@shopify/web-pixels-extension';

// Semantix measurement on checkout: checkout started and order completed, tied to the visitor's searches.
register(({analytics, browser, settings}) => {
  const tail = gid => (gid == null ? null : String(gid).split('/').pop());
  const read = async (store, key) => { try { return await browser[store].getItem(key); } catch (e) { return null; } };
  // What the storefront engine left for this visitor: its id, the last search and the A/B groups.
  const context = async () => {
    const [sid, ab, query] = await Promise.all([
      read('localStorage', 'semantix_visitor_id'), read('localStorage', 'semantix_ab_current'), read('sessionStorage', 'semantix_last_query')]);
    let groups = null;
    try { groups = ab ? JSON.parse(ab) : null; } catch (e) {}
    return {session_id: sid || null, search_query: query || null, ...(groups ? {ab_tests: groups} : {})};
  };
  const send = document => fetch(String(settings.apiBase).replace(/\/+$/, '') + '/search-to-cart', {
    method: 'POST', keepalive: true,
    headers: {'Content-Type': 'application/json', 'X-API-Key': settings.apiKey},
    body: JSON.stringify({document}),
  }).catch(() => {});
  const order = (event, type) => {
    const c = (event.data && event.data.checkout) || {};
    const amount = money => (money && money.amount != null ? Number(money.amount) : null);
    return {
      event_type: type, timestamp: event.timestamp, platform: 'shopify', source: 'web-pixel',
      checkout_token: c.token || null, order_id: tail(c.order && c.order.id),
      total_price: amount(c.totalPrice), subtotal_price: amount(c.subtotalPrice), currency: c.currencyCode || null,
      line_items: (c.lineItems || []).map(l => {
        const v = l.variant || {}, p = v.product || {};
        return {product_id: tail(p.id), variant_id: tail(v.id), name: l.title || p.title || null, sku: v.sku || null, quantity: l.quantity, price: amount(v.price)};
      }),
    };
  };
  analytics.subscribe('checkout_started', async event => send({...order(event, 'checkout_initiated'), ...(await context())}));
  analytics.subscribe('checkout_completed', async event => send({...order(event, 'checkout_completed'), ...(await context())}));
});
