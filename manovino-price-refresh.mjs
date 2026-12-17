// Mano Vino price refresh. DRY RUN by default: reads every sellable product's page on manovino.co.il, takes the
// price and availability from its schema.org Product JSON-LD, compares with manoVino.products and writes a report.
// Writes to the database only with --apply (sets price, stockStatus, updatedAt on the rows that differ).
//   node manovino-price-refresh.mjs [--limit N] [--apply] [--env /path/.env]
import {MongoClient} from 'mongodb';
import fs from 'node:fs';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : (process.argv[i + 1] ?? true); };
const APPLY = process.argv.includes('--apply');
const LIMIT = Number(arg('--limit', 0)) || 0;
const envPath = arg('--env', '/Users/galpaz/Desktop/dashboard-server/.env');
const env = Object.fromEntries(fs.readFileSync(envPath, 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
const out = arg('--out', new URL('./manovino-price-report.json', import.meta.url).pathname);

const wait = ms => new Promise(r => setTimeout(r, ms));

async function livePrice(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {headers: {'User-Agent': 'Mozilla/5.0 (compatible; price-check)'}, redirect: 'follow', signal: AbortSignal.timeout(20000)});
      if (res.status === 404 || res.status === 410) return {gone: true};
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const html = await res.text();
      for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
        let j; try { j = JSON.parse(m[1]); } catch { continue; }
        for (const node of [].concat(j, j?.['@graph'] || [])) {
          if (node?.['@type'] !== 'Product') continue;
          const offer = [].concat(node.offers || [])[0];
          if (!offer || offer.price == null) continue;
          // The page may redirect a retired product to another one.
          const id = String(offer.url || '').match(/ItemID=(\d+)/)?.[1];
          return {price: Number(offer.price), inStock: /InStock/i.test(offer.availability || ''), id};
        }
      }
      return {none: true};
    } catch (e) { if (attempt === 2) return {error: String(e.message || e)}; await wait(800 * (attempt + 1)); }
  }
}

const client = await MongoClient.connect(env.MONGODB_URI);
const col = client.db('manoVino').collection('products');
let rows = await col.find({hidden: {$ne: true}, notInStore: {$ne: true}, url: {$not: /\/shop\/inactive\//}}, {projection: {id: 1, name: 1, price: 1, url: 1, stockStatus: 1}}).toArray();
if (LIMIT) rows = rows.slice(0, LIMIT);
console.log(`${APPLY ? 'APPLY' : 'DRY RUN'}: checking ${rows.length} products`);

const report = {changed: [], same: 0, gone: [], noPrice: [], errors: [], stockChanged: []};
let i = 0, done = 0;
async function worker() {
  while (i < rows.length) {
    const r = rows[i++];
    const live = await livePrice(r.url);
    done++;
    if (done % 200 === 0) console.log(`  ${done}/${rows.length}`);
    const item = {id: r.id, name: r.name, url: r.url};
    if (live.gone) report.gone.push(item);
    else if (live.error) report.errors.push({...item, error: live.error});
    else if (live.none || !(live.price > 0)) report.noPrice.push(item);
    else if (live.id && String(live.id) !== String(r.id)) report.errors.push({...item, error: 'page is another product ' + live.id});
    else {
      if (Number(r.price) !== live.price) report.changed.push({...item, db: r.price, live: live.price, _id: r._id});
      else report.same++;
      const dbIn = /^in_?stock$/i.test(r.stockStatus || '');
      if (dbIn !== live.inStock) report.stockChanged.push({...item, db: r.stockStatus, live: live.inStock ? 'instock' : 'outofstock', _id: r._id});
    }
    await wait(120);
  }
}
await Promise.all(Array.from({length: 4}, worker));

if (APPLY) {
  const now = new Date();
  for (const c of report.changed) await col.updateOne({_id: c._id}, {$set: {price: c.live, updatedAt: now}});
  console.log(`applied ${report.changed.length} price updates`);
  for (const c of report.stockChanged) await col.updateOne({_id: c._id}, {$set: {stockStatus: c.live, updatedAt: now}});
  console.log(`applied ${report.stockChanged.length} stock updates`);
}
const strip = a => a.map(({_id, ...x}) => x);
fs.writeFileSync(out, JSON.stringify({at: new Date().toISOString(), apply: APPLY, checked: rows.length, same: report.same, changed: strip(report.changed), stockChanged: strip(report.stockChanged), gone: report.gone, noPrice: report.noPrice, errors: report.errors}, null, 1));
console.log({checked: rows.length, same: report.same, priceDiffers: report.changed.length, stockDiffers: report.stockChanged.length, gone: report.gone.length, noPrice: report.noPrice.length, errors: report.errors.length, report: out});
await client.close();
