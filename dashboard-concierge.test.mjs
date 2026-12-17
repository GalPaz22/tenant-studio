import test from 'node:test';
import assert from 'node:assert/strict';
import { conversationDetail, conversationFilters, readConciergeSettings, saveConciergeSettings } from './core/dashboard/concierge/management.js';
function fixture(auditFailure = false) {
    let accounts = [
        { _id: '1', dbName: 'beautics', concierge: false, credentials: { dbName: 'beautics' } },
        { _id: '2', dbName: 'beautics', platform: 'woocommerce', concierge: true, credentials: { dbName: 'beautics', conciergeSystemPrompt: 'legacy override' } },
        { _id: '3', dbName: 'other', conciergeInstructions: 'other instructions', credentials: { dbName: 'other' } },
        { _id: '4', dbName: 'beautics', credentials: { dbName: 'other', conciergeInstructions: 'inconsistent legacy record' } },
    ];
    const audits = [];
    let ended = false;
    const session = { async withTransaction(fn) { const before = structuredClone(accounts); try {
            await fn();
        }
        catch (e) {
            accounts = before;
            throw e;
        } }, async endSession() { ended = true; } };
    const users = {
        find(filter) { return { sort() { return this; }, async toArray() { return structuredClone(accounts.filter(u => u.dbName === filter.dbName)); } }; },
        async updateMany(filter, update, options) {
            assert.equal(options.session, session);
            for (const user of accounts.filter(u => u.dbName === filter.dbName && filter._id.$in.includes(u._id))) {
                for (const [key, value] of Object.entries(update.$set)) {
                    if (key.startsWith('credentials.'))
                        user.credentials[key.split('.')[1]] = value;
                    else
                        user[key] = value;
                }
            }
        },
    };
    const client = { startSession: () => session, db: (name) => ({ collection: () => name === 'users' ? users : { async insertOne(doc, options) { assert.equal(options.session, session); if (auditFailure)
                    throw Error('audit unavailable'); audits.push(doc); } } }) };
    return { client, audits, accounts: () => accounts, ended: () => ended };
}
test('prompt saves synchronize store keys, clear legacy overrides and preserve activation and other stores', async () => {
    const f = fixture(), before = await readConciergeSettings(f.client, 'beautics');
    assert.equal(before.enabled, true);
    assert.equal(before.systemPrompt, 'legacy override');
    const saved = await saveConciergeSettings(f.client, 'beautics', { revision: before.revision, instructions: '  הוראות חדשות  ', context: 'רקע', systemPrompt: '' }, 'owner');
    assert.equal(saved.instructions, 'הוראות חדשות');
    assert.equal(saved.systemPrompt, '');
    assert.notEqual(saved.revision, before.revision);
    assert.equal(f.ended(), true);
    for (const user of f.accounts().slice(0, 2)) {
        assert.equal(user.conciergeInstructions, 'הוראות חדשות');
        assert.equal(user.credentials.conciergeSystemPrompt, null);
    }
    assert.equal(f.accounts()[0].concierge, false);
    assert.equal(f.accounts()[1].concierge, true);
    assert.equal(f.accounts()[2].conciergeInstructions, 'other instructions');
    assert.equal(f.accounts()[3].conciergeInstructions, undefined);
    assert.equal(f.audits[0].appliedBy, 'owner');
    assert.equal(f.audits[0].dbName, 'beautics');
    await assert.rejects(saveConciergeSettings(f.client, 'beautics', { revision: before.revision, instructions: 'stale', context: '', systemPrompt: '' }), (e) => e.status === 409);
    assert.equal(f.audits.length, 1);
});
test('audit failure rolls back prompt edits and invalid input never starts a save', async () => {
    const f = fixture(true), before = await readConciergeSettings(f.client, 'beautics');
    await assert.rejects(saveConciergeSettings(f.client, 'beautics', { revision: before.revision, instructions: 'new', context: '', systemPrompt: '' }), /audit unavailable/);
    assert.deepEqual(await readConciergeSettings(f.client, 'beautics'), before);
    for (const extra of [{ dbName: 'other' }, { instructions: 'x'.repeat(8001) }, { revision: 'bad' }]) {
        await assert.rejects(saveConciergeSettings(f.client, 'beautics', { revision: before.revision, instructions: '', context: '', systemPrompt: '', ...extra }), (e) => e.status === 400);
    }
});
test('history exposes complete human text and cards but never session keys, costs or tool payloads', () => {
    const reply = 'תשובה'.repeat(3000);
    const row = { conversation_id: 'a', query: 'בייס', session_id: 'private', usage: { tokens: 9 }, estimated_cost_usd: 1, transcript: [{ message: 'שאלה', reply, tools: [{ secret: true }], products: [{ name: 'בייס', price: { invalid: true } }, null] }] };
    const result = conversationDetail(row);
    assert.equal(result.transcript[0].reply, reply);
    assert.equal(result.transcript[0].products[0].price, null);
    assert.equal(result.hasTranscript, true);
    for (const secret of ['session_id', 'private', 'estimated_cost_usd', 'tokens', 'secret'])
        assert.ok(!JSON.stringify(result).includes(secret));
    assert.equal(conversationDetail({ conversation_id: 'old', turns: 5, query: 'חיפוש' }).hasTranscript, false);
    assert.deepEqual(conversationDetail({ messages: [{ role: 'tool', content: 'hidden' }, { role: 'assistant', content: 'תשובה ישנה' }] }).legacy, [{ role: 'assistant', text: 'תשובה ישנה' }]);
});
test('history shows the store customer of a conversation and finds it by email or phone', () => {
    const row = { conversation_id: 'c', session_id: 'sess-1', customer: { email: 'dana@example.com', first_name: 'דנה', phone: '0501234567', source: 'order', linked_at: new Date() } };
    assert.deepEqual(conversationDetail(row).customer, { email: 'dana@example.com', firstName: 'דנה', phone: '0501234567', source: 'order' });
    assert.equal(conversationDetail({ conversation_id: 'd', customer: { first_name: 'רק שם' } }).customer, null);
    const ors = conversationFilters({ days: 'all', query: '050123' }).filter.$and[0].$or;
    assert.ok(ors.some((clause) => clause['customer.phone']?.test('0501234567')));
});
test('history filters use literal search, bounded pagination and distinguish metadata from transcripts', () => {
    const parsed = conversationFilters({ days: 'all', query: '.*', content: 'transcript', page: '2' });
    const pattern = parsed.filter.$and[0].$or[0].query;
    assert.equal(pattern.test('anything'), false);
    assert.equal(pattern.test('literal .*'), true);
    assert.equal(parsed.page, 2);
    assert.equal(parsed.limit, 25);
    assert.deepEqual(conversationFilters({ days: 'all', content: 'metadata' }).filter, { $and: [{ $nor: [parsed.hasTranscript] }] });
    const invalidFilters = [{ page: '0' }, { page: '1.5' }, { days: '365' }, { query: 'a'.repeat(201) }, { content: 'raw' }];
    for (const invalid of invalidFilters)
        assert.throws(() => conversationFilters(invalid));
});
