#!/usr/bin/env node
// Upload a zip built by build-updater-plugin.mjs to the Semantix update channel.
//   BRAIN_PATROL_SECRET=… node scripts/publish-plugin.mjs --zip <file> --store <dbName> [--notes "…"] [--release]
// --release also points the store at it (act plugin_release: logged, watched, undoable).
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { tokenFor, tokenHash } from './build-updater-plugin.mjs';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const zip = arg('zip'); const store = arg('store');
if (!zip || !store) { console.error('--zip and --store are required'); process.exit(1); }
if (!process.env.BRAIN_PATROL_SECRET) { console.error('BRAIN_PATROL_SECRET is not set'); process.exit(1); }
const slug = basename(zip).replace(/-\d+(\.\d+){1,3}\.zip$/, '');
const form = new FormData();
form.set('zip', new Blob([readFileSync(zip)], { type: 'application/zip' }), basename(zip));
form.set('store', store); form.set('slug', slug); form.set('token_hash', tokenHash(tokenFor(store, slug)));
if (arg('notes')) form.set('notes', arg('notes'));
if (process.argv.includes('--release')) form.set('release', '1');
const base = process.env.SEMANTIX_DASHBOARD_URL || 'https://www.semantix-ai.com';
const res = await fetch(`${base}/api/plugins/releases`, { method: 'POST', headers: { 'X-Brain-Patrol': process.env.BRAIN_PATROL_SECRET }, body: form });
console.log(res.status, await res.text());
process.exit(res.ok ? 0 : 1);
