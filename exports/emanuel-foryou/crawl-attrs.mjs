// Reads every product page in raw.json (curl) and keeps what the listing lacks: the colour (dl_variant),
// the store category (dl_category) and the "על המוצר" description. Writes attrs.json {id: {v, c, d}}.
// Resumable: ids already in attrs.json are skipped.
import fs from 'node:fs';
import { execFile } from 'node:child_process';
const HERE = new URL('.', import.meta.url).pathname;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const raw = JSON.parse(fs.readFileSync(HERE + 'raw.json', 'utf8')).filter(p => p.id && p.u);
const out = fs.existsSync(HERE + 'attrs.json') ? JSON.parse(fs.readFileSync(HERE + 'attrs.json', 'utf8')) : {};
const get = url => new Promise(res => execFile('curl', ['-s', '--compressed', '-A', UA, '-m', '30', url], { maxBuffer: 32 << 20 }, (e, so) => res(e ? '' : so)));
const un = s => JSON.parse('"' + s + '"');
const text = s => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();
async function one(p) {
  const h = await get('https://www.emanuel.co.il' + p.u);
  if (!h) return false;
  const v = (h.match(/"dl_variant":"((?:[^"\\]|\\.)*)"/) || [])[1];
  const c = (h.match(/"dl_category":"((?:[^"\\]|\\.)*)"/) || [])[1];
  const block = (h.match(/aria-label="על המוצר[\s\S]*?<div class="page-content"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/) || [])[1] || '';
  const d = [...block.matchAll(/<span class="value">([\s\S]*?)<\/span>/g)].map(m => text(m[1])).filter(Boolean).join(' · ');
  out[p.id] = { v: v ? un(v) : '', c: c ? un(c) : '', d };
  return true;
}
const todo = raw.filter(p => !out[p.id]);
let done = 0, fail = 0;
const worker = async () => { while (todo.length) { const p = todo.shift(); (await one(p)) ? done++ : fail++; if ((done + fail) % 50 === 0) { fs.writeFileSync(HERE + 'attrs.json', JSON.stringify(out)); console.log(done, fail, todo.length); } } };
await Promise.all([1, 2, 3, 4].map(worker));
fs.writeFileSync(HERE + 'attrs.json', JSON.stringify(out));
console.log('done', done, 'failed', fail, 'total', Object.keys(out).length);
