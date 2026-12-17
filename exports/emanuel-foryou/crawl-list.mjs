// Fresh catalog from the store's category pages (curl). Every card on a listing page carries the store's own
// data-layer entry: name, brand, url, image, price / old price, stock, category ("בגדים / מעילים") and the
// colour ("צבע: שחור"). Writes catalog.json [{id, sku, t, u, i, b, p, r, o, s, k, cat, v}].
import fs from 'node:fs';
import { execFile } from 'node:child_process';
const HERE = new URL('.', import.meta.url).pathname;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const get = url => new Promise(res => execFile('curl', ['-s', '--compressed', '-A', UA, '-m', '40', url], { maxBuffer: 64 << 20 }, (e, so) => res(e ? '' : so)));
const sleep = ms => new Promise(s => setTimeout(s, ms));
const out = new Map();
function parse(h, top) {
  let n = 0;
  for (const m of h.matchAll(/idusDataLayer\.products\['(\d+)'\] = (\{.*?\});/g)) {
    let d; try { d = JSON.parse(m[2]); } catch { continue; }
    if (d.mode !== 'category' || out.has(d.id)) continue;
    const u = decodeURI(new URL(d.url).pathname);
    const img = String(d.image || '').replace(/^https?:\/\/[^/]+\/pub\/media\/catalog\/product\//, '');
    const price = +d.price || 0, old = +d.old_price || 0;
    out.set(d.id, { id: d.id, sku: d.sku, t: d.name, u, i: img, b: d.dl_brand || '', p: price, r: old > price ? old : 0,
      o: d.dl_dimension20 === 'instock' ? 0 : 1, s: d.stampa || d.visual_stampa || '', k: ['/' + top],
      cat: d.dl_category || '', v: String(d.dl_variant || '').replace(/^צבע:\s*/, '') });
    n++;
  }
  return n;
}
for (const top of ['clothes', 'shoes', 'bags', 'accessories']) {
  const first = await get(`https://www.emanuel.co.il/${top}`);
  const total = +((first.match(/toolbar-number">(\d+)/g) || []).map(s => s.replace(/\D/g, '')).sort((a, b) => b - a)[0] || 0);
  parse(first, top);
  const pages = Math.ceil(total / 12);
  console.log(top, 'total', total, 'pages', pages);
  for (let p = 2; p <= pages; p += 3) {
    const hs = await Promise.all([p, p + 1, p + 2].filter(x => x <= pages).map(x => get(`https://www.emanuel.co.il/${top}?p=${x}`)));
    hs.forEach(h => parse(h, top));
    if (p % 15 === 2) console.log(top, p, out.size);
    await sleep(300);
  }
}
fs.writeFileSync(HERE + 'catalog.json', JSON.stringify([...out.values()]));
console.log('done', out.size);
