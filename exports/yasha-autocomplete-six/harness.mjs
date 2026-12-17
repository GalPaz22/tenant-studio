// Local check for the six-card autocomplete plugin.
// Serves the live Yasha homepage with the plugin's CSS printed in <head>, and forwards the theme's
// admin-ajax autocomplete call to the live site with number raised to 6 (what the PHP does).
// node exports/yasha-autocomplete-six/harness.mjs  →  http://localhost:4412
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4412);
const LIVE = 'https://yashas-wood.co.il';
const COUNT = 6;
const css = () => fs.readFileSync(path.join(here, 'semantix-autocomplete-six/assets/autocomplete-six.css'), 'utf8');
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131 Safari/537.36';

// Same steps as semantix_ac_handle() in the plugin: Semantix ids in order → the theme's content-product card for each
// (rendered by the live site's semantix_cards endpoint, the same template call) → {total, result, url}. null = theme answers.
const API_KEY = '79c6a55506c202c165639275eed346c930002da4c20eb902771ed39f63db2d46';
const idCache = new Map();
async function semantixIds(q) {
  if (idCache.has(q)) return idCache.get(q);
  const r = await fetch('https://api.semantix-ai.com/autocomplete?' + new URLSearchParams({ query: q, limit: '14' }), { headers: { 'X-API-Key': API_KEY } });
  if (!r.ok) return [];
  let rows = await r.json();
  if (rows && Array.isArray(rows.products)) rows = rows.products;
  const ids = [...new Set((Array.isArray(rows) ? rows : []).filter(x => x && !x.hidden).map(x => Number(x.id)).filter(Boolean))];
  idCache.set(q, ids);
  return ids;
}
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
// semantix_ac_cards() + semantix_ac_next_marker(): cards from `start`, up to COUNT, and the marker for the next page.
async function semantixCards(q, start) {
  const ids = await semantixIds(q);
  const slice = ids.slice(start);
  if (!slice.length) return { count: 0, html: '' };
  const c = await fetch(`${LIVE}/?wc-ajax=semantix_cards&ids=${slice.join(',')}`, { headers: { 'user-agent': UA } }).then(x => x.json());
  const cards = [];
  let next = start + slice.length;
  for (let i = 0; i < slice.length; i++) {
    if (cards.length >= COUNT) { next = start + i; break; }
    if (c.cards?.[slice[i]]) cards.push(c.cards[slice[i]]);
  }
  return { count: cards.length, html: cards.join('\n') };
}
async function semantixAnswer(q) {
  if ([...q].length < 2) return null;
  const t0 = Date.now();
  const r = await semantixCards(q, 0);
  if (!r.count) return null;
  console.log(`semantix "${q}" → ${r.count} cards in ${Date.now() - t0} ms`);
  return { total: r.count, result: r.html, url: `${LIVE}/?s=${encodeURIComponent(q)}&post_type=product`, source: 'semantix' };
}

let page = null;
async function homepage() {
  if (!page) {
    const r = await fetch(LIVE + '/', { headers: { 'user-agent': UA } });
    page = await r.text();
  }
  const ajax = `http://localhost:${PORT}/wp-admin/admin-ajax.php`;
  return page
    .replaceAll(`${LIVE}/wp-admin/admin-ajax.php`, ajax)
    .replaceAll(`${LIVE.replaceAll('/', '\\/')}\\/wp-admin\\/admin-ajax.php`, ajax.replaceAll('/', '\\/'))
    .replace('</head>', `<style id="semantix-autocomplete-six">\n${process.env.NO_PLUGIN ? '' : css()}</style>\n</head>`);
}

http.createServer(async (req, res) => {
  try {
    if (req.method === 'POST' && req.url.startsWith('/wp-admin/admin-ajax.php')) {
      let body = '';
      for await (const c of req) body += c;
      const p = new URLSearchParams(body);
      if (p.get('action') === 'matat_autocomplete_search' && !process.env.NO_PLUGIN && Number(p.get('number') || 0) < COUNT) p.set('number', String(COUNT));
      if (p.get('action') === 'matat_autocomplete_search' && !process.env.NO_PLUGIN) {
        const answer = await semantixAnswer((p.get('data') || '').trim()).catch(e => (console.log('semantix failed', e.message), null));
        if (answer) {
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
          return res.end(JSON.stringify(answer));
        }
      }
      const r = await fetch(LIVE + '/wp-admin/admin-ajax.php', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': UA }, body: p.toString() });
      res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'text/html' });
      return res.end(await r.text());
    }
    if (req.url === '/' || req.url.startsWith('/?')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(await homepage());
    }
    res.writeHead(302, { location: LIVE + req.url });
    res.end();
  } catch (e) {
    res.writeHead(500); res.end(String(e));
  }
}).listen(PORT, () => console.log(`yasha autocomplete-six harness on http://localhost:${PORT}`));
