import 'dotenv/config';
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {MongoClient} from 'mongodb';
import {readConciergeSettings, saveConciergeSettings} from '../core/dashboard/concierge/management.js';
import {withGarminSelectionPolicy} from '../tenants/garmin/concierge-selection.mjs';

const apply = process.argv.includes('--apply');
const folder = new URL('../reports/garmin-concierge-selection-2026-11-18/', import.meta.url);
const client = new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI || process.env.MONGODB_URI, {serverSelectionTimeoutMS: 12000});
try {
  await client.connect();
  const before = await readConciergeSettings(client, 'garmin');
  const input = {revision: before.revision, instructions: withGarminSelectionPolicy(before.instructions), context: before.context, systemPrompt: before.systemPrompt};
  await mkdir(folder, {recursive: true});
  await writeFile(new URL(`proposal-${Date.now()}.json`, folder), JSON.stringify({at: new Date().toISOString(), before, proposed: input}, null, 2));
  if (!apply) {
    console.log(JSON.stringify({mode: 'proposal', instructions: input.instructions}));
  } else {
    const after = input.instructions === before.instructions ? before : await saveConciergeSettings(client, 'garmin', input, 'Codex: Garmin product selection request');
    assert.equal(after.instructions, input.instructions);
    assert.equal(after.context, before.context);
    assert.equal(after.systemPrompt, before.systemPrompt);
    console.log(JSON.stringify({saved: true, revision: after.revision}));
    const user = await client.db('users').collection('users').findOne({dbName: 'garmin', concierge: true, apiKey: {$type: 'string'}}, {projection: {apiKey: 1}});
    assert.ok(user?.apiKey, 'No enabled Garmin concierge account');
    const report = {at: new Date().toISOString(), revision: after.revision, probes: []};
    for (const message of ['את כל דגמי טעינה סולארית', 'תראה לי את כל השעונים עם טעינה סולארית']) {
      const response = await fetch('https://api.semantix-ai.com/concierge/chat', {
        method: 'POST', headers: {'Content-Type': 'application/json', 'X-API-Key': user.apiKey},
        body: JSON.stringify({message, session_id: `qa-garmin-selection-${Date.now()}`, stream: false}),
        signal: AbortSignal.timeout(90000),
      });
      const body = await response.json();
      const probe = {message, status: response.status, reply: body.reply, products: body.products || [], error: body.error};
      report.probes.push(probe);
      // Persist evidence before assertions so a failed verification remains reviewable.
      await writeFile(new URL('live-verification.json', folder), JSON.stringify(report, null, 2));
      assert.equal(response.status, 200);
      assert.ok(probe.products.length > 3, `Only ${probe.products.length} products for: ${message}`);
      assert.ok(probe.products.every(p => p.in_stock === true));
      console.log(JSON.stringify({message, products: probe.products.length, reply: probe.reply}));
    }
    report.passed = true;
    await writeFile(new URL('live-verification.json', folder), JSON.stringify(report, null, 2));
  }
} finally {
  await client.close();
}
