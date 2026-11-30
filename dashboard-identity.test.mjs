import test from "node:test";
import assert from "node:assert/strict";
import { toProductEvent, toPurchaseEvent, toQueryEvent } from "./core/dashboard/analytics/events.js";
import { linkSessions } from "./core/dashboard/analytics/identity.js";
import { readOrderPayments, verifyPurchases } from "./core/dashboard/analytics/orders.js";
import { queryFunnel, storeFunnel } from "./core/dashboard/analytics/conversion.js";

const T0 = Date.parse("2026-11-20T10:00:00Z");
const at = (seconds) => new Date(T0 + seconds * 1000).toISOString();
const events = ({ queries = [], clicks = [], carts = [], orders = [] }, dbName = "garmin") => ({
    dbName, from: T0 - 86400_000, to: T0 + 86400_000, checkouts: [],
    queries: queries.map(toQueryEvent), clicks: clicks.map(toProductEvent), carts: carts.map(toProductEvent),
    purchases: orders.map(r => toPurchaseEvent({ event_type: "checkout_completed", ...r })),
    sources: Object.fromEntries(["queries", "product_clicks", "cart", "checkout_events"].map(n => [n, { status: "ok", rows: 0, truncated: false }])),
});
const search = { query: "watch", session_id: "sess-a", timestamp: at(0) };
const watch = (session_id, seconds, product_id = "1") => ({ session_id, product_id, timestamp: at(seconds) });
const buy = (session_id, seconds, more = {}) => ({ session_id, order_id: "o1", order_total: 100, timestamp: at(seconds), ...more });
const row = (ev) => queryFunnel(linkSessions(ev)).find(r => r.query === "watch");

test("an order under the second tracker's id reaches the search through a simultaneous cart add", () => {
    const ev = events({ queries: [search], carts: [watch("sess-a", 60), watch("sess_b", 61)], orders: [buy("sess_b", 600, { currency: "ILS" })] });
    assert.equal(queryFunnel(ev).find(r => r.query === "watch").purchaseSessions, 0, "unlinked ids never meet");
    assert.equal(row(ev).purchaseSessions, 1);
    assert.equal(row(ev).purchaseRate, 1);
    assert.deepEqual(row(ev).attributedRevenue, [{ currency: "ILS", amount: 100, orders: 1 }]);
    assert.equal(storeFunnel(linkSessions(ev)).sessions.purchased, 1);
});

test("one order reported under both ids links them and keeps the query and currency either report carries", () => {
    const ev = events({ queries: [search], orders: [buy("sess_b", 600), buy("sess-a", 605, { search_query: "watch", currency: "ILS" })] });
    const linked = row(ev);
    assert.equal(linked.purchases, 1);
    assert.equal(linked.purchaseSessions, 1);
    assert.equal(linked.explicitPurchases, 1);
    assert.deepEqual(linked.attributedRevenue, [{ currency: "ILS", amount: 100, orders: 1 }]);
});

test("the search sent with an order counts only when it was searched in the 24 hours before it", () => {
    const old = events({ queries: [{ ...search, timestamp: at(-3 * 86400) }], orders: [buy("sess-a", 600, { search_query: "watch" })] });
    assert.equal(row(old).purchases, 0);
    assert.equal(storeFunnel(linkSessions(old)).orders.searchAssisted, 0);
    const never = events({ queries: [search], orders: [buy("sess-a", 600, { search_query: "strap" })] });
    assert.equal(queryFunnel(linkSessions(never)).find(r => r.query === "strap"), undefined);
    assert.equal(row(never).inferredPurchases, 1, "the search that did happen still gets the order");
});

test("an id that matches two shoppers, a slow match or another product links nothing", () => {
    const ambiguous = events({ queries: [search], carts: [watch("sess-a", 60), watch("sess-c", 61), watch("sess_b", 60)], orders: [buy("sess_b", 600)] });
    assert.equal(row(ambiguous).purchases, 0);
    const slow = events({ queries: [search], clicks: [watch("sess-a", 60), watch("sess_b", 70)], orders: [buy("sess_b", 600)] });
    assert.equal(row(slow).purchases, 0);
    const other = events({ queries: [search], clicks: [watch("sess-a", 60), watch("sess_b", 60, "2")], orders: [buy("sess_b", 600)] });
    assert.equal(row(other).purchases, 0);
});

test("search ids are never renamed and a report without a currency takes the store's one currency", () => {
    const ev = events({
        queries: [search, { query: "watch", session_id: "sess-z", timestamp: at(0) }],
        orders: [buy("sess-a", 600, { currency: "ILS" }), buy("sess-z", 601), { session_id: "sess_q", order_id: "o2", order_total: 5, timestamp: at(700) }],
    });
    const linked = linkSessions(ev);
    assert.deepEqual(linked.queries.map(q => q.s), ["sess-a", "sess-z"]);
    assert.deepEqual(linked.purchases.map(p => p.currency), ["ILS", "ILS", "ILS"]);
});

test("other stores are left exactly as recorded", () => {
    const ev = events({ queries: [search], carts: [watch("sess-a", 60), watch("sess_b", 61)] }, "another-store");
    assert.equal(linkSessions(ev), ev);
});

test("an unpaid order is not a purchase and a paid one counts at its net amount", async () => {
    const ev = linkSessions(events({
        queries: [search, { query: "strap", session_id: "sess-c", timestamp: at(0) }],
        orders: [buy("sess-a", 600, { order_id: "11" }), buy("sess-c", 600, { order_id: "12" }), buy("sess-nobody", 600, { order_id: "13" })],
    }));
    const checked = await verifyPurchases(ev, { read: async (_store, ids) => {
        assert.deepEqual(ids, ["11", "12"], "only orders a search could be credited with are looked up");
        return new Map([["11", { paid: true, total: 90, currency: "ILS" }], ["12", { paid: false, total: 100, currency: "ILS" }]]);
    } });
    assert.equal(checked.unpaidOrders, 1);
    assert.deepEqual(checked.purchases.map(p => p.orderId).sort(), ["11", "13"]);
    assert.deepEqual(queryFunnel(checked).find(r => r.query === "watch").attributedRevenue, [{ currency: "ILS", amount: 90, orders: 1 }]);
    const failed = await verifyPurchases(ev, { read: async () => { throw Error("offline"); } });
    assert.equal(failed.unverifiedPurchases, true);
    assert.equal(failed.purchases.length, 3);
});

test("payments are read only from the store's own address and every order must be answered", async () => {
    const client = (wooUrl) => ({ db: () => ({ collection: () => ({ find: () => ({ toArray: async () => [{ credentials: { wooUrl, wooKey: "k", wooSecret: "s" } }] }) }) }) });
    await assert.rejects(readOrderPayments("garmin", ["11"], { client: client("https://elsewhere.example"), fetchSource: async () => assert.fail("must not be called") }));
    const reply = (rows) => async () => ({ ok: true, json: async () => rows });
    const row = { id: 11, status: "completed", date_paid: "2026-11-20T10:00:00", currency: "ILS", total: "100.00", refunds: [{ total: "-10.00" }] };
    const orders = await readOrderPayments("garmin", ["11"], { client: client("https://www.garmin.co.il"), fetchSource: reply([row]) });
    assert.deepEqual(orders.get("11"), { paid: true, total: 90, currency: "ILS" });
    await assert.rejects(readOrderPayments("garmin", ["11", "12"], { client: client("https://www.garmin.co.il"), fetchSource: reply([row]) }));
});
