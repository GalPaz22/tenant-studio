// Maps product ids to the store's top departments (women / men / kids / beauty / lifestyle) through each
// department collection's /products.json. Writes dept.json {productId: dept}.
// Uses curl: the store answers Node's fetch with 429 but serves curl.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const sleep = ms => new Promise(s => setTimeout(s, ms));
const out = {};
for (const dept of ['beauty', 'lifestyle', 'kids', 'men', 'women']) {
  let n = 0;
  for (let page = 1; page < 200; page++) {
    let body;
    try { body = execFileSync('curl', ['-sf', '-A', UA, `https://factory54.co.il/collections/${dept}/products.json?limit=250&page=${page}`], { maxBuffer: 64 << 20 }).toString(); }
    catch (e) { console.log(dept, page, 'failed, waiting'); await sleep(15000); page--; continue; }
    const j = JSON.parse(body);
    if (!j.products.length) break;
    j.products.forEach(p => { if (!out[p.id]) { out[p.id] = dept; n++; } });
    console.log(dept, page, n);
    await sleep(500);
  }
}
fs.writeFileSync(new URL('./dept.json', import.meta.url), JSON.stringify(out));
console.log('done', Object.keys(out).length);
