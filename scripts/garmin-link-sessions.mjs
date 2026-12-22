// Garmin: link the old plugin's visitor ids (sess_<hex>) to our browser ids (sess-<ms>-<rand>) for past activity.
//   node --env-file=.env scripts/garmin-link-sessions.mjs            dry run: counts and accuracy only
//   node --env-file=.env scripts/garmin-link-sessions.mjs --apply    writes the links
//
// Until plugin 1.5.1 both plugins reported the same actions under two unrelated ids. A link is saved when
//   - both ids reported the same order id, or
//   - at least two separate actions (same product added / clicked, checkout opened) arrived from both within 5 s, each
//     of them the only candidate on both sides.
// One shared action is not enough (96-98% right against the order ids; two or more: 99.8%).
// Links are tracking_events { event_type: session_link, session_id: new, linked_session_id: old }, the shape plugin
// 1.5.1 sends, with source 'backfill'. Idempotent. Undo: deleteMany({ event_type: 'session_link', source: 'backfill' }).
import { MongoClient } from 'mongodb';

const apply = process.argv.includes('--apply');
const WINDOW_MS = 5000;
const SINCE = '2026-09-29'; // first browser-id cart event
const client = new MongoClient(process.env.MONGODB_URI);
await client.connect();
try {
  const db = client.db('garmin');
  const isOld = (s) => s.startsWith('sess_');
  // Arrival time on the server: one clock for both senders.
  const at = (r) => +new Date(r.created_at ?? r.received_at ?? r.timestamp);
  const read = (name, extra, fields) => db.collection(name).find(
    { $or: [{ timestamp: { $gte: SINCE } }, { timestamp: { $gte: new Date(SINCE) } }], session_id: /^sess[-_]/, ...extra },
    { projection: { session_id: 1, created_at: 1, received_at: 1, timestamp: 1, ...fields } }).toArray();
  const [cart, checkout, clicks, identities] = await Promise.all([
    read('cart', { event_type: 'add_to_cart' }, { product_id: 1 }),
    read('checkout_events', {}, { event_type: 1, order_id: 1 }),
    read('product_clicks', {}, { product_name: 1 }),
    db.collection('session_identities').find({}, { projection: { _id: 0, session_id: 1, email: 1, phone: 1 } }).toArray(),
  ]);
  console.log(`rows: cart ${cart.length}, checkout ${checkout.length}, clicks ${clicks.length}`);

  const pairs = new Map();
  const pair = (oldId, newId, time) => {
    const key = `${oldId}|${newId}`;
    if (!pairs.has(key)) pairs.set(key, { oldId, newId, orders: new Set(), actions: new Set(), last: 0 });
    const p = pairs.get(key);
    p.last = Math.max(p.last, time);
    return p;
  };

  const orders = new Map();
  for (const r of checkout) {
    if (r.event_type !== 'checkout_completed' || !r.order_id) continue;
    const id = String(r.order_id);
    if (!orders.has(id)) orders.set(id, []);
    orders.get(id).push(r);
  }
  const truth = new Map();
  for (const [id, rows] of orders) for (const a of rows.filter((r) => isOld(r.session_id))) for (const b of rows.filter((r) => !isOld(r.session_id))) {
    pair(a.session_id, b.session_id, at(a)).orders.add(id);
    truth.set(a.session_id, (truth.get(a.session_id) || new Set()).add(b.session_id));
  }

  const match = (kind, rows, keyOf) => {
    const groups = new Map();
    for (const r of rows) {
      const key = String(keyOf(r) ?? '').trim();
      if (!key || !Number.isFinite(at(r))) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ s: r.session_id, t: at(r) });
    }
    for (const [key, list] of groups) {
      list.sort((a, b) => a.t - b.t);
      const near = (i, old) => {
        const found = new Map();
        for (const step of [-1, 1]) for (let j = i + step; j >= 0 && j < list.length && Math.abs(list[j].t - list[i].t) <= WINDOW_MS; j += step) {
          if (isOld(list[j].s) === old && !found.has(list[j].s)) found.set(list[j].s, j);
        }
        return found;
      };
      list.forEach((x, i) => {
        if (!isOld(x.s)) return;
        const candidates = near(i, false);
        if (candidates.size !== 1) return;
        const [newId, j] = [...candidates][0];
        const back = near(j, true);
        if (back.size !== 1 || !back.has(x.s)) return;
        // The same action repeated within a minute is one piece of evidence.
        pair(x.s, newId, x.t).actions.add(`${kind}|${key}|${Math.floor(x.t / 60000)}`);
      });
    }
  };
  match('cart', cart, (r) => r.product_id);
  match('click', clicks, (r) => r.product_name);
  match('checkout', checkout.filter((r) => r.event_type === 'checkout_initiated'), () => 'checkout');

  const customer = new Map(identities.map((r) => [r.session_id, String(r.email || r.phone || '').toLowerCase()]));
  let links = [...pairs.values()].filter((p) => p.orders.size || p.actions.size >= 2);
  const byActions = links.filter((p) => p.actions.size >= 2 && truth.has(p.oldId));
  const right = byActions.filter((p) => truth.get(p.oldId).has(p.newId)).length;
  console.log(`actions-only rule against order ids: ${right}/${byActions.length} right`);
  // An action link that contradicts an order link, or ties one old id to two customers, is dropped.
  links = links.filter((p) => p.orders.size || !truth.has(p.oldId) || truth.get(p.oldId).has(p.newId));
  const customersOf = new Map();
  for (const p of links) { const c = customer.get(p.newId); if (c) customersOf.set(p.oldId, (customersOf.get(p.oldId) || new Set()).add(c)); }
  const before = links.length;
  links = links.filter((p) => p.orders.size || !(customersOf.get(p.oldId)?.size > 1));
  const known = links.filter((p) => customer.get(p.newId));
  console.log(`links ${links.length} (${links.filter((p) => p.orders.size).length} by order id), dropped as two customers ${before - links.length}`);
  console.log(`old ids still tied to two customers by orders: ${[...customersOf.values()].filter((s) => s.size > 1).length}`);
  console.log(`customers in profiles that gain activity: ${new Set(known.map((p) => customer.get(p.newId))).size} of ${new Set([...customer.values()].filter(Boolean)).size}`);

  if (apply) {
    const now = new Date();
    const ops = links.map((p) => {
      const time = new Date(p.last).toISOString();
      const _id = `link-${p.oldId}-${p.newId}`;
      return { updateOne: { filter: { _id }, upsert: true, update: {
        $setOnInsert: { event_type: 'session_link', event_id: _id, source: 'backfill', session_id: p.newId, sessionId: p.newId, linked_session_id: p.oldId, platform: 'woocommerce', timestamp: time, created_at: new Date(p.last), linked_at: now },
        $set: { evidence: { orders: p.orders.size, actions: p.actions.size } },
      } } };
    });
    const result = ops.length ? await db.collection('tracking_events').bulkWrite(ops, { ordered: false }) : null;
    console.log(`written: ${result?.upsertedCount ?? 0} new, ${result?.matchedCount ?? 0} already there`);
  } else console.log('dry run, nothing written');
} finally { await client.close(); }
