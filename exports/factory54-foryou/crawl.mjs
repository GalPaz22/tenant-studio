// Pulls the whole catalog from Shopify's public /products.json and writes the compact raw.json the demo embeds.
import fs from 'node:fs';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const all = [];
for (let page = 1; page < 400; page++) {
  const r = await fetch(`https://factory54.co.il/products.json?limit=250&page=${page}`, { headers: { 'user-agent': UA } });
  if (!r.ok) { console.log('stop', page, r.status); if (r.status === 429) { await new Promise(s => setTimeout(s, 5000)); page--; continue; } break; }
  const j = await r.json();
  if (!j.products.length) break;
  all.push(...j.products);
  process.stdout.write(`\rpage ${page} total ${all.length}`);
  await new Promise(s => setTimeout(s, 400));
}
fs.writeFileSync(new URL('./full.json', import.meta.url), JSON.stringify(all));
console.log('\nsaved', all.length);
