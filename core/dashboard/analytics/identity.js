/**
 * Some storefronts run two trackers that give one browser two ids: searches are
 * logged under "sess-…" while most orders, clicks and cart events arrive under
 * "sess_…". Without a link, a search never connects to the order it led to.
 *
 * Two kinds of evidence tie the ids of one browser together:
 *   - one order reported under both ids;
 *   - both trackers reporting the same product added or clicked within seconds.
 * A product match is used only when the "sess_" id never matched any other
 * search id: two shoppers acting on one product at the same moment stay apart.
 */
export const LINKED_STORES = new Set(['garmin']);
export const TWIN_MS = 3000;
// The same 24 hours inferred purchase attribution uses.
const ORDER_SEARCH_MS = 86_400_000;
const SEARCH_ID = 'sess-';
const OTHER_ID = 'sess_';

/** other id → the one search id that reported the same actions, ambiguous ids left out. */
function twins(list) {
    const byProduct = new Map();
    for (const e of list) {
        if (!e.pid || !e.s?.startsWith(SEARCH_ID))
            continue;
        if (!byProduct.has(e.pid))
            byProduct.set(e.pid, []);
        byProduct.get(e.pid).push(e);
    }
    for (const rows of byProduct.values())
        rows.sort((a, b) => a.t - b.t);
    const found = [];
    for (const e of list) {
        if (!e.s?.startsWith(OTHER_ID))
            continue;
        const rows = byProduct.get(e.pid);
        if (!rows)
            continue;
        let lo = 0, hi = rows.length;
        while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (rows[mid].t < e.t - TWIN_MS)
                lo = mid + 1;
            else
                hi = mid;
        }
        for (; lo < rows.length && rows[lo].t <= e.t + TWIN_MS; lo++)
            found.push([e.s, rows[lo].s]);
    }
    return found;
}

/** Reports of one order share its search id, search query, currency and total: whichever report has each. */
function mergeOrderReports(purchases) {
    const reports = new Map();
    for (const p of purchases) {
        if (!p.orderId)
            continue;
        if (!reports.has(p.orderId))
            reports.set(p.orderId, []);
        reports.get(p.orderId).push(p);
    }
    return purchases.map(p => {
        const all = reports.get(p.orderId);
        if (!all || all.length < 2)
            return p;
        const priced = all.find(r => r.currency && r.total !== null);
        const session = all.find(r => r.s?.startsWith(SEARCH_ID))?.s ?? p.s ?? all.find(r => r.s)?.s ?? null;
        return { ...p, q: all.find(r => r.q)?.q ?? '', s: session,
            currency: priced?.currency ?? p.currency, total: priced?.total ?? p.total, items: all.find(r => r.items.length)?.items ?? p.items };
    });
}

/**
 * The order hook sends the shopper's last search from a 30-day cookie. It is kept only when that browser really
 * searched it in the 24 hours before ordering, so attributed revenue and purchase rates describe the same orders.
 */
function recentSearchOnly(purchases, queries) {
    const searches = new Map();
    for (const e of queries) {
        const key = `${e.s}\n${e.q}`;
        if (!searches.has(key))
            searches.set(key, []);
        searches.get(key).push(e.t);
    }
    return purchases.map(p => !p.q || searches.get(`${p.s}\n${p.q}`)?.some(t => t <= p.t && p.t - t <= ORDER_SEARCH_MS) ? p : { ...p, q: '' });
}

/** An order reported without a currency takes the store's, when all its priced reports agree on one. */
function oneCurrency(purchases) {
    const seen = new Set(purchases.map(p => p.currency).filter(Boolean));
    if (seen.size !== 1)
        return purchases;
    const [currency] = seen;
    return purchases.map(p => p.currency ? p : { ...p, currency });
}

/**
 * The same events with each browser's other ids renamed to its search id. Search ids are never renamed, so anything
 * keyed by them (experiment exposures, conversations) still matches. Stores with one tracker are returned untouched.
 */
export function linkSessions(ev) {
    if (!LINKED_STORES.has(ev.dbName))
        return ev;
    const alias = new Map();
    const orderSearchIds = new Map();
    for (const p of ev.purchases)
        if (p.orderId && p.s?.startsWith(SEARCH_ID) && !orderSearchIds.has(p.orderId))
            orderSearchIds.set(p.orderId, p.s);
    for (const p of ev.purchases) {
        const search = orderSearchIds.get(p.orderId);
        if (search && p.s?.startsWith(OTHER_ID) && !alias.has(p.s))
            alias.set(p.s, search);
    }
    const partners = new Map();
    for (const [other, search] of [...twins(ev.carts), ...twins(ev.clicks)]) {
        if (!partners.has(other))
            partners.set(other, new Set());
        partners.get(other).add(search);
    }
    for (const [other, matches] of partners)
        if (matches.size === 1 && !alias.has(other))
            alias.set(other, [...matches][0]);
    const rename = (e) => alias.has(e.s) ? { ...e, s: alias.get(e.s) } : e;
    const queries = ev.queries.map(rename);
    // One order's reports must agree on the id as well, or the earliest one decides which searches it can reach.
    const reports = mergeOrderReports(ev.purchases.map(rename));
    return {
        ...ev,
        queries, clicks: ev.clicks.map(rename), carts: ev.carts.map(rename), checkouts: ev.checkouts.map(rename),
        purchases: oneCurrency(recentSearchOnly(reports, queries)),
        linkedSessions: alias.size,
    };
}
