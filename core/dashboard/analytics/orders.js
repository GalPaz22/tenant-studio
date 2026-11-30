import { getMongo } from "../core/db.js";
import { LINKED_STORES } from "./identity.js";
/**
 * The second tracker reports an order before its payment is known, so failed and
 * cancelled orders arrive as purchases. Orders that a search could be credited
 * with are checked in the store's order system, through its read-only API keys.
 */
const STORE_HOSTS = { garmin: ['garmin.co.il', 'www.garmin.co.il'] };
const WINDOW_MS = 86_400_000, BATCH = 100, MAX_ORDERS = 500;

/** order id → { paid, total, currency }; throws unless every order was answered. */
export async function readOrderPayments(dbName, ids, { client, fetchSource = fetch } = {}) {
    if (ids.length > MAX_ORDERS)
        throw Error('Too many orders to verify');
    const mongo = client || await getMongo();
    const accounts = await mongo.db('users').collection('users').find({ dbName }, { projection: {
        _id: 0, 'credentials.wooUrl': 1, 'credentials.wooKey': 1, 'credentials.wooSecret': 1,
    }, maxTimeMS: 5000 }).toArray();
    const config = accounts.map(row => row.credentials).find(row => row?.wooUrl && row?.wooKey && row?.wooSecret);
    if (!config)
        throw Error('Store order access is not configured');
    const store = new URL(config.wooUrl);
    if (store.protocol !== 'https:' || !STORE_HOSTS[dbName]?.includes(store.hostname) || store.username || store.password)
        throw Error('Unexpected store address');
    const orders = new Map();
    for (let i = 0; i < ids.length; i += BATCH) {
        const url = new URL('/wp-json/wc/v3/orders', store.origin);
        url.search = new URLSearchParams({ include: ids.slice(i, i + BATCH).join(','), per_page: String(BATCH), status: 'any', _fields: 'id,status,currency,total,date_paid,refunds' }).toString();
        const response = await fetchSource(url, { headers: { Authorization: `Basic ${Buffer.from(`${config.wooKey}:${config.wooSecret}`).toString('base64')}` }, redirect: 'error', signal: AbortSignal.timeout(10_000) });
        if (!response.ok)
            throw Error('Order verification failed');
        for (const row of await response.json()) {
            const refunded = (row.refunds || []).reduce((sum, r) => sum + Math.abs(Number(r.total) || 0), 0);
            const total = Number(row.total);
            orders.set(String(row.id), {
                paid: ['completed', 'processing'].includes(row.status) && !!Date.parse(row.date_paid),
                total: Number.isFinite(total) ? Math.max(0, Math.round((total - refunded) * 100) / 100) : null,
                currency: /^[A-Z]{3}$/.test(row.currency) ? row.currency : null,
            });
        }
    }
    if (ids.some(id => !orders.has(id)))
        throw Error('Order verification incomplete');
    return orders;
}

/** Drops unpaid orders among those a search could be credited with, and uses their paid amount. */
export async function verifyPurchases(ev, { read = readOrderPayments } = {}) {
    if (!LINKED_STORES.has(ev.dbName))
        return ev;
    const searches = new Map();
    for (const e of ev.queries) {
        if (!e.s)
            continue;
        if (!searches.has(e.s))
            searches.set(e.s, []);
        searches.get(e.s).push(e.t);
    }
    const ids = [...new Set(ev.purchases
        .filter(p => /^\d+$/.test(p.orderId ?? '') && searches.get(p.s)?.some(t => t <= p.t && p.t - t <= WINDOW_MS))
        .map(p => p.orderId))];
    if (!ids.length)
        return ev;
    let orders;
    try {
        orders = await read(ev.dbName, ids);
    }
    catch (error) {
        console.warn('[analytics orders]', ev.dbName, error.message);
        return { ...ev, unverifiedPurchases: true };
    }
    const purchases = ev.purchases
        .filter(p => orders.get(p.orderId)?.paid !== false)
        .map(p => {
            const order = orders.get(p.orderId);
            return order ? { ...p, total: order.total, currency: order.currency } : p;
        });
    return { ...ev, purchases, unpaidOrders: ids.filter(id => !orders.get(id).paid).length };
}
