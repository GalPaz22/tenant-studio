// Mano Vino kiosk catalog: reads the store's sellable, in-stock products from Mongo (read-only) and writes
// ~/Desktop/mano-kiosk/data/catalog.js — real names, photos, prices, grapes, regions, food pairing, the shop's own
// words ("במילים שלנו"), staff picks, live bundle deals and 30-day best sellers.
//   node scripts/export-manovino-kiosk.mjs [outFile]
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const OUT = process.argv[2] || path.join(os.homedir(), 'Desktop/mano-kiosk/data/catalog.js');
const MEDIA = id => `https://media.getmood.io/warehouse/dynamic/${id}`;
const STAFF = ['עמנואל אמינוף', 'עדי קייזרמן פלד', 'מור קטיפה', 'רסיטל בר', 'אביחי אסרף', 'יונתן עירון', 'תמיר גרינברג', 'גיא שריר'];

// The homepage's square deal photos, by "qty|price".
const DEAL_TILES = {'2|219': MEDIA('860583.jpg'), '3|129.9': MEDIA('759538.jpg'), '2|109.9': MEDIA('759536.jpg'), '2|149.9': MEDIA('759534.jpg'), '3|109.9': MEDIA('758331.jpg')};
const DEAL_LINKS = {'2|219': '/shop/sales/2-for-209', '3|129.9': '/shop/sales/3-for-129', '2|109.9': '/shop/sales/2-for-110', '2|149.9': '/shop/sales/2-for-149', '3|109.9': '/shop/sales/3-for-109'};

// The shop's region field is free text ("בורדו, צרפת", "Piedmont)", "ביר-זית (הרי ירושלים)"): find the country in it,
// then in a region it names, then in the product's URL (/shop/wines/france/).
const COUNTRIES = ['ישראל', 'צרפת', 'איטליה', 'ספרד', 'יפן', 'סלובניה', 'יוון', 'פורטוגל', 'גרמניה', 'מקסיקו', 'ארגנטינה', 'סקוטלנד', 'אוסטריה',
  'אוסטרליה', 'צפון מקדוניה', 'ניו זילנד', 'ארצות הברית', 'הונגריה', 'אנגליה', 'דרום אפריקה', 'פולין', 'בלגיה', 'גאורגיה', 'צ׳ילה', 'אירלנד'];
const COUNTRY_HINTS = [
  [/ארה״ב|ארה"ב|USA|California|קליפורניה/i, 'ארצות הברית'], [/פרוטוגל|Portugal|דורו|פורטו(?! ריקו)/i, 'פורטוגל'], [/France|שמפיין|Champagne|בורגון|בורדו|לואר|הרון|ז.ורה|סבואה|אלזס|לנגדוק|Chamoz|Salins/i, 'צרפת'],
  [/Ital|טוסקנה|פיימונטה|Piedmont|פוליה|Puglia|אברוצו|מונטפולצ|סיציליה|Valpolicella|ונטו|Emilia/i, 'איטליה'], [/Spain|ריוחה|Rioja|קטלוניה|קפסנס/i, 'ספרד'],
  [/Germany|מוזל/i, 'גרמניה'], [/ניגאטה|Hokkaido|Miyagikyo/i, 'יפן'], [/בריטניה/i, 'אנגליה'], [/Podravje|פודרובייה/i, 'סלובניה'], [/כרתים/i, 'יוון'], [/מנדוזה/i, 'ארגנטינה'],
  [/הרי יהודה|גליל|נגב|שפלה|שפלת|כרם|ירושלים|ים המלח|בנימינה|מודיעין|גולן|שומרון|צפון ישראל|במדבר/i, 'ישראל'],
];
const URL_COUNTRY = {israel: 'ישראל', france: 'צרפת', italy: 'איטליה', spain: 'ספרד', portugal: 'פורטוגל', germany: 'גרמניה', austria: 'אוסטריה', greece: 'יוון', slovenia: 'סלובניה', japan: 'יפן', sake: 'יפן'};
function placeOf(field, url) {
  const text = String(field || '').trim();
  let country = COUNTRIES.find(c => text.includes(c)) || COUNTRY_HINTS.find(([re]) => re.test(text))?.[1] || null;
  if (!country) { const slug = String(url || '').match(/\/shop\/[^/]+\/([^/?]+)/)?.[1]; country = URL_COUNTRY[slug] || null; }
  let region = text.replace(country || '\u0000', '').replace(/\([^)]*\)|[A-Za-z][^,;]*|[;].*$/g, '').replace(/^[\s,.\-–()]+|[\s,.\-–()]+$/g, '').trim();
  if (!region || region.length > 28 || /^\d|^יין$/.test(region)) region = null;
  return {country, region};
}
const strip = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const cut = (s, n) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s);

function typeOf(cats, groupType, name, url) {
  const has = c => cats.includes(c);
  if (/^(מארז|אריזת|ארגז)/.test(name) || /boxes-gifts/.test(url || '')) return 'box';
  // Bubbles, rosé and orange first: a sparkling white is listed under both "יין מבעבע" and "יין לבן".
  if (has('יין מבעבע') || groupType === 'מבעבע') return 'sparkling';
  if (has('יין רוזה') || groupType === 'רוזה') return 'rose';
  if (has('יין כתום') || groupType === 'כתום') return 'orange';
  if (has('יין אדום') || groupType === 'אדום') return 'red';
  if (has('יין לבן') || groupType === 'לבן') return 'white';
  if (has('סאקה')) return 'sake';
  if (has('וויסקי')) return 'whisky';
  if (has('גין') || has("ג'ין")) return 'gin';
  if (has('בירות') || has('סיידר') || has('בירה')) return 'beer';
  if (has('מארז') || has('ארגז')) return 'box';
  if (has('יין')) return 'wine';
  return 'spirits';
}

function parseDeal(name) {
  const clean = name.replace(/\s+/g, ' ').trim();
  const m = clean.match(/(\d)\s*(?:ב|-)\s*-?\s*(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const family = clean.split('|')[0].trim();
  return {qty: +m[1], price: +m[2], family};
}

const c = new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI || process.env.MONGODB_URI, {serverSelectionTimeoutMS: 15000});
try {
  await c.connect();
  const db = c.db('manoVino');
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [rows, orders] = await Promise.all([
    db.collection('products').find({price: {$gt: 0}, name: {$ne: null}, url: {$not: /inactive/}, hidden: {$ne: true}, notInStore: {$ne: true}, stockStatus: 'instock'},
      {projection: {embedding: 0, description1: 0}}).toArray(),
    db.collection('checkout_events').find({event_type: 'checkout_completed', timestamp: {$gte: since}}, {projection: {products: 1}}).toArray(),
  ]);

  const sold = {};
  for (const o of orders) for (const p of o.products || []) sold[String(p.product_id)] = (sold[String(p.product_id)] || 0) + (Number(p.quantity) || 1);

  const now = Date.now();
  const deals = {};
  const products = [];
  for (const r of rows) {
    const cats = r.category || [];
    if (cats.includes('גלויה') && cats.length === 1) continue;
    const cf = Object.fromEntries((r.CustomFields || []).map(f => [f.Name.trim(), strip(f.ItemValue)]));
    const groups = {};
    for (const g of r.Collections || []) (groups[g.GroupName] ||= []).push(g.Name);
    const rawName = String(r.name || r.Name).replace(/\s+/g, ' ').trim();
    const type = typeOf(cats, (groups['סוג יין'] || [])[0], rawName, r.url);
    const manoPick = /המלצה של מנו/.test(rawName);
    const organic = /אורגני/.test(rawName);
    const name = rawName.split('|')[0].trim();
    const place = placeOf(cf['אזור גיאוגרפי'], r.url);
    const winery = cf['יצרן / יקב'] && cf['יצרן / יקב'] !== 'ללא יצרן' ? cf['יצרן / יקב'] : null;
    const staff = STAFF.filter(s => cf[s] && cf[s] !== '0');
    const vintage = /^(19|20)\d\d$/.test(cf['שנת בציר'] || '') ? +cf['שנת בציר'] : null;

    const dealKeys = [];
    for (const s of r.specialSales || []) {
      const d = parseDeal(s.name || '');
      if (!d) continue;
      // November's sale is over by December; keep only deals whose family is still running.
      if (/נובמבר/.test(d.family) && new Date().getMonth() !== 10) continue;
      const key = `${d.qty}|${d.price}`;
      deals[key] ||= {id: 'deal-' + key.replace(/[|.]/g, '-'), qty: d.qty, price: d.price, family: d.family, badge: s.fileUrl || null,
        tile: DEAL_TILES[key] || null, link: DEAL_LINKS[key] ? 'https://www.manovino.co.il' + DEAL_LINKS[key] : null, productIds: []};
      deals[key].productIds.push(String(r.id));
      dealKeys.push(deals[key].id);
    }

    products.push({
      id: String(r.id), name, type, kind: cats.find(x => x !== 'יין') || cats[0] || null,
      price: Number(r.price), image: r.image || null, url: r.url || null,
      country: place.country, region: place.region, grape: (groups['זן ענבים'] || []).join(', ') || cut(cf['זן ענבים'] || '', 50) || null,
      winery, vintage, volume: cf['נפח'] || null,
      kosher: (groups['כשרות'] || []).some(k => /^כשר/.test(k)) || null,
      dryness: (groups['מידת יובש'] || [])[0] || null,
      pairing: groups['התאמה לאוכל'] || [],
      ours: cut(cf['במילים שלנו'] || '', 160) || null,
      // A gift box has no tasting note; what it holds is in its description ("המארז מכיל: …").
      notes: cut(cf['אופי המוצר'] || (String(r.description || '').match(/המארז מכיל:\s*\n?([^\n]+)/)?.[1] ? 'המארז מכיל: ' + strip(String(r.description).match(/המארז מכיל:\s*\n?([^\n]+)/)[1]) : ''), 230) || null,
      staff, manoPick, organic, deals: dealKeys, sold: sold[String(r.id)] || 0,
    });
  }

  // Deals the kiosk shows: the bundle families with enough bottles in stock, biggest first.
  const dealList = Object.values(deals).filter(d => d.productIds.length >= 6)
    .sort((a, b) => b.productIds.length - a.productIds.length)
    .map(d => ({...d, title: `${d.qty} ב־${d.price % 1 ? d.price.toFixed(2) : d.price} ₪`}));

  const hot = products.filter(p => p.sold > 0).sort((a, b) => b.sold - a.sold).slice(0, 12).map(p => p.id);
  const catalog = {
    exportedAt: new Date().toISOString(),
    store: {id: 'tlv-shenkin', name: 'מנו וינו', nameEn: 'MANO VINO', branch: 'שינקין 53, תל אביב', phone: '054-800-7423'},
    brand: {
      logo: MEDIA('311683.svg'), favicon: MEDIA('295987.svg'),
      banners: [
        {image: MEDIA('873298.jpg'), title: 'מסע לז׳ורה ולסבואה', link: 'https://www.manovino.co.il/JURASAV'},
        {image: MEDIA('854370.jpg'), title: 'אוסף הסאקה של קרני', link: 'https://www.manovino.co.il/shop/alcohol/sake', type: 'sake'},
        {image: MEDIA('786559.jpg'), title: 'ריף', link: 'https://www.manovino.co.il/shop/salegroup/reef', query: 'ריף'},
      ],
      tiles: {wines: MEDIA('593633.png'), alcohol: MEDIA('593634.png'), deals: MEDIA('593635.png'), gifts: MEDIA('593628.webp')},
    },
    staff: STAFF.filter(s => products.some(p => p.staff.includes(s))),
    products, deals: dealList, hot,
  };
  const js = `/* Mano Vino kiosk catalog, exported ${catalog.exportedAt} by tenant-studio/scripts/export-manovino-kiosk.mjs.
 * In-stock, sellable products from the store's catalog (prices and stock as of the export). Do not edit by hand. */
(function () {
  const CATALOG = ${JSON.stringify(catalog)};
  if (typeof module !== "undefined" && module.exports) module.exports = CATALOG;
  if (typeof window !== "undefined") window.MANO_CATALOG = CATALOG;
})();
`;
  await writeFile(OUT, js);
  const byType = products.reduce((m, p) => ((m[p.type] = (m[p.type] || 0) + 1), m), {});
  console.log(JSON.stringify({out: OUT, kb: Math.round(js.length / 1024), products: products.length, byType, deals: dealList.map(d => [d.title, d.family, d.productIds.length, !!d.tile]),
    hot: hot.slice(0, 5).map(id => products.find(p => p.id === id).name), staffPicks: products.filter(p => p.staff.length).length, manoPicks: products.filter(p => p.manoPick).length,
    noImage: products.filter(p => !p.image).length, orders30d: orders.length}, null, 1));
} finally {
  await c.close();
}
